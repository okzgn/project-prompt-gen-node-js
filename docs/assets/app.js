// Theme, search, copy buttons, tabs and the filter demo. No dependencies.
// Every visible text comes from the page, so both languages share this file.
(() => {
    'use strict';
    const root = document.documentElement;
    const $ = (selector, scope = document) => scope.querySelector(selector);
    const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];
    const create = (tag, properties) => Object.assign(document.createElement(tag), properties);
    const announce = $('[data-status]');

    // --- Theme: system, light, dark ---
    const toggle = $('[data-theme-toggle]');
    const MODES = ['auto', 'light', 'dark'];
    function setTheme(mode) {
        if (mode === 'auto') delete root.dataset.theme;
        else root.dataset.theme = mode;
        try {
            if (mode === 'auto') localStorage.removeItem('theme');
            else localStorage.setItem('theme', mode);
        } catch (e) { /* storage is blocked: the choice lasts until the page closes */ }
        toggle.dataset.mode = mode;
        toggle.title = toggle.dataset[mode];
        toggle.setAttribute('aria-label', toggle.dataset[mode]);
    }
    setTheme(root.dataset.theme || 'auto');
    toggle.addEventListener('click', () => {
        setTheme(MODES[(MODES.indexOf(toggle.dataset.mode) + 1) % MODES.length]);
        announce.textContent = toggle.title;
    });

    // --- Search index: built from the page before buttons are added to it ---
    const normalize = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const clean = element => element.textContent.replace(/\s+/g, ' ').trim();
    const UNITS = 'h2, .card, .steps > li, .parts > li, li, tbody tr, p:not(.tab-label)';
    const index = [];
    for (const section of $$('.content > section')) {
        const heading = clean($('h2', section));
        for (const element of $$(UNITS, section)) {
            if (element.parentElement.closest('.card, li, tr, .filters > pre')) continue;
            const title = element.matches('h2') ? heading
                : element.matches('tr') ? clean(element.cells[0])
                    : $('h3, b', element) ? clean($('h3, b', element)) : heading;
            const body = element.matches('h2') ? clean(element.nextElementSibling || element)
                : element.matches('tr') ? $$('td', element).slice(1).map(clean).join(' · ')
                    : $('h3', element) ? $$('p, pre, div', element).filter(node => node.parentElement === element).map(clean).join(' ') || clean(element)
                        : clean(element);
            index.push({ section: section.id, heading, title, body, element: element.matches('h2') ? section : element });
        }
    }

    // --- Search dialog ---
    const dialog = $('[data-search-dialog]');
    const input = $('input', dialog);
    const list = $('[role="listbox"]', dialog);
    const empty = $('.search-empty', dialog);
    let results = [];
    let active = 0;

    function find(query) {
        const terms = normalize(query).split(/\s+/).filter(Boolean);
        if (!terms.length) return index.filter(entry => entry.element.matches('section'));
        return index
            .map(entry => {
                const title = normalize(entry.title), body = normalize(entry.body), heading = normalize(entry.heading);
                let score = entry.element.matches('section') ? 3 : 0;
                for (const term of terms) {
                    const found = (title.includes(term) ? 10 : 0) + (body.includes(term) ? 2 : 0) + (heading.includes(term) ? 3 : 0);
                    if (!found) return null;
                    score += found;
                }
                return { entry, score };
            })
            .filter(Boolean)
            .sort((a, b) => b.score - a.score)
            .slice(0, 9)
            .map(result => result.entry);
    }

    /** The text as nodes, with the searched words marked. Accents and capitals are ignored. */
    function highlight(text, query) {
        const plain = normalize(text);
        const ranges = [];
        if (plain.length === text.length) {
            for (const term of normalize(query).split(/\s+/).filter(Boolean)) {
                for (let at = plain.indexOf(term); at !== -1; at = plain.indexOf(term, at + term.length)) ranges.push([at, at + term.length]);
            }
        }
        const nodes = [];
        let end = 0;
        for (const [from, to] of ranges.sort((a, b) => a[0] - b[0])) {
            if (from < end) continue;
            nodes.push(text.slice(end, from), create('mark', { textContent: text.slice(from, to) }));
            end = to;
        }
        nodes.push(text.slice(end));
        return nodes;
    }

    /** A short piece of the text around the first match. */
    function snippet(body, query) {
        const plain = normalize(body);
        const first = normalize(query).split(/\s+/).filter(Boolean).map(term => plain.indexOf(term)).filter(at => at >= 0).sort((a, b) => a - b)[0] || 0;
        const start = first > 30 ? body.indexOf(' ', first - 30) + 1 : 0; // never mid-word
        return `${start ? '…' : ''}${body.slice(start, start + 130)}`;
    }

    function select(position) {
        if (!results.length) return;
        active = (position + results.length) % results.length;
        $$('li', list).forEach((item, i) => item.setAttribute('aria-selected', i === active));
        const current = list.children[active];
        input.setAttribute('aria-activedescendant', current.id);
        current.scrollIntoView({ block: 'nearest' });
    }

    function render() {
        const query = input.value;
        results = find(query);
        list.replaceChildren(...results.map((entry, i) => {
            const item = create('li', { id: `result-${i}`, role: 'option' });
            const link = create('a', { href: `#${entry.section}`, tabIndex: -1 });
            const title = create('strong');
            const body = create('span');
            title.append(...highlight(entry.title, query));
            body.append(...highlight(snippet(entry.body, query), query));
            link.append(create('small', { textContent: entry.heading }), title, body);
            link.addEventListener('click', event => { event.preventDefault(); open(entry); });
            item.addEventListener('mousemove', () => { if (active !== i) select(i); });
            item.append(link);
            return item;
        }));
        empty.hidden = results.length > 0;
        announce.textContent = results.length ? '' : empty.textContent;
        list.scrollTop = 0;
        select(0);
    }

    function show() {
        if (dialog.open) return;
        input.value = '';
        render();
        dialog.showModal();
        input.focus();
    }

    function open(entry) {
        dialog.close();
        history.pushState(null, '', `#${entry.section}`);
        entry.element.scrollIntoView({ block: entry.element.matches('section') ? 'start' : 'center' });
        if (entry.element.matches('section')) return;
        entry.element.classList.remove('flash');
        void entry.element.offsetWidth; // restarts the animation
        entry.element.classList.add('flash');
    }

    $('[data-search-open]').addEventListener('click', show);
    input.addEventListener('input', render);
    input.addEventListener('keydown', event => {
        if (event.key === 'ArrowDown') select(active + 1);
        else if (event.key === 'ArrowUp') select(active - 1);
        else if (event.key === 'Enter') { if (results[active]) open(results[active]); }
        else if (event.key === 'Escape') dialog.close(); // or the browser only empties the field
        else return;
        event.preventDefault();
    });
    dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
    const isMac = /Mac|iPhone|iPad/.test(navigator.userAgent);
    $('[data-shortcut]').textContent = isMac ? '⌘ K' : 'Ctrl K';
    addEventListener('keydown', event => {
        const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) || document.activeElement.isContentEditable;
        if ((event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey)) || (event.key === '/' && !typing)) {
            event.preventDefault();
            show();
        }
    });

    // --- Copy buttons ---
    const icon = path => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
    const COPY = icon('M9 8h7l4 4v9H9zM15 4H5v13');
    const DONE = icon('M5 12.5 9.5 17 19 7.5');
    for (const pre of $$('pre.code')) {
        const box = create('div', { className: 'code-box' });
        const button = create('button', { type: 'button', className: 'copy', title: root.dataset.copy, innerHTML: COPY });
        button.setAttribute('aria-label', root.dataset.copy);
        let timer;
        button.addEventListener('click', async () => {
            try {
                await navigator.clipboard.writeText(pre.textContent.trim());
            } catch (e) {
                // No clipboard access: leave the text selected, ready to copy by hand.
                getSelection().selectAllChildren(pre);
                return;
            }
            button.innerHTML = DONE;
            button.classList.add('done');
            announce.textContent = root.dataset.copied;
            clearTimeout(timer);
            timer = setTimeout(() => {
                button.innerHTML = COPY;
                button.classList.remove('done');
                announce.textContent = '';
            }, 1600);
        });
        pre.replaceWith(box);
        box.append(pre, button);
    }

    // --- Tabs, opened on the visitor's system ---
    for (const tabs of $$('[data-tabs]')) {
        const buttons = $$('[role="tab"]', tabs);
        const choose = name => {
            for (const button of buttons) {
                const on = button.dataset.tab === name;
                button.setAttribute('aria-selected', on);
                button.tabIndex = on ? 0 : -1;
            }
            for (const panel of $$('[data-panel]', tabs)) panel.hidden = panel.dataset.panel !== name;
        };
        buttons.forEach((button, i) => {
            button.addEventListener('click', () => choose(button.dataset.tab));
            button.addEventListener('keydown', event => {
                const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
                if (!step) return;
                const next = buttons[(i + step + buttons.length) % buttons.length];
                choose(next.dataset.tab);
                next.focus();
            });
        });
        choose(/Windows/.test(navigator.userAgent) ? 'windows' : isMac ? 'mac' : 'linux');
    }

    // --- Folder filter demo ---
    for (const demo of $$('[data-filters]')) {
        const buttons = $$('[data-preset]', demo);
        const choose = name => {
            for (const button of buttons) button.setAttribute('aria-pressed', button.dataset.preset === name);
            // One span per word, so an option never breaks at its dashes.
            const words = buttons.find(button => button.dataset.preset === name).dataset.run.split(' ');
            $('[data-command]', demo).replaceChildren(...words.flatMap((word, i) => [i ? ' ' : '', create('span', { className: 'nw', textContent: word })]));
            for (const row of $$('[data-in]', demo)) {
                const on = row.dataset.in.split(' ').includes(name);
                row.className = on ? 'in' : 'out';
                row.dataset.badge = on ? demo.dataset.codeLabel : demo.dataset.nameLabel;
            }
        };
        for (const button of buttons) button.addEventListener('click', () => choose(button.dataset.preset));
        choose('both');
    }

    // --- Current section in the table of contents ---
    const toc = $('.toc');
    const sections = $$('.content > section');
    let waiting = false;
    function markSection() {
        waiting = false;
        const line = innerHeight * 0.35;
        const atEnd = innerHeight + scrollY >= document.body.scrollHeight - 4;
        const current = atEnd ? sections[sections.length - 1] : sections.filter(section => section.getBoundingClientRect().top <= line).pop();
        for (const link of $$('a', toc)) {
            const on = Boolean(current) && link.hash === `#${current.id}`;
            if (on === (link.getAttribute('aria-current') === 'true')) continue;
            link.setAttribute('aria-current', on);
            // On small screens the contents scroll sideways: keep the current one in view.
            if (on) toc.scrollTo({ left: link.offsetLeft - toc.clientWidth / 2 + link.offsetWidth / 2 });
        }
    }
    addEventListener('scroll', () => {
        if (!waiting) { waiting = true; requestAnimationFrame(markSection); }
    }, { passive: true });
    markSection();

    // --- Language link keeps the current section ---
    const other = $('[data-language]');
    const address = other.getAttribute('href') + (location.protocol === 'file:' ? 'index.html' : '');
    other.href = address;
    other.addEventListener('click', () => { other.href = address + location.hash; });
})();
