'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { generateProjectPrompt } = require('../core/default_to_str');
const { makeProject, includedFiles } = require('./helpers');

function generate(root, { include, restrict, config, ...options } = {}) {
    let report;
    const prompt = generateProjectPrompt('', root, include, restrict, config, { ...options, onReport: r => { report = r; } });
    return { prompt, report, files: includedFiles(prompt) };
}

// Built in pieces, so that this file is not redacted when the tool scans itself.
const FAKE = {
    aws: 'AKIA' + 'ABCDEFGHIJKLMNOP',
    github: 'ghp_' + 'a'.repeat(36),
    openai: 'sk-' + 'svcacct-' + 'a1_-'.repeat(12),
    slack: 'xapp-' + '1-A0-123-abcdef',
    pem: ['-----BEGIN ', 'PRIVATE KEY-----\n', 'MIIEvQIBADAN'.repeat(6), '\n-----END ', 'PRIVATE KEY-----'].join('')
};

test('skips secret files but keeps env templates and source code', t => {
    const root = makeProject(t, {
        '.env': 'A=1', '.env.local': 'A=1', 'prod.env': 'A=1', '.env.example': 'A=',
        'credentials.json': '{}', 'config/secrets.yml': 'a: 1', 'service-account-key.json': '{}',
        'src/credentials.ts': 'export {}', '.github/workflows/secret-scanning.yml': 'on: push'
    });
    const { files, report } = generate(root);
    assert.deepStrictEqual(files, ['.env.example', '.github/workflows/secret-scanning.yml', 'src/credentials.ts']);
    assert.strictEqual(report.secretFiles.length, 6);
});

test('redacts known token formats and leaves placeholders alone', t => {
    const root = makeProject(t, {
        'a.js': `const k = "${FAKE.aws}";\nconst g = "${FAKE.github}";\n`,
        'b.js': `const o = "${FAKE.openai}";\nconst s = "${FAKE.slack}";\n`,
        'key.json': JSON.stringify({ key: FAKE.pem }),
        'db.js': `const a = "postgres://${'admin:hunter2'}@db/app";\n` + 'const b = `postgres://u:${password}@db/app`;\n',
        'pem.js': `const HEAD = '-----BEGIN ${'PRIVATE KEY'}-----';\nconst TAIL = '-----END ${'PRIVATE KEY'}-----';\n`
    });
    const { prompt, report } = generate(root);
    for (const secret of [FAKE.aws, FAKE.github, FAKE.openai, FAKE.slack, 'MIIEvQIBADAN', 'hunter2']) assert.ok(!prompt.includes(secret), secret);
    assert.ok(prompt.includes('${password}'));
    assert.ok(prompt.includes("const TAIL = '-----END"));
    assert.deepStrictEqual(report.redacted.map(item => item.file).sort(), ['a.js', 'b.js', 'db.js', 'key.json']);
});

test('does not mistake a port for a password, and stays fast on long text', t => {
    const url = 'http://localhost:3000?email=someone@example.com';
    const root = makeProject(t, { 'a.js': `get("${url}");\n`, 'b.js': 'a.'.repeat(50 * 1000) });
    const started = Date.now();
    const { prompt, report } = generate(root);
    assert.ok(prompt.includes(url));
    assert.deepStrictEqual(report.redacted, []);
    assert.ok(Date.now() - started < 5000);
});

test('allowSecrets turns both protections off', t => {
    const root = makeProject(t, { '.env': `K=${FAKE.aws}` });
    assert.ok(generate(root, { allowSecrets: true }).prompt.includes(FAKE.aws));
});

test('honours .gitignore, including nested files and negations', t => {
    const root = makeProject(t, {
        '.gitignore': 'private.js\nlogs/\n*.tmp.js\n!keep.tmp.js\n',
        'private.js': '', 'logs/a.js': '', 'x.tmp.js': '', 'keep.tmp.js': '',
        'sub/.gitignore': '/local.js\n', 'sub/local.js': '', 'sub/deep/local.js': ''
    });
    assert.deepStrictEqual(generate(root).files, ['keep.tmp.js', 'sub/deep/local.js']);
    assert.strictEqual(generate(root, { useGitignore: false }).files.length, 6);
});

