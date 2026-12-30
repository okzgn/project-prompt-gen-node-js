'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { makeProject, run, includedFiles } = require('./helpers');

const FILES = { 'a.js': 'a', 'app/b.js': 'b', 'login/l.js': 'l', 'user/u.js': 'u' };

const prompts = root => {
    const dir = path.join(root, '_prompts');
    return fs.existsSync(dir) ? fs.readdirSync(dir).filter(name => name !== '.gitignore') : [];
};

test('writes a prompt file in a folder that git ignores', t => {
    const root = makeProject(t, FILES);
    const result = run(root);
    assert.strictEqual(result.code, 0);
    assert.strictEqual(prompts(root).length, 1);
    assert.strictEqual(fs.readFileSync(path.join(root, '_prompts', '.gitignore'), 'utf8'), '*\n');
    assert.match(result.stdout, /CREATED PROMPT FILE: _prompts/);
});

test('--write=false prints only the prompt to stdout', t => {
    const root = makeProject(t, FILES);
    for (const args of [['--write=false'], ['--write', 'false']]) {
        const result = run(root, ...args);
        assert.ok(result.stdout.startsWith('--- START OF PROJECT CONTEXT ---'));
        assert.ok(!result.stdout.includes(root));
        assert.deepStrictEqual(prompts(root), []);
    }
});

test('accepts "--key value" and lists split by the shell', t => {
    const root = makeProject(t, FILES);
    const result = run(path.dirname(root), '--target', root, '--write=false', '--include', 'login', 'user');
    assert.deepStrictEqual(includedFiles(result.stdout), ['login/l.js', 'user/u.js']);
    const spaced = run(root, '--write=false', '--include=login, user');
    assert.deepStrictEqual(includedFiles(spaced.stdout), ['login/l.js', 'user/u.js']);
});

test('reads lists joined with spaces by the PowerShell launcher of npm', t => {
    const root = makeProject(t, { ...FILES, 'my docs/d.js': 'd' });
    const files = (...args) => includedFiles(run(root, '--write=false', ...args).stdout);
    assert.deepStrictEqual(files('--include=login user'), ['login/l.js', 'user/u.js']);
    assert.deepStrictEqual(files('--restrict', 'login user'), ['a.js', 'app/b.js', 'my docs/d.js']);
    assert.deepStrictEqual(files('--include=my docs'), ['my docs/d.js'], 'a real name with spaces wins');
    assert.match(run(root, '--write=false', '--include=login usr').stderr, /--include matched no folder: usr/);
});

test('takes the folder on its own, only once', t => {
    const root = makeProject(t, FILES);
    const result = run(path.dirname(root), root, '--write=false', '--include=login');
    assert.deepStrictEqual(includedFiles(result.stdout), ['login/l.js']);
    for (const args of [[root, root], [root, `--target=${root}`], [`--target=${root}`, root]]) {
        assert.strictEqual(run(root, ...args).code, 1, args.join(' '));
    }
});

test('suggests the option you probably meant', t => {
    const root = makeProject(t, FILES);
    assert.match(run(root, '--taget=x').stderr, /Did you mean --target\?/);
    assert.ok(!run(root, '--banana').stderr.includes('Did you mean'));
});

test('appends the instructions', t => {
    const root = makeProject(t, FILES);
    const result = run(root, '--write=false', '--instructions=Use a=b.\nThanks');
    assert.ok(result.stdout.endsWith('--- END OF PROJECT CONTEXT ---\n\nUse a=b.\nThanks\n'));
});

test('--help and --version write nothing', t => {
    const root = makeProject(t, FILES);
    assert.match(run(root, '--help').stdout, /Usage:/);
    assert.match(run(root, '-h').stdout, /Usage:/);
    assert.match(run(root, '--version').stdout, /^\d+\.\d+\.\d+/);
    assert.deepStrictEqual(prompts(root), []);
});

test('rejects bad arguments without a stack trace', t => {
    const root = makeProject(t, FILES);
    const cases = [
        ['--taget=x'], ['-x'], [''], ['--target'], ['--include'], ['--out'], ['--out=..'],
        ['--instructions'], ['--write=maybe'], ['--target=nope'], ['--target=a.js']
    ];
    for (const args of cases) {
        const result = run(root, ...args);
        assert.strictEqual(result.code, 1, args.join(' '));
        assert.match(result.stderr, /^Error: /, args.join(' '));
        assert.ok(!result.stderr.includes('    at '), args.join(' '));
    }
    assert.deepStrictEqual(prompts(root), []);
});

test('--out keeps the name and reports the one really used', t => {
    const root = makeProject(t, FILES);
    assert.match(run(root, '--out=análisis final.txt').stdout, /análisis final\.txt/);
    assert.match(run(root, '--out=../x.txt').stdout, /\.\.-x\.txt/);
    assert.deepStrictEqual(prompts(root).sort(), ['..-x.txt', 'análisis final.txt']);
});

test('reports what was left out on stderr', t => {
    const root = makeProject(t, { ...FILES, '.env': 'A=1', 'dist/d.js': '' });
    const result = run(root, '--write=false', '--restrict=nothing', '--keep=nowhere');
    assert.match(result.stderr, /Secret files excluded \(--allow-secrets reads them\): \.env/);
    assert.match(result.stderr, /--keep=<folder>\): dist/);
    assert.match(result.stderr, /--restrict matched no folder: nothing/);
    assert.match(result.stderr, /--keep matched no folder: nowhere/);
});
