import type { ScriptInput } from './_utils';

type ParameterValue = string | number | boolean | number[];

export type Args = {
  // getParameter answers by WebGL enum value (eg, 37445 UNMASKED_VENDOR_WEBGL)
  parameters?: Record<string, ParameterValue>;
  // WebGL 2 answers that differ from parameters
  webGl2Parameters?: Record<string, ParameterValue>;
  // extensions of the emulated GPU. Chrome's own list is limited to these, so an extension the GPU
  // doesn't have is hidden. One the host lacks can't be added.
  extensions?: string[];
  webGl2Extensions?: string[];
  // [rangeMin, rangeMax, precision] by "shaderType,precisionType"
  shaderPrecisionFormats?: Record<string, [number, number, number]>;
};

const UNMASKED_VENDOR_WEBGL = 37445;
const UNMASKED_RENDERER_WEBGL = 37446;

export function main({
  args,
  utils: { ReflectCached, replaceFunction, replaceGetter },
}: ScriptInput<Args>) {
  // Before the device catalog, this script took the parameters as its arguments
  const parameters: Record<string, ParameterValue> =
    args.parameters ??
    (args.extensions || args.shaderPrecisionFormats || args.webGl2Parameters ? {} : (args as any));

  const Float32ArrayCached = self.Float32Array;
  const Int32ArrayCached = self.Int32Array;
  const isView = ArrayBuffer.isView;
  const toLowerCase = String.prototype.toLowerCase;
  const lower = (value: string): string => ReflectCached.apply(toLowerCase, value, []);

  const activatedDebugInfo = new WeakSet<object>();
  const precisionFormats = new WeakMap<object, [number, number, number]>();

  function toEnum(value: unknown): number {
    if (typeof value === 'number') return value;
    // Chrome converts the argument to a number. Strings convert without side effects.
    if (typeof value === 'string') return +value;
    return NaN;
  }

  function nameSet(names: string[] | undefined): Set<string> | null {
    if (!names) return null;
    const set = new Set<string>();
    for (const name of names) set.add(lower(name));
    // Chrome always offers it, and a site reads the GPU through it
    set.add('webgl_debug_renderer_info');
    return set;
  }

  const contexts = [
    {
      prototype: self.WebGLRenderingContext?.prototype,
      parameters,
      extensions: nameSet(args.extensions),
    },
    {
      prototype: self.WebGL2RenderingContext?.prototype,
      parameters: { ...parameters, ...args.webGl2Parameters },
      extensions: nameSet(args.webGl2Extensions),
    },
  ];

  for (const context of contexts) {
    if (!context.prototype) continue;
    const allowedExtensions = context.extensions;
    const contextParameters = context.parameters;

    replaceFunction(context.prototype, 'getExtension', (target, thisArg, argArray) => {
      // Chrome turns the name into a string once (a Symbol throws there)
      if (!argArray.length || typeof argArray[0] === 'symbol') {
        return ReflectCached.apply(target, thisArg, argArray);
      }
      const name = String(argArray[0]);
      if (allowedExtensions && !allowedExtensions.has(lower(name))) {
        // Ask Chrome for a name that doesn't exist, so that a wrong "this" fails as it does in Chrome
        return ReflectCached.apply(target, thisArg, ['']);
      }
      const result = ReflectCached.apply(target, thisArg, [name]);
      if (result && lower(name) === 'webgl_debug_renderer_info') activatedDebugInfo.add(thisArg);
      return result;
    });

    if (allowedExtensions) {
      replaceFunction(context.prototype, 'getSupportedExtensions', (target, thisArg, argArray) => {
        const result = ReflectCached.apply(target, thisArg, argArray) as string[] | null;
        if (!result) return result;
        // Chrome's order, without the extensions the device doesn't have
        const supported: string[] = [];
        for (let i = 0; i < result.length; i += 1) {
          if (allowedExtensions.has(lower(result[i]))) supported[supported.length] = result[i];
        }
        return supported;
      });
    }

    replaceFunction(context.prototype, 'getParameter', (target, thisArg, argArray) => {
      // call Chrome first: it checks the arguments and records errors as usual
      const result = ReflectCached.apply(target, thisArg, argArray);
      // null where the parameter isn't available, eg an extension's parameter before the extension
      // is enabled
      if (result === null || result === undefined) return result;

      const parameter = toEnum(argArray[0]);
      if (
        (parameter === UNMASKED_VENDOR_WEBGL || parameter === UNMASKED_RENDERER_WEBGL) &&
        !activatedDebugInfo.has(thisArg)
      ) {
        return result;
      }

      const value = contextParameters[parameter];
      if (value === undefined) return result;
      if (isView(result)) {
        // a new typed array of the same kind for every call, as Chrome returns
        return result instanceof Int32ArrayCached
          ? new Int32ArrayCached(value as number[])
          : new Float32ArrayCached(value as number[]);
      }
      return value;
    });

    if (args.shaderPrecisionFormats) {
      const formats = args.shaderPrecisionFormats;
      replaceFunction(
        context.prototype,
        'getShaderPrecisionFormat',
        (target, thisArg, argArray) => {
          const result = ReflectCached.apply(target, thisArg, argArray);
          if (result) {
            const format = formats[`${toEnum(argArray[0])},${toEnum(argArray[1])}`];
            if (format) precisionFormats.set(result, format);
          }
          return result;
        },
      );
    }
  }

  // getShaderPrecisionFormat returns Chrome's own object. Only what its getters report changes.
  const precisionPrototype = self.WebGLShaderPrecisionFormat?.prototype;
  if (args.shaderPrecisionFormats && precisionPrototype) {
    const getters = ['rangeMin', 'rangeMax', 'precision'] as const;
    for (let index = 0; index < getters.length; index += 1) {
      replaceGetter(precisionPrototype, getters[index], (target, thisArg) => {
        const result = ReflectCached.apply(target, thisArg, []);
        const format = precisionFormats.get(thisArg);
        return format ? format[index] : result;
      });
    }
  }
}
