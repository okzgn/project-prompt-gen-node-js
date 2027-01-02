# Changelog

## Unreleased

- **Renamed:** the installed command is now `project-prompt-gen` (before, `project-prompt`). If you installed it, run `npm install -g .` again in the cloned folder. npm leaves the old command in place, and it still works.
- **Fixed:** `.git/info/exclude` was not applied in linked worktrees and submodules, so files listed there could end up in the prompt.
- **Fixed:** in PowerShell, lists such as `--include=login,user` matched no folder with the installed command.
- **Fixed:** `--keep` accepts paths, like `--include` and `--restrict`, even inside a skipped folder (`--keep=node_modules/my-lib`), and warns when nothing matches. Before, a path did nothing.
- **Fixed:** an empty argument stops with a clear message. Before, it packed the current folder.
- **Safer:** newer OpenAI keys (service account and admin) and Slack tokens (`xapp-`, `xoxe-`) are redacted too.
- **Docs:** the README is reorganized around everyday use (quick start, copy to clipboard, recipes and a "something missing?" table), with every file type that is read. New Spanish version: [README.es.md](README.es.md).
- **Website:** `docs/` holds a site for GitHub Pages in English and Spanish, with search, light, dark and automatic themes, and its own typeface (Sheaf).
- **Internal:** tests moved to `tests/`, unused ignore entries and the `npm start` script removed.

## 1.3.0

Safer by default, easier to use, and covered by tests.

### Check these if you come from 1.2

| 1.2 | 1.3.0 |
| :--- | :--- |
| `.gitignore` was not read. | It is applied. Turn off with `--gitignore=false`. |
| `dist`, `build`, `venv` and others were read. | They are skipped. Bring one back with `--keep=<name>`. |
| `.env`-style and credential files could be read. | They are skipped, and known tokens are redacted. |
| Links to files and folders were followed. | They are not followed, and are listed in the report. |
| `--include` did nothing without `--restrict`. | On its own, it includes only those folders. |
| Unknown or incomplete options were ignored or crashed. | They stop with a clear message. |
| `--write=false` mixed messages into the output. | stdout has only the prompt; messages go to stderr. |
| The library function printed the project path to the console. | It prints nothing; `onReport` gives the details. |
| Paths in the prompt used `\` on Windows. | They use `/` on every system. |

### Added

- Give the folder directly: `project-prompt ../my-app`.
- `--help`, `--version`, `--keep`, `--gitignore`, `--allow-secrets`, and `--name value` syntax.
- A report of what was skipped and why, and a rough token count.
- `package.json` with the `project-prompt` command (`npm install -g .`).
- Tests (`npm test`).
- More languages, including `.mjs`, `.cjs`, C, C++, C#, Kotlin, Swift, Ruby and `Dockerfile`.
- `_prompts/` is created with its own `.gitignore`, so prompts are not committed by accident.

### Fixed

- Files containing ` ``` ` no longer break the Markdown.
- The project name was `"."` when packing the current folder.
- `package.json` and other configuration files appeared twice.
- Uppercase extensions such as `.JS` were ignored.
- Circular folder links repeated the same files many times.
- `--restrict` and `--include` accept paths and spaces after commas.
- The message for omitted folders said the opposite of what happened.
- `--out` keeps spaces and accents, and reports the name really used.
- Errors end with a non-zero exit code and no stack trace.
- `pnpm-lock.yaml` and `npm-shrinkwrap.json` are treated as lock files.
- UTF-16 files are read correctly; binary files are detected.

## 1.2

- First published version, later extended with `.hta` support.
