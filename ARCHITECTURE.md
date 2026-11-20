# CloudIDE Architecture Specification

This document provides a comprehensive architectural overview of **CloudIDE**, a web-based, multi-tenant cloud Integrated Development Environment. It details the system components, communication channels, container virtualization model, and real-time data flows.

---

## 1. High-Level Architecture Overview

CloudIDE combines a modern browser-based frontend with an event-driven Node.js backend. It leverages Docker Engine to spin up isolated container runtimes for each active user project, providing execution sandboxing, live terminals, and dynamic file synchronization.

```mermaid
flowchart TB
    subgraph Client ["Client (Browser - React 19 + Vite)"]
        UI["UI Layer (Tailwind CSS, Lucide)"]
        Editor["Monaco Editor (@monaco-editor/react)"]
        Terminal["Xterm.js Terminal (@xterm/xterm + FitAddon)"]
        FileTree["File Explorer Tree"]
        Preview["In-app Preview / Jupyter IFrame"]
    end

    subgraph Server ["Backend (Node.js & Express Server)"]
        HTTP["HTTP API Gateway (Express 5)"]
        AuthMid["JWT Auth Middleware"]
        SocketServer["Socket.IO Server (Real-Time Gateway)"]
        PortAlloc["Port Allocation Manager (4000-5000)"]
        Watcher["Chokidar File Watcher"]
        LockMgr["Connection Lock Manager"]
        ArchiveSvc["Archiver Service (.zip exports)"]
    end

    subgraph Persistence ["Persistence Layer"]
        Mongo[("MongoDB Database (Users, Projects)")]
        Disk[("Local Filesystem Storage (./workspaces/:userId/:projectId)")]
    end

    subgraph Virtualization ["Docker Engine Virtualization"]
        DockerSock["Docker Daemon (Named Pipe / Unix Socket)"]
        subgraph Containers ["Isolated Project Containers"]
            C1["Node Container (node:alpine)"]
            C2["Python Container (python:3.12-slim)"]
            C3["Java Container (eclipse-temurin:*-jdk-alpine)"]
            C4["Jupyter Container (jupyter/scipy-notebook)"]
        end
    end

    %% Client to Server Connections
    UI -->|REST API Requests / Bearer JWT| HTTP
    Editor & Terminal & FileTree -->|WebSocket Events (Socket.IO)| SocketServer

    %% Server Internal Flows
    HTTP --> AuthMid
    AuthMid --> Mongo
    SocketServer --> LockMgr
    SocketServer --> Watcher
    Watcher -.->|Watch Events| Disk
    SocketServer --> Disk
    HTTP --> ArchiveSvc
    ArchiveSvc --> Disk

    %% Docker Control
    SocketServer -->|Dockerode API| DockerSock
    HTTP -->|Dockerode API| DockerSock
    DockerSock --> Containers

    %% Container Storage Mounts
    Containers -.->|Bind Mount /workspace/:projectName| Disk
    Containers -.->|Mapped Host Port (3000 -> 4xxx)| Client
    C4 -.->|Mapped Host Port (8888 -> 4xxx)| Preview
```

---

## 2. Core Architectural Subsystems

### 2.1. Client Frontend (React 19 + Vite)
* **Monaco Editor Integration**: Embedded editor providing syntax highlighting, code editing, and auto-completion. File updates are synchronized over WebSockets.
* **Xterm.js Terminal**: Full-featured ANSI terminal emulation (`@xterm/xterm`) equipped with `@xterm/addon-fit` for auto-sizing to viewport dimensions.
* **File Explorer**: Hierarchical tree reflecting real-time disk changes, supporting file creation, renaming, reading, and deletion.
* **Authentication Context**: Client-side session management persisting JWT tokens in `localStorage` and attaching Bearer authorization headers via Axios interceptors.

### 2.2. Backend Gateway (Express + Socket.IO)
* **REST API Layer**: Handles user authentication, project CRUD operations, environment discovery, file tree inspection, and workspace ZIP downloads.
* **Socket.IO Real-Time Engine**: Manages bidirectional communication channels for terminal input/output streams, file reading/writing, and file system change notifications.
* **Dockerode Client**: Interacts with the local Docker daemon over `//./pipe/docker_engine` (Windows) or `/var/run/docker.sock` (Linux/macOS) to manage container lifecycles.

