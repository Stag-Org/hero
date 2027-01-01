#!/usr/bin/env node
/**
 * Prints a GPU capture for devices.json from a DoubleAgent profile in Stag-Org/browser-profile-data.
 * The profile's browser-fingerprints.json holds FingerprintJS's "webgl" component, which was read on
 * the profiled machine: WebGL 1 limits, extensions and shader precision formats.
 *
 *   node importProfileCapture.cjs <browser-profile-data>/profiles/mac-os-15--chrome-158-0
 */
const Fs = require('fs');
const Path = require('path');

const profileDir = process.argv[2];
if (!profileDir) {
  console.error('Usage: node importProfileCapture.cjs <profile directory>');
  process.exit(1);
}

const fingerprints = JSON.parse(
  Fs.readFileSync(Path.join(profileDir, 'browser-fingerprints.json'), 'utf8'),
);
const components = fingerprints.data[0].components;
const get = key =>
  Array.isArray(components) ? components.find(x => x.key === key)?.value : components[key];
const captured = fingerprints.data[0].webGl;
const webgl = captured?.parameters && Array.isArray(captured.extensions) ? [] : get('webgl');
if (!Array.isArray(webgl)) throw new Error('No WebGL component in this profile');

const lines = new Map();
let extensions = [];
for (const entry of webgl.slice(1)) {
  if (typeof entry !== 'string') continue;
  if (entry.startsWith('extensions:')) {
    extensions = entry.slice('extensions:'.length).split(';').filter(Boolean);
    continue;
  }
  const split = entry.lastIndexOf(':');
  lines.set(entry.slice(0, split), entry.slice(split + 1));
}

const list = value => JSON.parse(value);
const parameterNames = {
  // ALIASED_LINE_WIDTH_RANGE and ALIASED_POINT_SIZE_RANGE (Float32Array)
  33902: ['webgl aliased line width range', list],
  33901: ['webgl aliased point size range', list],
  // MAX_TEXTURE_MAX_ANISOTROPY_EXT
  34047: ['webgl max anisotropy', Number],
  35661: ['webgl max combined texture image units', Number],
  34076: ['webgl max cube map texture size', Number],
  36349: ['webgl max fragment uniform vectors', Number],
  34024: ['webgl max render buffer size', Number],
  34930: ['webgl max texture image units', Number],
  3379: ['webgl max texture size', Number],
  36348: ['webgl max varying vectors', Number],
  34921: ['webgl max vertex attribs', Number],
  35660: ['webgl max vertex texture image units', Number],
  36347: ['webgl max vertex uniform vectors', Number],
  // MAX_VIEWPORT_DIMS (Int32Array)
  3386: ['webgl max viewport dims', list],
};
const parameters = {};
for (const [enumValue, [name, parse]] of Object.entries(parameterNames)) {
  if (lines.has(name)) parameters[enumValue] = parse(lines.get(name));
}

const shaders = { vertex: 35633, fragment: 35632 };
const precisions = {
  'low float': 36336,
  'medium float': 36337,
  'high float': 36338,
  'low int': 36339,
  'medium int': 36340,
  'high int': 36341,
};
const shaderPrecisionFormats = {};
for (const [shader, shaderType] of Object.entries(shaders)) {
  for (const [precision, precisionType] of Object.entries(precisions)) {
    const prefix = `webgl ${shader} shader ${precision} precision`;
    if (!lines.has(prefix)) continue;
    shaderPrecisionFormats[`${shaderType},${precisionType}`] = [
      Number(lines.get(`${prefix} rangeMin`)),
      Number(lines.get(`${prefix} rangeMax`)),
      Number(lines.get(prefix)),
    ];
  }
}

const vendorAndRenderer = String(get('webglVendorAndRenderer') ?? '').split('~');
console.log(
  JSON.stringify(
    {
      source: `Stag-Org/browser-profile-data ${Path.relative(Path.dirname(Path.dirname(profileDir)), profileDir)}/browser-fingerprints.json`,
      vendor: vendorAndRenderer[0],
      renderer: vendorAndRenderer[1],
      webGl:
        captured?.parameters && Array.isArray(captured.extensions)
          ? {
              parameters: captured.parameters,
              extensions: captured.extensions,
              shaderPrecisionFormats: captured.shaderPrecisionFormats ?? {},
            }
          : { parameters, extensions, shaderPrecisionFormats },
    },
    null,
    2,
  ),
);
