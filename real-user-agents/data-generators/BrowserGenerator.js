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
const Fs = __importStar(require("fs"));
const DeviceCategory_1 = __importDefault(require("../interfaces/DeviceCategory"));
const Browsers_1 = __importDefault(require("../lib/Browsers"));
const BrowserUtils_1 = require("../lib/BrowserUtils");
const extractReleaseDateAndDescription_1 = __importDefault(require("../lib/extractReleaseDateAndDescription"));
const extractUserAgentMeta_1 = __importDefault(require("../lib/extractUserAgentMeta"));
class BrowserGenerator {
    static async run(data) {
        const byId = {};
        for (const { string: userAgentString } of data.userAgents) {
            const { name, version } = (0, extractUserAgentMeta_1.default)(userAgentString);
            const browserId = (0, BrowserUtils_1.createBrowserId)({ name, version });
            const marketshare = data.marketshare.byBrowserId[browserId] ?? 0;
            let releaseDate = 'unknown';
            let description = '';
            try {
                [releaseDate, description] = (0, extractReleaseDateAndDescription_1.default)(browserId, name, data.browserDescriptions, data.browserReleaseDates);
            }
            catch (err) {
                console.warn('%s. Update descriptions at "%s" and release dates at "%s"', err.message, `data/manual/browserDescriptions.json`, `data/manual/browserReleaseDates.json`);
            }
            byId[browserId] = {
                id: browserId,
                name,
                marketshare,
                version,
                deviceCategory: DeviceCategory_1.default.desktop,
                releaseDate,
                description,
            };
        }
        const browserEnginesData = JSON.stringify(byId, null, 2);
        await Fs.promises.writeFile(Browsers_1.default.filePath, `${browserEnginesData}\n`);
    }
}
exports.default = BrowserGenerator;
//# sourceMappingURL=BrowserGenerator.js.map