test('honours the repository rules when scanning a subfolder', t => {
    const root = makeProject(t, {
        '.gitignore': 'secret.js\n/packages/api/generated/\n',
        'packages/api/secret.js': '', 'packages/api/generated/g.js': '', 'packages/api/ok.js': ''
    });
    assert.deepStrictEqual(generate(path.join(root, 'packages', 'api')).files, ['ok.js']);
});

test('skips dependencies and build output unless asked to keep them', t => {
    const root = makeProject(t, {
        '.gitignore': 'dist/\n',
        'dist/a.js': '', 'build/b.js': '', 'coverage/c.js': '', 'venv/d.py': '', 'node_modules/e.js': '',
        'package-lock.json': '{}', 'pnpm-lock.yaml': '', 'x.min.js': '', 'ok.js': ''
    });
    const plain = generate(root);
    assert.deepStrictEqual(plain.files, ['ok.js']);
    assert.ok(!plain.prompt.includes('x.min.js'));
    assert.deepStrictEqual(generate(root, { keep: ['dist', 'build'] }).files, ['build/b.js', 'dist/a.js', 'ok.js']);
});

test('--keep takes names or paths and reports what matched nothing', t => {
    const root = makeProject(t, { 'build/b.js': '', 'packages/app/build/g.js': '' });
    assert.deepStrictEqual(generate(root, { keep: ['packages/app/build'] }).files, ['packages/app/build/g.js']);
    assert.deepStrictEqual(generate(root, { keep: 'build' }).files, ['build/b.js', 'packages/app/build/g.js']);
    assert.deepStrictEqual(generate(root, { keep: ['bild'] }).report.unmatched.keep, ['bild']);
});

test('--keep reaches a folder inside a skipped one', t => {
    const root = makeProject(t, {
        '.gitignore': 'generated/\n', 'ok.js': '',
        'node_modules/my-lib/a.js': '', 'node_modules/other/b.js': '',
        'generated/api/c.js': '', 'generated/d.js': ''
    });
    const { files, prompt, report } = generate(root, { keep: ['node_modules/my-lib', 'generated/api', 'dist/none'] });
    assert.deepStrictEqual(files, ['generated/api/c.js', 'node_modules/my-lib/a.js', 'ok.js']);
    assert.ok(!prompt.includes('other') && !prompt.includes('d.js'));
    assert.deepStrictEqual(report.gitignored, ['generated/']);
    assert.deepStrictEqual(report.unmatched.keep, ['dist/none']);
});

test('reads common extensions in any case', t => {
    const names = ['a.mjs', 'b.cjs', 'C.JS', 'd.cs', 'e.c', 'Dockerfile', 'requirements.txt', 'f.kt'];
    const root = makeProject(t, Object.fromEntries([...names, 'notes.txt', 'img.png', 'x.constructor'].map(n => [n, 'x'])));
    assert.deepStrictEqual(generate(root).files, [...names].sort());
});

test('shows each configuration file once', t => {
    const root = makeProject(t, { 'package.json': '{}', 'src/extra.yml': 'a: 1' });
    const { prompt, files } = generate(root, { config: ['src/extra.yml'] });
    assert.deepStrictEqual(files, ['package.json', 'src/extra.yml']);
    assert.ok(prompt.indexOf('FILE: package.json') < prompt.indexOf('SOURCE CODE IN ROOT FOLDER'));
});

test('uses a fence longer than the backticks inside the file', t => {
    const root = makeProject(t, { 'doc.md': '````js\ncode\n````\n' });
    assert.ok(generate(root).prompt.includes('`````markdown\n````js\ncode\n````\n`````\n'));
});

test('uses the folder name as project name for relative paths', t => {
    const root = makeProject(t, { 'a.js': '' });
    const previous = process.cwd();
    process.chdir(root);
    try {
        assert.ok(generate('./').prompt.includes(`PROJECT: "${path.basename(root)}"`));
    } finally {
        process.chdir(previous);
    }
});

