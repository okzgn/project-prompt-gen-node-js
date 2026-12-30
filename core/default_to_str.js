'use strict';

const fs = require('fs');
const path = require('path');
const { loadRules, loadParentRules, isIgnored } = require('./gitignore');
const { isSecretFile, redact } = require('./secrets');

// --- STATIC CFG ---
const MAX_FILE_BYTES = 100 * 1024;
const MAX_FILE_LINES = 3000;

// Dependencies, build output, caches and tool folders.
const IGNORED_DIRS = new Set([
    '_prompts', '.git', 'node_modules', 'vendor',
    'dist', 'build', 'out', 'target', 'obj', 'coverage',
    '.next', '.nuxt', '.svelte-kit', '.output', '.angular', '.turbo', '.parcel-cache', '.cache', '.tmp', '.sourcemaps',
    '.env', '.venv', 'venv', '__pycache__', '.pytest_cache', '.mypy_cache',
    '.gradle', '.dart_tool', '.terraform', '.yarn', '.vscode', '.idea', '.vs'
]);
// Skipped without mentioning it in the report.
const QUIET_DIRS = new Set([ '_prompts', '.git', 'node_modules', '.vscode', '.idea', '.vs' ]);

// Lock files with a readable extension (lower case). Other files are left out by not being listed below.
const LOCK_FILES = new Set([ 'package-lock.json', 'npm-shrinkwrap.json', 'pnpm-lock.yaml', 'packages.lock.json' ]);
const MINIFIED = /\.min\.(js|mjs|cjs|css)$/;

const LANG_BY_EXTENSION = new Map(Object.entries({
    js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'jsx',
    ts: 'typescript', mts: 'typescript', cts: 'typescript', tsx: 'tsx',
    json: 'json', yaml: 'yaml', yml: 'yaml', toml: 'toml', xml: 'xml',
    html: 'html', hta: 'html', css: 'css', scss: 'scss', sass: 'sass', less: 'less',
    vue: 'vue', svelte: 'svelte', astro: 'astro',
    md: 'markdown', env: 'properties',
    py: 'python', rb: 'ruby', php: 'php', lua: 'lua',
    java: 'java', kt: 'kotlin', kts: 'kotlin', scala: 'scala', gradle: 'groovy',
    c: 'c', h: 'c', cpp: 'cpp', cc: 'cpp', hpp: 'cpp', cs: 'csharp',
    go: 'go', rs: 'rust', swift: 'swift', dart: 'dart', zig: 'zig', ex: 'elixir', exs: 'elixir', sol: 'solidity',
    sh: 'bash', ps1: 'powershell', bat: 'batch', cmd: 'batch', vbs: 'vbscript',
    sql: 'sql', prisma: 'prisma', graphql: 'graphql', gql: 'graphql', proto: 'protobuf', tf: 'hcl'
}));
// Lower case. Files known by their whole name.
const LANG_BY_NAME = new Map(Object.entries({
    dockerfile: 'dockerfile', containerfile: 'dockerfile', makefile: 'makefile',
    'cmakelists.txt': 'cmake', 'requirements.txt': 'text', 'go.mod': 'go',
    gemfile: 'ruby', rakefile: 'ruby', jenkinsfile: 'groovy', procfile: 'yaml'
}));

const DEFAULT_CONFIG_FILES = [ 'package.json', 'tsconfig.json', 'ionic.config.json', 'angular.json', 'config.xml' ];

/** Markdown tag for a file, or null if the file is not part of the context. */
function languageOf(name) {
    const lower = name.toLowerCase();
    if (LOCK_FILES.has(lower) || MINIFIED.test(lower)) return null;
    if (LANG_BY_NAME.has(lower)) return LANG_BY_NAME.get(lower);
    if (/^\.env(\..+)?$/.test(lower)) return 'properties';
    return LANG_BY_EXTENSION.get(path.extname(lower).slice(1))
        || (lower.startsWith('dockerfile.') ? 'dockerfile' : null);
}

// --- FOLDER FILTERS ---

