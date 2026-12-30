# Project Prompt Generator

Turn a codebase into **one Markdown file** you can paste into any LLM chat: folder tree, source code and your instructions.

No dependencies. Nothing is sent anywhere. Version 1.3.0 ([what changed](CHANGELOG.md)).

---

## ⚡ Quick start

You need [Node.js](https://nodejs.org) 14 or newer.

```bash
git clone https://github.com/okzgn/project-prompt-gen-node-js.git
```

```bash
cd project-prompt-gen-node-js
```

```bash
node index.js ../my-app
```

The result is saved in `_prompts/`, in the folder you run the command from. Open it, copy it, paste it into your chat.

**Want a `project-prompt` command that works anywhere?** Install it from the cloned folder:

```bash
npm install -g .
```

Then run `project-prompt` inside any project. The examples below use that command; `node index.js` works the same.

---

## 🧭 Common tasks

| I want to… | Command |
| :--- | :--- |
| Pack the current folder | `project-prompt` |
| Pack another folder | `project-prompt ../backend-api` |
| Add my question at the end | `project-prompt --instructions="Find security bugs in the login"` |
| Send only some folders | `project-prompt --include=login,user` |
| Hide a big folder, except some parts | `project-prompt --restrict=modules --include=login` |
| Choose the file name | `project-prompt --out=backend.txt` |
| Print instead of saving | `project-prompt --write=false` |

---

## 🎛️ Options

`project-prompt [folder] [options]`. Options accept `--name=value` or `--name value`.

| Option | What it does | Default |
| :--- | :--- | :--- |
| `[folder]` or `--target=<folder>` | Project to pack. | Current folder |
| `--include=<a,b>` | Include only the code of these folders. With `--restrict`, they are the exceptions. | Everything |
| `--restrict=<a,b>` | Leave out the code inside these folders. | None |
| `--instructions=<text>` | Text added at the end of the prompt. | None |
| `--out=<name>` | File name inside `_prompts/`. | `project_prompt_<timestamp>.txt` |
| `--write=false` | Print to the terminal (stdout) instead of saving. | `true` |
| `--keep=<a,b>` | Read folders that are skipped by default or by `.gitignore`. | None |
| `--gitignore=false` | Do not apply `.gitignore` rules. | `true` |
| `--allow-secrets` | Keep secret files and do not redact tokens. | Off |
| `-h`, `--help` / `-v`, `--version` | Show help or version. | |

### How folder filters work

A plain name (`login`) matches **every** folder with that name. A path (`src/modules/login`) matches **one**, starting from the project folder.

With `--restrict=modules --include=login`:

```text
src/
├── modules/
│   ├── login/     ← code included
│   ├── payments/  ← listed in the tree, code left out
│   └── index.js   ← listed in the tree, code left out
└── app.js         ← code included
```

The tree always shows the whole project, so the LLM knows what exists even when it cannot see the code. Files such as `package.json` in the project folder are always included.

---

## 📦 What goes into the prompt

**Included:** JavaScript and TypeScript (including `.mjs`, `.cjs`), Python, Java, Kotlin, C, C++, C#, Go, Rust, Swift, Ruby, PHP, Dart, shell and PowerShell, HTML, CSS, Vue, Svelte, Astro, SQL, JSON, YAML, TOML, XML, Markdown, `Dockerfile`, `Makefile`, `requirements.txt` and similar.

**Left out:**

- Everything your `.gitignore` files exclude, including the ones above the folder you pack.
- Dependencies, build output and caches: `node_modules`, `vendor`, `dist`, `build`, `out`, `target`, `obj`, `coverage`, `venv`, `__pycache__`, `.next` and similar.
- Lock files, minified files (`.min.js`, `.min.css`), `LICENSE`.
- Links to other files or folders (they are never followed).
- Files over **100 KB** or **3,000 lines**, and binary files (a short note takes their place).

After each run you get a list of what was left out and why, with the option that brings it back when there is one.

---

## 🔒 Your secrets

Before you paste a prompt into an online service, check what is in it. The tool helps in three ways:

1. It applies your `.gitignore`.
2. It skips files made to hold credentials: `.env` files, `credentials.json`, `secrets.yml`, service account keys and similar. Templates such as `.env.example` are kept.
3. It replaces well-known keys with `[REDACTED …]`: private keys, AWS, GitHub, Google, Slack, Stripe, OpenAI, Anthropic and npm tokens, and passwords inside URLs.

This is a safety net, **not a guarantee**: a password written as plain text in your code is not detected.

---

## 📄 Output format

`````markdown
--- START OF PROJECT CONTEXT ---

PROJECT: "my-app"

--- PROJECT STRUCTURE ---
├── package.json
└── src
    └── app.js

--- CONFIGURATION FILES ---

================ FILE: package.json ================

```json
{ "name": "my-app" }
```
--------------------------------------------------

--- SOURCE CODE IN ROOT FOLDER ---

================ FOLDER: src ================

================ FILE: src/app.js ================

```javascript
console.log('hello');
```
--------------------------------------------------

================ END FOLDER: src ================

--- END OF PROJECT CONTEXT ---

Your instructions go here.
`````

**Windows PowerShell tip:** let the tool save the file (the default). Redirecting with `>` can corrupt the tree lines and accented characters.

---

## 🧩 Use it from your own code

```js
const { generateProjectPrompt } = require('./core/default_to_str');

const prompt = generateProjectPrompt(
    'Explain this project',   // instructions
    '../my-app',              // folder
    ['login'],                // include
    ['modules'],              // restrict
    [],                       // extra files for the configuration section
    { onReport: report => console.log(report) }
);
```

Options: `useGitignore` (default `true`), `allowSecrets` (`false`), `keep` (folder names) and `onReport`.

---

## 🛠️ Development

```text
index.js                  Command line: arguments, report, output file
core/default_to_str.js    Scans the project and writes the prompt
core/gitignore.js         .gitignore rules
core/secrets.js           Secret files and token redaction
test/                     Tests
```

```bash
npm test
```

Tests need Node.js 18 or newer and have no dependencies. One of them compares the `.gitignore` support with `git` itself. The global Git ignore file (`core.excludesFile`) is not read.

---

## 📝 License

[MIT](LICENSE). Copyright (c) 2026 [OKZGN](https://okzgn.com)
