# Technical Glossary & Concepts

This glossary defines key architectural terms and concepts used across the **CloudIDE** codebase.

---

### PTY (Pseudoterminal)
A pair of virtual devices (master and slave) that emulates a physical terminal interface. CloudIDE attaches Docker container shells via PTY to enable interactive bash/sh sessions.

### Bind Mount
A Docker storage mechanism that mounts a directory on the host machine (`server/workspaces/:userId/:projectId`) directly into a specific container path (`/workspace`). Changes made on the host or inside the container are instantly mirrored.

### Chokidar
A Node.js cross-platform filesystem watcher that abstracts OS-level notification mechanisms (`fs.watch`, `inotify`, `FSEvents`) and eliminates duplicate event bursts.

### Dockerode
An asynchronous, Promise-ready Node.js library for interacting with the Docker Remote API over Unix domain sockets or Windows named pipes.

### Monaco Editor
The web-based code editor that powers Visual Studio Code, integrated into CloudIDE for rich syntax highlighting, bracket matching, and auto-completion.

### Xterm.js
A terminal front-end component written in TypeScript that runs in the browser, rendering ANSI color codes, text formatting, and handling keyboard interaction.

### FitAddon
An Xterm.js extension that dynamically computes terminal row and column dimensions according to the enclosing DOM element boundaries.

### Connection Mutex Lock
An in-memory lock table in CloudIDE backend that prevents race conditions and Docker 409 conflict errors during rapid socket reconnections or React StrictMode double mounts.
