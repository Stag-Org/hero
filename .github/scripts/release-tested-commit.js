// node .github/scripts/release-tested-commit.js <sha>
//
// A documentation push can skip Test Matrix. In that case require a passing run on a first-parent
// ancestor and verify that the push filters exclude every change since that commit.
//
// Exits 1 with a ::error:: line when the commit isn't releasable. Needs gh (GH_TOKEN, GITHUB_REPOSITORY) and the
// commit's recent history (actions/checkout with fetch-depth).
const { execFileSync } = require('node:child_process');
const Fs = require('node:fs');
const Path = require('node:path');

const WORKFLOW = 'lint-and-test.yml';
const HISTORY = 100; // first-parent commits to look back through; Release's checkout fetches this deep

// The globs under `on: push: paths:` in a workflow, read line by line (no YAML package before install)
function readPushPaths(text) {
  const lines = text.split('\n');
  const indent = line => line.length - line.trimStart().length;
  const on = lines.findIndex(line => /^on:\s*(#.*)?$/.test(line));
  if (on === -1) throw new Error('no top-level on:');
  let push = -1;
  for (let i = on + 1; i < lines.length && (!lines[i].trim() || indent(lines[i]) > 0); i += 1) {
    if (/^\s+push:\s*(#.*)?$/.test(lines[i])) push = i;
    if (push !== -1) break;
  }
  if (push === -1) return ['**'];
  const pushIndent = indent(lines[push]);
  for (let i = push + 1; i < lines.length; i += 1) {
    if (lines[i].trim() && indent(lines[i]) <= pushIndent) break;
    if (!/^\s+paths:\s*(#.*)?$/.test(lines[i])) continue;
    const globs = [];
    for (let j = i + 1; j < lines.length; j += 1) {
      const item = /^\s+-\s+(['"]?)(.+?)\1\s*(#.*)?$/.exec(lines[j]);
      if (!item) break;
      globs.push(item[2]);
    }
    if (globs[0] !== '**') throw new Error('Expected push paths to start with **');
    return globs;
  }
  return ['**'];
}

// GitHub's path filter syntax, as far as these globs use it: ** crosses directories, * doesn't. Characters with
// other meanings there (? + [ ] !) are refused, so a new pattern can't be misread silently.
function globToRegExp(glob) {
  if (/[?+[\]!]/.test(glob)) throw new Error(`unsupported characters in path filter '${glob}'`);
  let source = '';
  for (let i = 0; i < glob.length; i += 1) {
    if (glob.startsWith('**/', i)) {
      source += '(?:.*/)?';
      i += 2;
    } else if (glob.startsWith('**', i)) {
      source += '.*';
      i += 1;
    } else if (glob[i] === '*') {
      source += '[^/]*';
    } else {
      source += glob[i].replace(/[.^$(){}|\\/]/g, '\\$&');
    }
  }
  return new RegExp(`^${source}$`);
}

// Whether `sha` is releasable, from what GitHub and git say about it
//   runForSha     the latest Test Matrix push run for the commit, or null ({ status, conclusion })
//   firstParents  the commit's first-parent line, newest first, starting with the commit itself
//   passed        commits on main whose Test Matrix push run passed
//   changedFiles  base => the files that differ between base and the commit
function decide({ sha, runForSha, firstParents, passed, changedFiles, paths }) {
  if (runForSha) {
    if (runForSha.status !== 'completed') {
      return {
        ok: false,
        message: `The Test Matrix run for ${sha} is still ${runForSha.status}: wait for it`,
      };
    }
    if (runForSha.conclusion !== 'success') {
      return {
        ok: false,
        message: `The Test Matrix run for ${sha} on main is '${runForSha.conclusion}', not success`,
      };
    }
    return { ok: true, message: `The Test Matrix passed on ${sha}` };
  }
  const base = firstParents.slice(1).find(commit => passed.has(commit));
  if (!base) {
    return {
      ok: false,
      message: `${sha} has no Test Matrix run, and none of the ${firstParents.length - 1} commits before it on main has one that passed`,
    };
  }
  // GitHub evaluates paths in order. A later positive pattern can re-include a file.
  const patterns = paths.map(glob => ({
    include: !glob.startsWith('!'),
    pattern: globToRegExp(glob.replace(/^!/, '')),
  }));
  const files = changedFiles(base);
  const tested = files.filter(file => {
    let include = true;
    for (const rule of patterns) {
      if (rule.pattern.test(file)) include = rule.include;
    }
    return include;
  });
  if (tested.length) {
    return {
      ok: false,
      message: `${sha} has no Test Matrix run, and since ${base} (the last commit whose run passed) it changed files the Test Matrix tests: ${tested.join(', ')}`,
    };
  }
  return {
    ok: true,
    message: `${sha} has no Test Matrix run of its own: since ${base}, whose run passed, it changed only files the Test Matrix ignores (${files.join(', ') || 'none'})`,
  };
}

function main() {
  const sha = process.argv[2];
  const repo = process.env.GITHUB_REPOSITORY;
  if (!sha || !repo)
    throw new Error('usage: GITHUB_REPOSITORY=owner/repo release-tested-commit.js <sha>');
  const run = (cmd, args) =>
    execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).trim();
  // only the fields used: a page of full runs is several MB
  const runs = query =>
    JSON.parse(
      run('gh', [
        'api',
        `repos/${repo}/actions/workflows/${WORKFLOW}/runs?${query}`,
        '--jq',
        '[.workflow_runs[] | {head_sha, status, conclusion}]',
      ]),
    );

  const [latest] = runs(`head_sha=${sha}&event=push&per_page=1`);
  const firstParents = run('git', [
    'rev-list',
    '--first-parent',
    `--max-count=${HISTORY}`,
    sha,
  ]).split('\n');
  const passed = new Set(
    runs('branch=main&event=push&status=success&per_page=100').map(r => r.head_sha),
  );
  const paths = readPushPaths(
    Fs.readFileSync(Path.join(__dirname, '..', 'workflows', WORKFLOW), 'utf8'),
  );
  const result = decide({
    sha,
    runForSha: latest ? { status: latest.status, conclusion: latest.conclusion } : null,
    firstParents,
    passed,
    changedFiles: base =>
      execFileSync('git', ['diff', '--name-only', '--no-renames', '-z', base, sha], {
        encoding: 'utf8',
        maxBuffer: 64 * 1024 * 1024,
      })
        .split('\0')
        .filter(Boolean),
    paths,
  });
  console.log(result.ok ? result.message : `::error::${result.message}`);
  process.exitCode = result.ok ? 0 : 1;
}

if (require.main === module) main();

module.exports = { readPushPaths, globToRegExp, decide };
