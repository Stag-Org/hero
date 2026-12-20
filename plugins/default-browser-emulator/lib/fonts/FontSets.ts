import { execFileSync } from 'child_process';
import * as Fs from 'fs';
import * as Path from 'path';
import { createHash } from 'crypto';
import Log from '@stag-org/commons/lib/Logger';
import { getDataDirectory } from '@stag-org/commons/lib/dirUtils';
import {
  ILookalikeFonts,
  lookalikeFontPackages,
  macLookalikes,
  windowsLookalikes,
} from './lookalikeFonts';

const { log } = Log(module);

interface IHostFontFace {
  file: string;
  index: number;
  families: string[];
  style: string;
}

interface IFontSetFace {
  claimedFamily: string;
  face: IHostFontFace;
}

// the generic CSS families on each system (Chrome's defaults there)
const genericFamilies: { [os: string]: { [generic: string]: string } } = {
  mac: {
    'sans-serif': 'Helvetica',
    serif: 'Times',
    monospace: 'Courier',
    cursive: 'Apple Chancery',
    fantasy: 'Papyrus',
  },
  windows: {
    'sans-serif': 'Arial',
    serif: 'Times New Roman',
    monospace: 'Consolas',
    cursive: 'Comic Sans MS',
    fantasy: 'Impact',
  },
};

// fonts each system has that the profiled lists can't show (no font list tests for them)
const extraFamilies: { [os: string]: string[] } = {
  mac: ['Apple Color Emoji'],
  windows: ['Segoe UI Emoji'],
};

const openTypeExtension = /\.(ttf|otf|ttc|otc)$/i;
const regularStyles = new Set(['regular', 'book', 'normal', 'roman', 'medium']);
const keptStyles = new Set([
  ...regularStyles,
  'bold',
  'italic',
  'oblique',
  'bold italic',
  'bold oblique',
]);

/**
 * Gives a Chrome on a Linux host the fonts of the system it claims (#265). Each font set is a folder of links to free
 * look-alike fonts installed on the host, and a fontconfig file that renames each one to the claimed font's name and
 * hides every other font. Chrome launched with FONTCONFIG_FILE set to it finds only those fonts.
 */
export default class FontSets {
  public static baseDir = Path.join(getDataDirectory(), 'stag-hero', 'font-sets');

  private static hostFaces?: IHostFontFace[] | null;
  private static readonly fontconfigFileByKey = new Map<string, string | null>();

  /**
   * The fontconfig file for a system's fonts, or null when the host can't provide them (not Linux, fontconfig's
   * tools missing, or the look-alike fonts not installed). Then Chrome keeps the host's fonts.
   */
  public static getFontconfigFile(osName: string, claimedFamilies: string[]): string | null {
    if (process.platform !== 'linux') return null;
    const os = osName.toLowerCase().startsWith('mac')
      ? 'mac'
      : osName.toLowerCase().startsWith('windows')
        ? 'windows'
        : null;
    if (!os) return null;

    const families = [...new Set([...claimedFamilies, ...extraFamilies[os]])].sort();
    const key = `${os}\n${families.join('\n')}`;
    if (this.fontconfigFileByKey.has(key)) return this.fontconfigFileByKey.get(key)!;

    let fontconfigFile: string | null = null;
    try {
      fontconfigFile = this.createFontSet(os, families);
    } catch (error) {
      log.warn('FontSets.couldNotCreate', { sessionId: null, os, error });
    }
    this.fontconfigFileByKey.set(key, fontconfigFile);
    return fontconfigFile;
  }

  public static lookalikesFor(os: 'mac' | 'windows'): ILookalikeFonts {
    return os === 'mac' ? macLookalikes : windowsLookalikes;
  }

