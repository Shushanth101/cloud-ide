# Security & Isolation Specification

This document details the security posture, threat model, isolation barriers, and hardening strategies for **CloudIDE**.

---

## 1. Threat Model & Attack Surface

In a cloud-based development environment that executes arbitrary user-supplied code, security relies on enforcing strict boundaries across three planes:

```text
+-------------------------------------------------------------------+
| 1. Authentication Plane: Identity, Tokens, API & Socket Auth      |
+-------------------------------------------------------------------+
| 2. Filesystem Plane: Path Traversal Defenses, Isolated Workspaces  |
+-------------------------------------------------------------------+
| 3. Execution Plane: Container Virtualization, Resource Constraints |
+-------------------------------------------------------------------+
```

---

## 2. Filesystem Isolation & Path Traversal Prevention

### 2.1. Directory Structure Partitioning
User workspaces are segregated by authenticated user ID and project ID:
```text
server/workspaces/<userId>/<projectId>/
```
No user process or API request should ever access another user's workspace directory or escape to the host root.

### 2.2. Strict Path Canonicalization (`getSafePath`)
Malicious inputs such as `../../etc/passwd` or `..\..\Windows\System32` must be prevented. CloudIDE enforces strict validation on every file read, write, rename, and delete operation:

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

* **`path.resolve()`**: Resolves relative path symbols (`..`, `.`, multiple slashes) to an absolute path.
* **`startsWith(safeBase)`**: Verifies that the resolved path is strictly contained within the project's root folder before executing any filesystem I/O.

---

## 3. Container Virtualization & Execution Sandboxing

### 3.1. Kernel-Level Isolation
User processes run inside Docker containers leveraging Linux kernel namespaces:
* **PID Namespace**: Processes running inside the container cannot view or interact with processes on the host.
* **Mount Namespace**: The container filesystem root is isolated from the host. Only the project workspace folder (`./workspaces/<userId>/<projectId>`) is mounted.
* **Network Namespace**: Containers run on isolated bridges. Host services are not directly exposed inside the container.

### 3.2. Ephemeral Container Lifecycle
* **`AutoRemove: true`**: Containers automatically discard volatile state upon termination, preventing persistent malware or lingering processes.
* **Stale Container Pruning**: On every connection and project deletion, active containers with matching IDs are stopped and forcibly pruned.

---

## 4. Authentication & Authorization Controls

### 4.1. Password Hashing
User passwords are never stored in plaintext. Passwords are salted and hashed using **bcrypt** with a work factor of `10`:
```javascript
const hashedPassword = await bcrypt.hash(password, 10);
```

### 4.2. JWT Verification Across All Ingress Points
* **REST Endpoints**: Protected via `authMiddleware`:
  ```javascript
  const authHeader = req.headers.authorization || req.headers.Authorization;
  if (!authHeader?.startsWith('Bearer ')) return res.status(401).json({ message: 'Unauthorized' });
  const token = authHeader.split(' ')[1];
  jwt.verify(token, process.env.ACCESS_TOKEN_SECRET, (err, decoded) => { ... });
  ```
* **Socket.IO Real-Time Gateway**: Protected during the handshake phase before any socket event listeners or container processes are spawned.
* **Data Ownership Verification**: Project endpoints verify that the `createdBy` field matches the authenticated `userId`:
  ```javascript
  const project = await Project.findOne({ _id: projectId, createdBy: userId });
  if (!project) return res.status(404).json({ error: 'Project not found' });
  ```

---

## 5. Jupyter Notebook Security & CSP Sandboxing

Because Jupyter runs with `start-notebook.sh` inside an iframe:
* **Config Overwrite**: To allow iframe embedding, `Content-Security-Policy: frame-ancestors 'self' *` is set dynamically in the workspace.
* **Access Isolation**: Jupyter containers bind exclusively to an assigned ephemeral host port (`4000-5000`) and mount only the dedicated `/home/jovyan/work` workspace path.

---

## 6. Recommended Production Hardening Checklist

When deploying CloudIDE to production, the following infrastructure hardening measures are recommended:

### 1. Enforce Docker Resource Limits (cgroups)
Prevent fork bombs or memory exhaustion attacks by configuring explicit CPU and memory caps in `HostConfig`:
```javascript
HostConfig: {
  Memory: 512 * 1024 * 1024,      // 512 MB RAM limit
  NanoCpus: 1000000000,            // Limit to 1 CPU core
  PidsLimit: 100,                  // Prevent fork bombs
  Binds: [ ... ]
}
```

### 2. Run Container as Non-Root User
Ensure container processes run under an unprivileged user ID (e.g., `node` or `1000:1000`):
```javascript
User: "1000:1000"
```

### 3. Drop Superuser Capabilities
Drop unnecessary Linux capabilities to restrict system calls:
```javascript
HostConfig: {
  CapDrop: ["ALL"],
  CapAdd: ["CHOWN", "SETUID", "SETGID", "NET_BIND_SERVICE"]
}
```

### 4. Rate Limiting
Add express-rate-limit to `/api/auth/login` and `/api/auth/register` to prevent credential brute-forcing.
