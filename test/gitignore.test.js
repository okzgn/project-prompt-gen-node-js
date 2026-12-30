'use strict';

// Compares the built-in .gitignore support with what git itself says.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { generateProjectPrompt } = require('../core/default_to_str');
const { makeProject, includedFiles } = require('./helpers');

const RULES = {
    '.gitignore': [
        '# comment', '', 'exact.js', '/root-only.js', 'folder-only/', '*.tmp.js', '!keep.tmp.js',
        'docs/*.js', 'deep/**/cache.js', '**/anywhere.js', 'all/**', 'mid/**/end/',
        'file?.js', 'set[0-9].js', 'not[!a].js', '\\#hash.js', '\\!bang.js', 'trailing.js   ',
        'parent/', '!parent/child.js', 'glob/*', '!glob/keep.js', 'a*b*c.js', 'CaseTest.js'
    ].join('\n'),
    'nested/.gitignore': '!exact.js\n/local.js\ninner/x.js\n',
    '.git/info/exclude': 'excluded.js\n'
};

const PATHS = [
    'exact.js', 'sub/exact.js', 'nested/exact.js', 'root-only.js', 'sub/root-only.js',
    'folder-only/a.js', 'sub/folder-only/a.js', 'x/folder-only.js',
    'a.tmp.js', 'keep.tmp.js', 'docs/a.js', 'docs/sub/a.js', 'sub/docs/a.js',
    'deep/cache.js', 'deep/1/2/cache.js', 'other/cache.js', 'anywhere.js', 'q/r/anywhere.js',
    'all/one.js', 'all/two/three.js', 'mid/end/f.js', 'mid/x/y/end/f.js', 'mid/x/f.js',
    'file1.js', 'file10.js', 'set5.js', 'setx.js', 'nota.js', 'notb.js',
    '#hash.js', '!bang.js', 'trailing.js', 'parent/child.js', 'glob/keep.js', 'glob/drop.js', 'glob/sub/keep.js',
    'a1b2c.js', 'acb.js', 'casetest.js', 'local.js', 'nested/local.js', 'nested/sub/local.js',
    'nested/inner/x.js', 'nested/sub/inner/x.js', 'excluded.js', 'normal.js'
];

const hasGit = spawnSync('git', ['--version']).status === 0;

test('matches git', { skip: !hasGit && 'git is not installed' }, t => {
    const root = makeProject(t);
    fs.rmdirSync(path.join(root, '.git'));
    const git = (...args) => spawnSync('git', ['-c', `core.excludesFile=${path.join(root, 'no-such-file')}`, ...args], { cwd: root, encoding: 'utf8' });
    assert.strictEqual(git('init', '-q').status, 0);

    for (const [name, content] of Object.entries({ ...RULES, ...Object.fromEntries(PATHS.map(p => [p, ''])) })) {
        const file = path.join(root, name);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, content);
    }

    const expected = git('ls-files', '--others', '--exclude-standard', '-z').stdout
        .split('\0').filter(name => name.endsWith('.js')).sort();
    const actual = includedFiles(generateProjectPrompt('', root));

    assert.ok(expected.length > 10 && expected.length < PATHS.length);
    assert.deepStrictEqual(actual, expected);
});
