require('dotenv').config();
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const authRoutes = require('./routes/authRoutes');
const authMiddleware = require("./middlewares/authMiddleware.js")
const User = require("./models/User.js");
const Project = require('./models/Project.js');
const fs = require("fs/promises")
const fsSync = require("fs")
const Docker = require('dockerode');
const path = require('path');
const {createServer} = require('http')
const { Server } = require('socket.io')
const chokidar =require('chokidar');
const { ZipArchive } = require("archiver")


const app = express();
const httpServer = createServer(app)
const io =new  Server(httpServer,{
  cors:{
    origin:"*"
  }
});
const PORT = process.env.PORT || 3000;
const docker = process.platform === 'win32'
  ? new Docker({ socketPath: '//./pipe/docker_engine' })
  : new Docker({ socketPath: '/var/run/docker.sock' });


// Middleware
app.use(cors({ origin: '*' }));
app.use(express.json());

// Routes
app.use('/api/auth', authRoutes);


app.post("/api/createNodeProject", authMiddleware, async (req, res) => {
  try {
    const { projectName, metadata } = req.body;
    const userId = req.user;

    if (!projectName) {
      return res.status(400).json({
        message: "Project name is required"
      });
    }

    const project = await Project.create({
      name: projectName,
      createdBy: userId,
      metadata: {
        env: "node",
        ...(metadata || {})
      }
    });

    const projectPath = path.join(
      process.cwd(),
      "workspaces",
      String(userId),
      String(project._id)
    );

    await fs.mkdir(projectPath, { recursive: true });

    return res.status(201).json({
      message: "Project created successfully",
      project
    });

  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message: "Project name already exists"
      });
    }

    return res.status(500).json({
      message: "Something went wrong",
      error: error.message
    });
  }
});

app.post("/api/createJupyterProject", authMiddleware, async (req, res) => {
  try {
    const { projectName } = req.body;
    const userId = req.user;

    if (!projectName) {
      return res.status(400).json({
        message: "Project name is required"
      });
    }

    const project = await Project.create({
      name: projectName,
      createdBy: userId,
      metadata: {
        env: "jupyter"
      }
    });

    const projectPath = path.join(
      process.cwd(),
      "workspaces",
      String(userId),
      String(project._id)
    );

    await fs.mkdir(projectPath, { recursive: true });

    return res.status(201).json({
      message: "Jupyter project created successfully",
      project
    });

  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message: "Project name already exists"
      });
    }

    return res.status(500).json({
      message: "Something went wrong",
      error: error.message
    });
  }
});

app.get("/api/listProjects", authMiddleware, async (req, res) => {
  try {
    const userId = req.user;

    const projects = await Project.find({ createdBy: userId });

    return res.status(200).json({
      message: "Projects fetched successfully",
      projects
    });

  } catch (error) {
    return res.status(500).json({
      message: "Something went wrong",
      error: error.message
    });
  }
});

//io
const Images = {
  node: "node:alpine",
  java8:  "eclipse-temurin:8-jdk-alpine",
  java11: "eclipse-temurin:11-jdk-alpine",
  java17: "eclipse-temurin:17-jdk-alpine",
  python312: "python:3.12-slim",
  jupyter: "jupyter/scipy-notebook"
};

const usedPorts = new Set();
const connectionLocks = new Map();

function getAvailablePort(start = 4000, end = 5000) {
  for (let port = start; port <= end; port++) {
    if (!usedPorts.has(port)) {
      usedPorts.add(port);
      return port;
    }
  }

  throw new Error("No available ports");
}
// Socket.IO middleware — populate socket.data from handshake
io.use((socket, next) => {
  try {
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error('Authentication required'));

    const jwt = require('jsonwebtoken');
    const decoded = jwt.verify(token, process.env.ACCESS_TOKEN_SECRET);

    const { projectId, projectName, env } = socket.handshake.query;
    socket.data.userId = decoded.id;
    socket.data.projectId = projectId;
    socket.data.projectName = projectName;
    socket.data.env = env || 'node';
    next();
  } catch (err) {
    next(new Error('Invalid token'));
  }
});