/** A plain name matches any folder with that name; a path matches from the root. */
function toPatterns(list) {
    return [].concat(list || [])
        .map(item => {
            const given = String(item).trim();
            const value = given.replace(/\\/g, '/').replace(/^(\.\/)+/, '').replace(/^\/+|\/+$/g, '');
            return { given, value, isPath: value.includes('/'), hit: false };
        })
        .filter(pattern => pattern.value);
}

function matches(patterns, name, relativePath) {
    let found = false;
    for (const pattern of patterns) {
        if (pattern.value === (pattern.isPath ? relativePath : name)) {
            pattern.hit = true;
            found = true;
        }
    }
    return found;
}

function filterNote(include, restrict) {
    const names = list => list.map(pattern => pattern.value).join(', ');
    if (restrict.length) {
        return `NOTE: source code is filtered. Restricted folders: ${names(restrict)}.`
            + (include.length ? ` Re-admitted: ${names(include)}.` : '');
    }
    return include.length ? `NOTE: source code is filtered. Only these folders are included: ${names(include)}.` : '';
}

// --- SCAN ---

/**
 * Walks the project once, so the tree and the file contents always agree.
 * onlyKept: inside a skipped folder, crossed just to reach the --keep folders in it.
 */
function scan(dir, relativeDir, layers, ctx, onlyKept = false) {
    let names;
    try {
        names = fs.readdirSync(dir);
    } catch (e) {
        if (!relativeDir) throw e;
        ctx.report.unreadable.push(`${relativeDir}/`);
        return [];
    }

    if (ctx.useGitignore && names.includes('.gitignore')) {
        const own = loadRules(path.join(dir, '.gitignore'), ctx.gitBase + (relativeDir ? `${relativeDir}/` : ''));
        if (own) layers = layers.concat(own);
    }

    const nodes = [];
    for (const name of names.sort()) {
        const fullPath = path.join(dir, name);
        const rel = relativeDir ? `${relativeDir}/${name}` : name;

        let stat;
        try { stat = fs.lstatSync(fullPath); } catch (e) { ctx.report.unreadable.push(rel); continue; }

        // Links are never followed: they can loop or point outside the project.
        if (stat.isSymbolicLink()) {
            const asked = matches(ctx.keep, name, rel);
            const skipped = onlyKept || IGNORED_DIRS.has(name) || isIgnored(layers, ctx.gitBase + rel, name, false);
            if (asked || !skipped) ctx.report.symlinks.push(rel);
            continue;
        }

        const isDir = stat.isDirectory();
        if (!isDir && !stat.isFile()) continue;

        const kept = isDir && matches(ctx.keep, name, rel);
        let skipped = onlyKept && !kept;
        if (!kept && !skipped) {
            if (isDir && IGNORED_DIRS.has(name)) {
                skipped = true;
                if (!QUIET_DIRS.has(name)) ctx.report.skippedDirs.push(rel);
            } else if (isIgnored(layers, ctx.gitBase + rel, name, isDir)) {
                skipped = true;
                ctx.report.gitignored.push(isDir ? `${rel}/` : rel);
            }
        }
        const leadsToKept = isDir && ctx.keep.some(pattern => pattern.value.startsWith(`${rel}/`));
        if (skipped && !leadsToKept) continue;

        if (isDir) {
            const children = scan(fullPath, rel, layers, ctx, skipped);
            if (skipped && !children.length) continue;
            nodes.push({
                isDir, name, rel, children,
                restricted: matches(ctx.restrict, name, rel),
                included: matches(ctx.include, name, rel)
            });
        } else if (!ctx.allowSecrets && isSecretFile(name)) {
            ctx.report.secretFiles.push(rel);
        } else {
            const lang = languageOf(name);
            if (lang) nodes.push({ isDir, name, rel, lang, path: fullPath, size: stat.size });
        }
    }
    return nodes;
}

// --- RENDER ---

/** Generates the visual directory tree. */
function renderTree(nodes, prefix = '') {
    return nodes.map((node, index) => {
        const isLast = index === nodes.length - 1;
        const line = `${prefix}${isLast ? '└── ' : '├── '}${node.name}\n`;
        return node.isDir ? line + renderTree(node.children, prefix + (isLast ? '    ' : '│   ')) : line;
    }).join('');
}

