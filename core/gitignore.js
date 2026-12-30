'use strict';

const fs = require('fs');
const path = require('path');

/**
 * Minimal .gitignore support: comments, negation, folder-only and anchored
 * patterns, "*", "?", "[...]", "**", nested files and ".git/info/exclude".
 * The global "core.excludesFile" is not read.
 */

// Git ignores case where the file system usually does.
const FLAGS = process.platform === 'win32' || process.platform === 'darwin' ? 'i' : '';

const escapeRegex = ch => ch.replace(/[\\^$.*+?()[\]{}|]/, '\\$&');

/** Reads a "[...]" class starting at `start`. Returns null if it is never closed. */
function readClass(glob, start) {
    let i = start + 1;
    let negated = false;
    if (glob[i] === '!' || glob[i] === '^') { negated = true; i++; }

    let body = '';
    if (glob[i] === ']') { body += '\\]'; i++; } // A leading "]" is literal.

    for (; i < glob.length && glob[i] !== ']'; i++) {
        const ch = glob[i] === '\\' && i + 1 < glob.length ? glob[++i] : glob[i];
        body += ch.replace(/[\\\][^]/, '\\$&');
    }
    if (i >= glob.length) return null;

    return { source: negated ? `[^/${body}]` : `(?!/)[${body}]`, end: i };
}

function globToRegexSource(glob) {
    let out = '';
    for (let i = 0; i < glob.length; i++) {
        const ch = glob[i];

        if (ch === '\\' && i + 1 < glob.length) {
            out += escapeRegex(glob[++i]);
        } else if (ch === '*') {
            let end = i;
            while (glob[end] === '*') end++;
            const wholeSegment = end - i > 1
                && (i === 0 || glob[i - 1] === '/')
                && (end === glob.length || glob[end] === '/');

            if (!wholeSegment) out += '[^/]*';
            else if (end === glob.length) out += '.*';
            else { out += '(?:[^/]*/)*'; end++; } // "**/" is zero or more folders.
            i = end - 1;
        } else if (ch === '?') {
            out += '[^/]';
        } else if (ch === '[') {
            const cls = readClass(glob, i);
            if (cls) { out += cls.source; i = cls.end; } else out += '\\[';
        } else {
            out += escapeRegex(ch);
        }
    }
    return out;
}

function parseRules(text) {
    const rules = [];
    for (let line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
        line = line.replace(/(?<!\\)[ \t]+$/, '');
        if (!line || line.startsWith('#')) continue;

        const negated = line.startsWith('!');
        if (negated) line = line.slice(1);

        const dirOnly = line.endsWith('/');
        line = line.replace(/\/+$/, '');

        // A slash anywhere else ties the pattern to the folder of its .gitignore.
        const anchored = line.includes('/');
        line = line.replace(/^\//, '');
        if (!line) continue;

        try {
            rules.push({ negated, dirOnly, anchored, regex: new RegExp(`^${globToRegexSource(line)}$`, FLAGS) });
        } catch (e) { /* Malformed pattern, such as "[z-a]": skipped. */ }
    }
    return rules;
}

/**
 * @param {string} file - Path of a .gitignore-style file.
 * @param {string} base - Folder of that file, relative to the repository top, ending in "/" (or "").
 * @returns {{base: string, rules: object[]}|null}
 */
function loadRules(file, base) {
    let text;
    try {
        text = fs.readFileSync(file, 'utf8');
    } catch (e) {
        // Fail loudly on anything else: silently skipping rules could leak ignored files.
        if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return null;
        throw new Error(`Cannot read ${file}: ${e.message}`);
    }
    const rules = parseRules(text);
    return rules.length ? { base, rules } : null;
}

function findRepositoryTop(dir) {
    for (let current = dir; ; current = path.dirname(current)) {
        if (fs.existsSync(path.join(current, '.git'))) return current;
        if (path.dirname(current) === current) return null;
    }
}

/**
 * Folder that holds info/exclude. In a linked worktree or a submodule,
 * ".git" is a file pointing to it.
 */
function findGitDirectory(top) {
    const dotGit = path.join(top, '.git');
    let pointer;
    try {
        pointer = fs.readFileSync(dotGit, 'utf8');
    } catch (e) {
        return dotGit; // The usual case: ".git" is the folder itself.
    }
    const gitDir = path.resolve(top, pointer.replace(/^gitdir:/, '').trim());
    try {
        // Linked worktrees share the main repository's info/exclude.
        return path.resolve(gitDir, fs.readFileSync(path.join(gitDir, 'commondir'), 'utf8').trim());
    } catch (e) {
        return gitDir; // A submodule keeps its own.
    }
}

/**
 * Rules that apply to `root` from above it, so scanning a subfolder of a
 * repository still honours the repository's .gitignore files.
 */
function loadParentRules(root) {
    const top = findRepositoryTop(root) || root;
    const segments = path.relative(top, root).split(path.sep).filter(Boolean);
    const layers = [];

    const exclude = loadRules(path.join(findGitDirectory(top), 'info', 'exclude'), '');
    if (exclude) layers.push(exclude);

    let dir = top;
    let base = '';
    for (const segment of segments) {
        const layer = loadRules(path.join(dir, '.gitignore'), base);
        if (layer) layers.push(layer);
        dir = path.join(dir, segment);
        base += `${segment}/`;
    }
    return { layers, base };
}

/** Deeper files win over shallower ones; inside a file, the last match wins. */
function isIgnored(layers, relativeToTop, name, isDir) {
    for (let l = layers.length - 1; l >= 0; l--) {
        const { base, rules } = layers[l];
        const relative = relativeToTop.slice(base.length);
        for (let r = rules.length - 1; r >= 0; r--) {
            const rule = rules[r];
            if (rule.dirOnly && !isDir) continue;
            if (rule.regex.test(rule.anchored ? relative : name)) return !rule.negated;
        }
    }
    return false;
}

module.exports = { loadRules, loadParentRules, isIgnored };
