# Project Prompt Generator

**English** · [Español](README.es.md) · [Website](https://okzgn.github.io/project-prompt-gen-node-js/)

Pack a whole project into **one text file** and paste it into any AI chat. No dependencies. It runs on your computer and sends nothing anywhere.

## ⚡ Quick start

You need [Node.js](https://nodejs.org) 14 or newer.

```bash
git clone https://github.com/okzgn/project-prompt-gen-node-js.git
cd project-prompt-gen-node-js
node index.js ../my-app
```

Change `../my-app` to your project folder. The result is saved in `_prompts/`: open it, copy everything and paste it into your chat.

**Use it from anywhere** (optional). Run this once, inside the cloned folder:

```bash
npm install -g .
```

Now `project-prompt-gen` works in any folder. Keep the cloned folder: the command runs from it, and `git pull` updates it. The examples below use `project-prompt-gen`; `node index.js` does the same.

**Copy without opening the file.** Save it with a fixed name (`--out=prompt.txt`), then:

```powershell
# Windows (PowerShell)
Get-Content -Raw -Encoding UTF8 _prompts/prompt.txt | Set-Clipboard
```

```bash
pbcopy < _prompts/prompt.txt                       # macOS
xclip -selection clipboard < _prompts/prompt.txt   # Linux
```

In PowerShell, let the tool save the file: redirecting with `>` can corrupt the tree lines and accented characters.

## 📋 What you get

1. The folder tree of your project.
2. The main configuration files, such as `package.json`.
3. The source code, file by file, formatted as Markdown.
4. Your instructions, at the end.

## 🧭 Recipes

| I want to… | Run |
| :--- | :--- |
| Pack the folder I am in | `project-prompt-gen` |
| Pack another folder | `project-prompt-gen ../backend-api` |
| Add my question at the end | `project-prompt-gen --instructions="Find security bugs in the login"` |
| Send only some folders | `project-prompt-gen --include=login,user` |
| Hide a big folder, except one part | `project-prompt-gen --restrict=modules --include=login` |
| Choose the file name | `project-prompt-gen --out=prompt.txt` |
| See it on screen without saving | `project-prompt-gen --write=false` |

## 🔍 Is something missing?

After each run, the tool lists what it skipped on purpose. Find the message here:

| Message | Why | To include it |
| :--- | :--- | :--- |
| `Secret files excluded` | The file is made to hold credentials. | `--allow-secrets` |
| `Secrets redacted` | A key or password was replaced. | `--allow-secrets` |
| `Skipped by .gitignore` | Your `.gitignore` excludes it. | `--gitignore=false`, or `--keep=<folder>` |
| `Skipped folders` | Dependencies, build output or caches. | `--keep=<folder>`, or just a part: `--keep=dist/api` |
| `Omitted for size` | Over 100 KB or 3,000 lines. | Not possible: split the file. |
| `Links not followed` | Links are never followed. | Run the tool on the real folder. |
| `matched no folder` | Misspelled, or inside a skipped folder. | Check the name, including capitals, or use `--keep`. |
| `no file content was included` | The filters left everything out, or no file type is supported. | Check the other messages. |
| *(no message)* | That file type is not read, or it is a lock or minified file. | See the list of types below. |

## 📁 Folder filters

With `--restrict=modules --include=login`:

```text
src/
├── modules/
│   ├── login/     ← code included
│   ├── payments/  ← only its name, in the tree
│   └── index.js   ← only its name, in the tree
└── app.js         ← code included
```

- `--include` alone: only the code of those folders.
- `--restrict` alone: hides the code inside those folders.
- Both: `--include` brings back parts of what `--restrict` hid.
- A name (`login`) matches every folder called that. A path (`src/modules/login`) matches only one. Capitals matter.
- Filters never change the tree, and never hide the main configuration files (`package.json`, `tsconfig.json` and similar).

## 🎛️ All options

`project-prompt-gen [folder] [options]`. Write `--name=value` or `--name value`.

| Option | What it does |
| :--- | :--- |
| `--include=<a,b>` | Only the code of these folders (or exceptions to `--restrict`). |
| `--restrict=<a,b>` | Hide the code inside these folders. |
| `--instructions=<text>` | Add text at the end of the prompt. |
| `--out=<name>` | File name inside `_prompts/` (default: timestamped). |
| `--write=false` | Print to the terminal instead of saving. |
| `--keep=<a,b>` | Read folders that are skipped by default or by `.gitignore`. |
| `--gitignore=false` | Do not apply `.gitignore`. |
| `--allow-secrets` | Include secret files and redact nothing. |
| `--target=<folder>` | Same as `[folder]`. |
| `-h`, `--help` · `-v`, `--version` | Help and version. |

## 🔒 Before you paste

The tool applies your `.gitignore`, skips credential files (`.env`, `credentials.json`, `secrets.yml`, service account keys…) and replaces the keys it recognizes with `[REDACTED …]`: private keys, AWS access key IDs (not the secret keys), GitHub, Google, Slack, Stripe (live), OpenAI, Anthropic and npm keys, and passwords inside URLs. Templates such as `.env.example` are kept.

**This is a safety net, not a guarantee.** A password written as plain text in your code is not detected: read the file before you paste it.

<details>
<summary><b>Which files are read</b></summary>

| Kind | Files |
| :--- | :--- |
| Web | `.js` `.mjs` `.cjs` `.jsx` `.ts` `.mts` `.cts` `.tsx` `.html` `.hta` `.css` `.scss` `.sass` `.less` `.vue` `.svelte` `.astro` |
| Languages | `.py` `.rb` `.php` `.lua` `.java` `.kt` `.kts` `.scala` `.gradle` `.c` `.h` `.cpp` `.cc` `.hpp` `.cs` `.go` `.rs` `.swift` `.dart` `.zig` `.ex` `.exs` `.sol` |
| Scripts | `.sh` `.ps1` `.bat` `.cmd` `.vbs` |
| Data, config and docs | `.json` `.yaml` `.yml` `.toml` `.xml` `.md` |
| Databases, APIs, infrastructure | `.sql` `.prisma` `.graphql` `.gql` `.proto` `.tf` |
| By name | `Dockerfile` `Containerfile` `Makefile` `CMakeLists.txt` `requirements.txt` `go.mod` `Gemfile` `Rakefile` `Jenkinsfile` `Procfile` and templates such as `.env.example` |

Left out: lock files, minified files (`.min.js`, `.min.css`), links, dependency, build and cache folders such as `node_modules`, `vendor`, `dist`, `build`, `coverage`, `venv` and `.next` ([full list](core/default_to_str.js)), and whatever `.gitignore` says. Binary files, and files over 100 KB or 3,000 lines, show a short note instead of their content. When you pack a subfolder, the repository's rules still apply. The global Git ignore file is not read.

</details>

<details>
<summary><b>Use it from your own code</b></summary>

```js
const { generateProjectPrompt } = require('./core/default_to_str');

const prompt = generateProjectPrompt(
    'Explain this project',   // instructions
    '../my-app',              // folder
    ['login'],                // include
    ['modules'],              // restrict
    [],                       // files to always read
    { onReport: report => console.log(report) }
);
```

Options: `useGitignore` (default `true`), `allowSecrets` (`false`), `keep` (folder names or paths) and `onReport`. It returns the prompt and prints nothing.

</details>

<details>
<summary><b>Contribute</b></summary>

| File | What it does |
| :--- | :--- |
| `index.js` | Command line: arguments, messages, output file |
| `core/default_to_str.js` | Scans the project and writes the prompt |
| `core/gitignore.js` | `.gitignore` rules |
| `core/secrets.js` | Secret files and redaction |
| `tests/` | Tests |
| `docs/` | The website; `docs/font/build.js` draws its typeface |

```bash
npm test
```

Tests need Node.js 18.13 or newer and no packages. Some compare the results with `git` and are skipped without it.

</details>

## 📝 License

[MIT](LICENSE) © 2026 [OKZGN](https://okzgn.com). What changed in each version: [CHANGELOG](CHANGELOG.md).
