# Changelog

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

### Added

- Give the folder directly: `project-prompt ../my-app`.
- `--help`, `--version`, `--keep`, `--gitignore`, `--allow-secrets`, and `--name value` syntax.
- A report of what was left out, and a rough token count.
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
