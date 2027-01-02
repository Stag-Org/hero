import * as fs from 'fs';
import { randomBytes } from 'crypto';
import { IFrame } from '@stag-org/unblocked-specification/agent/browser/IFrame';
import TypeSerializer, {
  stringifiedTypeSerializerClass,
} from '@stag-org/commons/lib/TypeSerializer';
import INewDocumentInjectedScript from '../interfaces/INewDocumentInjectedScript';
import IBrowserEmulatorConfig, { InjectedScript } from '../interfaces/IBrowserEmulatorConfig';

const cache: { [name: string]: string } = {};
const shouldCache = process.env.NODE_ENV === 'production';
const utilsScript = withoutSourceMap(
  fs.readFileSync(`${__dirname}/../injected-scripts/_utils.js`, 'utf8'),
);

// the shape of every session's script name (see DomOverridesBuilder.scriptName), for log filters
export const emulatorScriptNamePattern = /chunk-[0-9a-f]{8}\.js/;

export default class DomOverridesBuilder {
  /**
   * The name the emulator's script carries in stack traces (its `//# sourceURL`). The error override drops stack
   * lines that contain it, so a page never sees it. Each session gets its own, shaped like an ordinary bundle file,
   * so a name that ever escaped would neither be a Hero marker nor link two sessions (#43).
   */
  public readonly scriptName: string;
  /**
   * The key that makes `Function.prototype.toString(key)` return the scripts' shared storage. Random per session,
   * and never used as a script name, so it can't leak through a stack trace (#43).
   */
  public readonly hiddenKey: string;

  private readonly scriptsByName = new Map<string, string>();
  private readonly alwaysPageScripts = new Set<INewDocumentInjectedScript>();
  private readonly alwaysWorkerScripts = new Set<INewDocumentInjectedScript>();

  private workerOverrides = new Set<string>();

  constructor(private readonly config?: IBrowserEmulatorConfig) {
    this.scriptName = `chunk-${randomBytes(4).toString('hex')}.js`;
    this.hiddenKey = randomBytes(16).toString('base64url');
  }

  /**
   * Whether there is anything to inject. Without a script, nothing is injected at all: the shared utilities alone
   * replace Function.prototype.toString (native mode, #45).
   */
  public hasScripts(type: 'page' | 'worker'): boolean {
    if (type === 'page') return this.scriptsByName.size > 0 || this.alwaysPageScripts.size > 0;
    return this.workerOverrides.size > 0 || this.alwaysWorkerScripts.size > 0;
  }

  public getWorkerOverrides(): string[] {
    return [...this.workerOverrides];
  }

