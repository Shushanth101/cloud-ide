# Storage Architecture & Workspace Isolation

This document outlines the file storage architecture, multi-tenant directory layouts, and security isolation mechanisms implemented in **CloudIDE**.

---

## 1. Directory Structure on Host Filesystem

All user workspaces reside on the server host system inside a structured hierarchy:

```text
server/workspaces/
├── <userId_A>/
│   ├── <projectId_1>/
│   │   ├── package.json
│   │   ├── src/
│   │   │   └── index.js
│   │   └── README.md
│   └── <projectId_2>/
│       └── app.py
└── <userId_B>/
    └── <projectId_3>/
        └── Main.java
```

Each workspace directory contains solely the project files generated or uploaded by that user.

---

## 2. Path Traversal Defense Engine (`getSafePath`)

To prevent arbitrary filesystem reads or writes outside the assigned project sandbox (such as accessing `/etc/passwd` or `server/.env`), all filesystem operations resolve through a strict path confinement algorithm:

```javascript
import path from 'path';

export function getSafePath(baseDir, requestedPath) {
    // 1. Resolve absolute canonical path
    const safeBase = path.resolve(baseDir);
    const resolvedPath = path.resolve(safeBase, requestedPath);

    // 2. Verify resolved path begins with authorized base directory
    if (!resolvedPath.startsWith(safeBase)) {
        throw new Error("Access Denied: Path traversal detected outside workspace boundary");
    }

    return resolvedPath;
}
```


---

## 3. Real-Time Chokidar Watcher Loop

To ensure bi-directional synchronization between host files modified by container processes and the browser file tree, CloudIDE integrates **Chokidar**.

### 3.1. Watcher Configuration & Ignore Rules
Heavy dependency and build directories are strictly excluded from recursive watch routines to conserve file descriptors and CPU:

```javascript
const watcher = chokidar.watch(workspacePath, {
    ignored: [
        /(^|[\/\\])\../,         // dotfiles (.git, .env)
        /node_modules/,          // Node package cache
        /__pycache__/,           // Python bytecode
        /\.class$/,              // Compiled Java bytecode
        /dist/,                  // Production builds
        /build/
    ],
    persistent: true,
    ignoreInitial: true,
    depth: 8
});
```

### 3.2. Event Emission
When Chokidar catches `add`, `change`, or `unlink`, it notifies the connected client via:
```javascript
socket.emit("file:changed", {
    event: eventType, // 'add' | 'change' | 'unlink' | 'unlinkDir'
    path: relativePath
});
```

---

## 4. Direct Workspace Archiving (ZIP Export)

Workspaces can be exported as a single compressed `.zip` archive via the `GET /api/downloadUserProject` endpoint.

- Uses the **Archiver** streaming library (`level: 9` DEFLATE compression).
- Pipes directly into Express `res` HTTP stream, avoiding intermediate disk writes.
- Dynamically ignores `node_modules`, `.git`, and binary caches to ensure rapid downloads.