io.on("connect", async (socket) => {
  console.log("Client connected:", socket.id);
  const { projectName, projectId, env, userId } = socket.data;
  const containerName = `cloudide-${userId}-${projectId}`;

  // Acquire connection lock to serialize container setup and avoid 409 conflicts
  while (connectionLocks.get(containerName)) {
    console.log(`Waiting for existing setup of ${containerName} to complete...`);
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  connectionLocks.set(containerName, true);

  try {
    const image = Images[env];

    if (!image) {
      socket.emit("error", "Invalid environment");
      return;
    }

    const hostPort = getAvailablePort();

    const projectPath = path.join(
      process.cwd(),
      "workspaces",
      String(userId),
      String(projectId)
    );

    // Cache resize events that arrive during container setup.
    let cachedCols = 80;
    let cachedRows = 24;
    socket.on('terminal:resize', ({ cols, rows }) => {
      if (cols && rows) {
        cachedCols = cols;
        cachedRows = rows;
      }
    });

    // Clean up any existing container with the same name first to avoid port conflicts and duplicate containers
    try {
      const existingContainer = docker.getContainer(containerName);
      const info = await existingContainer.inspect();
      if (info.State.Running) {
        await existingContainer.stop().catch(() => {});
      }
      await existingContainer.remove({ force: true }).catch(() => {});
      console.log(`Cleaned up existing container: ${containerName}`);
    } catch (err) {
      // Container doesn't exist or is not running
    }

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
          "3000/tcp": [
            {
              HostPort: String(hostPort)
            }
          ]
        },

        AutoRemove: true
      }
    });

    socket.data.container = container;
    socket.data.hostPort = hostPort;

    // Start container first
    await container.start();

    // Attach stream (Tty is true, so Docker sends raw text/ansi bytes without multiplex headers)
    const stream = await container.attach({
      stream: true,
      stdout: true,
      stderr: true,
      stdin: true,
      hijack: true
    });

    // Apply whatever resize we cached during setup
    const applyResize = async (cols, rows) => {
      try {
        await container.resize({ w: cols, h: rows });
      } catch (error) {
        console.error("Failed to resize terminal:", error.message);
      }
    };
    await applyResize(cachedCols, cachedRows);

    // Remove the caching listener and replace with the live one
    socket.removeAllListeners('terminal:resize');
    socket.on('terminal:resize', async ({ cols, rows }) => {
      if (!cols || !rows) return;
      await applyResize(cols, rows);
    });

    socket.emit("container-ready", {
      message: "Container started",
      hostPort,
      url: `http://localhost:${hostPort}`
    });

    // Optimized chokidar watcher that completely ignores directories rather than recursing into them
    const watcher = chokidar.watch(projectPath, {
      ignored: (filePath) => {
        const normalized = filePath.replace(/\\/g, '/');
        return /\/(node_modules|\.git|dist|\.next)(\/|$)/.test(normalized);
      },
      ignoreInitial: true
    });

    watcher.on("all", (event, changedPath) => {
      const relativePath = path.relative(projectPath, changedPath).replace(/\\/g, '/');

      socket.emit("file:changed", {
        event,
        path: relativePath
      });
    });

    socket.on("file:read", async ({ path: filePath }) => {
      try {
        const fullPath = getSafePath(projectPath, filePath);
        console.log("Reading file:", fullPath);

        const stat = await fs.stat(fullPath);

        if (!stat.isFile()) {
          return socket.emit("file:error", {
            message: "Requested path is not a file",
            path: filePath
          });
        }

        const content = await fs.readFile(fullPath, "utf-8");

        socket.emit("file:content", {
          path: filePath,
          content
        });

      } catch (error) {
        socket.emit("file:error", {
          message: error.message,
          path: filePath
        });
      }
    });

    socket.on("file:write", async ({ path: filePath, content }) => {
      try {
        const fullPath = getSafePath(projectPath, filePath);

        await fs.mkdir(path.dirname(fullPath), { recursive: true });
        await fs.writeFile(fullPath, content, "utf-8");

        socket.emit("file:saved", {
          path: filePath
        });

      } catch (error) {
        socket.emit("file:error", {
          message: error.message,
          path: filePath
        });
      }
    });

    socket.on("file:delete", async ({ path: filePath }) => {
      try {
        const fullPath = getSafePath(projectPath, filePath);
        await fs.rm(fullPath, { recursive: true, force: true });

        socket.emit("file:deleted", {
          path: filePath
        });

      } catch (error) {
        socket.emit("file:error", {
          message: error.message,
          path: filePath
        });
      }
    });

    socket.on("file:rename", async ({ oldPath, newPath }) => {
      try {
        const fullOldPath = getSafePath(projectPath, oldPath);
        const fullNewPath = getSafePath(projectPath, newPath);

        await fs.mkdir(path.dirname(fullNewPath), { recursive: true });
        await fs.rename(fullOldPath, fullNewPath);

        socket.emit("file:renamed", {
          oldPath,
          newPath
        });

      } catch (error) {
        socket.emit("file:error", {
          message: error.message,
          oldPath,
          newPath
        });
      }
    });

    socket.on("create:dir", async ({ path: dirPath }) => {
      try {
        const fullPath = getSafePath(projectPath, dirPath);
        await fs.mkdir(fullPath, { recursive: true });

        socket.emit("dir:created", {
          path: dirPath
        });

      } catch (error) {
        socket.emit("dir:error", {
          message: error.message,
          path: dirPath
        });
      }
    });

    socket.on("terminal:write", (data) => {
      stream.write(data);
    });

    // Stream raw binary buffer directly to avoid UTF-8 encoding string corruption of ANSI escapes
    stream.on("data", (chunk) => {
      socket.emit("terminal:output", chunk);
    });

    socket.on("disconnect", async () => {
      try {
        watcher.close();
        await container.stop().catch(() => {});
      } catch (error) {
        console.error("Disconnect cleanup error:", error.message);
      }
    });

  } catch (error) {
    socket.emit("error", error.message);
  } finally {
    connectionLocks.delete(containerName);
  }
});


