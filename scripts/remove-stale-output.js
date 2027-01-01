// Run by `pnpm run tsc` before compiling: TypeScript compiles in place (#59), so deleting or renaming x.ts leaves
// its x.js, x.d.ts and x.js.map behind, and Vitest would still run a stale x.test.js. This deletes such leftovers.
//
// Only ignored outputs whose bytes still match their recorded compiler emit may be removed.
// Preserve ambiguous files, including edited declarations and JavaScript retaining a map footer.
const { createHash } = require('node:crypto');
const { execFileSync, spawn, spawnSync } = require('child_process');
const Fs = require('fs');
const Path = require('path');

const skippedFolders = ['node_modules', 'build', 'build-dist', 'dist'];
const injectedScripts = 'plugins/default-browser-emulator/injected-scripts';

function removeStaleOutput(root, distribution = false) {
  // Archives have no tracked/ignored distinction. Never guess which outputs are safe to delete.
  if (!Fs.existsSync(Path.join(root, '.git'))) return;
  const outputs = readOutputs(root);
  const ambiguous = [];
  const git = args =>
    execFileSync('git', ['ls-files', '-z', ...args], {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: 256 * 1024 * 1024,
    })
      .split('\0')
      .filter(Boolean);

  // --directory keeps git out of node_modules, but it also folds a folder holding only ignored files (one whose
  // sources were all deleted or moved) into one "dir/" entry, and leaves out a folder that also holds an untracked
  // file. List the ignored files inside those folders too (#368).
  const ignored = git([
    '--others',
    '--ignored',
    '--exclude-standard',
    '--directory',
    '--no-empty-directory',
  ]);
  const untracked = git(['--others', '--exclude-standard', '--directory', '--no-empty-directory']);
  const folders = [...ignored, ...untracked].filter(
    x =>
      x.endsWith('/') &&
      !x.split('/').some(part => part.startsWith('.') || skippedFolders.includes(part)),
  );
  const ignoredFiles = new Set(ignored.filter(x => !x.endsWith('/')));
  if (folders.length) {
    const inFolders = git([
      '--others',
      '--ignored',
      '--exclude-standard',
      '--',
      ...folders,
      ...skippedFolders.map(x => `:(exclude,glob)**/${x}/**`),
      ':(exclude,glob)**/.*/**',
    ]);
    for (const file of inFolders) ignoredFiles.add(file);
  }

  function compiledFrom(mapFile, tsName) {
    try {
      const { sources } = JSON.parse(Fs.readFileSync(Path.join(root, mapFile), 'utf8'));
      return Array.isArray(sources) && sources.some(x => Path.basename(x) === tsName);
    } catch {
      return false;
    }
  }

  // A stale map does not make x.js the compiler's: whoever turned x.ts into JavaScript may have written or edited
  // x.js and not yet "git add -f" it (#370). tsc ends x.js with its map's comment and writes both together.
  function stillCompiled(jsFile, mapFile) {
    try {
      const js = Fs.readFileSync(Path.join(root, jsFile), 'utf8');
      if (!js.trimEnd().endsWith(`//# sourceMappingURL=${Path.basename(mapFile)}`)) return false;
      const written = file => Fs.statSync(Path.join(root, file)).mtimeMs;
      return written(jsFile) - written(mapFile) < 2e3;
    } catch {
      return false;
    }
  }

  let removed = 0;
  for (const mapFile of ignoredFiles) {
    if (!mapFile.endsWith('.js.map')) continue;
    const base = mapFile.slice(0, -'.js.map'.length);
    if (Fs.existsSync(Path.join(root, `${base}.ts`))) continue;
    if (!compiledFrom(mapFile, `${Path.basename(base)}.ts`)) continue;
    const before = ambiguous.length;
    for (const file of [`${base}.js`, `${base}.d.ts`, mapFile]) {
      if (distribution && file === mapFile && ambiguous.length !== before) continue;
      if (!ignoredFiles.has(file)) continue;
      if (
        !outputs[file] ||
        outputs[file] !== digest(root, file) ||
        (file === `${base}.js` && !stillCompiled(file, mapFile))
      ) {
        ambiguous.push(file);
        console.warn(
          `${file} looks written by hand since ${base}.ts went: "git add -f" it, or delete it`,
        );
        continue;
      }
      Fs.rmSync(Path.join(root, file), { force: true });
      removed += 1;
    }
  }

  // These scripts have no source maps (#369). A leftover declaration does not prove
  // that the JS is still ours. Only delete unchanged files from a recorded emit.
  for (const declarations of ignoredFiles) {
    if (Path.posix.dirname(declarations) !== injectedScripts || !declarations.endsWith('.d.ts'))
      continue;
    const base = declarations.slice(0, -'.d.ts'.length);
    if (Fs.existsSync(Path.join(root, `${base}.ts`)) || !ignoredFiles.has(`${base}.js`)) continue;
    const files = [`${base}.js`, declarations];
    if (!files.every(file => outputs[file] && outputs[file] === digest(root, file))) {
      ambiguous.push(...files);
      console.warn(`Keeping ${base}.js and its declaration because their origin is uncertain`);
      continue;
    }
    for (const file of files) {
      Fs.rmSync(Path.join(root, file), { force: true });
      removed += 1;
    }
  }
  if (distribution && ambiguous.length)
    throw new Error('Check ambiguous outputs before distribution: ' + ambiguous.join(', '));
  if (removed) console.log(`Removed ${removed} compiled files whose .ts is gone`);
}

