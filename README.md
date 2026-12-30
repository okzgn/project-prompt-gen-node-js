# Project Prompt Generator

Turn a codebase into **one text file** you can paste into any LLM chat: folder tree, source code and your instructions, formatted as Markdown.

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
| `--keep=<a,b>` | Read these folders even if they are skipped by default or by `.gitignore`. | None |
| `--gitignore=false` | Do not apply `.gitignore` rules. | `true` |
| `--allow-secrets` | Keep secret files and do not redact tokens. | Off |
| `-h`, `--help` / `-v`, `--version` | Show help or version. | |

### How folder filters work

`--include`, `--restrict` and `--keep` take folder names or paths. A plain name (`login`) matches **every** folder with that name. A path (`src/modules/login`) matches **one**, starting from the project folder.

With `--restrict=modules --include=login`:

```text
src/
├── modules/
│   ├── login/     ← code included
│   ├── payments/  ← listed in the tree, code left out
│   └── index.js   ← listed in the tree, code left out
└── app.js         ← code included
```

The folder filters never change the tree, so the LLM knows what exists even when it cannot see the code. They also never hide `package.json`, `tsconfig.json`, `angular.json`, `ionic.config.json` or `config.xml` in the project folder.

---

## 📦 What goes into the prompt

**Included**, by extension (upper or lower case):

| Kind | Files |
| :--- | :--- |
| Web | `.js` `.mjs` `.cjs` `.jsx` `.ts` `.mts` `.cts` `.tsx` `.html` `.hta` `.css` `.scss` `.sass` `.less` `.vue` `.svelte` `.astro` |
| Languages | `.py` `.rb` `.php` `.lua` `.java` `.kt` `.kts` `.scala` `.gradle` `.c` `.h` `.cpp` `.cc` `.hpp` `.cs` `.go` `.rs` `.swift` `.dart` `.zig` `.ex` `.exs` `.sol` |
| Scripts | `.sh` `.ps1` `.bat` `.cmd` `.vbs` |
| Data, config and docs | `.json` `.yaml` `.yml` `.toml` `.xml` `.md` |
| Databases, APIs, infrastructure | `.sql` `.prisma` `.graphql` `.gql` `.proto` `.tf` |
| By name | `Dockerfile` `Containerfile` `Makefile` `CMakeLists.txt` `requirements.txt` `go.mod` `Gemfile` `Rakefile` `Jenkinsfile` `Procfile` and env templates such as `.env.example` |

**Left out:**

- Every other file type.
- Everything your `.gitignore` files exclude. When you pack a subfolder, the repository's rules still apply. The global Git ignore file (`core.excludesFile`) is not read.
- Dependencies, build output and caches, such as `node_modules`, `vendor`, `dist`, `build`, `coverage`, `venv` and `.next` (the full list is at the top of [core/default_to_str.js](core/default_to_str.js)).
- Lock files and minified files (`.min.js`, `.min.css`).
- Links to other files or folders (they are never followed).
- Files over **100 KB** or **3,000 lines**, and binary files (a short note takes their place).

After each run you get a report of what was skipped on purpose (secret files, `.gitignore` matches, ignored folders, links and oversized files), with the option that brings it back when there is one.

---

## 🔒 Your secrets

Before you paste a prompt into an online service, check what is in it. The tool helps in three ways:

1. It applies your `.gitignore`.
2. It skips files made to hold credentials: `.env` files, `credentials.json`, `secrets.yml`, service account keys and similar. Templates such as `.env.example` are kept.
3. It replaces what it recognizes with `[REDACTED …]`: private keys, AWS access key IDs, GitHub, Google, Slack, Stripe (live), OpenAI, Anthropic and npm keys, and passwords inside URLs.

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
    [],                       // extra files to read, even if a filter would skip them
    { onReport: report => console.log(report) }
);
```

Options: `useGitignore` (default `true`), `allowSecrets` (`false`), `keep` (folder names or paths) and `onReport`.

---

## 🛠️ Development

```text
index.js                  Command line: arguments, report, output file
core/default_to_str.js    Scans the project and writes the prompt
core/gitignore.js         .gitignore rules
core/secrets.js           Secret files and token redaction
tests/                    Tests
```

```bash
npm test
```

Tests need Node.js 18.13 or newer and have no dependencies. Some compare the `.gitignore` support with `git` itself and are skipped if `git` is not installed.

---

## 📝 License

[MIT](LICENSE). Copyright (c) 2026 [OKZGN](https://okzgn.com)
