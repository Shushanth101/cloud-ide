# WebSockets & PTY Streaming Specification

This document details the real-time communication protocol implemented in **CloudIDE**, managing interactive pseudo-terminals (PTY), binary stream forwarding, file manipulation, and live file-system watchers using **Socket.IO**.

---

## 1. Socket.IO Connection & Authentication Handshake

Real-time connections require an authenticated handshake. The client transmits the JWT token in `socket.handshake.auth` along with project metadata in `socket.handshake.query`.

```javascript
// Client connection initialization
const socket = io('http://localhost:3000', {
  auth: {
    token: localStorage.getItem('token')
  },
  query: {
    projectId,
    projectName,
    env
  }
});
```

### Server Middleware Validation
The server verifies the JWT token and extracts the authenticated user ID before establishing the session:

```javascript
io.use((socket, next) => {
  try {
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error('Authentication required'));

    const decoded = jwt.verify(token, process.env.ACCESS_TOKEN_SECRET);
    const { projectId, projectName, env } = socket.handshake.query;

    socket.data.userId = decoded.id;
    socket.data.projectId = projectId;
    socket.data.projectName = projectName;
    socket.data.env = env || 'node';
    next();
  } catch (err) {
    next(new Error('Invalid token'));
  }
});
```

---

## 2. Interactive Terminal Streaming (PTY)

CloudIDE establishes a pseudo-terminal pipeline between the client browser and the Docker container's interactive shell.

```mermaid
flowchart LR
    Browser["Browser (Xterm.js)"]
    SocketClient["Socket.IO Client"]
    SocketServer["Socket.IO Server"]
    DockerStream["Dockerode Hijacked Stream"]
    Shell["Container Shell (/bin/sh)"]

    Browser -->|Input Keypress| SocketClient
    SocketClient -->|"terminal:write" (String)| SocketServer
    SocketServer -->|stream.write()| DockerStream
    DockerStream --> Shell

    Shell -->|Stdout/Stderr| DockerStream
    DockerStream -->|stream.on('data')| SocketServer
    SocketServer -->|"terminal:output" (Binary Buffer)| SocketClient
    SocketClient -->|terminal.write()| Browser
```

### 2.1. Terminal Resize & Caching
Because the browser viewport renders before the container is fully started and attached, resize events may fire while container creation is in flight.

CloudIDE implements a caching mechanism to avoid dropping initial resize events:
1. When the client loads, it emits `terminal:resize` with calculated `{ cols, rows }`.
2. The server caches these values in temporary variables (`cachedCols`, `cachedRows`).
3. Once the Docker container starts, `container.resize({ w: cols, h: rows })` is immediately called with the cached values.
4. The temporary listener is detached and replaced with a direct live forwarder.

```javascript
let cachedCols = 80;
let cachedRows = 24;

socket.on('terminal:resize', ({ cols, rows }) => {
  if (cols && rows) {
    cachedCols = cols;
    cachedRows = rows;
  }
});

// Post container startup:
await container.resize({ w: cachedCols, h: cachedRows });

socket.removeAllListeners('terminal:resize');
socket.on('terminal:resize', async ({ cols, rows }) => {
  if (cols && rows) {
    await container.resize({ w: cols, h: rows });
  }
});
```

### 2.2. Binary Buffer Streaming vs String Corruption
Docker transmits ANSI terminal control sequences, color codes, and cursor repositioning instructions. Emitting chunks as UTF-8 JavaScript strings can corrupt multibyte ANSI escape codes. 

To prevent this, CloudIDE emits **raw binary Buffers directly**:
```javascript
// Server
stream.on("data", (chunk) => {
  socket.emit("terminal:output", chunk);
});

// Client
socket.on("terminal:output", (data) => {
  terminal.write(data);
});
```

---

## 3. WebSocket File Operations Protocol

To maximize speed and maintain an active file buffer pipeline, file CRUD operations are handled directly over WebSocket events rather than standard HTTP requests.

### Event Reference Matrix

| Action | Client Event Emitted | Payload | Server Response Event | Response Payload |
| :--- | :--- | :--- | :--- | :--- |
| **Read File** | `file:read` | `{ path: string }` | `file:content` | `{ path: string, content: string }` |
| **Write / Save File** | `file:write` | `{ path: string, content: string }` | `file:saved` | `{ path: string }` |
| **Delete File/Dir** | `file:delete` | `{ path: string }` | `file:deleted` | `{ path: string }` |
| **Rename File/Dir** | `file:rename` | `{ oldPath: string, newPath: string }` | `file:renamed` | `{ oldPath: string, newPath: string }` |
| **Create Folder** | `create:dir` | `{ path: string }` | `dir:created` | `{ path: string }` |
| **Error Handling** | — | — | `file:error` / `dir:error` | `{ message: string, path?: string }` |

### Path Traversal Guard
Every file operation resolves paths through `getSafePath()` to prevent escape attacks (e.g., `../../etc/passwd`):
```javascript
function getSafePath(baseDir, userPath) {
  const fullPath = path.resolve(baseDir, userPath);
  const safeBase = path.resolve(baseDir);

  if (!fullPath.startsWith(safeBase)) {
    throw new Error("Invalid file path");
  }

  return fullPath;
}
```

---

## 4. Real-Time Filesystem Watching (Chokidar)

When a command in the terminal generates, modifies, or deletes files (e.g., `npm install`, `touch app.js`, `git pull`), the file explorer in the browser must update automatically.

CloudIDE attaches an optimized **Chokidar** watcher to the active project workspace:

```javascript
const watcher = chokidar.watch(projectPath, {
  ignored: (filePath) => {
    const normalized = filePath.replace(/\\/g, '/');
    return /\/(node_modules|\.git|dist|\.next)(\/|$)/.test(normalized);
  },
  ignoreInitial: true
});

watcher.on("all", (event, changedPath) => {
  const relativePath = path.relative(projectPath, changedPath).replace(/\\/g, '/');
  socket.emit("file:changed", {
    event, // 'add' | 'addDir' | 'change' | 'unlink' | 'unlinkDir'
    path: relativePath
  });
});
```

* **Ignore Filter**: Completely prevents Chokidar from recursing into massive folders like `node_modules` or `.git`, saving CPU usage and avoiding file descriptor exhaustion.
* **Normalization**: Backslashes are normalized to forward slashes across Windows and Unix environments to ensure consistent client-side tree matching.
