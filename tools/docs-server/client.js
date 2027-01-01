"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
// Search, heading links in any case, and live reload for the local docs (docs-server.mjs). Plain JavaScript.
(function () {
    const base = window.DOCS_BASE || './';
    const index = window.DOCS_INDEX || [];
    // The pages link to headings as "#detachedElements" or "#wait-for-file-chooser"; ids are lower case
    function scrollToHash() {
        const hash = decodeURIComponent(location.hash.slice(1));
        if (!hash || document.getElementById(hash))
            return;
        const wanted = hash.toLowerCase();
        const match = [...document.querySelectorAll('[id]')].find(el => el.id.toLowerCase() === wanted);
        if (match)
            match.scrollIntoView();
    }
    window.addEventListener('hashchange', scrollToHash);
    scrollToHash();
    const input = document.getElementById('docs-search-input');
    const results = document.getElementById('results');
    let selected = -1;
    function search(query) {
        const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
        if (!terms.length)
            return [];
        const scored = [];
        for (const page of index) {
            const title = page.t.toLowerCase();
            const headings = page.h.join(' ').toLowerCase();
            const body = page.b.toLowerCase();
            let score = 0;
            let all = true;
            for (const term of terms) {
                const inTitle = title.includes(term);
                const inHeadings = headings.includes(term);
                const at = body.indexOf(term);
                if (!inTitle && !inHeadings && at < 0) {
                    all = false;
                    break;
                }
                score +=
                    (title === term ? 50 : 0) + (inTitle ? 20 : 0) + (inHeadings ? 8 : 0) + (at >= 0 ? 1 : 0);
            }
            if (all)
                scored.push({ page, score });
        }
        return scored.sort((a, b) => b.score - a.score).slice(0, 20);
    }
    function snippet(text, term) {
        const at = text.toLowerCase().indexOf(term);
        if (at < 0)
            return text.slice(0, 120);
        const start = Math.max(0, at - 50);
        return (start ? '…' : '') + text.slice(start, at + 90) + '…';
    }
    function show() {
        const query = input.value.trim();
        const found = search(query);
        results.replaceChildren();
        selected = -1;
        if (!query) {
            results.hidden = true;
            return;
        }
        if (!found.length) {
            const li = document.createElement('li');
            li.className = 'empty';
            li.textContent = 'No pages match';
            results.append(li);
        }
        for (const { page } of found) {
            const li = document.createElement('li');
            const a = document.createElement('a');
            a.href = base + page.u;
            const title = document.createElement('strong');
            title.textContent = page.t;
            const path = document.createElement('span');
            path.className = 'path';
            path.textContent = page.u.replace(/\.html$/, '');
            const text = document.createElement('span');
            text.className = 'snippet';
            text.textContent = snippet(page.b, query.toLowerCase().split(/\s+/)[0]);
            a.append(title, path, text);
            li.append(a);
            results.append(li);
        }
        results.hidden = false;
    }
    function move(step) {
        const links = [...results.querySelectorAll('a')];
        if (!links.length)
            return;
        selected =
            selected === -1 && step < 0
                ? links.length - 1
                : (selected + step + links.length) % links.length;
        links.forEach((a, i) => a.classList.toggle('selected', i === selected));
        links[selected].scrollIntoView({ block: 'nearest' });
    }
    input.addEventListener('input', show);
    input.addEventListener('keydown', event => {
        if (results.hidden && event.key !== 'Escape')
            return;
        if (event.key === 'ArrowDown')
            move(1);
        else if (event.key === 'ArrowUp')
            move(-1);
        else if (event.key === 'Escape') {
            input.value = '';
            show();
            input.blur();
        }
        else if (event.key === 'Enter') {
            const links = results.querySelectorAll('a');
            const link = links[Math.max(selected, 0)];
            if (link)
                location.href = link.href;
        }
        else
            return;
        event.preventDefault();
    });
    document.addEventListener('keydown', event => {
        if (event.key === '/' && document.activeElement !== input) {
            event.preventDefault();
            input.focus();
        }
    });
    document.addEventListener('click', event => {
        if (!event.target.closest('.search')) {
            results.hidden = true;
            selected = -1;
        }
    });
    // docs:dev only: reload when a file in docs/ changes
    if (document.body.dataset.live && window.EventSource) {
        new EventSource('/__reload').onmessage = () => location.reload();
    }
})();
//# sourceMappingURL=client.js.map