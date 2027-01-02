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
exports.default = importOsVersions;
require("@stag-org/commons/lib/SourceMapSupport");
const Fs = __importStar(require("fs"));
const unblocked_agent_1 = require("@stag-org/unblocked-agent");
const fileUtils_1 = require("@stag-org/commons/lib/fileUtils");
const moment_1 = __importDefault(require("moment"));
const paths_1 = require("../lib/paths");
async function importOsVersions() {
    const agent = new unblocked_agent_1.Agent({ options: { disableMitm: true } });
    try {
        const filePath = (0, paths_1.getDataFilePath)('manual/osReleaseDates.json');
        const existing = (await (0, fileUtils_1.readFileAsJson)(filePath)) ?? {};
        const page = await agent.newPage();
        await page.goto('https://robservatory.com/a-full-history-of-macos-os-x-release-dates-and-rates/');
        await page.waitForLoad('DomContentLoaded');
        {
            const versions = await page.mainFrame.evaluate(`(() => {
        let year;
        let yearRows = 0;
        let date;
        let dateRows = 0;
        const results = [];
        for (const elem of document.querySelectorAll('tr')) {
          const tds = elem.querySelectorAll('td');
          if (!tds.length) continue;
          let startCounter = 0;
          if (yearRows <= 0) {
            year = tds[0].textContent;
            yearRows = tds[0].rowSpan;
            startCounter++;
          }
          if (dateRows <= 0) {
            date = tds[startCounter].textContent;
            dateRows = tds[startCounter].rowSpan;
            startCounter+=2;
          }
          const version = tds[startCounter].textContent;
          results.push({ date, year, version });
          yearRows -= 1;
          dateRows -= 1;
        }
        return results;
      })()`);
            for (const version of versions) {
                let key = `mac-os-${version.version.replace(/\./g, '-')}`;
                if (key?.endsWith('-0'))
                    key = key.substring(0, key.length - 2);
                if (!key)
                    continue;
                if (!version.version.match(/^[\d.]+$/))
                    continue;
                existing[key] ??= (0, moment_1.default)(`${version.date} ${version.year}`, 'MMM DD YYYY').format('YYYY-MM-DD');
            }
        }
        {
            await page.goto('https://en.wikipedia.org/wiki/List_of_Microsoft_Windows_versions');
            await page.waitForLoad('DomContentLoaded');
            const versions = await page.evaluate(`(() => {
    const table = document.querySelector('table.wikitable');
    let colSpanTimes = 0;
    let skipNestedTimes = 0;
    const rows = [...table.querySelectorAll(':scope > tbody > tr')].map(x => {
       const tds = x.querySelectorAll('td');
       if (tds.length < 3) return;
       skipNestedTimes--;
       if (skipNestedTimes > 0) return;
       if (tds[0].rowSpan > 1) skipNestedTimes = tds[0].rowSpan -1; 
        colSpanTimes -= 1;
        const offset = colSpanTimes > 1 ? 1 : 2;
       if (tds[1].rowSpan > 1) colSpanTimes = tds[1].rowSpan;
        return {
         version: tds[0].textContent.split('version').map(x=>x.trim()),
         date: tds[offset].textContent.trim()
        }
    });
    return rows.filter(Boolean);
  })()`);
            for (const version of versions) {
                if (!version.version[0].includes('Windows'))
                    continue;
                if (Number(version.date.split('-').shift()) < 2009)
                    continue;
                version.version[0] = version.version[0]
                    .toLowerCase()
                    .trim()
                    .replace(/\s/g, '-')
                    .replace(/\./g, '-');
                if (version.version[0].split('-').length === 2)
                    version.version[0] += '-0';
                const key = version.version.join('-');
                if (!key)
                    continue;
                if (key === '10-0-22H2')
                    version.date = '2022-07-28';
                if (!version.date.match(/^[\d-]+$/))
                    continue;
                existing[key] ??= version.date;
            }
        }
        const sorted = Object.fromEntries(Object.entries(existing).sort(([a], [b]) => {
            const aParts = a.replace('mac-os', 'mac').split('-');
            const bParts = b.replace('mac-os', 'mac').split('-');
            if (aParts[0] !== bParts[0])
                return aParts[0].localeCompare(bParts[0]);
            for (let i = 1; i < Math.max(aParts.length, bParts.length); i += 1) {
                const aValue = Number(aParts[i] ?? 0);
                const bValue = Number(bParts[i] ?? 0);
                if (aValue !== bValue)
                    return bValue - aValue;
            }
            return 0;
        }));
        await Fs.promises.writeFile(filePath, `${JSON.stringify(sorted, null, 2)}\n`);
    }
    finally {
        await agent.close();
    }
}
//# sourceMappingURL=importOsVersions.js.map