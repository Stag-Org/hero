"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.emulatorScriptNamePattern = void 0;
exports.getOverrideScript = getOverrideScript;
const fs = __importStar(require("fs"));
const crypto_1 = require("crypto");
const TypeSerializer_1 = __importStar(require("@stag-org/commons/lib/TypeSerializer"));
const cache = {};
const shouldCache = process.env.NODE_ENV === 'production';
const utilsScript = withoutSourceMap(fs.readFileSync(`${__dirname}/../injected-scripts/_utils.js`, 'utf8'));
// the shape of every session's script name (see DomOverridesBuilder.scriptName), for log filters
exports.emulatorScriptNamePattern = /chunk-[0-9a-f]{8}\.js/;
class DomOverridesBuilder {
    constructor(config) {
        this.config = config;
        this.scriptsByName = new Map();
        this.alwaysPageScripts = new Set();
        this.alwaysWorkerScripts = new Set();
        this.workerOverrides = new Set();
        this.scriptName = `chunk-${(0, crypto_1.randomBytes)(4).toString('hex')}.js`;
        this.hiddenKey = (0, crypto_1.randomBytes)(16).toString('base64url');
    }
    /**
     * Whether there is anything to inject. Without a script, nothing is injected at all: the shared utilities alone
     * replace Function.prototype.toString (native mode, #45).
     */
    hasScripts(type) {
        if (type === 'page')
            return this.scriptsByName.size > 0 || this.alwaysPageScripts.size > 0;
        return this.workerOverrides.size > 0 || this.alwaysWorkerScripts.size > 0;
    }
    getWorkerOverrides() {
        return [...this.workerOverrides];
    }
    build(type = 'page', scriptNames) {
        const scripts = new Map();
        const callbacks = [];
        for (const [name, script] of this.scriptsByName) {
            const shouldIncludeScript = scriptNames ? scriptNames.includes(name) : true;
            if (shouldIncludeScript) {
                scripts.set(name, script);
            }
        }
        if (type === 'page') {
            let counter = 0;
            for (const script of this.alwaysPageScripts) {
                if (script.callback)
                    callbacks.push(script.callback);
                if (script.script)
                    scripts.set(`alwaysPageScript${counter}`, script.script);
                counter += 1;
            }
        }
        else if (type.includes('worker')) {
            let counter = 0;
            for (const script of this.alwaysWorkerScripts) {
                if (script.callback)
                    callbacks.push(script.callback);
                if (script.script)
                    scripts.set(`alwaysWorkerScript${counter}`, script.script);
                counter += 1;
            }
        }
        const shouldNotRunInWorker = name => {
            if (name.startsWith('alwaysWorkerScript'))
                return false;
            return !this.workerOverrides.has(name);
        };
        const catchHandling = process.env.NODE_ENV === 'test' || process.env.NODE_ENV === 'development'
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

  ${TypeSerializer_1.stringifiedTypeSerializerClass};
  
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
                if (shouldNotRunInWorker(name))
                    snippet += `if (!isWorker) {\n`;
                snippet += `try { ${script} } catch(e) {${catchHandling}}`;
                if (shouldNotRunInWorker(name))
                    snippet += '\n}';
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
    registerWorkerOverrides(...names) {
        for (const name of names)
            this.workerOverrides.add(name);
    }
    add(name, args, registerWorkerOverride = false) {
        let script = cache[name];
        if (!script) {
            if (!fs.existsSync(`${__dirname}/../injected-scripts/${name}.js`)) {
                throw new Error(`Browser-Emulator injected script doesn\`t exist: ${name}`);
            }
            script = fs.readFileSync(`${__dirname}/../injected-scripts/${name}.js`, 'utf8');
        }
        if (shouldCache)
            cache[name] = script;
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
    addPageScript(script, args, callbackFn) {
        // a copy: the caller can use one object for several scripts, which each have their own callback
        args = { ...args };
        if (callbackFn)
            args.callbackName ??= `injectedCallback${this.alwaysPageScripts.size}`;
        const wrapped = this.wrapScript('customScript', script, args);
        this.alwaysPageScripts.add({
            script: wrapped,
            callback: callbackFn ? { name: args.callbackName, fn: callbackFn } : undefined,
        });
    }
    addOverrideAndUseConfig(injectedScript, defaultConfig, opts) {
        if (!this.config)
            throw new Error('This method can only be used when creating domOverriderBuilder with a config');
        const scriptConfig = this.config[injectedScript];
        if (!scriptConfig)
            return;
        this.add(injectedScript, scriptConfig === true ? defaultConfig : scriptConfig, opts?.registerWorkerOverride ?? false);
    }
    cleanup() {
        this.alwaysPageScripts.clear();
        this.alwaysWorkerScripts.clear();
    }
    addWorkerScript(script, args = {}) {
        const wrapped = this.wrapScript('customScript', script, args);
        this.alwaysWorkerScripts.add({
            script: wrapped,
        });
    }
    wrapScript(name, script, args = {}) {
        const serialized = TypeSerializer_1.default.stringify(args);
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
exports.default = DomOverridesBuilder;
// The comment names a file that Chrome can't load. Only for a script's own lines: its arguments can hold any text.
function withoutSourceMap(script) {
    return script.replace(/^[ \t]*\/\/# sourceMappingURL=.*$/gm, '');
}
function getOverrideScript(name, args) {
    const injected = new DomOverridesBuilder();
    injected.add(name, args);
    return { ...injected.build('page'), scriptName: injected.scriptName };
}
//# sourceMappingURL=DomOverridesBuilder.js.map