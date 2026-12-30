'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const CLI = path.join(__dirname, '..', 'index.js');

/** Creates a temporary project; it has a .git folder, so rules above it are not read. */
function makeProject(t, files = {}) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'prompt-test-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    fs.mkdirSync(path.join(root, '.git'));
    addFiles(root, files);
    return root;
}

function addFiles(root, files) {
    for (const [name, content] of Object.entries(files)) {
        const file = path.join(root, name);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, content);
    }
}

function run(cwd, ...args) {
    const result = spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: 'utf8' });
    return { code: result.status, stdout: result.stdout, stderr: result.stderr };
}

/** Paths of the files whose content is in the prompt. */
function includedFiles(prompt) {
    return [...prompt.matchAll(/^=+ FILE: (.+?) =+$/gm)].map(match => match[1]).sort();
}

module.exports = { makeProject, addFiles, run, includedFiles };
