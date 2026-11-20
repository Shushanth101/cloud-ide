# Local Development & Setup Guide

This guide provides step-by-step instructions for configuring and running **CloudIDE** locally on Windows, macOS, or Linux.

---

## 1. Prerequisites

Before setting up CloudIDE, ensure the following software is installed and running on your host machine:

| Requirement | Minimum Version | Description |
| :--- | :--- | :--- |
| **Node.js** | `>= 18.0.0` (Recommended: v20 LTS) | JavaScript runtime for both client and server |
| **npm** | `>= 9.0.0` | Package manager |
| **Docker** | `>= 24.0.0` (Docker Desktop / Docker Engine) | Virtualization engine for project runtime containers |
| **MongoDB** | `>= 6.0.0` (or MongoDB Atlas URI) | Document database for user and project storage |
| **Git** | `>= 2.30.0` | Version control |

> [!IMPORTANT]
> **Docker daemon must be actively running** before starting the CloudIDE server. On Windows or macOS, ensure Docker Desktop is started and shows "Engine running".

---

## 2. Repository Structure

```text
cloudide/
├── client/              # React 19 + Vite frontend
├── server/              # Node.js + Express + Dockerode backend
│   └── workspaces/      # Auto-generated project files per user
├── docs/                # Architecture and technical specifications
├── ARCHITECTURE.md      # High-level system design
└── CONTRIBUTING.md      # Contribution standards
```

---

## 3. Server Setup

### 3.1. Install Dependencies
Open a terminal in the `server` directory:
```bash
cd server
npm install
```

### 3.2. Configure Environment Variables
Create a `.env` file in the `server/` root (or edit the existing one):

```env
PORT=3000
MONGO_URI=mongodb://localhost:27017/cloudide
ACCESS_TOKEN_SECRET=your_super_secret_jwt_key_at_least_32_chars_long
```

| Variable | Description | Default Example |
| :--- | :--- | :--- |
| `PORT` | Port for the Express server and Socket.IO | `3000` |
| `MONGO_URI` | MongoDB connection string (local or cloud) | `mongodb://127.0.0.1:27017/cloudide` |
| `ACCESS_TOKEN_SECRET` | Secret key used to sign and verify user JWTs | Random 32+ character string |

### 3.3. Pre-Pull Base Docker Images (Recommended)
To prevent delays during the first project launch, pre-pull the supported container images:

```bash
docker pull node:alpine
docker pull python:3.12-slim
docker pull eclipse-temurin:17-jdk-alpine
docker pull jupyter/scipy-notebook
```

### 3.4. Start the Server
Run the backend with live reloading:
```bash
npm run dev
```
You should see:
```text
Connected to MongoDB
Server running on port 3000
```

---

## 4. Client Setup

### 4.1. Install Dependencies
In a separate terminal, navigate to the `client` directory:
```bash
cd client
npm install
```

### 4.2. Configure Backend API URL
By default, the client communicates with `http://localhost:3000/api`. This can be verified in `client/src/utils/api.js`:
```javascript
const api = axios.create({
  baseURL: 'http://localhost:3000/api',
});
```

### 4.3. Start Vite Development Server
```bash
npm run dev
```
Open your browser and navigate to:
```text
http://localhost:5173
```

---

## 5. Verification Checklist

1. **Sign Up**: Navigate to `http://localhost:5173/register` and create an account.
2. **Dashboard**: Verify you are redirected to the dashboard after login.
3. **Project Creation**: Click "Create Project", name it `demo-node`, select `node`, and click Submit.
4. **Workspace Verification**:
   * Monaco Editor loads on the left/center pane.
   * Xterm.js terminal connects at the bottom with a live `sh` prompt.
   * Run `node -v` or `echo "hello cloudide"` in the terminal to verify the Docker container is responsive.
   * Create a file `index.js`, write `console.log("ready");`, and save (Ctrl+S).
   * Check that the file appears in the file tree and runs via `node index.js` in the terminal.

---

## 6. Common Troubleshooting

### 1. Docker Connection Error (`connect ENOENT //./pipe/docker_engine` or `/var/run/docker.sock`)
* **Cause**: Docker daemon is stopped, not installed, or lacks permission.
* **Fix**: Ensure Docker Desktop is running. On Linux, ensure your user is in the `docker` user group (`sudo usermod -aG docker $USER`).

### 2. MongoDB Connection Failure
* **Cause**: Local `mongod` service is not active, or Atlas IP whitelist rejected connection.
* **Fix**: Check `mongod --version` or verify your MongoDB Atlas cluster Network Access allows your current IP.

### 3. Port Conflict (EADDRINUSE 3000 / 5173)
* **Cause**: Another service or orphaned node process is running on port 3000 or 5173.
* **Fix**:
  * Windows: `netstat -ano | findstr :3000` followed by `taskkill /PID <PID> /F`
  * Linux/macOS: `lsof -i :3000` followed by `kill -9 <PID>`

### 4. Container 409 Conflict Error
* **Cause**: Previous container with the same name was not cleaned up during abrupt exit.
* **Fix**: The backend has built-in connection locking and cleanup, but you can manually prune all stopped containers via:
  ```bash
  docker container prune -f
  ```
