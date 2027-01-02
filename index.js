#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const { generateProjectPrompt } = require('./core/default_to_str');
const { version } = require('./package.json');

const PROMPTS_DIR = '_prompts';

const OPTIONS = {
    target: 'string', out: 'string', instructions: 'string',
    include: 'list', restrict: 'list', keep: 'list',
    write: 'boolean', gitignore: 'boolean', 'allow-secrets': 'boolean',
    help: 'boolean', version: 'boolean'
};

const HELP = `Project Prompt Generator ${version}
Packs a codebase into a single Markdown prompt for LLMs.

Usage: project-prompt-gen [folder] [options]     (or: node index.js ...)

Examples
  project-prompt-gen                       Pack the current folder
  project-prompt-gen ../my-app             Pack another folder
  project-prompt-gen --include=login,user  Only the code of those folders
  project-prompt-gen --write=false         Print the prompt instead of saving it

Options
  --include=<a,b>        Include only the code of these folders (names or paths);
                         with --restrict, they are the exceptions
  --restrict=<a,b>       Leave out the code inside these folders (names or paths)
  --instructions=<text>  Text added at the end of the prompt
  --out=<name>           File name inside ${PROMPTS_DIR}/ (default: timestamped)
  --write=false          Print to stdout instead of saving a file
  --target=<folder>      Same as [folder]
  -h, --help             Show this help
  -v, --version          Show the version

What is skipped (change it only if you need to)
  --keep=<a,b>           Read skipped folders anyway (names or paths)
  --gitignore=false      Do not apply .gitignore rules
  --allow-secrets        Keep secret files and do not redact tokens
`;

class UsageError extends Error {}

/** Number of single-character edits between two words. */
function distance(a, b) {
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
        const next = [i];
        for (let j = 1; j <= b.length; j++) {
            next.push(Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
        }
        row = next;
    }
    return row[b.length];
}

function unknownOption(name) {
    const [best] = Object.keys(OPTIONS).sort((a, b) => distance(name, a) - distance(name, b));
    const hint = distance(name, best) <= 2 ? ` Did you mean --${best}?` : '';
    return new UsageError(`Unknown option --${name}.${hint}`);
}

/** Accepts "--key=value", "--key value" and the folder on its own. */
function parseArgs(argv) {
    const args = {};
    for (let i = 0; i < argv.length; i++) {
        const token = argv[i];
        if (token === '-h') { args.help = true; continue; }
        if (token === '-v') { args.version = true; continue; }

        const match = /^--([^=]+)(?:=([\s\S]*))?$/.exec(token);
        if (!match) {
            if (!token || token.startsWith('-') || args.target !== undefined) throw new UsageError(`Unexpected argument "${token}".`);
            args.target = token;
            continue;
        }

        const [, name, inline] = match;
        if (!Object.prototype.hasOwnProperty.call(OPTIONS, name)) throw unknownOption(name);
        const next = argv[i + 1];

        if (OPTIONS[name] === 'boolean') {
            let value = inline;
            if (value === undefined && /^(true|false)$/i.test(next)) value = argv[++i];
            if (value !== undefined && !/^(true|false)$/i.test(value)) throw new UsageError(`--${name} accepts only true or false.`);
            args[name] = value === undefined || value.toLowerCase() === 'true';
        } else if (OPTIONS[name] === 'list') {
            // The shell splits "--include a, b" into separate arguments, so take all of them.
            const values = inline === undefined ? [] : [inline];
            while (inline === undefined && i + 1 < argv.length && !argv[i + 1].startsWith('-')) values.push(argv[++i]);
            const items = values.join(',').split(',').map(item => item.trim()).filter(Boolean);
            if (!items.length) throw new UsageError(`--${name} requires a value.`);
            args[name] = (args[name] || []).concat(items);
        } else {
            let value = inline;
            if (value === undefined && next !== undefined && !next.startsWith('--')) value = argv[++i];
            if (value === undefined || (value === '' && name !== 'instructions')) throw new UsageError(`--${name} requires a value.`);
            if (name === 'target' && args.target !== undefined) throw new UsageError('Give the folder only once.');
            args[name] = value;
        }
    }
    return args;
}

