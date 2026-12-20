"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.probesDataDir = void 0;
const Os = require("os");
const Path = require("path");
/**
 * DoubleAgent's config reads its settings when it is first imported, so import this module before any
 * @double-agent module. Values already set in the environment win.
 *
 * - DA_PROBES_DATA_DIR: where this run writes the probes it generates from real-browser profiles, so the
 *   probe-data submodule stays untouched.
 * - DA_PROFILES_DATA_DIR: a clone of Stag-Org/browser-profile-data (DoubleAgent's default is a folder named
 *   browser-profile-data next to this repository).
 */
process.env.DA_PROBES_DATA_DIR ??= Path.join(Os.tmpdir(), `hero-stealth-score-probes-${process.pid}`);
process.env.COLLECT_PORT ??= '3000';
process.env.DA_COLLECT_CONTROLLER_HOST ??= `http://localhost:${process.env.COLLECT_PORT}`;
exports.probesDataDir = process.env.DA_PROBES_DATA_DIR;
//# sourceMappingURL=doubleAgentEnv.js.map