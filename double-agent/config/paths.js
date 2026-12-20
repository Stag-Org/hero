"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.rootDir = exports.probesDataDir = void 0;
const Path = require("path");
const Paths = require("./paths.json");
// DA_PROBES_DATA_DIR points a run at probes it generated itself, leaving the probe-data submodule untouched
exports.probesDataDir = process.env.DA_PROBES_DATA_DIR
    ? Path.resolve(process.env.DA_PROBES_DATA_DIR)
    : Path.resolve(__dirname, Paths['probe-data']);
exports.rootDir = Path.resolve(__dirname, Paths.root);
//# sourceMappingURL=paths.js.map