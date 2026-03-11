# JSX Viewer

Portable Windows desktop application that renders React JSX components as live, interactive previews. Load any `.jsx` file and instantly see it rendered — no dev server, no build step, no browser setup required.

Built with Electron. Distributed as a single portable `.exe`.

## Screenshots

<!-- Add your screenshots below -->

| Timeline Scenarios View | Loan Lifecycle View |
|:-:|:-:|
| ![Timeline Scenarios](screenshots/timeline_scenarios.png) | ![Loan Lifecycle](screenshots/loan_lifecycle.png) |

| Loan State Types | MCD Overview |
|:-:|:-:|
| ![Loan State Types](screenshots/loan_state_types.png) | ![MCD Overview](screenshots/mcd_overview.png) |

## Features

- **Instant JSX rendering** — Open any `.jsx` file and see the React component rendered live with full interactivity (clicks, hover, state changes)
- **Zero configuration** — No webpack, no Vite, no `npm install` in your project. Just open a file
- **Portable single-file .exe** — No installation required. Download, double-click, run
- **File history** — Remembers previously opened files. Toolbar dropdown for quick access to recent files
- **Auto-restore** — Reopens the last viewed file on startup. If no history exists, opens the file picker automatically
- **React hooks support** — `useState`, `useEffect`, `useRef`, `useMemo`, `useCallback`, and all other hooks work out of the box
- **Viewport-aware rendering** — Automatically adjusts components that use `100vh` to fit within the viewer window without double scrollbars
- **Error handling** — Transpilation errors, missing exports, and runtime render errors are displayed with clear messages instead of blank screens

## Supported JSX Patterns

| Pattern | Example | Status |
|---------|---------|--------|
| Named default export | `export default function App() {}` | Supported |
| Class component | `export default class App extends React.Component {}` | Supported |
| Arrow function export | `export default () => <div/>` | Supported |
| Variable export | `const App = () => {}; export default App;` | Supported |
| React hooks | `useState`, `useEffect`, `useRef`, etc. | Supported |
| Inline styles | `style={{ color: 'red' }}` | Supported |
| SVG elements | `<svg>`, `<path>`, `<line>`, etc. | Supported |
| Fragment syntax | `<>...</>` | Supported |
| Google Fonts | `<link>` tags inside JSX | Supported |
| Named exports | `export const helper = ...` | Stripped (no error) |
| External npm imports | `import _ from 'lodash'` | Not supported |

## Download

Download the latest portable executable from the [Releases](../../releases) page:

- **`JSX_Viewer_x.x.x.exe`** — Single portable file (~74 MB). No installation needed.

## Usage

1. Run `JSX_Viewer_x.x.x.exe`
2. Click **Open File** or use the file picker that appears on first launch
3. Select a `.jsx` file containing a React component with a default export
4. The component renders immediately with full interactivity

### Toolbar

| Control | Description |
|---------|-------------|
| **Open File** | Browse for a `.jsx` file |
| **&#9662;** (dropdown arrow) | View and select from file history |
| **Filename** | Shows the currently loaded file |

Each history entry can be removed individually via the **x** button.

### Command Line

```bash
# Open a specific file on launch
JSX_Viewer.exe --file=path/to/component.jsx
```

## Building from Source

### Prerequisites

- [Node.js](https://nodejs.org/) 18+
- npm 9+

### Development

```bash
# Install dependencies (also copies UMD libraries to lib/)
npm install

# Run in development mode (with DevTools)
npm start

# Run with a specific file
npx electron . --file=jsx/mcd-loan-states.jsx
```

### Build Portable .exe

```bash
npm run build
```

Output: `dist/JSX_Viewer_1.0.0.exe`

## Project Structure

```
JSX_Viewer/
  main.js            Electron main process — window, IPC, file dialog, history
  preload.js         Secure IPC bridge via contextBridge
  index.html         Entry point — loads React, Babel, toolbar UI
  renderer.js        Core engine — JSX transpilation, execution, rendering
  styles.css         Toolbar, history dropdown, layout styling
  assets/
    icon.svg         Source icon (SVG)
    icon.png         Generated icon (256x256 PNG)
  lib/
    react.production.min.js       React 18 UMD build
    react-dom.production.min.js   ReactDOM 18 UMD build
    babel.min.js                  Babel Standalone
  jsx/
    mcd-loan-states.jsx           Sample JSX file (MCD Loan State Reference)
  scripts/
    copy-libs.js     Post-install script to copy UMD builds to lib/
    generate-icon.js  Icon generation from SVG
```

## How It Works

1. User selects a `.jsx` file via the native file dialog
2. Main process reads the file and records it in history (`%APPDATA%/jsx-viewer/file-history.json`)
3. **Preprocessor** rewrites ES module imports to global references:
   - `import { useState } from "react"` becomes `const { useState } = React;`
   - `export default function App` is captured for extraction
4. **Babel Standalone** transpiles JSX syntax to `React.createElement()` calls
5. **Executor** runs the transpiled code via `new Function()` in an isolated scope with `React` and `ReactDOM` injected
6. **ReactDOM.createRoot()** renders the extracted component inside an error boundary
7. **Viewport fix** replaces `100vh` inline styles with `100%` to prevent double scrollbars

## Tech Stack

| Component | Technology | Purpose |
|-----------|-----------|---------|
| Desktop shell | Electron 33 | Window management, native file dialogs, IPC |
| UI framework | React 18 | Component rendering and hooks |
| JSX transpiler | Babel Standalone | Runtime JSX-to-JS conversion |
| Packaging | electron-builder | Portable Windows .exe generation |

## License

MIT