const manifest = 'node_modules/.cache/hero/injected-outputs.json';

function readOutputs(root) {
  try {
    return JSON.parse(Fs.readFileSync(Path.join(root, manifest), 'utf8')) ?? {};
  } catch {
    return {};
  }
}

function digest(root, file) {
  const path = Path.join(root, file);
  if (!Fs.lstatSync(path).isFile()) return null;
  return createHash('sha256').update(Fs.readFileSync(path)).digest('hex');
}

function recordOutputs(root, emitted) {
  const outputs = readOutputs(root);
  let changed = false;
  for (const path of emitted) {
    const file = Path.relative(root, path).split(Path.sep).join('/');
    if (file.startsWith('../') || Path.isAbsolute(file) || !/\.(js|js\.map|d\.ts)$/.test(file))
      continue;
    outputs[file] = digest(root, file);
    changed = true;
  }
  if (!changed) return;
  const destination = Path.join(root, manifest);
  Fs.mkdirSync(Path.dirname(destination), { recursive: true });
  Fs.writeFileSync(destination, JSON.stringify(outputs));
}

// Incremental builds can leave edited JS in place. Record only files tsc actually wrote.
function compile(root) {
  const args = ['-b', '-i', 'tsconfig.json', '--listEmittedFiles', ...process.argv.slice(3)];
  const compiler = Path.join(Path.dirname(require.resolve('typescript/package.json')), 'bin/tsc');
  const result = spawnSync(process.execPath, [compiler, ...args], {
    cwd: root,
    encoding: 'utf8',
    stdio: ['inherit', 'pipe', 'inherit'],
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  const emitted = [];
  for (const line of result.stdout.split(/\r?\n/)) {
    if (line.startsWith('TSFILE: ')) emitted.push(line.slice(8));
    else if (line) console.log(line);
  }
  if (result.status === 0) recordOutputs(root, emitted);
  process.exitCode = result.status ?? 1;
}

// Consume each build separately. Failed builds must not lend their outputs to the next success.
function watchReporter(root) {
  const emitted = [];
  return line => {
    if (line.startsWith('TSFILE: ')) {
      emitted.push(line.slice(8));
      return;
    }
    const summary = /Found (\d+) errors?\. Watching for file changes\.$/.exec(line);
    if (summary) {
      if (summary[1] === '0') {
        recordOutputs(root, emitted);
        removeStaleOutput(root);
      }
      emitted.length = 0;
    }
    console.log(line);
  };
}

function watch(root) {
  const compiler = Path.join(Path.dirname(require.resolve('typescript/package.json')), 'bin/tsc');
  const child = spawn(
    process.execPath,
    [
      compiler,
      '-b',
      '-w',
      'tsconfig.json',
      ...process.argv.slice(3),
      '--listEmittedFiles',
      '--locale',
      'en',
      '--pretty',
      'false',
      '--preserveWatchOutput',
    ],
    { cwd: root, stdio: ['inherit', 'pipe', 'inherit'] },
  );
  const lines = require('node:readline').createInterface({
    input: child.stdout,
    crlfDelay: Infinity,
  });
  lines.on('line', watchReporter(root));
  for (const signal of ['SIGINT', 'SIGTERM']) {
    const stop = () => child.kill(signal);
    process.once(signal, stop);
    child.once('close', () => process.off(signal, stop));
  }
  const cleanup = () => child.kill();
  process.once('exit', cleanup);
  child.once('close', code => {
    process.off('exit', cleanup);
    process.exitCode = code ?? 1;
  });
}

module.exports = { removeStaleOutput, recordOutputs, watchReporter };

if (require.main === module) {
  const root = Path.resolve(__dirname, '..');
  removeStaleOutput(root, process.argv[2] === '--dist');
  if (process.argv[2] === '--compile') compile(root);
  if (process.argv[2] === '--watch') watch(root);
}
