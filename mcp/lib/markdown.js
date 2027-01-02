"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.pageHtmlScript = void 0;
exports.htmlToMarkdown = htmlToMarkdown;
exports.pageToMarkdown = pageToMarkdown;
const TurndownService = require("turndown");
const turndown_plugin_gfm_1 = require("turndown-plugin-gfm");
/**
 * Runs in Hero's isolated world. Serialises the rendered page (or its main content) to a small HTML string: only
 * visible elements, a few attributes, absolute links. Nothing runs in the page's own JavaScript world, and the
 * conversion to Markdown happens in Node.
 */
exports.pageHtmlScript = `(function heroMcpPageHtml(mainOnly) {
  const skipTags = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'HEAD', 'META', 'LINK', 'IFRAME',
    'OBJECT', 'EMBED', 'CANVAS', 'VIDEO', 'AUDIO', 'INPUT', 'SELECT', 'TEXTAREA', 'DIALOG']);
  const chromeTags = new Set(['NAV', 'FOOTER', 'ASIDE']);
  const chromeRoles = new Set(['navigation', 'contentinfo', 'complementary', 'banner', 'search']);
  const voidTags = new Set(['BR', 'HR', 'IMG']);
  const keepAttributes = ['title', 'alt', 'colspan', 'rowspan', 'start', 'lang'];
  const escapeText = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const escapeAttr = text => escapeText(text).replace(/"/g, '&quot;');

  function children(node) {
    if (node.tagName === 'SLOT') {
      const assigned = node.assignedNodes({ flatten: true });
      if (assigned.length) return assigned;
    }
    return (node.shadowRoot || node).childNodes;
  }

  function isVisible(el) {
    if (el.getAttribute('aria-hidden') === 'true' || el.hidden) return false;
    const computed = getComputedStyle(el);
    if (computed.display === 'contents') return computed.visibility !== 'hidden';
    if (typeof el.checkVisibility === 'function') {
      return el.checkVisibility({ visibilityProperty: true });
    }
    return getComputedStyle(el).display !== 'none';
  }

  function serialize(node, out, skipChrome) {
    const hiddenText = node.nodeType === Node.ELEMENT_NODE && getComputedStyle(node).visibility === 'hidden';
    for (const child of children(node)) {
      if (child.nodeType === Node.TEXT_NODE) {
        if (hiddenText) continue;
        out.push(escapeText(child.textContent));
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const el = child;
      const tag = el.tagName;
      if (skipTags.has(tag) || el.namespaceURI !== 'http://www.w3.org/1999/xhtml') continue;
      if (skipChrome && (chromeTags.has(tag) || chromeRoles.has(el.getAttribute('role')))) continue;
      if (!isVisible(el)) {
        const style = getComputedStyle(el);
        if (style.display !== 'none' && style.visibility === 'hidden' && el.getAttribute('aria-hidden') !== 'true') {
          serialize(el, out, skipChrome);
        }
        continue;
      }
      const name = tag.toLowerCase();
      let attrs = '';
      for (const attr of keepAttributes) {
        const value = el.getAttribute(attr);
        if (value) attrs += ' ' + attr + '="' + escapeAttr(value) + '"';
      }
      if (tag === 'A' && el.href && !el.getAttribute('href').startsWith('javascript:')) {
        attrs += ' href="' + escapeAttr(el.href) + '"';
      }
      if (tag === 'IMG') {
        const src = el.currentSrc || el.src;
        if (!src || src.startsWith('data:')) continue;
        attrs += ' src="' + escapeAttr(src) + '"';
      }
      out.push('<' + name + attrs + '>');
      if (voidTags.has(tag)) continue;
      serialize(el, out, skipChrome);
      out.push('</' + name + '>');
    }
  }

  let root = document.body || document.documentElement;
  let source = 'body';
  if (mainOnly) {
    const textLength = el => (el.innerText || '').length;
    const candidates = [...document.querySelectorAll('main, [role="main"], article')].filter(isVisible);
    const articles = candidates.filter(el=>el.tagName === 'ARTICLE' && !el.parentElement?.closest('article'));
    const eligible = articles.length > 1 ? candidates.filter(el => el.tagName !== 'ARTICLE') : candidates;
    const best = eligible.sort((a, b) => textLength(b) - textLength(a))[0];
    // a main element with most of the page's text; else the body without navigation, header and footer
    if (best && textLength(best) > 0.3 * textLength(root)) {
      root = best;
      source = best.tagName.toLowerCase() + (best.id ? '#' + best.id : '');
    }
  }
  const out = [];
  if (root) serialize(root, out, mainOnly);
  return { url: location.href, title: document.title, html: out.join(''), source };
})`;
let turndown;
function htmlToMarkdown(html) {
    if (!turndown) {
        turndown = new TurndownService({
            headingStyle: 'atx',
            codeBlockStyle: 'fenced',
            bulletListMarker: '-',
            emDelimiter: '_',
        });
        turndown.use(turndown_plugin_gfm_1.gfm);
        turndown.addRule('emptyTable', {
            filter: node => node.nodeName === 'TABLE' && !node.rows.length,
            replacement: () => '\n\n',
        });
        turndown.addRule('dataTable', {
            filter: node => node.nodeName === 'TABLE' && !!node.rows.length,
            replacement(_content, node) {
                const rows = Array.from(node.rows, row => Array.from(row.cells, cell => turndown
                    .turndown(cell.innerHTML)
                    .trim()
                    .replace(/\s*\n+\s*/g, '<br>')
                    .replace(/\|/g, '\\|')));
                const width = Math.max(...rows.map(row => row.length));
                const line = (row) => '| ' + Array.from({ length: width }, (_, i) => row[i] ?? '').join(' | ') + ' |';
                const first = node.rows[0];
                const header = Array.from(first.cells).every(cell => cell.tagName === 'TH')
                    ? rows.shift()
                    : [];
                return ('\n\n' +
                    [line(header), line(Array(width).fill('---')), ...rows.map(line)].join('\n') +
                    '\n\n');
            },
        });
        turndown.addRule('cell', {
            filter: ['td', 'th'],
            replacement(content, node) {
                const value = content
                    .trim()
                    .replace(/[ \t]*\n\s*/g, '<br>')
                    .replace(/\|/g, '\\|');
                return (node.previousSibling ? ' ' : '| ') + value + ' |';
            },
        });
        turndown.addRule('cardLabel', {
            filter: node => /^(?:H[1-6]|P|DIV|SECTION|ARTICLE|LI|UL|OL)$/.test(node.nodeName) &&
                !!node.parentElement?.closest('a[href]'),
            replacement: content => ' ' + content.trim() + ' ',
        });
        turndown.addRule('cardLink', {
            filter: node => node.nodeName === 'A' &&
                !!node.getAttribute('href') &&
                !!node.querySelector('h1,h2,h3,h4,h5,h6,p,div,article,section,ul,ol'),
            replacement(content, node) {
                const link = node;
                const url = (link.getAttribute('href') ?? '')
                    .replace(/ /g, '%20')
                    .replace(/[()\\]/g, '\\$&');
                const title = link.getAttribute('title')?.replace(/"/g, '\\"');
                return ('[' +
                    content.trim().replace(/\s+/g, ' ') +
                    '](' +
                    url +
                    (title ? ' "' + title + '"' : '') +
                    ')');
            },
        });
        turndown.addRule('codeLines', {
            filter: node => node.nodeName === 'PRE',
            replacement(_content, node) {
                function lines(part) {
                    if (part.nodeName === 'BR')
                        return '\n';
                    if (!part.childNodes.length)
                        return part.textContent ?? '';
                    const text = Array.from(part.childNodes, lines).join('');
                    return /^(DIV|P|LI)$/.test(part.nodeName) && !text.endsWith('\n') ? text + '\n' : text;
                }
                const code = lines(node).replace(/\n$/, '');
                const language = node.querySelector('code')?.className.match(/language-(\S+)/)?.[1] ?? '';
                let width = 3;
                for (const run of code.match(/\x60+/g) ?? [])
                    width = Math.max(width, run.length + 1);
                const fence = '\x60'.repeat(width);
                return '\n\n' + fence + language + '\n' + code + '\n' + fence + '\n\n';
            },
        });
        // "- item" rather than turndown's "-   item": fewer tokens, same Markdown
        turndown.addRule('listItem', {
            filter: 'li',
            replacement(content, node, options) {
                const parent = node.parentNode;
                let prefix = `${options.bulletListMarker} `;
                if (parent?.nodeName === 'OL') {
                    const start = Number(parent.getAttribute('start') || 1);
                    prefix = `${start + Array.prototype.indexOf.call(parent.children, node)}. `;
                }
                const body = content
                    .replace(/^\n+/, '')
                    .replace(/\n+$/, '\n')
                    .replace(/\n/gm, `\n${' '.repeat(prefix.length)}`);
                return prefix + body + (node.nextSibling && !/\n$/.test(body) ? '\n' : '');
            },
        });
    }
    return turndown.turndown(html).trim();
}
function pageToMarkdown(page, maxChars) {
    let markdown = htmlToMarkdown(page.html);
    if (page.title && !markdown.startsWith('# '))
        markdown = `# ${page.title}\n\n${markdown}`;
    if (markdown.length > maxChars) {
        const marker = '\n\n… (cut at ' + maxChars + ' characters)';
        markdown =
            maxChars <= marker.length
                ? '…'.slice(0, Math.max(0, maxChars))
                : markdown.slice(0, maxChars - marker.length) + marker;
    }
    return markdown;
}
//# sourceMappingURL=markdown.js.map