  private static createFontSet(os: 'mac' | 'windows', claimedFamilies: string[]): string | null {
    const hostFaces = this.readHostFaces();
    if (!hostFaces) return null;

    const lookalikes = this.lookalikesFor(os);
    const lookalikeByLowerName = new Map(
      Object.entries(lookalikes).map(([name, source]) => [name.toLowerCase(), source]),
    );

    const faces: IFontSetFace[] = [];
    const missing: string[] = [];
    for (const claimedFamily of claimedFamilies) {
      const source = lookalikeByLowerName.get(claimedFamily.toLowerCase());
      const sourceFaces = source ? this.facesOf(source, hostFaces) : [];
      if (!sourceFaces.length) {
        missing.push(claimedFamily);
        continue;
      }
      for (const face of sourceFaces) faces.push({ claimedFamily, face });
    }

    if (!faces.length) {
      log.warn('FontSets.noLookalikeFontsInstalled', {
        sessionId: null,
        os,
        install: `apt-get install ${lookalikeFontPackages.join(' ')}`,
      });
      return null;
    }
    if (missing.length) {
      log.warn('FontSets.missingLookalikeFonts', {
        sessionId: null,
        os,
        missing,
        install: `apt-get install ${lookalikeFontPackages.join(' ')}`,
      });
    }

    const hash = createHash('sha1')
      .update(JSON.stringify(faces.map(x => [x.claimedFamily, x.face.file, x.face.index])))
      .digest('hex')
      .slice(0, 12);
    const dir = Path.join(this.baseDir, `${os}-${hash}`);
    const fontconfigFile = Path.join(dir, 'fonts.conf');
    if (Fs.existsSync(fontconfigFile)) return fontconfigFile;

    const fontsDir = Path.join(dir, 'fonts');
    const tmpDir = `${dir}.tmp-${process.pid}`;
    Fs.rmSync(tmpDir, { recursive: true, force: true });
    Fs.mkdirSync(Path.join(tmpDir, 'fonts'), { recursive: true });

    // one link per claimed name and file, so each face can be renamed on its own
    const linkByKey = new Map<string, string>();
    const scanRules: string[] = [];
    for (const { claimedFamily, face } of faces) {
      const key = `${claimedFamily}\n${face.file}`;
      let link = linkByKey.get(key);
      if (!link) {
        link = Path.join(
          fontsDir,
          `${String(linkByKey.size).padStart(3, '0')}${Path.extname(face.file)}`,
        );
        linkByKey.set(key, link);
        Fs.symlinkSync(face.file, Path.join(tmpDir, 'fonts', Path.basename(link)));
      }
      scanRules.push(this.scanRule(link, face, claimedFamily));
    }

    const claimed = new Set(claimedFamilies.map(x => x.toLowerCase()));
    // after renaming, any face still under its own name (eg the other faces of a .ttc file) is hidden
    const hiddenFamilies = new Set<string>();
    for (const { face } of faces) {
      for (const family of face.families) {
        if (!claimed.has(family.toLowerCase())) hiddenFamilies.add(family);
      }
    }

    const aliases = Object.entries(genericFamilies[os])
      .filter(([, family]) => claimed.has(family.toLowerCase()))
      .map(
        ([generic, family]) =>
          `  <alias binding="same"><family>${xml(generic)}</family><prefer><family>${xml(family)}</family></prefer></alias>`,
      );

    const config = [
      '<?xml version="1.0"?>',
      '<!DOCTYPE fontconfig SYSTEM "urn:fontconfig:fonts.dtd">',
      `<!-- Hero font set for ${os} (#265): free fonts under the claimed system's font names -->`,
      '<fontconfig>',
      `  <dir>${xml(fontsDir)}</dir>`,
      `  <cachedir>${xml(Path.join(dir, 'cache'))}</cachedir>`,
      ...scanRules,
      '  <selectfont>',
      '    <rejectfont>',
      ...[...hiddenFamilies]
        .sort()
        .map(
          family =>
            `      <pattern><patelt name="family"><string>${xml(family)}</string></patelt></pattern>`,
        ),
      '    </rejectfont>',
      '  </selectfont>',
      ...aliases,
      '</fontconfig>',
      '',
    ].join('\n');
    Fs.writeFileSync(Path.join(tmpDir, 'fonts.conf'), config);

    try {
      Fs.renameSync(tmpDir, dir);
    } catch (error) {
      // another process made the same set first
      Fs.rmSync(tmpDir, { recursive: true, force: true });
      if (!Fs.existsSync(fontconfigFile)) throw error;
    }
    return fontconfigFile;
  }

