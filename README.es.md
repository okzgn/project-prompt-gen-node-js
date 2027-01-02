# Project Prompt Generator

[English](README.md) · **Español** · [Sitio web](https://okzgn.github.io/project-prompt-gen-node-js/es/)

Empaqueta un proyecto entero en **un solo archivo de texto** y pégalo en cualquier chat de IA. Sin dependencias. Se ejecuta en tu computadora y no envía nada a ningún sitio.

## ⚡ Inicio rápido

Necesitas [Node.js](https://nodejs.org) 14 o superior.

```bash
git clone https://github.com/okzgn/project-prompt-gen-node-js.git
cd project-prompt-gen-node-js
node index.js ../mi-app
```

Cambia `../mi-app` por la carpeta de tu proyecto. El resultado se guarda en `_prompts/`: ábrelo, cópialo completo y pégalo en tu chat.

**Úsalo desde cualquier lugar** (opcional). Ejecuta esto una sola vez, dentro de la carpeta clonada:

```bash
npm install -g .
```

Ahora `project-prompt-gen` funciona en cualquier carpeta. Conserva la carpeta clonada: el comando se ejecuta desde ella y se actualiza con `git pull`. Los ejemplos de abajo usan `project-prompt-gen`; `node index.js` hace lo mismo.

**Cópialo sin abrir el archivo.** Guárdalo con un nombre fijo (`--out=prompt.txt`) y luego:

```powershell
# Windows (PowerShell)
Get-Content -Raw -Encoding UTF8 _prompts/prompt.txt | Set-Clipboard
```

```bash
pbcopy < _prompts/prompt.txt                       # macOS
xclip -selection clipboard < _prompts/prompt.txt   # Linux
```

En PowerShell, deja que la herramienta guarde el archivo: redirigir con `>` puede dañar las líneas del árbol y los acentos.

## 📋 Qué obtienes

1. El árbol de carpetas de tu proyecto.
2. Los archivos de configuración principales, como `package.json`.
3. El código fuente, archivo por archivo, con formato Markdown.
4. Tus instrucciones, al final.

## 🧭 Recetas

| Quiero… | Ejecuta |
| :--- | :--- |
| Empaquetar la carpeta actual | `project-prompt-gen` |
| Empaquetar otra carpeta | `project-prompt-gen ../backend-api` |
| Añadir mi pregunta al final | `project-prompt-gen --instructions="Busca fallos de seguridad en el login"` |
| Enviar solo algunas carpetas | `project-prompt-gen --include=login,user` |
| Ocultar una carpeta grande, menos una parte | `project-prompt-gen --restrict=modules --include=login` |
| Elegir el nombre del archivo | `project-prompt-gen --out=prompt.txt` |
| Verlo en pantalla sin guardarlo | `project-prompt-gen --write=false` |

## 🔍 ¿Falta algo?

Al terminar, la herramienta enumera lo que omitió a propósito. Los mensajes salen en inglés; búscalos aquí:

| Mensaje | Por qué | Para incluirlo |
| :--- | :--- | :--- |
| `Secret files excluded` | Es un archivo pensado para guardar credenciales. | `--allow-secrets` |
| `Secrets redacted` | Se reemplazó una clave o contraseña. | `--allow-secrets` |
| `Skipped by .gitignore` | Tu `.gitignore` lo excluye. | `--gitignore=false`, o `--keep=<carpeta>` |
| `Skipped folders` | Son dependencias, compilados o cachés. | `--keep=<carpeta>`, o solo una parte: `--keep=dist/api` |
| `Omitted for size` | Supera los 100 KB o las 3000 líneas. | No se puede: divide el archivo. |
| `Links not followed` | Los enlaces nunca se siguen. | Ejecuta la herramienta sobre la carpeta real. |
| `matched no folder` | El nombre está mal escrito, o la carpeta está dentro de una omitida. | Revisa el nombre, incluidas las mayúsculas, o usa `--keep`. |
| `no file content was included` | Los filtros lo dejaron todo fuera, o ningún archivo es compatible. | Revisa los demás mensajes. |
| *(ningún mensaje)* | Ese tipo de archivo no se lee, o es de bloqueo o minificado. | Mira la lista de tipos más abajo. |

## 📁 Filtros de carpetas

Con `--restrict=modules --include=login`:

```text
src/
├── modules/
│   ├── login/     ← se incluye el código
│   ├── payments/  ← solo su nombre, en el árbol
│   └── index.js   ← solo su nombre, en el árbol
└── app.js         ← se incluye el código
```

- Solo `--include`: únicamente el código de esas carpetas.
- Solo `--restrict`: oculta el código dentro de esas carpetas.
- Los dos: `--include` recupera partes de lo que ocultó `--restrict`.
- Un nombre (`login`) coincide con todas las carpetas que se llamen así. Una ruta (`src/modules/login`) coincide con una sola. Las mayúsculas importan.
- Los filtros nunca cambian el árbol ni ocultan los archivos de configuración principales (`package.json`, `tsconfig.json` y similares).

## 🎛️ Todas las opciones

`project-prompt-gen [carpeta] [opciones]`. Escribe `--nombre=valor` o `--nombre valor`.

| Opción | Qué hace |
| :--- | :--- |
| `--include=<a,b>` | Solo el código de estas carpetas (o excepciones a `--restrict`). |
| `--restrict=<a,b>` | Oculta el código dentro de estas carpetas. |
| `--instructions=<texto>` | Añade texto al final del prompt. |
| `--out=<nombre>` | Nombre del archivo dentro de `_prompts/` (por defecto, con marca de tiempo). |
| `--write=false` | Muestra el resultado en pantalla en vez de guardarlo. |
| `--keep=<a,b>` | Lee carpetas que se omiten por defecto o por `.gitignore`. |
| `--gitignore=false` | No aplica el `.gitignore`. |
| `--allow-secrets` | Incluye los archivos secretos y no tacha nada. |
| `--target=<carpeta>` | Igual que `[carpeta]`. |
| `-h`, `--help` · `-v`, `--version` | Ayuda y versión. |

## 🔒 Antes de pegar

La herramienta aplica tu `.gitignore`, omite los archivos de credenciales (`.env`, `credentials.json`, `secrets.yml`, claves de cuentas de servicio…) y reemplaza con `[REDACTED …]` las claves que reconoce: claves privadas, ID de claves de acceso de AWS (no las claves secretas), claves de GitHub, Google, Slack, Stripe (producción), OpenAI, Anthropic y npm, y contraseñas dentro de una URL. Las plantillas como `.env.example` se conservan.

**Es una red de seguridad, no una garantía.** Una contraseña escrita como texto normal en tu código no se detecta: lee el archivo antes de pegarlo.

<details>
<summary><b>Qué archivos se leen</b></summary>

| Tipo | Archivos |
| :--- | :--- |
| Web | `.js` `.mjs` `.cjs` `.jsx` `.ts` `.mts` `.cts` `.tsx` `.html` `.hta` `.css` `.scss` `.sass` `.less` `.vue` `.svelte` `.astro` |
| Lenguajes | `.py` `.rb` `.php` `.lua` `.java` `.kt` `.kts` `.scala` `.gradle` `.c` `.h` `.cpp` `.cc` `.hpp` `.cs` `.go` `.rs` `.swift` `.dart` `.zig` `.ex` `.exs` `.sol` |
| Scripts | `.sh` `.ps1` `.bat` `.cmd` `.vbs` |
| Datos, configuración y documentos | `.json` `.yaml` `.yml` `.toml` `.xml` `.md` |
| Bases de datos, API, infraestructura | `.sql` `.prisma` `.graphql` `.gql` `.proto` `.tf` |
| Por nombre | `Dockerfile` `Containerfile` `Makefile` `CMakeLists.txt` `requirements.txt` `go.mod` `Gemfile` `Rakefile` `Jenkinsfile` `Procfile` y plantillas como `.env.example` |

Quedan fuera: archivos de bloqueo y minificados (`.min.js`, `.min.css`), enlaces, carpetas de dependencias, compilados y cachés como `node_modules`, `vendor`, `dist`, `build`, `coverage`, `venv` y `.next` ([lista completa](core/default_to_str.js)), y lo que indique `.gitignore`. Los archivos binarios, y los de más de 100 KB o 3000 líneas, muestran una nota en lugar de su contenido. Si empaquetas una subcarpeta, las reglas del repositorio siguen aplicando. No se lee el archivo global de exclusiones de Git.

</details>

<details>
<summary><b>Usarlo desde tu código</b></summary>

```js
const { generateProjectPrompt } = require('./core/default_to_str');

const prompt = generateProjectPrompt(
    'Explica este proyecto',  // instrucciones
    '../mi-app',              // carpeta
    ['login'],                // include
    ['modules'],              // restrict
    [],                       // archivos que se leen siempre
    { onReport: report => console.log(report) }
);
```

Opciones: `useGitignore` (por defecto `true`), `allowSecrets` (`false`), `keep` (nombres o rutas de carpetas) y `onReport`. Devuelve el prompt y no imprime nada.

</details>

<details>
<summary><b>Contribuir</b></summary>

| Archivo | Qué hace |
| :--- | :--- |
| `index.js` | Línea de comandos: argumentos, mensajes y archivo de salida |
| `core/default_to_str.js` | Recorre el proyecto y escribe el prompt |
| `core/gitignore.js` | Reglas de `.gitignore` |
| `core/secrets.js` | Archivos secretos y tachado |
| `tests/` | Pruebas |
| `docs/` | El sitio web; `docs/font/build.js` dibuja su tipografía |

```bash
npm test
```

Las pruebas requieren Node.js 18.13 o superior y ningún paquete. Algunas comparan los resultados con `git` y se omiten si no está instalado.

</details>

## 📝 Licencia

[MIT](LICENSE) © 2026 [OKZGN](https://okzgn.com). Cambios de cada versión: [CHANGELOG](CHANGELOG.md) (en inglés).