function getSafePath(baseDir, userPath) {
  const fullPath = path.resolve(baseDir, userPath);
  const safeBase = path.resolve(baseDir);

  if (!fullPath.startsWith(safeBase)) {
    throw new Error("Invalid file path");
  }

  return fullPath;
}


app.get("/api/getProjectFileTree", authMiddleware, async (req, res) => {
  try {
    const { projectId } = req.query;
    const userId = req.user;

    if (!projectId) {
      return res.status(400).json({
        message: "Project ID is required"
      });
    }

    const projectPath = path.join(
      process.cwd(),
      "workspaces",
      String(userId),
      String(projectId)
    );

    const tree = await getFileTree(projectPath);

    return res.status(200).json({
      message: "File tree fetched successfully",
      tree
    });

  } catch (error) {
    return res.status(500).json({
      message: "Something went wrong",
      error: error.message
    });
  }
});

app.get("/api/getContainerEnvironments", authMiddleware, (req, res) => {
  try {
    return res.status(200).json({
      environments: Object.keys(Images)
    });
  } catch (error) {
    return res.status(500).json({
      message: "Something went wrong",
      error: error.message
    });
  }
});



app.get(['/api/downloadUserProject', '/api/downloadUserWorkSpace'], authMiddleware, async (req, res) => {
  try {
    const userId = req.user;
    const projectId = req.query.projectId;

    if (!projectId) {
      return res.status(400).json({ error: 'Project ID is required' });
    }

    const projectPath = path.join(
      process.cwd(),
      "workspaces",
      String(userId),
      String(projectId)
    );

    console.log(`[Download] Request received. Project ID: ${projectId}, User ID: ${userId}`);
    console.log(`[Download] Target path: ${projectPath}`);

    // Check project folder exists
    if (!fsSync.existsSync(projectPath)) {
      console.log(`[Download] Project folder not found: ${projectPath}`);
      return res.status(404).json({ error: 'Project workspace directory not found' });
    }

    let projectName = 'workspace';
    if (mongoose.Types.ObjectId.isValid(projectId)) {
      const projectDoc = await Project.findById(projectId).select('name');
      if (projectDoc?.name) {
        projectName = projectDoc.name;
      }
    }

    const safeName = projectName.replace(/[^\w\-_.]/g, '_');
    console.log(`[Download] Packaging archive for project: ${safeName}`);

    res.setHeader('Content-Disposition', `attachment; filename="${safeName}.zip"`);
    res.setHeader('Content-Type', 'application/zip');

    const archive = new ZipArchive({ zlib: { level: 9 } });

    // Stream error (e.g. read permission issue mid-zip)
    archive.on('error', (err) => {
      console.error('[Download] Archive zipping error:', err);
      if (!res.writableEnded) {
        res.destroy();
      }
    });

    // Client disconnected mid-download
    req.on('close', () => {
      if (!res.writableEnded) {
        console.log('[Download] Client closed request prematurely. Aborting archive.');
        archive.abort();
      }
    });

    archive.pipe(res);

    // Efficiently package workspace files recursively while ignoring bulky dependency/version folders,
    // but fully preserving vital dotfiles (like .gitignore and .env).
    archive.glob('**/*', {
      cwd: projectPath,
      ignore: ['node_modules/**', '.git/**', 'dist/**', '.next/**'],
      dot: true
    });

    await archive.finalize();
    console.log('[Download] Archive successfully finalized and sent.');
  } catch (err) {
    console.error('[Download] Unhandled exception occurred:', err);
    if (!res.headersSent) {
      return res.status(500).json({ error: 'Failed to package workspace', details: err.message });
    }
  }
});

