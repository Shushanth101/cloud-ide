# Monitoring, Metrics & Telemetry Specification

This document details the telemetry metrics and health monitoring instrumentation designed for **CloudIDE**.

---

## 1. Container Resource Telemetry

CloudIDE monitors running sandbox containers using Dockerode's streaming stats API:

```javascript
container.stats({ stream: true }, (err, stream) => {
    if (err) return;
    stream.on('data', (buffer) => {
        const stats = JSON.parse(buffer.toString());
        const cpuPercent = calculateCPUPercent(stats);
        const memUsage = stats.memory_stats.usage;
        
        socket.emit("metrics:container", {
            cpu: cpuPercent,
            memory: memUsage,
            memoryLimit: stats.memory_stats.limit
        });
    });
});
```

---

## 2. Real-Time Connection Health

- **Heartbeat Ping/Pong**: Socket.IO configured with 10s ping interval and 5s timeout.
- **Active Workspace Concurrency**: Tracks active container allocations and port range usage (4000-5000) to prevent port pool exhaustion.
- **Automatic Stale Reaper**: Inactive sessions (>30 minutes of socket disconnection) trigger automatic container shutdown and file watcher unregistration.
