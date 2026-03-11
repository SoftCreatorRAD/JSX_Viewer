/* ═══════════════════════════════════════════════════════════════
   JSX Viewer — Renderer Engine
   Transpiles and renders arbitrary JSX files using Babel + React
   ═══════════════════════════════════════════════════════════════ */

(function () {
  'use strict';

  var openBtn = document.getElementById('open-btn');
  var historyBtn = document.getElementById('history-btn');
  var historyDropdown = document.getElementById('history-dropdown');
  var historyList = document.getElementById('history-list');
  var fileNameSpan = document.getElementById('file-name');
  var jsxRoot = document.getElementById('jsx-root');
  var errorDisplay = document.getElementById('error-display');

  var currentRoot = null;
  var dropdownOpen = false;

  /* ─── Error Boundary (class component — required by React) ── */

  class ErrorBoundary extends React.Component {
    constructor(props) {
      super(props);
      this.state = { hasError: false, error: null };
    }
    static getDerivedStateFromError(error) {
      return { hasError: true, error: error };
    }
    render() {
      if (this.state.hasError) {
        return React.createElement('div', {
          style: {
            padding: '40px',
            color: '#ff6b6b',
            background: '#1a1a2e',
            fontFamily: "'Consolas', 'Courier New', monospace",
            fontSize: '14px',
            whiteSpace: 'pre-wrap',
            lineHeight: '1.6',
          },
        },
          'Render Error:\n\n' + (this.state.error ? this.state.error.message : 'Unknown error') +
          (this.state.error && this.state.error.stack ? '\n\n' + this.state.error.stack : '')
        );
      }
      return this.props.children;
    }
  }

  /* ─── Source Preprocessor ────────────────────────────────── */

  function preprocessSource(source) {
    var defaultExportName = null;

    // Replace: import { useState, useEffect, ... } from "react"
    source = source.replace(
      /import\s+\{([^}]+)\}\s+from\s+["']react["'];?/g,
      function (match, imports) {
        return 'const {' + imports + '} = React;';
      }
    );

    // Replace: import React from "react"  or  import * as React from "react"
    source = source.replace(
      /import\s+(?:\*\s+as\s+)?React\s+from\s+["']react["'];?/g,
      '/* React is available globally */'
    );

    // Replace: import ReactDOM from "react-dom" or "react-dom/client"
    source = source.replace(
      /import\s+(?:\*\s+as\s+)?ReactDOM\s+from\s+["']react-dom(?:\/client)?["'];?/g,
      '/* ReactDOM is available globally */'
    );

    // Replace: import { createRoot } from "react-dom/client"
    source = source.replace(
      /import\s+\{([^}]+)\}\s+from\s+["']react-dom(?:\/client)?["'];?/g,
      function (match, imports) {
        return 'const {' + imports + '} = ReactDOM;';
      }
    );

    // Capture: export default function Name(...)
    source = source.replace(
      /export\s+default\s+function\s+(\w+)/g,
      function (match, name) {
        defaultExportName = name;
        return 'function ' + name;
      }
    );

    // Capture: export default class Name
    if (!defaultExportName) {
      source = source.replace(
        /export\s+default\s+class\s+(\w+)/g,
        function (match, name) {
          defaultExportName = name;
          return 'class ' + name;
        }
      );
    }

    // Capture: export default VariableName;
    if (!defaultExportName) {
      source = source.replace(
        /export\s+default\s+(\w+)\s*;/gm,
        function (match, name) {
          defaultExportName = name;
          return '/* default export: ' + name + ' */';
        }
      );
    }

    // Handle: export default (arrow/anonymous)
    if (!defaultExportName) {
      source = source.replace(
        /export\s+default\s+/g,
        function () {
          defaultExportName = '__DefaultComponent';
          return 'var __DefaultComponent = ';
        }
      );
    }

    // Strip named exports
    source = source.replace(/export\s+(?=const |let |var |function |class )/g, '');

    // Append export capture
    if (defaultExportName) {
      source += '\n__exports.default = ' + defaultExportName + ';\n';
    }

    return source;
  }

  /* ─── JSX Transpilation ──────────────────────────────────── */

  function transpileJSX(source) {
    var preprocessed = preprocessSource(source);
    var result = Babel.transform(preprocessed, {
      presets: [['react', { runtime: 'classic' }]],
      filename: 'component.jsx',
    });
    return result.code;
  }

  /* ─── Module Execution ───────────────────────────────────── */

  function executeModule(transpiledCode) {
    var __exports = {};
    var fn = new Function('React', 'ReactDOM', '__exports', transpiledCode);
    fn(React, ReactDOM, __exports);
    return __exports.default;
  }

  /* ─── Component Loading ──────────────────────────────────── */

  function loadJSXComponent(sourceCode) {
    clearError();

    try {
      var transpiledCode = transpileJSX(sourceCode);
      var Component = executeModule(transpiledCode);

      if (!Component) {
        showError('No default export found in the JSX file.\n\nMake sure your file has:\n  export default function MyComponent() { ... }');
        return;
      }

      if (vhObserver) { vhObserver.disconnect(); vhObserver = null; }
      if (currentRoot) {
        currentRoot.unmount();
        currentRoot = null;
      }

      jsxRoot.innerHTML = '';
      currentRoot = ReactDOM.createRoot(jsxRoot);
      currentRoot.render(
        React.createElement(ErrorBoundary, null,
          React.createElement(Component)
        )
      );

      console.log('[JSX Viewer] Component rendered successfully: ' + (Component.name || 'anonymous'));

      // Fix viewport height overflow: components using 100vh extend 40px
      // beyond #jsx-root (which is calc(100vh - 40px) due to the toolbar).
      // Replace 100vh with 100% on the top two levels of rendered DOM,
      // and watch for React re-renders that reset the inline styles.
      requestAnimationFrame(function () {
        fixViewportHeights();
        startViewportObserver();
      });

    } catch (err) {
      showError('Failed to load JSX component:\n\n' + err.message + (err.stack ? '\n\n' + err.stack : ''));
    }
  }

  /* ─── Viewport Height Fix ─────────────────────────────────
     Components often use 100vh which equals the full browser viewport,
     but the render container is shorter due to the toolbar. Walk the
     top levels of the rendered DOM and replace any 100vh values with
     100% so the component fits exactly inside #jsx-root.
     ─────────────────────────────────────────────────────────────── */

  var vhObserver = null;

  function fixViewportHeights() {
    function fixElement(el) {
      if (!el || !el.style) return;
      if (el.style.height && el.style.height.indexOf('100vh') !== -1) {
        el.style.height = '100%';
      }
      if (el.style.minHeight && el.style.minHeight.indexOf('100vh') !== -1) {
        el.style.minHeight = '100%';
      }
      if (el.style.maxHeight && el.style.maxHeight.indexOf('100vh') !== -1) {
        el.style.maxHeight = '100%';
      }
    }

    // Level 0: the root element rendered by the component
    var root = jsxRoot.firstElementChild;
    if (!root) return;
    fixElement(root);

    // Level 1: direct children (e.g. sidebar, main content area)
    Array.from(root.children).forEach(fixElement);
  }

  // Re-apply fix whenever React re-renders and resets inline styles
  function startViewportObserver() {
    if (vhObserver) vhObserver.disconnect();
    vhObserver = new MutationObserver(function () {
      fixViewportHeights();
    });
    vhObserver.observe(jsxRoot, {
      attributes: true,
      attributeFilter: ['style'],
      subtree: true,
    });
  }

  /* ─── Error Helpers ──────────────────────────────────────── */

  function showError(message) {
    errorDisplay.style.display = 'block';
    errorDisplay.textContent = message;
    jsxRoot.style.display = 'none';
  }

  function clearError() {
    errorDisplay.style.display = 'none';
    errorDisplay.textContent = '';
    jsxRoot.style.display = 'block';
  }

  /* ─── Open & Load File ──────────────────────────────────── */

  async function openAndLoadFile() {
    var filePath = await window.electronAPI.openFileDialog();
    if (!filePath) return;
    await loadFileByPath(filePath);
  }

  async function loadFileByPath(filePath) {
    var result = await window.electronAPI.readFile(filePath);
    if (!result.success) {
      showError('Failed to read file:\n\n' + result.error);
      return;
    }
    fileNameSpan.textContent = result.fileName;
    fileNameSpan.title = result.filePath || filePath;
    loadJSXComponent(result.content);
    closeDropdown();
  }

  openBtn.addEventListener('click', openAndLoadFile);

  /* ─── History Dropdown ──────────────────────────────────── */

  function toggleDropdown() {
    if (dropdownOpen) {
      closeDropdown();
    } else {
      openDropdown();
    }
  }

  async function openDropdown() {
    var files = await window.electronAPI.getHistory();
    renderHistoryList(files);
    historyDropdown.style.display = 'block';
    dropdownOpen = true;
  }

  function closeDropdown() {
    historyDropdown.style.display = 'none';
    dropdownOpen = false;
  }

  function renderHistoryList(files) {
    historyList.innerHTML = '';

    if (files.length === 0) {
      var empty = document.createElement('div');
      empty.className = 'history-empty';
      empty.textContent = 'No files in history';
      historyList.appendChild(empty);
      return;
    }

    files.forEach(function (file) {
      var row = document.createElement('div');
      row.className = 'history-row' + (file.exists ? '' : ' history-missing');

      var info = document.createElement('div');
      info.className = 'history-info';
      info.addEventListener('click', function () {
        if (file.exists) {
          loadFileByPath(file.path);
        }
      });

      var name = document.createElement('div');
      name.className = 'history-name';
      name.textContent = file.name;

      var filepath = document.createElement('div');
      filepath.className = 'history-path';
      filepath.textContent = file.path;

      info.appendChild(name);
      info.appendChild(filepath);

      var removeBtn = document.createElement('button');
      removeBtn.className = 'history-remove';
      removeBtn.textContent = '\u00D7';
      removeBtn.title = 'Remove from history';
      removeBtn.addEventListener('click', async function (e) {
        e.stopPropagation();
        var updated = await window.electronAPI.removeFromHistory(file.path);
        renderHistoryList(updated);
      });

      row.appendChild(info);
      row.appendChild(removeBtn);
      historyList.appendChild(row);
    });
  }

  historyBtn.addEventListener('click', function (e) {
    e.stopPropagation();
    toggleDropdown();
  });

  // Close dropdown when clicking outside
  document.addEventListener('click', function (e) {
    if (dropdownOpen && !historyDropdown.contains(e.target) && e.target !== historyBtn) {
      closeDropdown();
    }
  });

  /* ─── Startup: auto-load last file or open dialog ──────── */

  (async function () {
    try {
      var startup = await window.electronAPI.getStartupFile();
      if (startup && startup.success) {
        fileNameSpan.textContent = startup.fileName;
        fileNameSpan.title = startup.filePath;
        loadJSXComponent(startup.content);
      } else {
        // No file in history or file missing — open dialog
        openAndLoadFile();
      }
    } catch (e) {
      console.error('[JSX Viewer] Startup error:', e);
    }
  })();

})();
