/**
 * Runs in Hero's isolated world (via getJsValue), which shares the page's DOM but not its JavaScript, so the page
 * can't see it. It walks the rendered DOM and returns an outline for a language model: interactive elements with a
 * ref (a node id plus the session's document offset), headings, landmarks and text. It writes nothing to the page and
 * switches on no DevTools domain.
 */
export interface ISnapshotOptions {
  /** Start at this element (a ref from an earlier snapshot) instead of the body. */
  ref?: number;
  offset?: number;
  timeOrigin?: number;
  /** Characters of outline to return at most. */
  maxChars: number;
}

export interface ISnapshotResult {
  url: string;
  title: string;
  outline: string;
  refs: number;
  nodeIds: number[];
  truncated: boolean;
  error?: string;
}

// Plain JavaScript, so the TypeScript build can't add helpers that don't exist in the page.
export const snapshotScript = `(function heroMcpSnapshot(options) {
  const maxText = 120;
  if (options.timeOrigin !== undefined && options.timeOrigin !== performance.timeOrigin)
    return { error: 'The page changed. Take a new snapshot.' };
  const tracker = window.NodeTracker;
  const skipTags = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'HEAD', 'META', 'LINK', 'BR', 'WBR']);
  const landmarks = {
    NAV: 'navigation', MAIN: 'main', HEADER: 'banner', FOOTER: 'contentinfo', ASIDE: 'complementary',
    FORM: 'form', DIALOG: 'dialog', TABLE: 'table', UL: 'list', OL: 'list', FIELDSET: 'group',
  };
  const interactiveRoles = new Set([
    'button', 'link', 'checkbox', 'radio', 'switch', 'tab', 'menuitem', 'menuitemcheckbox', 'menuitemradio',
    'option', 'textbox', 'searchbox', 'combobox', 'slider', 'spinbutton', 'treeitem', 'listbox',
  ]);
  const clean = (text, max = maxText) => {
    text = (text || '').replace(/\\s+/g, ' ').trim();
    return text.length > max ? text.slice(0, max - 1) + '…' : text;
  };
  const quote = text => JSON.stringify(text);

  function children(node) {
    if (node.tagName === 'SLOT') {
      const assigned = node.assignedNodes({ flatten: true });
      if (assigned.length) return assigned;
    }
    return (node.shadowRoot || node).childNodes;
  }

  function isVisible(el) {
    if (el.getAttribute('aria-hidden') === 'true') return false;
    const computed = getComputedStyle(el);
    if (computed.display === 'contents') return computed.visibility !== 'hidden';
    if (typeof el.checkVisibility === 'function') {
      return el.checkVisibility({ visibilityProperty: true });
    }
    const style = getComputedStyle(el);
    return style.display !== 'none' && style.visibility !== 'hidden';
  }

  function roleOf(el) {
    const explicit = (el.getAttribute('role') || '').split(' ')[0];
    if (explicit) return explicit;
    const tag = el.tagName;
    if (tag === 'A') return el.hasAttribute('href') ? 'link' : '';
    if (tag === 'BUTTON' || tag === 'SUMMARY') return 'button';
    if (tag === 'SELECT') return el.multiple || el.size > 1 ? 'listbox' : 'combobox';
    if (tag === 'TEXTAREA') return 'textbox';
    if (tag === 'INPUT') {
      const type = (el.type || 'text').toLowerCase();
      if (type === 'hidden') return '';
      if (['button', 'submit', 'reset', 'image'].includes(type)) return 'button';
      if (type === 'checkbox' || type === 'radio') return type;
      if (type === 'range') return 'slider';
      if (type === 'number') return 'spinbutton';
      if (type === 'search') return 'searchbox';
      if (type === 'file') return 'button';
      return 'textbox';
    }
    if (/^H[1-6]$/.test(tag)) return 'heading';
    if (tag === 'IMG') return el.alt ? 'img' : '';
    if (tag === 'IFRAME') return 'iframe';
    if (el.isContentEditable && !el.parentElement?.isContentEditable) return 'textbox';
    return landmarks[tag] || '';
  }

  function renderedText(node) {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent;
    if (node.nodeType === Node.ELEMENT_NODE && (!isVisible(node) || skipTags.has(node.tagName))) return '';
    return Array.from(children(node), renderedText).join(' ');
  }

  function nameOf(el, role) {
    const label = el.getAttribute('aria-label');
    if (label) return clean(label);
    const labelledBy = el.getAttribute('aria-labelledby');
    if (labelledBy) {
      const text = labelledBy.split(' ').map(id => document.getElementById(id)?.innerText || '').join(' ');
      if (text.trim()) return clean(text);
    }
    if (el.labels && el.labels.length) return clean([...el.labels].map(x => x.innerText).join(' '));
    if (el.tagName === 'IMG' || (el.tagName === 'INPUT' && el.type === 'image')) return clean(el.alt);
    if (role === 'combobox' && el.tagName !== 'SELECT' && el.innerText) return clean(el.innerText);
    if (el.tagName === 'INPUT' && ['button', 'submit', 'reset'].includes(el.type)) {
      return clean(el.value || el.type);
    }
    if (['textbox', 'searchbox', 'combobox', 'spinbutton', 'slider', 'listbox'].includes(role)) {
      return clean(el.placeholder || el.title || el.name || '');
    }
    if (role === 'iframe') return clean(el.title || el.name || el.src || '');
    if (el.shadowRoot || el.querySelector('slot')) return clean(renderedText(el) || el.title || '');
    return clean(el.innerText || el.textContent || el.title || '');
  }

  function stateOf(el, role) {
    const state = [];
    if (role === 'heading') {
      const level = Number(el.getAttribute('aria-level'));
      const fallback = /^H[1-6]$/.test(el.tagName) ? el.tagName[1] : 2;
      state.push('level=' + (Number.isInteger(level) && level > 0 ? level : fallback));
    }
    if (role === 'checkbox' || role === 'radio' || role === 'switch') {
      const checked = 'checked' in el ? el.checked : el.getAttribute('aria-checked') === 'true';
      const mixed = el.indeterminate || el.getAttribute('aria-checked') === 'mixed';
      state.push(mixed ? 'mixed' : checked ? 'checked' : 'unchecked');
    }
    if (el.matches(':disabled') || el.disabled || el.getAttribute('aria-disabled') === 'true') state.push('disabled');
    const expanded = el.getAttribute('aria-expanded');
    if (expanded) state.push(expanded === 'true' ? 'expanded' : 'collapsed');
    const current = el.getAttribute('aria-current');
    if (el.getAttribute('aria-selected') === 'true' || (current && current.toLowerCase() !== 'false')) {
      state.push('selected');
    }
    if (el.required) state.push('required');
    if (el.tagName === 'INPUT' && el.type === 'password') {
      // never the value: only whether the field is filled
      state.push('type=password');
      if (el.value) state.push('filled');
    } else if (['textbox', 'searchbox', 'spinbutton', 'slider'].includes(role) || (role === 'combobox' && el.tagName !== 'SELECT')) {
      const value = el.isContentEditable ? el.innerText : el.value;
      if (value) state.push('value=' + quote(clean(value, 60)));
    }
    if (el.tagName === 'SELECT') {
      state.push('value=' + quote([...el.selectedOptions].map(x => clean(x.text, 60)).join(' | ')));
      state.push('options=' + quote([...el.options].map(x => clean(x.text, 30)).join(' | ')));
    }
    if (role === 'link') {
      const href = el.getAttribute('href') || '';
      if (href && !href.startsWith('javascript:')) state.push('href=' + quote(clean(href, 80)));
    }
    return state;
  }

  const entries = [];
  function add(depth, kind, text, nodeId) {
    entries.push({ depth, kind, text, nodeId });
  }

  function walk(node, depth, skipText) {
    const hiddenText = node.nodeType === Node.ELEMENT_NODE && getComputedStyle(node).visibility === 'hidden';
    for (const child of children(node)) {
      if (child.nodeType === Node.TEXT_NODE) {
        if (hiddenText) continue;
        if (skipText) continue;
        const text = clean(child.textContent, Infinity);
        if (text) add(depth, 'text', 'text: ' + quote(text));
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const el = child;
      if (skipTags.has(el.tagName)) continue;
      if (el.tagName === 'svg' || el.namespaceURI === 'http://www.w3.org/2000/svg') {
        const label = el.getAttribute('aria-label');
        if (label) add(depth, 'text', 'img ' + quote(clean(label)));
        continue;
      }
      if (!isVisible(el)) {
        const style = getComputedStyle(el);
        if (style.display !== 'none' && style.visibility === 'hidden' && el.getAttribute('aria-hidden') !== 'true') {
          walk(el, depth, skipText);
        }
        continue;
      }

      const role = roleOf(el);
      const isInteractive =
        interactiveRoles.has(role) ||
        (el.tabIndex >= 0 && el.hasAttribute('tabindex') && !['main', 'dialog'].includes(role));
      let childDepth = depth;
      if (isInteractive) {
        const nodeId = tracker.watchNode(el);
        const ref = nodeId + (options.offset || 0);
        const state = stateOf(el, role);
        add(
          depth,
          'interactive',
          (role || el.tagName.toLowerCase()) + ' ' + quote(nameOf(el, role)) + ' [ref=' + ref + ']' +
            (state.length ? ' ' + state.join(' ') : ''),
          nodeId,
        );
        childDepth = depth + 1;
      } else if (role === 'heading' || role === 'img') {
        add(depth, 'text', role + ' ' + quote(nameOf(el, role)) + (role === 'heading' ? ' [' + stateOf(el, role)[0] + ']' : ''));
        if (role === 'img') continue;
        childDepth = depth + 1;
      } else if (role) {
        const name = role === 'iframe' ? nameOf(el, role) : clean(el.getAttribute('aria-label') || '');
        add(depth, 'struct', role + (name ? ' ' + quote(name) : ''));
        if (role === 'iframe') continue;
        childDepth = depth + 1;
      }
      // a select's options are in its state
      if (el.tagName === 'SELECT') continue;
      // the text of a link or button is its name, so don't repeat it, but keep controls nested inside
      walk(el, childDepth, skipText || role === 'heading' || interactiveRoles.has(role));
    }
  }

  let root = document.body || document.documentElement;
  if (options.ref) {
    try {
      root = tracker.getWatchedNodeWithId(options.ref);
      if (!root?.isConnected || root.ownerDocument !== document) throw new Error('detached ref');
    } catch (error) {
      return { url: location.href, title: document.title, outline: '', refs: 0, truncated: false,
        error: 'ref ' + options.ref + ' is not on this page any more. Take a new snapshot.' };
    }
  }
  if (root) walk(options.ref ? { childNodes: [root] } : root, 0, false);

  const render = list => list.map(x => '  '.repeat(x.depth) + '- ' + x.text).join('\\n');
  let list = entries;
  let outline = render(list);
  let truncated = false;
  if (outline.length > options.maxChars) {
    // keep every control: shorten text first, then drop it, then drop empty structure
    truncated = true;
    list = list.map(x => (x.kind === 'text' && x.text.length > 60 ? { ...x, text: x.text.slice(0, 59) + '…' } : x));
    outline = render(list);
    if (outline.length > options.maxChars) {
      list = list.filter(x => x.kind !== 'text');
      outline = render(list);
    }
    if (outline.length > options.maxChars) {
      list = list.filter(x => x.kind !== 'struct');
      outline = render(list);
    }
    if (outline.length > options.maxChars) {
      // Leave room for a truncation marker and never return a partial ref.
      const kept = [];
      let length = 0;
      for (const item of list) {
        const size = item.depth * 2 + 2 + item.text.length + (kept.length ? 1 : 0);
        if (length + size + 2 > options.maxChars) continue;
        kept.push(item);
        length += size;
      }
      list = kept;
      outline = render(kept);
      if (options.maxChars > 0) outline += outline ? '\\n…' : '…';
    }
  }
  const nodeIds = list.filter(x=>x.kind === 'interactive').map(x=>x.nodeId);
  return { url: location.href, title: document.title, outline, refs: nodeIds.length, nodeIds, truncated };
})`;
