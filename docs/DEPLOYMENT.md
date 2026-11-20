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


---

## 3. Nginx Reverse Proxy Configuration

WebSockets require explicit `Upgrade` and `Connection` HTTP header mappings. Below is the production Nginx server block configuration:

```nginx
map $http_upgrade $connection_upgrade {
    default upgrade;
    ''      close;
}

server {
    listen 80;
    server_name ide.example.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    server_name ide.example.com;

    ssl_certificate /etc/letsencrypt/live/ide.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/ide.example.com/privkey.pem;

    # Client frontend static files
    location / {
        root /var/www/cloudide/client/dist;
        index index.html;
        try_files $uri $uri/ /index.html;
    }

    # Backend REST API
    location /api/ {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # Real-time WebSockets Gateway
    location /socket.io/ {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
        proxy_read_timeout 86400s;
        proxy_send_timeout 86400s;
    }

    # Dynamic project preview port ranges (4000-5000)
    location ~ ^/preview/(?<target_port>4[0-9]{3}|5000)/(?<remaining_path>.*)$ {
        proxy_pass http://127.0.0.1:$target_port/$remaining_path;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
        proxy_set_header Host $host;
    }
}
```

---

## 4. Resource Allocation & System Limits

Because each tenant container spawns OS threads and filesystem watchers, ensure host system limits are properly tuned:

```bash
# Increase file descriptor limit for Chokidar watcher scalability
sysctl -w fs.file-max=2097152

# Increase inotify user watch instances (Linux hosts)
echo "fs.inotify.max_user_watches=524288" >> /etc/sysctl.conf
sysctl -p
```
