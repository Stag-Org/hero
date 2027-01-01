#!/usr/bin/env node
// Local documentation server for docs/: plain HTML and CSS, no framework, nothing published.
//
//   pnpm docs:dev     serve http://127.0.0.1:4000 (DOCS_PORT to change), reloading pages when docs/ changes
//   pnpm docs:build   write a static copy to build-docs/ (gitignored); open build-docs/index.html directly
//   pnpm docs:check   fail on a links.yaml entry without a page, or a link to a missing page or heading
//
// The sidebar comes from docs/links.yaml: each section title names a folder and each item a page, in the
// same kebab-case form ("Basic Client" > basic-client/, "HeroReplay" > hero-replay.md). Pages that
// links.yaml doesn't list are still built, and listed under "More" (the AwaitedDOM reference under its own).
import * as Fs from 'node:fs';
import * as Http from 'node:http';
import * as Path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);

const here = Path.dirname(fileURLToPath(import.meta.url));
// Mermaid draws ```mermaid blocks; looked up only when a page has one
function readMermaid() {
  try {
    return Fs.readFileSync(
      createRequire(import.meta.url).resolve('mermaid/dist/mermaid.min.js'),
      'utf8',
    );
  } catch {
    throw new Error(
      'A page has a ```mermaid diagram, but mermaid is not installed: run pnpm install',
    );
  }
}
const root = Path.resolve(here, '..', '..');
const docsDir = Path.join(root, 'docs');
const repoUrl = 'https://github.com/Stag-Org/hero/blob/main/';
const siteTitle = 'Hero docs';