/** Returns the text of a file, or null if it is binary. */
function decode(buffer) {
    if (buffer[0] === 0xFF && buffer[1] === 0xFE) return buffer.toString('utf16le', 2);
    if (buffer[0] === 0xFE && buffer[1] === 0xFF && buffer.length % 2 === 0) {
        return Buffer.from(buffer.subarray(2)).swap16().toString('utf16le');
    }
    const text = buffer.toString('utf8');
    return text.includes('\u0000') ? null : text.replace(/^\uFEFF/, '');
}

/** Markdown formatting of one file. */
function renderFile(file, ctx) {
    const omitted = reason => `\n[CONTENT OF "${file.rel}" OMITTED${reason}]\n`;
    const tooBig = () => {
        ctx.report.oversized.push(file.rel);
        return omitted(' DUE TO EXCESSIVE SIZE (>100KB or >3000 lines)');
    };
    if (file.size > MAX_FILE_BYTES) return tooBig();

    let text;
    try {
        text = decode(fs.readFileSync(file.path));
    } catch (e) {
        ctx.report.unreadable.push(file.rel);
        return omitted(': the file could not be read');
    }
    if (text === null) return omitted(': binary file');

    text = text.replace(/\r\n?/g, '\n').replace(/\n$/, '');
    if (text.split('\n').length > MAX_FILE_LINES) return tooBig();

    if (!ctx.allowSecrets) {
        const result = redact(text);
        if (result.kinds.length) ctx.report.redacted.push({ file: file.rel, kinds: result.kinds });
        text = result.text;
    }

    // The fence must be longer than any run of backticks inside the file.
    const longest = (text.match(/`+/g) || []).reduce((max, run) => Math.max(max, run.length), 0);
    const fence = '`'.repeat(Math.max(3, longest + 1));

    ctx.report.files++;
    return `\n================ FILE: ${file.rel} ================\n\n${fence}${file.lang}\n${text}\n${fence}\n${'-'.repeat(50)}\n`;
}

/**
 * Renders the source code of a folder.
 * state.hidden:    code here is filtered out.
 * state.forced:    an --include folder re-admitted it.
 * state.container: this is a --restrict folder, so say what was left out.
 */
function renderSource(nodes, folder, state, ctx) {
    let content = '';
    let hiddenFiles = 0;

    for (const node of nodes) {
        if (!node.isDir) {
            if (ctx.used.has(node.rel)) continue;
            if (state.forced || !state.hidden) content += renderFile(node, ctx);
            else hiddenFiles++;
            continue;
        }

        const forced = state.forced || node.included;
        const hidden = state.hidden || node.restricted;
        const container = node.restricted && !forced;
        const body = renderSource(node.children, node.rel, { forced, hidden, container }, ctx);

        if (body) {
            let label = container ? 'SPECIAL FOLDER' : 'FOLDER';
            if (node.included && state.hidden && !state.forced) label = 'ALLOWED FOLDER';
            content += `\n================ ${label}: ${node.rel} ================\n`;
            content += body;
            content += `\n================ END ${label}: ${node.rel} ================\n`;
        } else if (state.container) {
            content += `\n[CONTENT OMITTED: "${node.rel}/" is inside a restricted folder]\n`;
        }
    }

    if (state.container && hiddenFiles) {
        content += `\n[CONTENT OMITTED: ${hiddenFiles} file(s) directly inside the restricted folder "${folder}/"]\n`;
    }
    return content;
}

/**
 * Main exported function
 * @param {string} instructions - Custom instructions appended to prompt output.
 * @param {string} rootPath - Project root directory path.
 * @param {string|string[]} folderToInclude - Folders to include, by name or relative path (e.g. ['login']).
 *        Without restrictedFolders, only their code is included; with them, they are the exceptions.
 * @param {string|string[]} restrictedFolders - Folders whose content is left out (e.g. ['modules']).
 * @param {string[]} cfgFiles - Additional files to show in the configuration section.
 * @param {object} [options]
 * @param {boolean} [options.useGitignore=true] - Skip what .gitignore files exclude.
 * @param {boolean} [options.allowSecrets=false] - Keep secret files and do not redact tokens.
 * @param {string|string[]} [options.keep] - Folders, by name or relative path, to read even if skipped
 *        by default or by .gitignore.
 * @param {function} [options.onReport] - Receives what was included, skipped and redacted.
 * @returns {string} The prompt.
 */
function generateProjectPrompt(instructions = '', rootPath = './', folderToInclude = [], restrictedFolders = [], cfgFiles = [], options = {}) {
    const absolutePath = path.resolve(rootPath);
    let rootStat;
    try {
        rootStat = fs.statSync(absolutePath);
    } catch (e) {
        throw new Error(`The specified path does not exist: ${absolutePath}`);
    }
    if (!rootStat.isDirectory()) {
        throw new Error(`The specified path is not a folder: ${absolutePath}`);
    }

    const useGitignore = options.useGitignore !== false;
    const parent = useGitignore ? loadParentRules(absolutePath) : { layers: [], base: '' };

    // All state lives here (no global variables).
    const ctx = {
        useGitignore,
        allowSecrets: options.allowSecrets === true,
        gitBase: parent.base,
        keep: toPatterns(options.keep),
        include: toPatterns(folderToInclude),
        restrict: toPatterns(restrictedFolders),
        used: new Set(),
        report: {
            root: absolutePath, files: 0, secretFiles: [], redacted: [], gitignored: [],
            skippedDirs: [], symlinks: [], oversized: [], unreadable: [], unmatched: {}
        }
    };

    const projectName = path.basename(absolutePath) || absolutePath;
    const rootRestricted = matches(ctx.restrict, projectName, '');
    const nodes = scan(absolutePath, '', parent.layers, ctx);

    // Header and tree
    let prompt = `--- START OF PROJECT CONTEXT ---\n\nPROJECT: "${projectName}"\n\n`;
    prompt += `--- PROJECT STRUCTURE ---\n${renderTree(nodes)}\n`;

    // Configuration
    prompt += `--- CONFIGURATION FILES ---\n`;
    for (const name of DEFAULT_CONFIG_FILES) {
        const node = nodes.find(item => !item.isDir && item.name === name);
        if (!node) continue;
        prompt += renderFile(node, ctx);
        ctx.used.add(node.rel);
    }
    // Files asked for by the caller are read even if a filter would skip them.
    for (const file of [].concat(cfgFiles || [])) {
        const filePath = path.resolve(absolutePath, file);
        const rel = path.relative(absolutePath, filePath).split(path.sep).join('/');
        if (ctx.used.has(rel) || !fs.existsSync(filePath)) continue;
        const stat = fs.statSync(filePath);
        if (!stat.isFile()) continue;
        prompt += renderFile({ rel, path: filePath, size: stat.size, lang: languageOf(path.basename(filePath)) || '' }, ctx);
        ctx.used.add(rel);
    }

    // Source code
    prompt += `\n--- SOURCE CODE IN ROOT FOLDER ---\n`;
    const note = filterNote(ctx.include, ctx.restrict);
    if (note) prompt += `\n${note}\n`;
    const onlyIncluded = !ctx.restrict.length && ctx.include.length > 0;
    prompt += renderSource(nodes, projectName, { forced: false, hidden: rootRestricted || onlyIncluded, container: rootRestricted }, ctx);

    prompt += `\n--- END OF PROJECT CONTEXT ---\n\n`;
    if (instructions) prompt += `${instructions}\n`;

    const unmatched = patterns => patterns.filter(pattern => !pattern.hit).map(pattern => pattern.given);
    ctx.report.unmatched = { include: unmatched(ctx.include), restrict: unmatched(ctx.restrict), keep: unmatched(ctx.keep) };
    if (options.onReport) options.onReport(ctx.report);

    return prompt;
}

module.exports = { generateProjectPrompt };
