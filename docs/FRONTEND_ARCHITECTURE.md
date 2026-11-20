# Frontend UI Architecture Specification

This document details the frontend implementation of **CloudIDE**, built with React 19, Tailwind CSS v4, Monaco Editor, and Xterm.js.

---

## 1. UI Hierarchy and View Layout

The client application is organized into a modular three-pane IDE layout:

```text
┌────────────────────────────────────────────────────────────────────────┐
│ Top Navigation Bar: Project Title, Runtime Status Badge, Run, Download │
├──────────────┬───────────────────────────────────────────┬─────────────┤
│ File Explorer│ Monaco Code Editor                        │ Preview /   │
│ Tree Sidebar │ Tabs: [index.js] [styles.css] [+]         │ Jupyter Tab │
│              │                                           │ (Collapsible│
│ - src/       │ 1  import express from 'express';         │  IFrame)    │
│   ├── app.js │ 2  const app = express();                 │             │
│   └── test.js│ 3  app.listen(3000);                      │             │
│ - package.json├───────────────────────────────────────────┤             │
│              │ Xterm.js Interactive Shell                │             │
│              │ bash-5.2$ node app.js                     │             │
│              │ Server running on port 3000               │             │
└──────────────┴───────────────────────────────────────────┴─────────────┘
```

---

## 2. Monaco Editor Integration

CloudIDE integrates `@monaco-editor/react` to provide a desktop-grade editing experience.

### 2.1. Dynamic Model & Language Detection
Monaco models are mapped dynamically based on file extensions:
- `.js`, `.jsx` -> `javascript`
- `.ts`, `.tsx` -> `typescript`
- `.py` -> `python`
- `.java` -> `java`
- `.json` -> `json`
- `.md` -> `markdown`
- `.html` -> `html`
- `.css` -> `css`

### 2.2. Buffer Synchronization Lifecycle
1. When a user selects a file from the tree, the client emits `file:read` with `{ path }`.
2. The server responds with `file:content` payload `{ path, content }`.
3. Monaco editor updates its model buffer and resets undo history for clean state tracking.
4. Auto-save debounces file changes (500ms) or responds immediately to `Ctrl+S` / `Cmd+S` shortcuts by emitting `file:write`.


---

## 3. Xterm.js Terminal Subsystem

The web terminal provides low-latency bidirectional communication with the Docker container shell.

### 3.1. Addon Configuration
- **`@xterm/addon-fit`**: Automatically calculates columns (`cols`) and rows (`rows`) based on the parent DOM container geometry.
- **Resize Observer**: Listens to viewport and split-pane resize events and invokes `fitAddon.fit()`, subsequently emitting `terminal:resize` over Socket.IO.

### 3.2. Binary Buffer Rendering
Terminal data received via `terminal:output` is handled as raw `Uint8Array` / ArrayBuffer to ensure ANSI control sequences (cursor repositioning, colors, bold weights) render without UTF-8 string truncation.

---

## 4. File Tree Explorer Subsystem

The file explorer manages a recursive hierarchical data structure representing the workspace disk state.

### 4.1. Tree Node Data Model
```typescript
interface TreeNode {
  name: string;
  path: string;       // Relative path from workspace root
  type: 'file' | 'directory';
  children?: TreeNode[];
  isOpen?: boolean;
}
```

### 4.2. Optimistic UI Updates
- Node expansion / collapse state is maintained locally in React component state.
- Creating a file (`file:write`) triggers an immediate optimistic tree node insertion, validated when the server broadcasts `file:changed` via Chokidar.