// "Basic Client" > basic-client, "HeroReplay" > hero-replay, "AwaitedDOM" > awaited-dom, "HTTP Requests" > http-requests
export function kebab(title) {
  return title
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

// links.yaml is a list of `- title:` sections, each with `items:` of plain strings; no YAML package needed.
// An item is a title ("Basic concepts" > basic-concepts.md), or "Title: file" to name the file
// ("Architecture: arch" > arch.md).
export function parseLinks(text) {
  const sections = [];
  for (const line of text.split('\n')) {
    const section = /^- title:\s*(.+?)\s*$/.exec(line);
    if (section) {
      sections.push({ title: section[1], items: [] });
      continue;
    }
    const item = /^\s+- (.+?)\s*$/.exec(line);
    if (item && sections.length) {
      const named = /^(.+?):\s*([a-z0-9-]+)$/.exec(item[1]);
      sections[sections.length - 1].items.push(
        named ? { title: named[1], file: named[2] } : { title: item[1], file: kebab(item[1]) },
      );
    }
  }
  return sections;
}

function listMarkdown(dir, prefix = '') {
  const files = [];
  for (const entry of Fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix + entry.name;
    if (entry.isDirectory()) {
      if (entry.name !== 'scripts')
        files.push(...listMarkdown(Path.join(dir, entry.name), `${rel}/`));
    } else if (entry.name.endsWith('.md') && !entry.name.endsWith('.base.md')) {
      // *.base.md are the generator's templates (docs/scripts/generateAwaitedDOM.ts), not pages
      files.push(rel);
    }
  }
  return files.sort();
}

const toHtmlPath = mdPath => mdPath.replace(/\.md$/, '.html');

function escapeHtml(text) {
  return text.replace(
    /[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
}

// Ids for a heading. The pages link to headings several ways: "#wait-for-file-chooser" (dashed),
// "#detachedElements" (a member name in its own case), "#bodytoolargetorecord" (letters only), so each
// heading answers to all of them. Matching is case-insensitive in the check and in the browser.
function headingIds(text) {
  const ids = [];
  const dashed = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .trim()
    .replace(/\s+/g, '-');
  if (dashed) ids.push(dashed);
  const plain = text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  if (plain) ids.push(plain);
  // "hero.detachedElements", "tab.waitForFileChooser(filter?)": the member name alone
  const label = text
    .replace(/\s*W3C\s*$/i, '')
    .replace(/[\x60*]/g, '')
    .replace(/\s+_\(/, '(')
    .trim();
  const member = /([A-Za-z_$][\w$]*)\s*$/.exec(label.split('(')[0]);
  if (member) ids.push(member[1].toLowerCase());
  return [...new Set(ids)];
}

export class DocsSite {
  constructor(sidebarOnly = false) {
    this.load(sidebarOnly);
  }

  load(sidebarOnly = false) {
    this.sections = parseLinks(Fs.readFileSync(Path.join(docsDir, 'links.yaml'), 'utf8'));
    this.files = listMarkdown(docsDir);
    this.problems = [];
    this.sidebar = this.sections.map(section => ({
      title: section.title,
      pages: section.items.map(item => {
        const path = `${kebab(section.title)}/${item.file}.md`;
        if (!this.files.includes(path)) {
          this.problems.push(
            `links.yaml: "${section.title} > ${item.title}" has no page (expected docs/${path})`,
          );
        }
        return { title: item.title, path };
      }),
    }));
    const listed = new Set(this.sidebar.flatMap(s => s.pages.map(p => p.path)));
    const unlisted = this.files.filter(f => !listed.has(f));
    this.reference = unlisted.filter(f => f.startsWith('awaited-dom/'));
    this.more = unlisted.filter(f => !f.startsWith('awaited-dom/'));
    this.pages = new Map();
    if (sidebarOnly) return;
    for (const file of this.files) this.pages.set(file, this.render(file));
  }

  render(file, source = Fs.readFileSync(Path.join(docsDir, file), 'utf8')) {
    const MarkdownIt = require('markdown-it');
    const md = new MarkdownIt({ html: true, linkify: true });
    const links = [];
    const headings = [];
    let title;
    const ids = new Set();
    const fileDir = Path.posix.dirname(file);

    md.core.ruler.push('hero_docs', state => {
      const tokens = state.tokens;
      for (let i = 0; i < tokens.length; i += 1) {
        const token = tokens[i];
        if (token.type === 'heading_open') {
          // "### Data Dir <div class="specs">…</div> {#data-dir}": the {#id} names the heading, and is removed
          const inline = tokens[i + 1];
          const explicit = /\s*\{#([\w-]+)\}\s*$/.exec(inline.content);
          if (explicit) {
            inline.content = inline.content.slice(0, explicit.index);
            const last = inline.children.at(-1);
            if (last?.type === 'text')
              last.content = last.content.replace(/\s*\{#[\w-]+\}\s*$/, '');
          }
          const text = inline.content
            .replace(/<[^>]+>/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
          if (token.tag === 'h1') {
            title ??= inline.children
              .filter(t => ['text', 'code_inline'].includes(t.type))
              .map(t => t.content)
              .join('')
              .replace(/\s+/g, ' ')
              .trim();
          }
          const all = [...new Set([...(explicit ? [explicit[1]] : []), ...headingIds(text)])].map(
            id => {
              let unique = id;
              for (let n = 1; ids.has(unique); n += 1) unique = `${id}-${n}`;
              ids.add(unique);
              return unique;
            },
          );
          token.attrSet('id', all[0] ?? '');
          token.meta = { aliases: all.slice(1) };
          if (token.tag === 'h2' || token.tag === 'h3')
            headings.push(text.replace(/[`*_]/g, '').trim());
        }
        for (const child of [token, ...(token.children ?? [])]) {
          if (child.type === 'html_inline' || child.type === 'html_block') {
            child.content = child.content.replace(
              /(<a\b[^>]*?\s+href\s*=\s*)(["'])(.*?)\2/gi,
              (_, prefix, quote, href) =>
                prefix + quote + this.rewriteHref(href, fileDir, file, links) + quote,
            );
          }
          if (child.type !== 'link_open') continue;
          child.attrSet('href', this.rewriteHref(child.attrGet('href'), fileDir, file, links));
        }
      }
    });
    const defaultHeading =
      md.renderer.rules.heading_open ?? ((t, i, o, e, self) => self.renderToken(t, i, o));
    md.renderer.rules.heading_open = (tokens, idx, options, env, self) => {
      const token = tokens[idx];
      const id = token.attrGet('id');
      const aliases = (token.meta?.aliases ?? [])
        .map(a => `<span class="alias" id="${escapeHtml(a)}"></span>`)
        .join('');
      return `${aliases}${defaultHeading(tokens, idx, options, env, self)}<a class="anchor" href="#${escapeHtml(id)}" aria-hidden="true">#</a>`;
    };

    // ```mermaid blocks are drawn in the browser by Mermaid (installed locally, see outputs())
    const defaultFence = md.renderer.rules.fence;
    let diagrams = false;
    md.renderer.rules.fence = (tokens, idx, options, env, self) => {
      if (tokens[idx].info.trim() !== 'mermaid')
        return defaultFence(tokens, idx, options, env, self);
      diagrams = true;
      return `<pre class="mermaid">${escapeHtml(tokens[idx].content)}</pre>\n`;
    };

    const html = md.render(source);
    title ||= Path.posix.basename(file, '.md');
    const text = new MarkdownIt({ html: true })
      .render(source.replace(/```[\s\S]*?```/g, ' ').replace(/\{#[\w-]+\}/g, ''))
      .replace(/<[^>]+>/g, ' ')
      .replace(/&[a-z#0-9]+;/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return { file, title, html, headings, ids, links, text, diagrams };
  }

  // Relative links to other pages point at their .html; links to files outside docs/ point at the
  // repository on GitHub (only the reader's browser goes there); absolute links stay as written.
  rewriteHref(href, fileDir, file, links) {
    if (!href || /^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('//')) {
      const local = href?.startsWith(`${repoUrl}docs/`)
        ? href.slice(repoUrl.length + 'docs/'.length)
        : null;
      if (!local) return href;
      return this.rewriteHref(Path.posix.relative(fileDir, local) || '.', fileDir, file, links);
    }
    const [location, ...fragments] = href.split('#');
    const hash = fragments.join('#');
    const queryStart = location.indexOf('?');
    const query = queryStart < 0 ? '' : location.slice(queryStart);
    const pathPart = queryStart < 0 ? location : location.slice(0, queryStart);
    if (!pathPart) {
      links.push({ from: file, to: file, hash });
      return href;
    }
    const target = Path.posix.normalize(Path.posix.join(fileDir, decodeURIComponent(pathPart)));
    if (target.startsWith('..')) {
      const repoPath = Path.posix.normalize(Path.posix.join('docs', target));
      return `${repoUrl}${repoPath}${query}${hash ? `#${hash}` : ''}`;
    }
    const page = [target, `${target}.md`, `${target.replace(/\/$/, '')}/README.md`].find(p =>
      this.files.includes(p),
    );
    links.push({
      from: file,
      to: page ?? target,
      hash,
      missing: !page,
    });
    if (!page) return href;
    const relative = Path.posix.relative(fileDir, toHtmlPath(page));
    return `${relative}${query}${hash ? `#${hash}` : ''}`;
  }

  check() {
    const problems = [...this.problems];
    for (const page of this.pages.values()) {
      for (const link of page.links) {
        if (link.missing) {
          problems.push(`docs/${link.from}: links to docs/${link.to}, which doesn't exist`);
          continue;
        }
        const target = this.pages.get(link.to);
        if (!link.hash || !target) continue;
        const wanted = decodeURIComponent(link.hash).toLowerCase();
        if (![...target.ids].some(id => id.toLowerCase() === wanted)) {
          problems.push(
            `docs/${link.from}: links to docs/${link.to}#${link.hash}, which has no such heading`,
          );
        }
      }
    }
    return problems;
  }

  searchIndex() {
    return [...this.pages.values()].map(p => ({
      u: toHtmlPath(p.file),
      t: p.title,
      h: p.headings,
      b: p.text,
    }));
  }

  page(file, { live }) {
    const page = this.pages.get(file);
    const depth = file.split('/').length - 1;
    const base = depth ? '../'.repeat(depth) : './';
    const current = toHtmlPath(file);
    const link = (path, title) => {
      const href = `${base}${toHtmlPath(path)}`;
      const active = toHtmlPath(path) === current ? ' class="active" aria-current="page"' : '';
      return `<li><a href="${href}"${active}>${escapeHtml(title)}</a></li>`;
    };
    const titleOf = path => this.pages.get(path)?.title ?? path;
    const nav = [
      ...this.sidebar.map(
        s =>
          `<h2>${escapeHtml(s.title)}</h2><ul>${s.pages.map(p => link(p.path, p.title)).join('')}</ul>`,
      ),
      this.more.length
        ? `<h2>More</h2><ul>${this.more.map(p => link(p, titleOf(p))).join('')}</ul>`
        : '',
      this.reference.length
        ? `<details${file.startsWith('awaited-dom/') ? ' open' : ''}><summary>AwaitedDOM reference (${this.reference.length})</summary><ul>${this.reference
            .map(p => link(p, titleOf(p)))
            .join('')}</ul></details>`
        : '',
    ].join('');
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(page.title)} · ${siteTitle}</title>
<link rel="stylesheet" href="${base}assets/style.css">
</head>
<body${live ? ' data-live="true"' : ''}>
<header>
  <a class="brand" href="${base}index.html">${siteTitle}</a>
  <div class="search">
    <input id="docs-search-input" type="search" placeholder="Search (press /)" autocomplete="off" aria-label="Search the docs">
    <ol id="results" hidden></ol>
  </div>
</header>
<div class="layout">
  <nav aria-label="Docs">${nav}</nav>
  <main><article>${page.html}</article>
  <footer>Source: <a href="${repoUrl}docs/${file}">docs/${escapeHtml(file)}</a></footer></main>
</div>
<script>window.DOCS_BASE = ${JSON.stringify(base)};</script>
<script src="${base}assets/search-index.js"></script>
<script src="${base}assets/client.js"></script>${
      page.diagrams
        ? `
<script src="${base}assets/mermaid.min.js"></script>
<script>mermaid.initialize({ startOnLoad: true, securityLevel: 'strict', flowchart: { useMaxWidth: false }, theme: matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'default' });</script>`
        : ''
    }
</body>
</html>`;
  }

  // every file of the site, path > contents
  *outputs({ live }) {
    for (const file of this.files) yield [toHtmlPath(file), this.page(file, { live })];
    yield [
      'index.html',
      '<!DOCTYPE html><meta charset="utf-8"><meta http-equiv="refresh" content="0; url=overview/introduction.html">' +
        `<title>${siteTitle}</title><a href="overview/introduction.html">${siteTitle}</a>\n`,
    ];
    yield [
      'assets/search-index.js',
      `window.DOCS_INDEX = ${JSON.stringify(this.searchIndex())};\n`,
    ];
    for (const asset of ['style.css', 'client.js'])
      yield [`assets/${asset}`, Fs.readFileSync(Path.join(here, asset), 'utf8')];
    // Mermaid, from node_modules: only pages with diagrams load it
    if ([...this.pages.values()].some(p => p.diagrams))
      yield ['assets/mermaid.min.js', readMermaid()];
  }
}

export function build(outDir) {
  const parent = Path.dirname(outDir);
  const marker = '.hero-docs.json';
  const hash = data => createHash('sha256').update(data).digest('hex');
  const existing = Fs.existsSync(outDir);
  let ancestor = Path.resolve(outDir);
  while (!Fs.existsSync(ancestor)) ancestor = Path.dirname(ancestor);
  const actual = Path.resolve(Fs.realpathSync(ancestor), Path.relative(ancestor, outDir));
  const repo = Fs.realpathSync(root);
  if (
    repo === actual ||
    actual === docsDir ||
    actual.startsWith(docsDir + Path.sep) ||
    (actual.startsWith(repo + Path.sep) &&
      Path.relative(repo, actual).includes(Path.sep) &&
      !actual.startsWith(Path.join(repo, 'build-docs') + Path.sep)) ||
    repo.startsWith(actual + Path.sep) ||
    actual === Path.parse(actual).root ||
    (actual.startsWith(repo + Path.sep) &&
      actual !== Path.join(repo, 'build-docs') &&
      existing &&
      !Fs.existsSync(Path.join(actual, marker))) ||
    (existing && Fs.lstatSync(outDir).isSymbolicLink())
  )
    throw new Error('Refusing overlapping documentation output: ' + outDir);
  const site = new DocsSite();
  Fs.mkdirSync(parent, { recursive: true });
  const temp = Fs.mkdtempSync(Path.join(parent, '.docs-build-'));
  const stage = Path.join(temp, 'next');
  const backup = Path.join(temp, 'previous');
  let count = 0;
  try {
    Fs.mkdirSync(stage);
    const files = {};
    for (const [path, contents] of site.outputs({ live: false })) {
      const target = Path.resolve(stage, path);
      if (!target.startsWith(stage + Path.sep)) throw new Error('Invalid output path');
      Fs.mkdirSync(Path.dirname(target), { recursive: true });
      Fs.writeFileSync(target, contents);
      files[path] = hash(contents);
      count += 1;
    }
    Fs.writeFileSync(Path.join(stage, marker), JSON.stringify(files));
    if (existing) {
      const previous = Fs.existsSync(Path.join(outDir, marker))
        ? JSON.parse(Fs.readFileSync(Path.join(outDir, marker), 'utf8'))
        : {};
      for (const entry of Fs.readdirSync(outDir, { recursive: true })) {
        const file = Path.join(outDir, entry);
        const stat = Fs.lstatSync(file);
        if (stat.isDirectory()) continue;
        const key = entry.split(Path.sep).join('/');
        if (
          !stat.isFile() ||
          (key !== marker && hash(Fs.readFileSync(file)) !== (previous[key] ?? files[key]))
        )
          throw new Error('Refusing to replace unowned or edited file ' + file);
      }
      Fs.renameSync(outDir, backup);
    }
    try {
      Fs.renameSync(stage, outDir);
    } catch (error) {
      if (existing) Fs.renameSync(backup, outDir);
      throw error;
    }
    if (existing) Fs.rmSync(backup, { recursive: true });
  } finally {
    if (!Fs.existsSync(backup)) Fs.rmSync(temp, { recursive: true, force: true });
  }
  console.log(
    `Wrote ${count} files to ${Path.relative(root, outDir)}/: open ${Path.relative(root, Path.join(outDir, 'index.html'))}`,
  );
  return site;
}

function serve(port) {
  let site = new DocsSite();
  let files = new Map(site.outputs({ live: true }));
  const clients = new Set();
  let timer;
  Fs.watch(docsDir, { recursive: true }, () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      try {
        site = new DocsSite();
        files = new Map(site.outputs({ live: true }));
        for (const client of clients) client.write('data: reload\n\n');
      } catch (error) {
        console.error('Rebuild failed:', error.message);
      }
    }, 150);
  });
  const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript' };
  const server = Http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (url.pathname === '/__reload') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
      res.write(': connected\n\n');
      clients.add(res);
      req.on('close', () => clients.delete(res));
      return;
    }
    let path = decodeURIComponent(url.pathname).replace(/^\/+/, '') || 'index.html';
    if (path.endsWith('/')) path += 'index.html';
    if (!files.has(path) && files.has(`${path}.html`)) path += '.html';
    const body = files.get(path);
    if (body === undefined) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end(`Not found: /${path}`);
      return;
    }
    res.writeHead(200, {
      'content-type': `${types[Path.extname(path)] ?? 'text/plain'}; charset=utf-8`,
      'cache-control': 'no-store',
    });
    res.end(body);
  });
  // this machine only: nothing is published
  server.listen(port, '127.0.0.1', () => {
    console.log(
      `Hero docs at http://127.0.0.1:${port}/ (${site.files.length} pages); reloads when docs/ changes`,
    );
    for (const problem of site.check()) console.warn(`  ! ${problem}`);
  });
}

const [command = 'serve', arg] = process.argv.slice(2);
if (process.argv[1] && fileURLToPath(import.meta.url) === Path.resolve(process.argv[1])) {
  if (command === 'serve') {
    serve(Number(process.env.DOCS_PORT ?? arg ?? 4000));
  } else if (command === 'build') {
    build(Path.resolve(root, arg ?? 'build-docs'));
  } else if (command === 'check' || command === 'check-sidebar') {
    const site = new DocsSite(command === 'check-sidebar');
    const problems = site.check();
    for (const problem of problems) console.error(problem);
    console.log(
      `${site.files.length} pages, ${site.sidebar.reduce((n, s) => n + s.pages.length, 0)} in links.yaml: ${problems.length} problems`,
    );
    process.exitCode = problems.length ? 1 : 0;
  } else {
    console.error('Usage: docs-server.mjs [serve [port] | build [outDir] | check | check-sidebar]');
    process.exitCode = 2;
  }
}
