import '@stag-org/commons/lib/SourceMapSupport';
import { Agent } from '@stag-org/unblocked-agent';
import { readFileAsJson } from '@stag-org/commons/lib/fileUtils';
import * as Fs from 'fs';
import { getDataFilePath } from '../lib/paths';
import tableCells from './tableCells';

export default async function importMacOsVersions(): Promise<void> {
  const agent = new Agent({ options: { disableMitm: true } });
  try {
    const page = await agent.newPage();
    await page.goto('https://en.wikipedia.org/wiki/Darwin_%28operating_system%29#Release_history');
    await page.waitForLoad('DomContentLoaded');
    const versions = await page.mainFrame.evaluate<
      { darwinVersion: string; macOsVersion: string }[]
    >(`(() => {
    ${tableCells}
    const results = [];
    let headerKeys = [];
    let spans = [];
    for (const row of document.querySelectorAll('table.wikitable tr')) {
      if (!row.querySelector('td')) {
        headerKeys = [...row.querySelectorAll('th')].map(x => x.lastChild.textContent.trim());
        spans = [];
        continue;
      }
      const cells = tableCells(row, 'td,th', spans);
      
      const result = {};
      for (let i=0;i<headerKeys.length;i+=1) {
        const header = headerKeys[i];
        const value = cells[i]?.textContent.trim() ?? '';
        if (header === 'Version') {
          result.darwinVersion = value;
        } 
        if (header.includes('Notes')) {
          const match =  value.match(/(?:Mac OS X|macOS|OS X) v?\\.?([\\d.]+)/);
          if (match) result.macOsVersion = match[1].trim()
        }
      }
      if (result.macOsVersion){
        results.push(result);
      }
    }
    return results;
  })()`);
    const filePath = getDataFilePath('os-mappings/darwinToMacOsVersionMap.json');
    const existing = (await readFileAsJson<{ [osId: string]: string }>(filePath)) ?? {};
    for (const { darwinVersion, macOsVersion } of versions) {
      existing[darwinVersion] = macOsVersion;
    }
    const sorted = Object.fromEntries(
      Object.entries(existing).sort(([a], [b]) => {
        const aParts = a.split('.');
        const bParts = b.split('.');
        for (let i = 0; i < Math.max(aParts.length, bParts.length); i += 1) {
          const aValue = Number(aParts[i] ?? 0);
          const bValue = Number(bParts[i] ?? 0);
          if (aValue !== bValue) return aValue - bValue;
        }
        return 0;
      }),
    );
    await Fs.promises.writeFile(filePath, `${JSON.stringify(sorted, null, 2)}\n`);
  } finally {
    await agent.close();
  }
}