app.delete('/api/deleteUserProject', authMiddleware, async (req, res) => {
  try {
    const userId = req.user;
    const projectId = req.query.projectId || req.body.projectId;

    if (!projectId) {
      return res.status(400).json({ error: 'Project ID is required' });
    }

    if (!mongoose.Types.ObjectId.isValid(projectId)) {
      return res.status(400).json({ error: 'Invalid Project ID' });
    }

    // Verify the project exists and belongs to the authenticated user
    const project = await Project.findOne({ _id: projectId, createdBy: userId });
    if (!project) {
      return res.status(404).json({ error: 'Project not found' });
    }

    const containerName = `cloudide-${userId}-${projectId}`;
    const jupyterContainerName = `cloudide-jupyter-${userId}-${projectId}`;

    // Clean up active Docker container if it exists
    try {
      const existingContainer = docker.getContainer(containerName);
      const info = await existingContainer.inspect();
      if (info.State.Running) {
        await existingContainer.stop().catch(() => {});
      }
      await existingContainer.remove({ force: true }).catch(() => {});
      console.log(`[Delete] Cleaned up active container: ${containerName}`);
    } catch (err) {
      // Container doesn't exist or is not running, ignore
    }

    // Clean up active Jupyter container if it exists
    try {
      const existingJupyterContainer = docker.getContainer(jupyterContainerName);
      const info = await existingJupyterContainer.inspect();
      if (info.State.Running) {
        await existingJupyterContainer.stop().catch(() => {});
      }
      await existingJupyterContainer.remove({ force: true }).catch(() => {});
      console.log(`[Delete] Cleaned up active Jupyter container: ${jupyterContainerName}`);
    } catch (err) {
      // Container doesn't exist or is not running, ignore
    }

    // Clean up project files recursively
    const projectPath = path.join(
      process.cwd(),
      "workspaces",
      String(userId),
      String(projectId)
    );

    if (fsSync.existsSync(projectPath)) {
      await fs.rm(projectPath, { recursive: true, force: true });
      console.log(`[Delete] Deleted project workspace directory: ${projectPath}`);
    }

    // Delete project from database
    await Project.deleteOne({ _id: projectId });
    console.log(`[Delete] Deleted project document: ${projectId}`);

    return res.status(200).json({ message: 'Project deleted successfully' });
  } catch (err) {
    console.error('[Delete] Unhandled exception occurred:', err);
    return res.status(500).json({ error: 'Failed to delete project', details: err.message });
  }
});