  private static scanRule(link: string, face: IHostFontFace, claimedFamily: string): string {
    const style = face.style || 'Regular';
    const isRegular = regularStyles.has(style.toLowerCase());
    const fullname = isRegular ? claimedFamily : `${claimedFamily} ${style}`;
    const postscriptName = `${claimedFamily.replace(/[^A-Za-z0-9]/g, '')}-${style.replace(/[^A-Za-z0-9]/g, '') || 'Regular'}`;
    return [
      '  <match target="scan">',
      `    <test name="file"><string>${xml(link)}</string></test>`,
      `    <test name="index"><int>${face.index}</int></test>`,
      `    <edit name="family" mode="assign_replace" binding="strong"><string>${xml(claimedFamily)}</string></edit>`,
      '    <edit name="familylang" mode="assign_replace" binding="strong"><string>en</string></edit>',
      `    <edit name="fullname" mode="assign_replace" binding="strong"><string>${xml(fullname)}</string></edit>`,
      '    <edit name="fullnamelang" mode="assign_replace" binding="strong"><string>en</string></edit>',
      `    <edit name="postscriptname" mode="assign_replace" binding="strong"><string>${xml(postscriptName)}</string></edit>`,
      '  </match>',
    ].join('\n');
  }

  private static facesOf(sourceFamily: string, hostFaces: IHostFontFace[]): IHostFontFace[] {
    // Chrome doesn't load Type 1 fonts (.pfb, .t1), which some packages install beside the OpenType ones
    let faces = hostFaces.filter(
      x => x.families.includes(sourceFamily) && openTypeExtension.test(x.file),
    );
    // "Open Sans" also lists the faces of "Open Sans Light": keep the ones named most specifically
    const specific = faces.filter(x => x.families[x.families.length - 1] === sourceFamily);
    if (specific.length) faces = specific;
    const styled = faces.filter(x => keptStyles.has(x.style.toLowerCase()));
    if (styled.length) faces = styled;
    else faces = faces.slice(0, 1);
    // a variable font lists each named instance: its default face (index < 0x10000) is enough
    const statics = faces.filter(x => x.index < 0x10000);
    if (statics.length) faces = statics;
    // one face per style (a font can be installed twice, eg in a package's own folder and a shared one)
    const seen = new Set<string>();
    return faces.filter(x => {
      const key = x.style.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  private static readHostFaces(): IHostFontFace[] | null {
    if (this.hostFaces !== undefined) return this.hostFaces;
    const env = { ...process.env };
    delete env.FONTCONFIG_FILE;
    delete env.FONTCONFIG_PATH;
    try {
      const output = execFileSync(
        'fc-list',
        ['--format', '%{file}\\t%{index}\\t%{family}\\t%{style[0]}\\n'],
        { env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
      );
      this.hostFaces = output
        .split('\n')
        .filter(Boolean)
        .map(line => {
          const [file, index, families, style] = line.split('\t');
          return {
            file,
            index: Number(index),
            families: splitFamilies(families ?? ''),
            style: style ?? '',
          };
        })
        .filter(x => x.file && Number.isFinite(x.index));
    } catch (error) {
      log.warn('FontSets.fcListFailed', {
        sessionId: null,
        error,
        install: `apt-get install ${lookalikeFontPackages.join(' ')}`,
      });
      this.hostFaces = null;
    }
    return this.hostFaces;
  }
}

// fc-list joins a face's family names with "," and escapes "\", "," and "-" inside a name
function splitFamilies(value: string): string[] {
  const names: string[] = [];
  let current = '';
  for (let i = 0; i < value.length; i += 1) {
    const char = value[i];
    if (char === '\\' && i + 1 < value.length) {
      current += value[i + 1];
      i += 1;
    } else if (char === ',') {
      names.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  if (current) names.push(current);
  return names;
}

function xml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
