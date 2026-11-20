# CloudIDE Production Deployment Guide

This guide details deployment architectures, container orchestration, and environment configuration for running **CloudIDE** in production environments.

---

## 1. Production Architecture Overview

In production, CloudIDE operates behind a reverse proxy (e.g., Nginx, Caddy, or Traefik) that handles SSL termination, static asset caching, and WebSocket connection upgrades.

```mermaid
flowchart TD
    Internet([Public Internet / HTTPS]) --> Proxy[Nginx / Reverse Proxy :443]
    Proxy -->|Static UI Assets / Direct| ClientBuild[Vite Production Build (Dist)]
    Proxy -->|REST API Requests /api/*| ExpressCluster[Node.js Express API :3000]
    Proxy -->|WebSocket Handshake /socket.io/*| SocketGateway[Socket.IO Server :3000]
    
    ExpressCluster --> MongoCluster[(MongoDB Replica Set)]
    SocketGateway --> DockerHost[Docker Daemon Socket]
    DockerHost --> Sandboxes[Tenant Workspaces Containers]
    Proxy -.->|Dynamic Port Forward 4000-5000| Sandboxes
```

---

## 2. Docker Compose Production Specification

Create `docker-compose.prod.yml` in the project root:

```yaml
version: '3.8'

services:
  mongodb:
    image: mongo:7.0
    container_name: cloudide-mongo
    restart: unless-stopped
    volumes:
      - mongo-data:/data/db
    environment:
      MONGO_INITDB_ROOT_USERNAME: admin
      MONGO_INITDB_ROOT_PASSWORD: ${MONGO_ROOT_PASSWORD}
    networks:
      - cloudide-net

  server:
    build:
      context: ./server
      dockerfile: Dockerfile
    container_name: cloudide-server
    restart: unless-stopped
    depends_on:
      - mongodb
    environment:
      PORT: 3000
      MONGO_URI: mongodb://admin:${MONGO_ROOT_PASSWORD}@mongodb:27017/cloudide?authSource=admin
      ACCESS_TOKEN_SECRET: ${ACCESS_TOKEN_SECRET}
      WORKSPACE_ROOT: /app/workspaces
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock
      - workspace-data:/app/workspaces
    ports:
      - "3000:3000"
      - "4000-5000:4000-5000"
    networks:
      - cloudide-net

volumes:
  mongo-data:
  workspace-data:

networks:
  cloudide-net:
    driver: bridge
```
