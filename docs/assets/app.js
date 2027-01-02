// Theme, search, copy buttons, tabs and the filter demo. No dependencies.
// Every visible text comes from the page, so both languages share this file.
(() => {
    'use strict';
    const root = document.documentElement;
    const $ = (selector, scope = document) => scope.querySelector(selector);
    const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];
    const create = (tag, properties) => Object.assign(document.createElement(tag), properties);
    const announce = text => { $('[data-status]').textContent = text; };
    const sections = $$('.content > section');

    // --- Theme: automatic, light, dark ---
    const toggle = $('[data-theme-toggle]');
    const MODES = ['auto', 'light', 'dark'];
    const currentMode = () => root.dataset.theme || 'auto';
    function showTheme() {
        toggle.title = toggle.dataset[currentMode()];
        toggle.setAttribute('aria-label', toggle.title);
        // Phones paint the browser bar in this colour.
        for (const meta of $$('meta[name="theme-color"]')) meta.content = getComputedStyle(document.body).backgroundColor;
    }
    showTheme();
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', showTheme);
    toggle.addEventListener('click', () => {
        const mode = MODES[(MODES.indexOf(currentMode()) + 1) % MODES.length];
        if (mode === 'auto') delete root.dataset.theme;
        else root.dataset.theme = mode;
        try { localStorage.setItem('theme', mode); } catch (e) { /* storage is blocked: the choice lasts until the page closes */ }
        showTheme();
        announce(toggle.title);
    });

    // --- Search index: built from the page before buttons are added to it ---
    const normalize = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    // Tab buttons repeat the names their panels already show: leave them out, or they crowd the results.
    const readable = node => {
        if (node.nodeType !== Node.ELEMENT_NODE || !$('[role="tablist"]', node)) return node.textContent;
        const copy = node.cloneNode(true);
        $('[role="tablist"]', copy).remove();
        return copy.textContent;
    };
    const textOf = nodes => nodes.map(readable).join(' ').replace(/\s+/g, ' ').trim();
    const index = [];
    for (const section of sections) {
        const heading = $('h2', section);
        const intro = $('h2 + p', section);
        // data-keywords holds words people search for that the text does not say.
        const add = (element, title, body) => {
            const entry = { section, element, heading: textOf([heading]), title: title ? textOf([title]) : '', body: textOf(body) };
            entry.keys = [entry.title, entry.heading, `${entry.body} ${element.dataset.keywords || ''}`].map(normalize);
            index.push(entry);
        };
        add(section, heading, intro ? [intro] : []);
        for (const element of $$('.card, li, tbody tr, pre, p:not(.tab-label)', section)) {
            if (element === intro || element.parentElement.closest('.card, li, .filters')) continue;
            const title = element.cells ? element.cells[0] : $('h3, b', element);
            add(element, title, [...(element.cells || element.childNodes)].filter(node => node !== title));
        }
    }

    // --- Search dialog ---
    const dialog = $('[data-search-dialog]');
    const input = $('input', dialog);
    const list = $('[role="listbox"]', dialog);
    const empty = $('.search-empty', dialog);
    const allText = index.map(entry => entry.keys.join(' ')).join(' ');
    // A long word the page lacks loses its ending until it fits: "actualizar" finds "actualiza".
    const termsOf = query => normalize(query).split(/\s+/).filter(Boolean).map(term => {
        let stem = term;
        while (stem.length > 4 && !allText.includes(stem)) stem = stem.slice(0, -1);
        return stem;
    });
    let results = [];
    let active = 0;

    function find(terms) {
        if (!terms.length) return index.filter(entry => entry.element === entry.section);
        let most = 1;
        const found = index.map(entry => {
            let hits = 0, score = entry.element === entry.section ? 3 : 0;
            for (const term of terms) {
                const points = [10, 3, 2].reduce((sum, value, i) => sum + (entry.keys[i].includes(term) ? value : 0), 0);
                if (points) hits++;
                score += points;
            }
            most = Math.max(most, hits);
            return { entry, hits, score };
        });
        // Those with the most words, so one unknown word does not empty the list.
        return found.filter(result => result.hits === most).sort((a, b) => b.score - a.score).slice(0, 9).map(result => result.entry);
    }

    /** The text as nodes, with the searched words marked. Accents and capitals are ignored. */
    function highlight(text, terms) {
        const plain = normalize(text);
        const ranges = [];
        if (plain.length === text.length) {
            for (const term of terms) {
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
    function snippet(body, terms) {
        const plain = normalize(body);
        const first = Math.min(...terms.map(term => plain.indexOf(term)).filter(at => at >= 0));
        const start = first > 50 && first < Infinity ? body.indexOf(' ', first - 30) + 1 : 0; // never mid-word
        return `${start ? '…' : ''}${body.slice(start, start + 130)}`;
    }

    function select(position) {
        if (!results.length) return input.removeAttribute('aria-activedescendant');
        active = (position + results.length) % results.length;
        $$('li', list).forEach((item, i) => item.setAttribute('aria-selected', i === active));
        const current = list.children[active];
        input.setAttribute('aria-activedescendant', current.id);
        current.scrollIntoView({ block: 'nearest' });
    }

    function render() {
        const terms = termsOf(input.value);
        results = find(terms);
        list.replaceChildren(...results.map((entry, i) => {
            const item = create('li', { id: `result-${i}`, role: 'option' });
            const addLine = (tag, text) => {
                if (!text) return;
                item.append(create(tag));
                item.lastChild.append(...highlight(text, terms));
            };
            if (entry.element !== entry.section) addLine('small', entry.heading);
            addLine('strong', entry.title);
            addLine('span', snippet(entry.body, terms));
            item.addEventListener('click', () => open(entry));
            item.addEventListener('mousemove', () => { if (active !== i) select(i); });
            return item;
        }));
        list.hidden = !results.length;
        input.setAttribute('aria-expanded', !list.hidden);
        empty.textContent = list.hidden ? empty.dataset.text : '';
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

    function open({ section, element }) {
        dialog.close();
        if (location.hash !== `#${section.id}`) history.pushState(null, '', `#${section.id}`);
        element.scrollIntoView({ block: element === section ? 'start' : 'center' });
        // The keyboard and screen readers go on from here.
        if (!element.hasAttribute('tabindex')) element.tabIndex = -1;
        element.focus({ preventScroll: true });
        if (element !== section) element.animate([{ backgroundColor: 'var(--mark)' }, { backgroundColor: 'var(--mark)', offset: 0.35 }, {}], 1800);
    }

    $('[data-search-open]').addEventListener('click', show);
    input.addEventListener('input', render);
    input.addEventListener('keydown', event => {
        if (event.isComposing) return;
        if (event.key === 'ArrowDown') select(active + 1);
        else if (event.key === 'ArrowUp') select(active - 1);
        else if (event.key === 'Enter') { if (results[active]) open(results[active]); }
        else return;
        event.preventDefault();
    });
    dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
    const isMac = /Mac|iPhone|iPad/.test(navigator.userAgent);
    $('[data-shortcut]').textContent = isMac ? '⌘ K' : 'Ctrl K';
    addEventListener('keydown', event => {
        const command = event.ctrlKey || event.metaKey;
        const typing = event.altKey || event.target.closest('input, textarea, select, [contenteditable]');
        if (command ? event.key.toLowerCase() !== 'k' : event.key !== '/' || typing) return;
        event.preventDefault();
        show();
    });

    // --- Copy buttons ---
    const icon = path => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
    const COPY = icon('M9 8h7l4 4v9H9zM15 4H5v13');
    const DONE = icon('M5 12.5 9.5 17 19 7.5');
    for (const pre of $$('pre.code')) {
        const box = create('div', { className: 'code-box' });
        const button = create('button', { type: 'button', className: 'copy', title: root.dataset.copy, ariaLabel: root.dataset.copy, innerHTML: COPY });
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
            announce(root.dataset.copied);
            clearTimeout(timer);
            timer = setTimeout(() => {
                button.innerHTML = COPY;
                button.classList.remove('done');
                announce('');
            }, 1600);
        });
        pre.replaceWith(box);
        box.append(pre, button);
    }

    // --- Tabs, opened on the visitor's system ---
    for (const tabs of $$('[data-tabs]')) {
        const buttons = $$('[role="tab"]', tabs);
        const panels = buttons.map(button => $(`[data-panel="${button.dataset.tab}"]`, tabs));
        const choose = chosen => buttons.forEach((button, i) => {
            button.setAttribute('aria-selected', i === chosen);
            button.tabIndex = i === chosen ? 0 : -1;
            panels[i].hidden = i !== chosen;
        });
        buttons.forEach((button, i) => {
            Object.assign(button, { id: `tab-${button.dataset.tab}` });
            Object.assign(panels[i], { id: `panel-${button.dataset.tab}`, role: 'tabpanel' });
            button.setAttribute('aria-controls', panels[i].id);
            panels[i].setAttribute('aria-labelledby', button.id);
            button.addEventListener('click', () => choose(i));
            button.addEventListener('keydown', event => {
                const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
                if (!step) return;
                const next = (i + step + buttons.length) % buttons.length;
                choose(next);
                buttons[next].focus();
            });
        });
        const system = /Windows/.test(navigator.userAgent) ? 'windows' : isMac ? 'mac' : 'linux';
        choose(buttons.findIndex(button => button.dataset.tab === system));
    }

    // --- Folder filter demo ---
    for (const demo of $$('[data-filters]')) {
        const buttons = $$('[data-preset]', demo);
        const choose = chosen => {
            for (const button of buttons) button.setAttribute('aria-pressed', button === chosen);
            // One span per word, so an option never breaks at its dashes.
            const words = chosen.dataset.run.split(' ').flatMap(word => [' ', create('span', { className: 'nw', textContent: word })]);
            $('[data-command]', demo).replaceChildren(...words.slice(1));
            for (const row of $$('[data-in]', demo)) {
                const on = row.dataset.in.split(' ').includes(chosen.dataset.preset);
                row.className = on ? 'in' : 'out';
                row.dataset.badge = on ? demo.dataset.codeLabel : demo.dataset.nameLabel;
            }
        };
        for (const button of buttons) button.addEventListener('click', () => choose(button));
        choose(buttons[buttons.length - 1]);
    }

    // --- Current section in the table of contents ---
    const toc = $('.toc');
    let waiting = false;
    function markSection() {
        waiting = false;
        const line = innerHeight * 0.35;
        const atEnd = innerHeight + scrollY >= root.scrollHeight - 4;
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