  public build(
    type: 'worker' | 'service_worker' | 'shared_worker' | 'page' = 'page',
    scriptNames?: string[],
  ): {
    script: string;
    callbacks: NonNullable<INewDocumentInjectedScript['callback']>[];
  } {
    const scripts = new Map<string, string>();
    const callbacks: NonNullable<INewDocumentInjectedScript['callback']>[] = [];
    for (const [name, script] of this.scriptsByName) {
      const shouldIncludeScript = scriptNames ? scriptNames.includes(name) : true;
      if (shouldIncludeScript) {
        scripts.set(name, script);
      }
    }

    if (type === 'page') {
      let counter = 0;
      for (const script of this.alwaysPageScripts) {
        if (script.callback) callbacks.push(script.callback);
        if (script.script) scripts.set(`alwaysPageScript${counter}`, script.script);
        counter += 1;
      }
    } else if (type.includes('worker')) {
      let counter = 0;
      for (const script of this.alwaysWorkerScripts) {
        if (script.callback) callbacks.push(script.callback);
        if (script.script) scripts.set(`alwaysWorkerScript${counter}`, script.script);
        counter += 1;
      }
    }

    const shouldNotRunInWorker: (name: string) => boolean = name => {
      if (name.startsWith('alwaysWorkerScript')) return false;
      return !this.workerOverrides.has(name);
    };

    const catchHandling =
      process.env.NODE_ENV === 'test' || process.env.NODE_ENV === 'development'
        ? ' console.error("ERROR in dom override script", e); '
        : '';
    return {
      callbacks,
      // NOTE: don't make this async. It can cause issues if you read a frame right after creation, for instance
      script: `
(function newDocumentScriptWrapper(scopedVars = {}) {
  const exports = {};
  const targetType = '${type}';
  // Worklet has no scope to override, but we can't detect until it loads
  if (typeof self === 'undefined' && typeof window === 'undefined') return;

  if (!scopedVars.runMap) scopedVars.runMap = new WeakSet();
  const runMap = scopedVars.runMap;

  if (runMap.has(self)) return;

  let callbackHere;
  try {
      callbackHere = callback;
  } catch {
      callbackHere = (...args) => {console.log('callback not defined, currently not supported in workers')};
  }

  ${stringifiedTypeSerializerClass};
  
  const utilsInput = {
    sourceUrl: '${this.scriptName}',
    hiddenKey: '${this.hiddenKey}',
    targetType: '${type}',
    callback: callbackHere,
  }
  ${utilsScript.replaceAll('export function', 'function')};
  const utils = main(utilsInput);
  // an earlier run already set up this global scope
  if (!utils) return;

  const baseScriptInput = {...utilsInput, utils, TypeSerializer};
  
  (function newDocumentScript(selfOverride) {
    const originalSelf = self;
    // Assigning self, even its own value, turns Chrome's self accessor into a plain value a page can see (#178)
    if (selfOverride) self = selfOverride;

    try {
      if (runMap.has(self)) return;
      runMap.add(self);
      const isWorker = !self.document && "WorkerGlobalScope" in self;

      ${[...scripts]
        .map(([name, script]) => {
          let snippet = '';
          if (shouldNotRunInWorker(name)) snippet += `if (!isWorker) {\n`;
          snippet += `try { ${script} } catch(e) {${catchHandling}}`;
          if (shouldNotRunInWorker(name)) snippet += '\n}';
          return snippet;
        })
        .join('\n\n')};

      PathToInstanceTracker.updateAllReferences();
    } finally {
      if (selfOverride) self = originalSelf;
      utils.getSharedStorage().ready = true;
    }
  })();
})();
//# sourceURL=${this.scriptName}`,
    };
  }

  public registerWorkerOverrides(...names: InjectedScript[]): void {
    for (const name of names) this.workerOverrides.add(name);
  }

  public add<T = undefined>(name: InjectedScript, args?: T, registerWorkerOverride = false): void {
    let script = cache[name];
    if (!script) {
      if (!fs.existsSync(`${__dirname}/../injected-scripts/${name}.js`)) {
        throw new Error(`Browser-Emulator injected script doesn\`t exist: ${name}`);
      }
      script = fs.readFileSync(`${__dirname}/../injected-scripts/${name}.js`, 'utf8');
    }
    if (shouldCache) cache[name] = script;

    script = script
      .replaceAll('export function', 'function')
      .split('\n')
      .filter(line => !line.includes('export {'))
      .join('\n');

    let wrapper = this.wrapScript(name, script, args);

    if (name.startsWith('polyfill.')) {
      wrapper = `// if main frame and HTML element not loaded yet, give it a sec
  if (!document.documentElement) {
    new MutationObserver((list, observer) => {
      observer.disconnect();
      ${wrapper};
    }).observe(document, {childList: true, subtree: true});
  } else {
    ${wrapper};
  }

`;
    }
    this.scriptsByName.set(name, wrapper);
    if (registerWorkerOverride) {
      this.registerWorkerOverrides(name);
    }
  }

  public addPageScript(
    script: string,
    args: Record<string, any> & { callbackName?: string },
    callbackFn?: (data: string, frame: IFrame) => any,
  ): void {
    // a copy: the caller can use one object for several scripts, which each have their own callback
    args = { ...args };
    if (callbackFn) args.callbackName ??= `injectedCallback${this.alwaysPageScripts.size}`;
    const wrapped = this.wrapScript('customScript', script, args);
    this.alwaysPageScripts.add({
      script: wrapped,
      callback: callbackFn ? { name: args.callbackName!, fn: callbackFn } : undefined,
    });
  }

  public addOverrideAndUseConfig<T extends InjectedScript>(
    injectedScript: T,
    defaultConfig?: IBrowserEmulatorConfig[T],
    opts?: { registerWorkerOverride?: boolean },
  ): void {
    if (!this.config)
      throw new Error(
        'This method can only be used when creating domOverriderBuilder with a config',
      );

    const scriptConfig = this.config[injectedScript];
    if (!scriptConfig) return;

    this.add<IBrowserEmulatorConfig[T]>(
      injectedScript,
      scriptConfig === true ? defaultConfig : scriptConfig,
      opts?.registerWorkerOverride ?? false,
    );
  }

  public cleanup(): void {
    this.alwaysPageScripts.clear();
    this.alwaysWorkerScripts.clear();
  }

  public addWorkerScript(script: string, args: any = {}): void {
    const wrapped = this.wrapScript('customScript', script, args);
    this.alwaysWorkerScripts.add({
      script: wrapped,
    });
  }

  private wrapScript(name: string, script: string, args: any = {}): string {
    const serialized = TypeSerializer.stringify(args);
    // JSON.stringify needed in script to make sure everything is escape correctly
    // as sending this over CDP already reverses some logic
    // `main` is a parameter so that a script without its own doesn't run the shared utilities' main again
    return `
try{
  (function newDocumentScript_${name.replace(/\./g, '__')}(args, main) {
    try {
      ${withoutSourceMap(script)};
      if (typeof main === 'function') main({...baseScriptInput, args});
    } catch(err) {
      console.log('Failed to initialize "${name}"', err);
    }
  })(TypeSerializer.parse(JSON.stringify(${serialized})));
  } catch (error){
    console.log(error)
  }`;
  }
}

// The comment names a file that Chrome can't load. Only for a script's own lines: its arguments can hold any text.
function withoutSourceMap(script: string): string {
  return script.replace(/^[ \t]*\/\/# sourceMappingURL=.*$/gm, '');
}

export function getOverrideScript(
  name: InjectedScript,
  args?: any,
): { script: string; callbacks: INewDocumentInjectedScript['callback'][]; scriptName: string } {
  const injected = new DomOverridesBuilder();
  injected.add(name, args);
  return { ...injected.build('page'), scriptName: injected.scriptName };
}