test('handles binary, UTF-16, CRLF and oversized files', t => {
    const root = makeProject(t, {
        'bin.js': Buffer.from([1, 0, 2]),
        'wide.ps1': Buffer.concat([Buffer.from([0xFF, 0xFE]), Buffer.from('Write-Host 1', 'utf16le')]),
        'crlf.js': 'a\r\nb\r\n',
        'big.js': 'x'.repeat(101 * 1024),
        'long.js': 'x\n'.repeat(3001)
    });
    const { prompt, report } = generate(root);
    assert.ok(prompt.includes('[CONTENT OF "bin.js" OMITTED: binary file]'));
    assert.ok(prompt.includes('```powershell\nWrite-Host 1\n```'));
    assert.ok(prompt.includes('```javascript\na\nb\n```'));
    assert.deepStrictEqual(report.oversized, ['big.js', 'long.js']);
});

test('does not follow links', t => {
    const root = makeProject(t, { 'a/f.js': '' });
    fs.symlinkSync(root, path.join(root, 'a', 'loop'), 'junction');
    const { files, report } = generate(root);
    assert.deepStrictEqual(files, ['a/f.js']);
    assert.deepStrictEqual(report.symlinks, ['a/loop']);

    fs.mkdirSync(path.join(root, 'node_modules'));
    for (const name of ['mine', 'other']) fs.symlinkSync(path.join(root, 'a'), path.join(root, 'node_modules', name), 'junction');
    assert.deepStrictEqual(generate(root, { keep: 'node_modules/mine' }).report.symlinks, ['a/loop', 'node_modules/mine']);
});

test('--restrict and --include', async t => {
    const root = makeProject(t, {
        'main.js': '', 'src/other/o.js': '', 'src/modules/loose.js': '',
        'src/modules/login/l.js': '', 'src/modules/login/forms/f.js': '',
        'src/modules/user/u.js': '', 'src/modules/pay/p.js': ''
    });
    const everything = generate(root).files;

    await t.test('restrict hides what is inside the folder', () => {
        const { files, prompt } = generate(root, { restrict: ['modules'] });
        assert.deepStrictEqual(files, ['main.js', 'src/other/o.js']);
        assert.ok(prompt.includes('[CONTENT OMITTED: "src/modules/pay/" is inside a restricted folder]'));
        assert.ok(prompt.includes('[CONTENT OMITTED: 1 file(s) directly inside the restricted folder "src/modules/"]'));
        assert.ok(prompt.includes('l.js'), 'the tree still shows everything');
    });

    await t.test('include re-admits folders inside a restricted one', () => {
        const { files } = generate(root, { restrict: ['modules'], include: ['login'] });
        assert.deepStrictEqual(files, ['main.js', 'src/modules/login/forms/f.js', 'src/modules/login/l.js', 'src/other/o.js']);
    });

    await t.test('include reaches a folder deeper than the restricted one', () => {
        const { files } = generate(root, { restrict: ['modules'], include: ['src/modules/login/forms'] });
        assert.deepStrictEqual(files, ['main.js', 'src/modules/login/forms/f.js', 'src/other/o.js']);
    });

    await t.test('include alone selects only those folders', () => {
        const { files } = generate(root, { include: ['login', 'src/other'] });
        assert.deepStrictEqual(files, ['src/modules/login/forms/f.js', 'src/modules/login/l.js', 'src/other/o.js']);
    });

    await t.test('paths work, with any slash', () => {
        assert.deepStrictEqual(generate(root, { restrict: ['.\\src\\modules\\'] }).files, ['main.js', 'src/other/o.js']);
    });

    await t.test('a pattern that matches nothing is reported', () => {
        const { files, report } = generate(root, { restrict: ['modulez'] });
        assert.deepStrictEqual(files, everything);
        assert.deepStrictEqual(report.unmatched.restrict, ['modulez']);
    });
});

test('rejects a missing folder', () => {
    assert.throws(() => generate('does-not-exist-here'), /does not exist/);
});