app.post('/api/startJupyterProject', authMiddleware, async (req, res) => {
  try {
    const userId = req.user;
    const projectId = req.body.projectId || req.query.projectId;

    if (!projectId) {
      return res.status(400).json({ error: 'Project ID is required' });
    }

    if (!mongoose.Types.ObjectId.isValid(projectId)) {
      return res.status(400).json({ error: 'Invalid Project ID' });
    }

    // Verify the project exists and belongs to the authenticated user
    const project = await Project.findOne({ _id: projectId, createdBy: userId });
    if (!project) {
      return res.status(404).json({ error: 'Project not found' });
    }

    const projectPath = path.join(
      process.cwd(),
      "workspaces",
      String(userId),
      String(projectId)
    );

    // Make sure project directory exists
    if (!fsSync.existsSync(projectPath)) {
      await fs.mkdir(projectPath, { recursive: true });
    }

    // Automatically create a Jupyter configuration file to bypass the iframe Content-Security-Policy restriction.
    // We set 'frame-ancestors' to '*' and allow cross-origin requests.
    const configPath = path.join(projectPath, 'jupyter_server_config.py');
    const notebookConfigPath = path.join(projectPath, 'jupyter_notebook_config.py');
    const configContent = `
c = get_config()
c.ServerApp.tornado_settings = {
    'headers': {
        'Content-Security-Policy': "frame-ancestors 'self' *",
        'Access-Control-Allow-Origin': '*'
    },
    'cookie_options': {'SameSite': 'None', 'Secure': True}
}
c.NotebookApp.tornado_settings = {
    'headers': {
        'Content-Security-Policy': "frame-ancestors 'self' *",
        'Access-Control-Allow-Origin': '*'
    },
    'cookie_options': {'SameSite': 'None', 'Secure': True}
}
c.ServerApp.allow_origin = '*'
c.NotebookApp.allow_origin = '*'
c.ServerApp.allow_origin_pat = '.*'
c.NotebookApp.allow_origin_pat = '.*'
c.ServerApp.disable_check_xsrf = True
c.NotebookApp.disable_check_xsrf = True
`;
    await fs.writeFile(configPath, configContent, 'utf-8');
    await fs.writeFile(notebookConfigPath, configContent, 'utf-8');

    const containerName = `cloudide-jupyter-${userId}-${projectId}`;
    const container = docker.getContainer(containerName);

    // Helper function to inspect container and get host port
    const getHostPortFromContainer = async (c) => {
      const info = await c.inspect();
      const portBindings = info.NetworkSettings.Ports["8888/tcp"];
      if (portBindings && portBindings.length > 0) {
        return portBindings[0].HostPort;
      }
      throw new Error("Port binding not found");
    };

    // Check if container already exists
    try {
      const info = await container.inspect();
      const hasConfigEnv = info.Config && info.Config.Env && info.Config.Env.some(env => env.includes('JUPYTER_CONFIG_DIR='));
      
      // If it exists, is running, and has the correct config folder set, return the URL
      if (info.State.Running && hasConfigEnv) {
        const port = await getHostPortFromContainer(container);
        console.log(`[Jupyter] Container ${containerName} is already running with correct config on port ${port}`);
        return res.status(200).json({
          url: `http://localhost:${port}`
        });
      }

      // Otherwise, remove it to recreate it with the correct configuration and environment variables
      console.log(`[Jupyter] Container ${containerName} exists but is stopped or lacks correct config. Recreating...`);
      if (info.State.Running) {
        await container.stop().catch(() => {});
      }
      await container.remove({ force: true }).catch(() => {});

    } catch (err) {
      // Container doesn't exist, we will create and start a new one
    }

    console.log(`[Jupyter] Creating new container with custom configuration directory: ${containerName}`);
    const hostPort = getAvailablePort();

    // Create container
    // We bind host directory workspace to /home/jovyan/work inside jupyter/scipy-notebook.
    // We disable token and password login so the developer can access it immediately.
    // We set JUPYTER_CONFIG_DIR=/home/jovyan/work so Jupyter reads our custom configurations.
    const newContainer = await docker.createContainer({
      name: containerName,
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
      ExposedPorts: {
        "8888/tcp": {}
      },
      HostConfig: {
        Binds: [
          `${projectPath}:/home/jovyan/work`
        ],
        PortBindings: {
          "8888/tcp": [
            {
              HostPort: String(hostPort)
            }
          ]
        },
        AutoRemove: false // Do not autoremove so they don't lose notebook session immediately
      }
    });

    await newContainer.start();
    console.log(`[Jupyter] Started new container ${containerName} with JUPYTER_CONFIG_DIR env on port ${hostPort}`);

    return res.status(200).json({
      url: `http://localhost:${hostPort}`
    });

  } catch (error) {
    console.error('[Jupyter] Unhandled exception occurred:', error);
    return res.status(500).json({ error: 'Failed to start Jupyter Notebook container', details: error.message });
  }
});