/**
 * In PowerShell, the launcher that npm installs turns "--include=a,b" into "--include=a b".
 * So a name with spaces that matched no folder is read as several names.
 */
function splitJoinedNames(args, unmatched) {
    let changed = false;
    for (const [option, missing] of Object.entries(unmatched)) {
        if (!missing.some(name => name.includes(' '))) continue;
        args[option] = args[option].flatMap(name => missing.includes(name) ? name.split(/ +/) : name);
        changed = true;
    }
    return changed;
}

/** Keeps the name as written, replacing only what a file system cannot store. */
function toFileName(name) {
    let safe = name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').replace(/[. ]+$/, '');
    if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(safe)) safe = `_${safe}`;
    if (!safe) throw new UsageError(`"${name}" is not a valid file name for --out.`);
    return safe;
}

function writePrompt(fileName, prompt) {
    if (!fs.existsSync(PROMPTS_DIR)) {
        fs.mkdirSync(PROMPTS_DIR, { recursive: true });
        // Generated prompts contain source code: keep them out of version control.
        fs.writeFileSync(path.join(PROMPTS_DIR, '.gitignore'), '*\n');
    }
    const file = path.join(PROMPTS_DIR, fileName);
    fs.writeFileSync(file, prompt);
    return file;
}

/** What was skipped on purpose, and why. Goes to stderr, so stdout stays clean. */
function printReport(report) {
    const list = items => items.slice(0, 8).join(', ') + (items.length > 8 ? `, and ${items.length - 8} more` : '');
    const say = (label, items) => { if (items.length) console.error(`${label}: ${list(items)}`); };

    console.error(`Project: ${report.root}`);
    say('Warning: --include matched no folder', report.unmatched.include);
    say('Warning: --restrict matched no folder', report.unmatched.restrict);
    say('Warning: --keep matched no folder', report.unmatched.keep);
    say('Secret files excluded (--allow-secrets reads them)', report.secretFiles);
    say('Secrets redacted', report.redacted.map(item => `${item.file} (${item.kinds.join(', ')})`));
    say('Skipped by .gitignore (--gitignore=false reads them)', report.gitignored);
    say('Skipped folders (read them with --keep=<folder>)', report.skippedDirs);
    say('Links not followed', report.symlinks);
    say('Omitted for size', report.oversized);
    say('Warning: could not read', report.unreadable);
    if (!report.files) console.error('Warning: no file content was included.');
}

function main() {
    const args = parseArgs(process.argv.slice(2));
    if (args.help) return void process.stdout.write(HELP);
    if (args.version) return void console.log(version);

    const writeFile = args.write !== false;
    // Validated before scanning, to fail fast.
    const fileName = writeFile ? toFileName(args.out || `project_prompt_${Date.now()}.txt`) : null;

    let report;
    const pack = () => generateProjectPrompt(args.instructions, args.target || './', args.include, args.restrict, [], {
        useGitignore: args.gitignore !== false,
        allowSecrets: args['allow-secrets'] === true,
        keep: args.keep,
        onReport: result => { report = result; }
    });
    let prompt = pack();
    if (splitJoinedNames(args, report.unmatched)) prompt = pack();
    printReport(report);

    if (!writeFile) return void process.stdout.write(prompt);

    const file = writePrompt(fileName, prompt);
    const size = (Buffer.byteLength(prompt) / 1024).toFixed(2);
    console.log('---');
    console.log(`CREATED PROMPT FILE: ${file}`);
    console.log(`CREATED PROMPT SIZE: ${size} KB, about ${Math.ceil(prompt.length / 4)} tokens, ${report.files} file(s)`);
    console.log('---');
}

// Piping into a command that stops reading early is not an error.
process.stdout.on('error', error => {
    if (error.code !== 'EPIPE') throw error;
});

try {
    main();
} catch (error) {
    console.error(`Error: ${error.message}`);
    if (error instanceof UsageError) console.error('Run with --help to see the options.');
    process.exitCode = 1;
}
