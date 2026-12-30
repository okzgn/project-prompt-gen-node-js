'use strict';

// Compares the built-in .gitignore support with what git itself says.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { generateProjectPrompt } = require('../core/default_to_str');
const { makeProject, addFiles, includedFiles } = require('./helpers');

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

const skip = spawnSync('git', ['--version']).status !== 0 && 'git is not installed';

/** A real repository, isolated from the git settings of whoever runs the tests. */
function makeRepository(t) {
    const root = makeProject(t);
    fs.rmdirSync(path.join(root, '.git'));
    const env = {
        ...process.env,
        GIT_CONFIG_GLOBAL: path.join(root, 'no-such-config'), GIT_CONFIG_NOSYSTEM: '1',
        GIT_AUTHOR_NAME: 'test', GIT_AUTHOR_EMAIL: 'test@example.invalid',
        GIT_COMMITTER_NAME: 'test', GIT_COMMITTER_EMAIL: 'test@example.invalid'
    };
    const git = (...args) => {
        const excludes = `core.excludesFile=${path.join(root, 'no-such-file')}`;
        const result = spawnSync('git', ['-c', excludes, ...args], { cwd: root, env, encoding: 'utf8' });
        assert.strictEqual(result.status, 0, result.stderr);
        return result.stdout;
    };
    git('init', '-q');
    return { root, git };
}

const untracked = output => output.split('\0').filter(name => name.endsWith('.js')).sort();

test('matches git', { skip }, t => {
    const { root, git } = makeRepository(t);
    addFiles(root, { ...RULES, ...Object.fromEntries(PATHS.map(name => [name, ''])) });

    const expected = untracked(git('ls-files', '--others', '--exclude-standard', '-z'));

    assert.ok(expected.length > 10 && expected.length < PATHS.length);
    assert.deepStrictEqual(includedFiles(generateProjectPrompt('', root)), expected);
});

test('applies info/exclude in a linked worktree, as git does', { skip }, t => {
    const { root, git } = makeRepository(t);
    const commit = git('commit-tree', git('write-tree').trim(), '-m', 'start').trim();
    git('worktree', 'add', '-q', '--detach', 'linked', commit);
    addFiles(root, { '.git/info/exclude': 'private.js\n', 'linked/private.js': '', 'linked/ok.js': '' });

    assert.deepStrictEqual(untracked(git('-C', 'linked', 'ls-files', '--others', '--exclude-standard', '-z')), ['ok.js']);
    assert.deepStrictEqual(includedFiles(generateProjectPrompt('', path.join(root, 'linked'))), ['ok.js']);
});

test('follows the ".git" file of a submodule', t => {
    const root = makeProject(t, {
        'modules/sub/info/exclude': 'private.js\n',
        'sub/.git': 'gitdir: ../modules/sub\n', 'sub/private.js': '', 'sub/ok.js': ''
    });
    assert.deepStrictEqual(includedFiles(generateProjectPrompt('', path.join(root, 'sub'))), ['ok.js']);
});