app.delete('/api/deleteJupyterProject', authMiddleware, async (req, res) => {
  try {
    const userId = req.user;
    const projectId = req.query.projectId || req.body.projectId;

    if (!projectId) {
      return res.status(400).json({ error: 'Project ID is required' });
    }

    if (!mongoose.Types.ObjectId.isValid(projectId)) {
      return res.status(400).json({ error: 'Invalid Project ID' });
    }

    // Verify the project exists and belongs to the authenticated user
    const project = await Project.findOne({ _id: projectId, createdBy: userId });
    if (!project) {
      return res.status(404).json({ error: 'Project not found' });
    }

    const jupyterContainerName = `cloudide-jupyter-${userId}-${projectId}`;

    // Clean up active Jupyter container if it exists
    try {
      const existingJupyterContainer = docker.getContainer(jupyterContainerName);
      const info = await existingJupyterContainer.inspect();
      if (info.State.Running) {
        await existingJupyterContainer.stop().catch(() => {});
      }
      await existingJupyterContainer.remove({ force: true }).catch(() => {});
      console.log(`[Delete Jupyter] Cleaned up active Jupyter container: ${jupyterContainerName}`);
    } catch (err) {
      // Container doesn't exist or is not running, ignore
    }

    // Clean up project files recursively
    const projectPath = path.join(
      process.cwd(),
      "workspaces",
      String(userId),
      String(projectId)
    );

    if (fsSync.existsSync(projectPath)) {
      await fs.rm(projectPath, { recursive: true, force: true });
      console.log(`[Delete Jupyter] Deleted project workspace directory: ${projectPath}`);
    }

    // Delete project from database
    await Project.deleteOne({ _id: projectId });
    console.log(`[Delete Jupyter] Deleted project document: ${projectId}`);

    return res.status(200).json({ message: 'Jupyter project deleted successfully' });
  } catch (err) {
    console.error('[Delete Jupyter] Unhandled exception occurred:', err);
    return res.status(500).json({ error: 'Failed to delete Jupyter project', details: err.message });
  }
});

const getFileTree = async (dir, basePath = "") => {
  const fullPath = path.join(dir, basePath);

  const files = await fs.readdir(fullPath, {
    withFileTypes: true
  });

  const tree = [];

  for (const file of files) {
    const relativePath = path.join(basePath, file.name).replace(/\\/g, '/');

    if (file.isDirectory()) {
      tree.push({
        name: file.name,
        path: relativePath,
        type: "folder",
        children: await getFileTree(dir, relativePath)
      });

    } else {
      tree.push({
        name: file.name,
        path: relativePath,
        type: "file"
      });
    }
  }

  return tree;
};


mongoose.connect(process.env.MONGO_URI)
  .then(() => {
    console.log('Connected to MongoDB');
    httpServer.listen(PORT, () => console.log(`Server running on port ${PORT}`));
  })
  .catch(err => console.error('Failed to connect to MongoDB', err));
