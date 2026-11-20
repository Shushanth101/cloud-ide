# Troubleshooting & Diagnostics Guide

This document lists common development and operational issues in CloudIDE, their root causes, and verified solutions.

---

## 1. Docker Daemon Connection Errors

### Symptoms
- Backend crashes with `Error: connect ENOENT //./pipe/docker_engine` (Windows)
- Backend crashes with `Error: connect ENOENT /var/run/docker.sock` (Linux/macOS)

### Cause
Docker Desktop or Docker daemon is either not running or the current user lacks socket permissions.

### Solutions
- **Windows**: Launch Docker Desktop and ensure it displays "Engine Running". In Docker Settings > General, enable "Expose daemon on tcp://localhost:2375 without TLS" if pipe connection fails.
- **Linux**: Verify Docker service is active:
  ```bash
  sudo systemctl status docker
  sudo usermod -aG docker $USER
  newgrp docker
  ```

---

## 2. Port Allocation Collisions (EADDRINUSE)

### Symptoms
- Container fails to start with `port is already allocated` or port conflict in range `4000-5000`.

### Cause
Stale containers from abnormal browser terminations holding port mappings.

### Solution
CloudIDE includes automatic cleanup on user reconnection. To manually purge dangling containers:
```bash
docker ps -q --filter "name=cloudide-" | xargs -r docker rm -f
```

---

## 3. Terminal Sizing Distortions

### Symptoms
- Text wraps prematurely or columns appear compressed in Xterm.js.

### Cause
Terminal dimension discrepancy between frontend viewport and backend PTY.

### Solution
Trigger `@xterm/addon-fit` after container creation and on window resize:
```javascript
useEffect(() => {
    const handleResize = () => {
        fitAddon.fit();
        socket.emit("terminal:resize", { cols: terminal.cols, rows: terminal.rows });
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
}, []);
```