### 2.3. Project Sandboxing & File Workspaces
* **User Isolation**: Projects reside in structured workspace directories:
  ```text
  server/workspaces/<userId>/<projectId>/
  ```
* **Path Traversal Prevention**: All file read/write/delete operations are validated through `getSafePath()`, preventing access outside the designated project folder.
* **Docker Bind Mounts**: The host project directory is mounted directly into the container working directory (`/workspace/<projectName>` or `/home/jovyan/work`), ensuring live file synchronization between editor and execution runtime.

---

## 3. Communication Protocols & Workflows

### 3.1. Project Creation & Initialization
```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Client
    participant Server as Express Server
    participant DB as MongoDB
    participant FS as Host Filesystem

    User->>Client: Click "Create Project" (name, env)
    Client->>Server: POST /api/createProject { projectName, env }
    Server->>DB: Check uniqueness & save Project document
    Server->>FS: mkdir recursive (./workspaces/:userId/:projectId)
    Server-->>Client: 201 Created { project }
    Client->>Client: Navigate to /workspace/:projectId
```

---

### 3.2. Real-Time Terminal & Execution Session
```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Terminal as Xterm.js
    participant Socket as Socket.IO Client
    participant Server as Node.js Backend
    participant Docker as Docker Daemon
    participant Container as Project Container

    Socket->>Server: connect(auth: { token }, query: { projectId, env, projectName })
    Server->>Server: Verify JWT & extract userId
    Server->>Docker: Clean up stale containers (cloudide-:userId-:projectId)
    Server->>Docker: createContainer(image, cmd: ["sh"], tty: true, binds)
    Server->>Docker: container.start()
    Server->>Docker: container.attach(stream: true, hijack: true)
    Server-->>Socket: emit("container-ready", { hostPort, url })
    
    User->>Terminal: Keypress / command
    Terminal->>Socket: emit("terminal:write", data)
    Socket->>Server: Forward stream chunk
    Server->>Container: stream.write(data)
    Container-->>Server: stream.on("data", binaryBuffer)
    Server-->>Socket: emit("terminal:output", buffer)
    Socket-->>Terminal: terminal.write(buffer)
```

---

### 3.3. File Synchronization & Watcher Loop
```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Client as Editor / Tree
    participant Server as Backend
    participant Watcher as Chokidar
    participant Disk as Workspace Filesystem

    User->>Client: Edit code & Save (Ctrl+S)
    Client->>Server: emit("file:write", { path, content })
    Server->>Disk: fs.writeFile(fullSafePath, content)
    Server-->>Client: emit("file:saved", { path })
    
    Note over Disk,Watcher: File modified on disk (by editor or container process)
    Watcher->>Watcher: Detects change (change/add/unlink)
    Watcher-->>Server: watcher.on("all", event, path)
    Server-->>Client: emit("file:changed", { event, path })
    Client->>Client: Refresh tree or reload buffer
```

---

## 4. Key Architectural Decisions

| Aspect | Decision | Rationale |
| :--- | :--- | :--- |
| **Terminal Transport** | Raw binary buffers over WebSockets | Avoids UTF-8 string encoding corruption of ANSI color escapes and control characters. |
| **Container Setup Lock** | In-memory mutex (`connectionLocks`) | Prevents Docker 409 conflict errors caused by rapid React StrictMode double-mounting. |
| **Port Management** | Dynamic host port range (`4000-5000`) | Enables web previews and multi-container coexistence on a single host. |
| **File Watcher Exclusions** | Regex filter on directory names | Bypasses recursing into massive folders (`node_modules`, `.git`, `dist`) to minimize CPU/RAM overhead. |
| **Jupyter Embedding** | Dynamic config injection (`frame-ancestors *`) | Bypasses standard browser Content Security Policy (CSP) iframe embedding restrictions. |
| **Project Export** | Direct HTTP streaming archive | Packages workspace directly to response stream with level-9 zip compression without intermediate disk files. |
