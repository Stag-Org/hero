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
exports.default = update;
require("@stag-org/commons/lib/SourceMapSupport");
const Fs = __importStar(require("fs"));
const requiredInputs_1 = require("./requiredInputs");
const fileUtils_1 = require("@stag-org/commons/lib/fileUtils");
const OsGenerator_1 = __importDefault(require("../data-generators/OsGenerator"));
const BrowserGenerator_1 = __importDefault(require("../data-generators/BrowserGenerator"));
const UserAgentGenerator_1 = __importDefault(require("../data-generators/UserAgentGenerator"));
const paths_1 = require("../lib/paths");
const BrowserMarketshareGenerator_1 = __importDefault(require("../data-generators/BrowserMarketshareGenerator"));
const OsMarketshareGenerator_1 = __importDefault(require("../data-generators/OsMarketshareGenerator"));
const data_1 = __importDefault(require("../data"));
const importChromiumData_1 = __importDefault(require("./importChromiumData"));
const importDarwinToMacOsVersionMap_1 = __importDefault(require("./importDarwinToMacOsVersionMap"));
const updateStableChromeVersions_1 = __importDefault(require("./updateStableChromeVersions"));
const updateStatcounterData_1 = __importDefault(require("./updateStatcounterData"));
const importOsVersions_1 = __importDefault(require("./importOsVersions"));
async function update() {
    await (0, requiredInputs_1.requireAll)([
        (0, updateStatcounterData_1.default)(),
        (0, importChromiumData_1.default)(),
        (0, updateStableChromeVersions_1.default)(),
        (0, importDarwinToMacOsVersionMap_1.default)(),
        (0, importOsVersions_1.default)(),
    ]);
    const data = await (0, data_1.default)();
    await OsGenerator_1.default.run(data);
    await BrowserGenerator_1.default.run(data);
    await UserAgentGenerator_1.default.run(data);
    const [browserVersions, osVersions, macVersions, winVersions] = await Promise.all([
        readStatcounterData('external-raw/statcounter/browser_version.json'),
        readStatcounterData('external-raw/statcounter/os_combined.json'),
        readStatcounterData('external-raw/statcounter/macos_version.json'),
        readStatcounterData('external-raw/statcounter/windows_version.json'),
    ]);
    const browserMarketshareGenerator = new BrowserMarketshareGenerator_1.default(browserVersions);
    const osMarketshareGenerator = new OsMarketshareGenerator_1.default({
        macVersions,
        osVersions,
        winVersions,
    });
    await saveMarketshare({
        byOsId: osMarketshareGenerator.toJSON(),
        byBrowserId: browserMarketshareGenerator.toJSON(),
    });
}
async function readStatcounterData(path) {
    const data = await (0, fileUtils_1.readFileAsJson)((0, paths_1.getDataFilePath)(path));
    if (!data)
        throw new Error(`Missing statcounter data: ${path}`);
    return data;
}
function saveMarketshare(marketshare) {
    const filePath = (0, paths_1.getDataFilePath)('marketshare.json');
    return Fs.promises.writeFile(filePath, `${JSON.stringify(marketshare, null, 2)}\n`);
}
if (process.argv[2] === 'run') {
    update().catch(error => {
        console.error(error);
        process.exitCode = 1;
    });
}
//# sourceMappingURL=update.js.map