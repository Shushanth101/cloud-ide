# Container Runtime & Sandboxing Specification

This document details the container orchestration and execution sandboxing layer in **CloudIDE**, powered by [Dockerode](https://github.com/apocas/dockerode) and the Docker Engine API.

---

## 1. Overview & Host Connection

CloudIDE uses container virtualization to give each active project an isolated, reproducible execution environment. The backend interacts directly with the local Docker daemon:

```javascript
const docker = process.platform === 'win32'
  ? new Docker({ socketPath: '//./pipe/docker_engine' })
  : new Docker({ socketPath: '/var/run/docker.sock' });
```

* **Windows**: Communicates through the named pipe `//./pipe/docker_engine`.
* **Linux / macOS**: Communicates through the standard Unix domain socket `/var/run/docker.sock`.

---

## 2. Supported Runtime Environments & Base Images

The server maintains a registry of pre-configured Docker images for different language ecosystems:

| Environment Key | Image Tag | Target Use Case |
| :--- | :--- | :--- |
| `node` | `node:alpine` | Modern JavaScript/TypeScript, Express, React/Vite development |
| `java8` | `eclipse-temurin:8-jdk-alpine` | Legacy Java 8 enterprise applications and builds |
| `java11` | `eclipse-temurin:11-jdk-alpine` | Java 11 LTS applications |
| `java17` | `eclipse-temurin:17-jdk-alpine` | Modern Java 17 LTS applications |
| `python312` | `python:3.12-slim` | Python 3.12 scripts, web servers, and CLI tools |
| `jupyter` | `jupyter/scipy-notebook` | Interactive data science, scientific computing, and notebooks |

---

## 3. Container Lifecycle Architecture

```mermaid
stateDiagram-v2
    [*] --> Idle: Project Created
    Idle --> Provisioning: User Connects over Socket.IO
    Provisioning --> Running: Start Container & Attach PTY Stream
    Running --> Running: Stream Terminal I/O & File Operations
    Running --> Terminated: Socket Disconnect / Project Closed
    Terminated --> CleanedUp: AutoRemove / Force Removal
    CleanedUp --> [*]
```

### 3.1. Provisioning & Setup Locking
To prevent race conditions—specifically when React 19 mount-unmount cycles trigger simultaneous connection handshakes—the backend implements a lock mutex:

```javascript
const containerName = `cloudide-${userId}-${projectId}`;

while (connectionLocks.get(containerName)) {
  await new Promise(resolve => setTimeout(resolve, 500));
}
connectionLocks.set(containerName, true);
```

### 3.2. Stale Container Teardown
Before starting a new session, any existing container with the target name is inspected. If running, it is stopped and forcibly removed to guarantee a fresh state without port collisions:

```javascript
try {
  const existingContainer = docker.getContainer(containerName);
  const info = await existingContainer.inspect();
  if (info.State.Running) {
    await existingContainer.stop().catch(() => {});
  }
  await existingContainer.remove({ force: true }).catch(() => {});
} catch (err) {
  // Container did not exist
}
```

---

## 4. Container Configuration Specification

When launching a standard project container (e.g., Node, Python, Java), the following Docker configuration is applied:

```javascript
const container = await docker.createContainer({
  name: containerName,
  Image: image,
  Cmd: ["sh"],
  Env: [
    "TERM=xterm-256color",
    "COLORTERM=truecolor",
    "FORCE_COLOR=1"
  ],
  Tty: true,
  OpenStdin: true,
  StdinOnce: false,
  AttachStdin: true,
  AttachStdout: true,
  AttachStderr: true,
  WorkingDir: `/workspace/${projectName}`,
  ExposedPorts: {
    "3000/tcp": {}
  },
  HostConfig: {
    Binds: [
      `${projectPath}:/workspace/${projectName}`
    ],
    PortBindings: {
      "3000/tcp": [{ HostPort: String(hostPort) }]
    },
    AutoRemove: true
  }
});
```

### Key Parameters:
* **`Tty: true`**: Allocates a pseudo-TTY inside the container. Because TTY mode is active, Docker multiplex headers are omitted, and output arrives as raw ANSI/text streams.
* **`Env` Variables**: Forces full 256-color and truecolor ANSI rendering across Node, Python, and shell utilities.
* **`WorkingDir` & `Binds`**: Binds the host folder `./workspaces/<userId>/<projectId>` into `/workspace/<projectName>` inside the container. All file changes inside the terminal or editor are immediately mirrored on disk.
* **`AutoRemove: true`**: Ensures the container is automatically pruned by Docker when its main process exits or when it is stopped.

---

## 5. Dynamic Port Allocation

Each container binds internal port `3000` to a dynamically assigned host port from an in-memory pool (range `4000` to `5000`):

```javascript
const usedPorts = new Set();

function getAvailablePort(start = 4000, end = 5000) {
  for (let port = start; port <= end; port++) {
    if (!usedPorts.has(port)) {
      usedPorts.add(port);
      return port;
    }
  }
  throw new Error("No available ports");
}
```

The allocated port is communicated back to the client via `container-ready`, enabling the in-browser preview tab:
```json
{
  "message": "Container started",
  "hostPort": 4001,
  "url": "http://localhost:4001"
}
```

---

## 6. Jupyter Notebook Specialization

Jupyter projects require distinct handling due to browser security restrictions and workspace directory structures.

### 6.1. Iframe Content Security Policy (CSP) Bypass
Modern browsers block Jupyter inside iframes due to default frame-ancestor protections. Before spinning up `jupyter/scipy-notebook`, CloudIDE generates custom Python configuration scripts in the workspace root:

```python
# jupyter_server_config.py & jupyter_notebook_config.py
c = get_config()
c.ServerApp.tornado_settings = {
    'headers': {
        'Content-Security-Policy': "frame-ancestors 'self' *",
        'Access-Control-Allow-Origin': '*'
    },
    'cookie_options': {'SameSite': 'None', 'Secure': True}
}
c.ServerApp.allow_origin = '*'
c.ServerApp.allow_origin_pat = '.*'
c.ServerApp.disable_check_xsrf = True
```

### 6.2. Jupyter Container Parameters
```javascript
const newContainer = await docker.createContainer({
  name: `cloudide-jupyter-${userId}-${projectId}`,
  Image: "jupyter/scipy-notebook",
  Env: [
    "JUPYTER_TOKEN=",
    "JUPYTER_ENABLE_LAB=yes",
    "JUPYTER_CONFIG_DIR=/home/jovyan/work"
  ],
  Cmd: [
    "start-notebook.sh",
    "--NotebookApp.token=''",
    "--NotebookApp.password=''",
    "--NotebookApp.disable_check_xsrf=True"
  ],
  ExposedPorts: { "8888/tcp": {} },
  HostConfig: {
    Binds: [`${projectPath}:/home/jovyan/work`],
    PortBindings: { "8888/tcp": [{ HostPort: String(hostPort) }] },
    AutoRemove: false // Preserves active sessions
  }
});
```

---

## 7. Teardown & Resource Cleanup

* **Socket Disconnection**: When the user navigates away or closes the tab, the Socket.IO `disconnect` handler triggers `container.stop()`. If `AutoRemove: true` is configured, Docker purges the container image instance automatically.
* **Project Deletion (`DELETE /api/deleteProject`)**:
  1. Inspects and kills any running standard container (`cloudide-<userId>-<projectId>`).
  2. Inspects and kills any running Jupyter container (`cloudide-jupyter-<userId>-<projectId>`).
  3. Recursively removes the workspace directory from disk (`fs.rm(projectPath, { recursive: true, force: true })`).
  4. Deletes the project record from MongoDB.
