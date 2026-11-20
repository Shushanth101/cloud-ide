# CloudIDE Future Architecture Roadmap

This document outlines the planned technical evolutions, architectural milestones, and upcoming feature enhancements for CloudIDE.

---

## Milestone 1: Multi-User Collaborative Editing (Q1)
- **CRDT / Operational Transformation**: Integration of Yjs or Automerge over Socket.IO to enable Google Docs-style simultaneous editing.
- **Shared Awareness**: Real-time cursor markers, user selection highlights, and active presence indicators across connected collaborators.

---

## Milestone 2: Git Version Control in UI (Q2)
- **Visual Git Client**: Commit history graph, staged file diffs, branch switching, and merge conflict resolution integrated directly into the sidebar.
- **Credential Storage**: Secure personal access token (PAT) and SSH key management for direct pushes to GitHub / GitLab.

---

## Milestone 3: Kubernetes Container Runner (Q3)
- **K8s Pod Sandboxes**: Replace Dockerode local container orchestration with dynamic Kubernetes Pod allocations for cloud multi-node scalability.
- **Persistent Volume Claims (PVC)**: Elastic dynamic storage provisioning per tenant with automatic snapshot backups.

---

## Milestone 4: Custom Dockerfile Environments (Q4)
- **Custom Runtimes**: Allow users to specify custom `Dockerfile` recipes for specialized dependencies (Rust, Go, C++, CUDA/PyTorch).
- **Pre-warmed Container Pools**: Maintain warm container pools to decrease workspace initialization latency from 1.8s to <300ms.
