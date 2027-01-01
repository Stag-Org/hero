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
exports.default = importChromiumData;
require("@stag-org/commons/lib/SourceMapSupport");
const Fs = __importStar(require("fs"));
const requiredInputs_1 = require("./requiredInputs");
const unblocked_agent_1 = require("@stag-org/unblocked-agent");
const paths_1 = require("../lib/paths");
async function importChromiumData() {
    const agent = new unblocked_agent_1.Agent({ options: { disableMitm: true } });
    try {
        const page = await agent.newPage();
        await page.goto('https://chromium.googlesource.com/chromium/src/+refs');
        await page.waitForLoad('DomContentLoaded');
        const versions = await page.mainFrame.evaluate(`(() => {
    for (const elem of document.querySelectorAll('.RefList')) {
      if (elem.querySelector('.RefList-title').textContent === 'Tags') {
        const versionsDivs = elem.querySelectorAll('ul.RefList-items li a');
       
        return Array.from(versionsDivs).map(x => x.textContent)
      }
    }
  })()`);
        const filePath = (0, paths_1.getDataFilePath)('chromiumBuildVersions.json');
        await Fs.promises.writeFile(filePath, `${JSON.stringify((0, requiredInputs_1.chromiumVersions)(versions), null, 2)}\n`);
    }
    finally {
        await agent.close();
    }
}
// We might also use this to check stable releases: https://chromereleases.googleblog.com/
//# sourceMappingURL=importChromiumData.js.map