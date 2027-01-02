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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = updateStatcounterData;
exports.readMonthlyShares = readMonthlyShares;
require("@stag-org/commons/lib/SourceMapSupport");
const Fs = __importStar(require("fs"));
const promises_1 = require("node:stream/promises");
const axios_1 = __importDefault(require("axios"));
const csvParser = require("csv-parser");
const moment_1 = __importDefault(require("moment"));
const fileUtils_1 = require("@stag-org/commons/lib/fileUtils");
const paths_1 = require("../lib/paths");
async function updateStatcounterData() {
    const query = {
        device_hidden: ['desktop'].join('+'),
        region_hidden: 'US',
        granularity: 'monthly',
        'multi-device': true,
        csv: 1,
        fromMonthYear: (0, moment_1.default)().subtract(1, 'month').format('YYYY-MM'),
        toMonthYear: (0, moment_1.default)().format('YYYY-MM'),
    };
    const stats = ['os_combined', 'macos_version', 'windows_version', 'browser_version'];
    for (const stat of stats) {
        const filePath = (0, paths_1.getDataFilePath)(`external-raw/statcounter/${stat}.json`);
        const data = await (0, fileUtils_1.readFileAsJson)(filePath);
        if (data && (0, moment_1.default)().isSame((0, moment_1.default)(data.lastModified), 'month')) {
            console.log(`Data still current for ${stat}`);
            continue;
        }
        const response = await axios_1.default.get('https://gs.statcounter.com/chart.php', {
            params: {
                ...query,
                statType_hidden: stat,
            },
            responseType: 'stream',
        });
        const results = await readMonthlyShares(response.data, query.fromMonthYear, query.toMonthYear);
        const updated = {
            fromMonthYear: query.fromMonthYear,
            toMonthYear: query.toMonthYear,
            lastModified: new Date().toISOString(),
            results,
        };
        await Fs.promises.writeFile(filePath, `${JSON.stringify(updated, null, 2)}\n`);
        console.log(`SAVED TO ${filePath}`);
    }
}
// Refuse incomplete downloads before recording the current month as up to date.
async function readMonthlyShares(input, from, to) {
    const rows = new Map();
    await (0, promises_1.pipeline)(input, csvParser({ strict: true }), async (source) => {
        for await (const row of source) {
            if (row.Date !== from && row.Date !== to)
                continue;
            if (rows.has(row.Date))
                throw new Error('Duplicate month ' + row.Date);
            rows.set(row.Date, row);
        }
    });
    const first = rows.get(from);
    const second = rows.get(to);
    if (!first || !second)
        throw new Error('Missing monthly observations');
    const keys = Object.keys(first).filter(key => key !== 'Date');
    if (!keys.length)
        throw new Error('No market share columns');
    const results = Object.create(null);
    for (const key of keys) {
        const pair = [first[key], second[key]];
        if (pair.some(value => !value?.trim() ||
            !Number.isFinite(Number(value)) ||
            Number(value) < 0 ||
            Number(value) > 100)) {
            throw new Error('Invalid market share for ' + key);
        }
        results[key] = pair;
    }
    return results;
}
//# sourceMappingURL=updateStatcounterData.js.map