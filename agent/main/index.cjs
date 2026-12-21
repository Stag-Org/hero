const cjsImport = require('./index.js');

// create a true default export (this package has none: then the named exports are the module)
module.exports = cjsImport.default ?? {};

for (const key in cjsImport) {
  if (!cjsImport.hasOwnProperty(key) || key in module.exports) continue;
  module.exports[key] = cjsImport[key];
}
