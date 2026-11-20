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
