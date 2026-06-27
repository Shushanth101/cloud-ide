import { useEffect, useState, useRef } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { io } from 'socket.io-client';
import { useAuth } from '../context/AuthContext';
import FileExplorer from '../components/FileExplorer';
import Editor from '../components/Editor';
import Terminal from '../components/Terminal';
import { 
  ArrowLeft, 
  Download, 
  FilePlus, 
  FolderPlus, 
  RefreshCw, 
  Upload, 
  FolderUp,
  File,
  FileText,
  FileImage
} from 'lucide-react';
import api from '../utils/api';
import { 
  normalizePath, 
  getParentPath, 
  joinPath, 
  getFileName, 
  isProbablyFile, 
  validatePath 
} from '../utils/paths';
import { icons } from '../../icons.js';

const PanelLeftIcon = ({ size = 16, className = "" }) => (
  <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <rect width="18" height="18" x="3" y="3" rx="2" />
    <path d="M9 3v18" />
  </svg>
);

const PanelBottomIcon = ({ size = 16, className = "" }) => (
  <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <rect width="18" height="18" x="3" y="3" rx="2" />
    <path d="M3 15h18" />
  </svg>
);

const iconColors = {
  '.js': 'text-yellow-500',
  '.jsx': 'text-cyan-400',
  '.ts': 'text-blue-500',
  '.tsx': 'text-sky-400',
  '.json': 'text-yellow-600',
  '.css': 'text-teal-400',
  '.html': 'text-orange-500',
  '.py': 'text-blue-400',
  '.java': 'text-red-500',
  '.c': 'text-slate-400',
  '.go': 'text-cyan-500',
  '.txt': 'text-[#94a3b8]',
  '.env': 'text-emerald-500',
  '.md': 'text-indigo-400',
  '.gitignore': 'text-[#f1502f]',
  'angular': 'text-red-600'
};

const Workspace = () => {
  const { projectId } = useParams();
  const { state } = useLocation();
  const projectName = state?.projectName || projectId;
  const { token } = useAuth();
  const navigate = useNavigate();
  const [jupyterUrl, setJupyterUrl] = useState(null);
  const [jupyterLoading, setJupyterLoading] = useState(false);

  const [socket, setSocket] = useState(null);
  const [ready, setReady] = useState(false);
  const [previewUrl, setPreviewUrl] = useState(null);

  const [files, setFiles] = useState([]);

  // Tabs State
  const [openTabs, setOpenTabs] = useState(() => {
    const saved = localStorage.getItem('ide-open-tabs');
    try {
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });

  const [activeFile, setActiveFile] = useState(() => {
    return localStorage.getItem('ide-active-file') || null;
  });

  const [fileBuffers, setFileBuffers] = useState({});
  const [savedFiles, setSavedFiles] = useState(new Set());

  const [uploadStatus, setUploadStatus] = useState(null);
  const fileInputRef = useRef(null);
  const folderInputRef = useRef(null);
  const targetUploadDirRef = useRef('');

  const [projectEnv, setProjectEnv] = useState('');

  // Panel sizing states
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    const saved = localStorage.getItem('ide-sidebar-width');
    return saved ? parseInt(saved, 10) : 240;
  });
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    return localStorage.getItem('ide-sidebar-collapsed') === 'true';
  });
  const [terminalHeight, setTerminalHeight] = useState(() => {
    const saved = localStorage.getItem('ide-terminal-height');
    return saved ? parseInt(saved, 10) : 224;
  });
  const [terminalCollapsed, setTerminalCollapsed] = useState(() => {
    return localStorage.getItem('ide-terminal-collapsed') === 'true';
  });

  const [isSidebarResizing, setIsSidebarResizing] = useState(false);
  const [isTerminalResizing, setIsTerminalResizing] = useState(false);

  // Persist panel states
  useEffect(() => {
    localStorage.setItem('ide-sidebar-width', sidebarWidth);
  }, [sidebarWidth]);

  useEffect(() => {
    localStorage.setItem('ide-sidebar-collapsed', sidebarCollapsed);
  }, [sidebarCollapsed]);

  useEffect(() => {
    localStorage.setItem('ide-terminal-height', terminalHeight);
  }, [terminalHeight]);

  useEffect(() => {
    localStorage.setItem('ide-terminal-collapsed', terminalCollapsed);
  }, [terminalCollapsed]);

  // Persist tabs
  useEffect(() => {
    localStorage.setItem('ide-open-tabs', JSON.stringify(openTabs));
  }, [openTabs]);

  useEffect(() => {
    if (activeFile) {
      localStorage.setItem('ide-active-file', activeFile);
    } else {
      localStorage.removeItem('ide-active-file');
    }
  }, [activeFile]);

  // Self-healing check: guarantee activeFile is always in openTabs
  useEffect(() => {
    if (activeFile && !openTabs.includes(activeFile)) {
      setOpenTabs(prev => {
        if (prev.includes(activeFile)) return prev;
        return [...prev, activeFile];
      });
    }
  }, [activeFile, openTabs]);

  // Handle panel resizing
  useEffect(() => {
    const handleMouseMove = (e) => {
      if (isSidebarResizing) {
        const newWidth = Math.max(150, Math.min(400, e.clientX));
        setSidebarWidth(newWidth);
      } else if (isTerminalResizing) {
        const newHeight = Math.max(100, Math.min(500, window.innerHeight - e.clientY));
        setTerminalHeight(newHeight);
      }
    };

    const handleMouseUp = () => {
      setIsSidebarResizing(false);
      setIsTerminalResizing(false);
    };

    if (isSidebarResizing || isTerminalResizing) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isSidebarResizing, isTerminalResizing]);

  const handleSidebarMouseDown = (e) => {
    e.preventDefault();
    setIsSidebarResizing(true);
  };

  const handleTerminalMouseDown = (e) => {
    e.preventDefault();
    setIsTerminalResizing(true);
  };

  const handleCloseTab = (path, event) => {
    if (event) {
      event.stopPropagation();
      event.preventDefault();
    }

    // Prompt if dirty
    if (fileBuffers[path]?.isDirty) {
      const filename = path.split('/').pop();
      const choice = confirm(`Save changes to "${filename}" before closing?`);
      if (choice) {
        handleFileSave(path, fileBuffers[path].content);
      }
    }

    // Determine the next active file if we are closing the active one
    let nextActive = activeFile;
    if (activeFile === path) {
      const currentIndex = openTabs.indexOf(path);
      if (currentIndex > 0) {
        nextActive = openTabs[currentIndex - 1];
      } else if (currentIndex < openTabs.length - 1) {
        nextActive = openTabs[currentIndex + 1];
      } else {
        nextActive = null;
      }
    }

    // Filter out the closed tab
    setOpenTabs(prev => prev.filter(t => t !== path));
    setActiveFile(nextActive);
  };

  // Keep a ref to activeFile to avoid stale closure in the socket event listener
  const activeFileRef = useRef(activeFile);
  useEffect(() => {
    activeFileRef.current = activeFile;
  }, [activeFile]);

  // Debounce ref to store the timer ID
  const fetchTimeoutRef = useRef(null);

  const fetchFileTree = async () => {
    try {
      const { data } = await api.get('/getProjectFileTree', {
        params: { projectId }
      });
      if (data && data.tree) {
        setFiles(data.tree);
      }
    } catch (error) {
      console.error('Failed to fetch file tree:', error);
    }
  };

  const debouncedFetchFileTree = () => {
    if (fetchTimeoutRef.current) {
      clearTimeout(fetchTimeoutRef.current);
    }
    fetchTimeoutRef.current = setTimeout(() => {
      fetchFileTree();
    }, 300);
  };

  useEffect(() => {
    const loadProjectDetails = async () => {
      if (state?.env) {
        setProjectEnv(state.env);
      } else {
        try {
          const { data } = await api.get('/listProjects');
          const found = data?.projects?.find(p => p._id === projectId);
          if (found?.metadata?.env) {
            setProjectEnv(found.metadata.env);
          } else {
            setProjectEnv('node');
          }
        } catch (error) {
          console.error("Failed to load project env:", error);
          setProjectEnv('node');
        }
      }
    };
    loadProjectDetails();
  }, [projectId, state]);

  useEffect(() => {
    if (!token || !projectEnv) return;

    if (projectEnv === 'jupyter') {
      const startJupyter = async () => {
        try {
          setJupyterLoading(true);
          const { data } = await api.post('/startJupyterProject', { projectId });
          if (data && data.url) {
            setJupyterUrl(data.url);
          }
        } catch (error) {
          console.error("Failed to start Jupyter Notebook:", error);
        } finally {
          setJupyterLoading(false);
        }
      };
      startJupyter();
      return;
    }

    // Fetch initial file tree
    fetchFileTree();

    // Backend reads socket.data which must be set via middleware.
    // Pass everything in handshake.query so the backend middleware can extract it.
    const newSocket = io('http://localhost:3000', {
      auth: { token },
      query: {
        projectId,
        projectName,
        env: projectEnv,
      },
    });

    setSocket(newSocket);

    newSocket.on('connect', () => {
      console.log('Socket connected:', newSocket.id);
      fetchFileTree();
    });

    newSocket.on('connect_error', (err) => {
      console.error('Socket connection error:', err.message);
    });

    newSocket.on('error', (err) => {
      console.error('Socket error:', err);
    });

    newSocket.on('container-ready', (data) => {
      console.log('Container ready:', data);
      setReady(true);
      if (data?.url) setPreviewUrl(data.url);
      fetchFileTree();
    });

    // Watcher tells us which file changed — we fetch the fresh file tree
    newSocket.on('file:changed', ({ event, path }) => {
      console.log(`File ${event}:`, path);
      debouncedFetchFileTree();
    });

    // Backend sends content only when we ask via file:read
    newSocket.on('file:content', ({ path, content }) => {
      setFileBuffers(prev => {
        if (prev[path]?.isDirty) return prev;

        return {
          ...prev,
          [path]: {
            content,
            savedContent: content,
            isDirty: false,
            loading: false
          }
        };
      });
    });

    newSocket.on('file:saved', ({ path }) => {
      setSavedFiles((prev) => new Set([...prev, path]));
      debouncedFetchFileTree();
      setTimeout(() => {
        setSavedFiles((prev) => {
          const next = new Set(prev);
          next.delete(path);
          return next;
        });
      }, 2000);
    });

    newSocket.on('file:deleted', ({ path }) => {
      fetchFileTree();
    });

    newSocket.on('file:renamed', ({ oldPath, newPath }) => {
      fetchFileTree();
    });

    newSocket.on('dir:created', ({ path }) => {
      fetchFileTree();
    });

    newSocket.on('file:error', (payload) => {
      console.error('File error:', payload);
      alert(payload?.message || 'File operation failed');
    });

    newSocket.on('dir:error', (payload) => {
      console.error('Directory error:', payload);
      alert(payload?.message || 'Directory operation failed');
    });

    return () => {
      if (fetchTimeoutRef.current) {
        clearTimeout(fetchTimeoutRef.current);
      }
      newSocket.disconnect();
    };
  }, [projectId, token, projectEnv]);

  const handleFileSelect = (path) => {
    setActiveFile(path);
    setOpenTabs(prev => {
      if (prev.includes(path)) return prev;
      return [...prev, path];
    });

    setFileBuffers(prev => {
      if (prev[path]) return prev;

      socket?.emit('file:read', { path });

      return {
        ...prev,
        [path]: {
          content: '',
          savedContent: '',
          isDirty: false,
          loading: true
        }
      };
    });
  };

  const handleFileContentChange = (path, content) => {
    setFileBuffers(prev => ({
      ...prev,
      [path]: {
        ...prev[path],
        content,
        isDirty: content !== prev[path]?.savedContent,
        loading: false
      }
    }));
  };

  const handleFileSave = (path, content) => {
    if (socket) {
      socket.emit('file:write', { path, content });

      setFileBuffers(prev => ({
        ...prev,
        [path]: {
          ...prev[path],
          content,
          savedContent: content,
          isDirty: false,
          loading: false
        }
      }));
    }
  };

  const handleCreateFile = (baseDir = "") => {
    const rawPath = prompt("Enter file path or file name:");
    if (rawPath === null) return; // Cancelled
    
    const combined = joinPath(baseDir, rawPath);
    if (!validatePath(combined)) return;
    
    const finalPath = normalizePath(combined);
    
    if (socket) {
      socket.emit("file:write", { path: finalPath, content: "" });
      
      setFileBuffers(prev => ({
        ...prev,
        [finalPath]: {
          content: "",
          savedContent: "",
          isDirty: false,
          loading: false
        }
      }));
      
      setActiveFile(finalPath);
      setOpenTabs(prev => {
        if (prev.includes(finalPath)) return prev;
        return [...prev, finalPath];
      });
    }
  };

  const handleCreateFolder = (baseDir = "") => {
    const rawPath = prompt("Enter folder path or folder name:");
    if (rawPath === null) return; // Cancelled
    
    const combined = joinPath(baseDir, rawPath);
    if (!validatePath(combined)) return;
    
    const finalPath = normalizePath(combined);
    
    if (socket) {
      socket.emit("create:dir", { path: finalPath });
    }
  };

  const handleDelete = (path) => {
    const confirmed = confirm(`Delete ${path}? This cannot be undone.`);
    if (!confirmed) return;
    
    if (socket) {
      socket.emit("file:delete", { path });
      
      // If deleted path is the active file or contains active file, clear activeFile
      setActiveFile(prevActive => {
        if (prevActive === path || prevActive?.startsWith(path + "/")) {
          return null;
        }
        return prevActive;
      });

      // Update openTabs: remove deleted paths
      setOpenTabs(prev => prev.filter(t => t !== path && !t.startsWith(path + "/")));
      
      // Remove related editor buffers for deleted files/folders
      setFileBuffers(prev => {
        const next = { ...prev };
        Object.keys(next).forEach(bufPath => {
          if (bufPath === path || bufPath.startsWith(path + "/")) {
            delete next[bufPath];
          }
        });
        return next;
      });
    }
  };

  const handleRename = (oldPath) => {
    const currentName = getFileName(oldPath);
    const input = prompt("Enter new name:", currentName);
    if (input === null || input.trim() === '') return;
    
    let newPath;
    if (input.includes('/')) {
      newPath = normalizePath(input);
    } else {
      const parent = getParentPath(oldPath);
      newPath = joinPath(parent, input);
    }
    
    if (!validatePath(newPath)) return;
    
    if (socket) {
      socket.emit("file:rename", { oldPath, newPath });
      
      setActiveFile(prevActive => {
        if (prevActive === oldPath) {
          return newPath;
        }
        if (prevActive?.startsWith(oldPath + "/")) {
          return newPath + prevActive.substring(oldPath.length);
        }
        return prevActive;
      });

      // Update openTabs: replace old path with new path
      setOpenTabs(prev => prev.map(t => {
        if (t === oldPath) return newPath;
        if (t.startsWith(oldPath + "/")) {
          return newPath + t.substring(oldPath.length);
        }
        return t;
      }));
      
      setFileBuffers(prev => {
        const next = { ...prev };
        Object.keys(next).forEach(bufPath => {
          if (bufPath === oldPath) {
            next[newPath] = next[oldPath];
            delete next[oldPath];
          } else if (bufPath.startsWith(oldPath + "/")) {
            const relativePart = bufPath.substring(oldPath.length);
            const renamedBufPath = newPath + relativePart;
            next[renamedBufPath] = next[bufPath];
            delete next[bufPath];
          }
        });
        return next;
      });
    }
  };

  const triggerUploadFiles = (baseDir = "") => {
    targetUploadDirRef.current = baseDir;
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
      fileInputRef.current.click();
    }
  };

  const triggerUploadFolder = (baseDir = "") => {
    targetUploadDirRef.current = baseDir;
    if (folderInputRef.current) {
      folderInputRef.current.value = "";
      folderInputRef.current.click();
    }
  };

  const handleUploadFiles = async (filesList, baseDir = "") => {
    if (!filesList || filesList.length === 0) return;
    const total = filesList.length;
    setUploadStatus({ current: 0, total, name: "Initializing..." });

    for (let i = 0; i < total; i++) {
      const file = filesList[i];
      const relativePath = file.name;
      const combined = joinPath(baseDir, relativePath);
      if (!validatePath(combined)) continue;

      const finalPath = normalizePath(combined);
      setUploadStatus({ current: i, total, name: relativePath });

      try {
        const text = await file.text();
        if (socket) {
          socket.emit("file:write", { path: finalPath, content: text });
          
          setFileBuffers(prev => ({
            ...prev,
            [finalPath]: {
              content: text,
              savedContent: text,
              isDirty: false,
              loading: false
            }
          }));
        }
      } catch (err) {
        console.error("Failed to upload file:", file.name, err);
      }
      setUploadStatus({ current: i + 1, total, name: relativePath });
    }

    setTimeout(() => {
      setUploadStatus(null);
      fetchFileTree();
    }, 1000);
  };

  const handleUploadFolder = async (filesList, baseDir = "") => {
    if (!filesList || filesList.length === 0) return;
    const total = filesList.length;
    setUploadStatus({ current: 0, total, name: "Initializing..." });

    for (let i = 0; i < total; i++) {
      const file = filesList[i];
      const relativePath = file.webkitRelativePath || file.name;
      const combined = joinPath(baseDir, relativePath);
      if (!validatePath(combined)) continue;

      const finalPath = normalizePath(combined);
      setUploadStatus({ current: i, total, name: relativePath });

      try {
        const text = await file.text();
        if (socket) {
          socket.emit("file:write", { path: finalPath, content: text });
          
          setFileBuffers(prev => ({
            ...prev,
            [finalPath]: {
              content: text,
              savedContent: text,
              isDirty: false,
              loading: false
            }
          }));
        }
      } catch (err) {
        console.error("Failed to upload folder file:", relativePath, err);
      }
      setUploadStatus({ current: i + 1, total, name: relativePath });
    }

    setTimeout(() => {
      setUploadStatus(null);
      fetchFileTree();
    }, 1000);
  };

  const handleFileInputChange = (e) => {
    handleUploadFiles(e.target.files, targetUploadDirRef.current);
  };

  const handleFolderInputChange = (e) => {
    handleUploadFolder(e.target.files, targetUploadDirRef.current);
  };

  const handleRefresh = () => {
    fetchFileTree();
  };

  const handleDownloadWorkspace = async () => {
    try {
      const response = await api.get('/downloadUserProject', {
        params: { projectId },
        responseType: 'blob'
      });
      
      const blob = new Blob([response.data], { type: 'application/zip' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `${projectName || 'workspace'}.zip`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Failed to download workspace:', error);
      alert('Failed to download workspace. Please try again.');
    }
  };

  if (projectEnv === 'jupyter') {
    return (
      <div className="h-screen w-screen flex flex-col bg-[#1e1e1e] text-[#cccccc] overflow-hidden">
        {/* Top Bar */}
        <div className="h-10 bg-[#333333] border-b border-[#3c3c3c] flex items-center justify-between px-4 shrink-0">
          <div className="flex items-center gap-3">
            <button onClick={() => navigate('/')} className="hover:text-white transition-colors cursor-pointer flex items-center justify-center">
              <ArrowLeft size={16} />
            </button>
            <span className="font-semibold text-sm text-white">{projectName}</span>
            <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 bg-[#1e1e1e] border border-[#3c3c3c] rounded text-indigo-400 select-none">
              Jupyter Environment
            </span>
          </div>
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <div className={`w-2 h-2 rounded-full ${jupyterUrl ? 'bg-green-500' : 'bg-yellow-500 animate-pulse'}`} />
              <span className="text-xs text-[#cccccc]/60 uppercase tracking-wider select-none">
                {jupyterUrl ? 'Ready' : jupyterLoading ? 'Starting Jupyter...' : 'Pending'}
              </span>
            </div>
          </div>
        </div>

        {/* Main Content Area */}
        <div className="flex-1 w-full bg-[#1e1e1e] relative">
          {jupyterLoading && (
            <div className="absolute inset-0 bg-[#1e1e1e] flex flex-col items-center justify-center gap-4 z-40">
              <div className="w-10 h-10 border-4 border-t-indigo-500 border-r-transparent border-b-transparent border-l-transparent rounded-full animate-spin" />
              <div className="text-sm font-semibold text-white">Spinning up Jupyter Notebook server...</div>
              <div className="text-xs text-[#cccccc]/50">Mounting project workspace to container and launching scipy-notebook</div>
            </div>
          )}

          {!jupyterUrl && !jupyterLoading && (
            <div className="absolute inset-0 bg-[#1e1e1e] flex flex-col items-center justify-center gap-4 z-40">
              <div className="text-sm text-[#cccccc]">Failed to start Jupyter Notebook.</div>
              <button
                onClick={async () => {
                  try {
                    setJupyterLoading(true);
                    const { data } = await api.post('/startJupyterProject', { projectId });
                    if (data && data.url) {
                      setJupyterUrl(data.url);
                    }
                  } catch (error) {
                    console.error("Failed to start Jupyter Notebook:", error);
                    alert("Failed to start Jupyter Notebook environment. Please check if Docker is running.");
                  } finally {
                    setJupyterLoading(false);
                  }
                }}
                className="px-4 py-2 bg-[#0e639c] hover:bg-[#1177bb] text-white rounded text-sm transition-colors cursor-pointer"
              >
                Retry Launch
              </button>
            </div>
          )}

          {jupyterUrl && (
            <iframe
              src={jupyterUrl}
              className="w-full h-full border-none bg-white"
              title="Jupyter Workspace"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen w-screen flex flex-col bg-[#1e1e1e] text-[#cccccc] overflow-hidden">
      {/* Top Bar */}
      <div className="h-10 bg-[#333333] border-b border-[#3c3c3c] flex items-center justify-between px-4 shrink-0">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate('/')} className="hover:text-white transition-colors">
            <ArrowLeft size={16} />
          </button>
          <span className="font-semibold text-sm text-white">{projectName}</span>
          {projectEnv && (
            <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 bg-[#1e1e1e] border border-[#3c3c3c] rounded text-[#cccccc]/70 select-none">
              {projectEnv}
            </span>
          )}
        </div>
        <div className="flex items-center gap-4">
          <span className="text-xs text-[#cccccc]/40 select-none">Use port 3000 for preview</span>
          {previewUrl && (
            <a
              href={previewUrl}
              target="_blank"
              rel="noreferrer"
              className="text-xs text-[#0e639c] hover:underline"
            >
              {previewUrl}
            </a>
          )}
          <div className="flex items-center gap-2">
            <div className={`w-2 h-2 rounded-full ${ready ? 'bg-green-500' : 'bg-yellow-500 animate-pulse'}`} />
            <span className="text-xs text-[#cccccc]/60 uppercase tracking-wider">
              {ready ? 'Ready' : 'Connecting...'}
            </span>
          </div>
          <button 
            onClick={handleDownloadWorkspace}
            className="flex items-center gap-1.5 bg-[#0e639c] hover:bg-[#1177bb] text-white px-3 py-1 rounded text-[13px] font-medium transition-colors cursor-pointer"
            title="Download Workspace as ZIP"
          >
            <Download size={13} /> Download
          </button>
          <div className="flex items-center gap-2 border-l border-[#3c3c3c] pl-3 ml-1 bg-transparent">
            <button
              onClick={() => setSidebarCollapsed(prev => !prev)}
              className={`p-1.5 rounded hover:bg-[#3c3c3c] hover:text-white transition-colors cursor-pointer ${
                !sidebarCollapsed ? 'text-[#007acc]' : 'text-[#cccccc]/60'
              }`}
              title="Toggle Sidebar"
            >
              <PanelLeftIcon size={16} />
            </button>
            <button
              onClick={() => setTerminalCollapsed(prev => !prev)}
              className={`p-1.5 rounded hover:bg-[#3c3c3c] hover:text-white transition-colors cursor-pointer ${
                !terminalCollapsed ? 'text-[#007acc]' : 'text-[#cccccc]/60'
              }`}
              title="Toggle Terminal"
            >
              <PanelBottomIcon size={16} />
            </button>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex flex-1 overflow-hidden relative">
        {/* Sidebar */}
        <div
          style={{ width: sidebarCollapsed ? 0 : sidebarWidth }}
          className={`bg-[#252526] border-r border-[#3c3c3c] shrink-0 flex flex-col overflow-hidden ${
            isSidebarResizing ? '' : 'transition-[width] duration-200 ease-in-out'
          }`}
        >
          <div className="px-3 py-2 text-[11px] font-bold uppercase tracking-widest text-[#cccccc]/50 border-b border-[#3c3c3c] flex items-center justify-between min-w-[200px]">
            <span className="truncate mr-1">Explorer — {projectName}</span>
            <div className="flex items-center gap-1.5 text-[#cccccc]/60 shrink-0">
              <button 
                onClick={() => handleCreateFile("")} 
                title="New File" 
                className="hover:text-white transition-colors cursor-pointer"
              >
                <FilePlus size={13} />
              </button>
              <button 
                onClick={() => handleCreateFolder("")} 
                title="New Folder" 
                className="hover:text-white transition-colors cursor-pointer"
              >
                <FolderPlus size={13} />
              </button>
              <button 
                onClick={() => triggerUploadFiles("")} 
                title="Upload Files" 
                className="hover:text-white transition-colors cursor-pointer"
              >
                <Upload size={13} />
              </button>
              <button 
                onClick={() => triggerUploadFolder("")} 
                title="Upload Folder" 
                className="hover:text-white transition-colors cursor-pointer"
              >
                <FolderUp size={13} />
              </button>
              <button 
                onClick={handleRefresh} 
                title="Refresh" 
                className="hover:text-white transition-colors cursor-pointer"
              >
                <RefreshCw size={12} />
              </button>
            </div>
          </div>
          <div className="flex-1 overflow-y-auto min-w-[150px]">
            {files.length === 0 ? (
              <p className="px-4 py-4 text-xs text-[#cccccc]/30">
                {ready ? 'No files yet.' : 'Waiting for container...'}
              </p>
            ) : (
              <FileExplorer
                files={files}
                activeFile={activeFile}
                onSelect={handleFileSelect}
                onCreateFile={handleCreateFile}
                onCreateFolder={handleCreateFolder}
                onDelete={handleDelete}
                onRename={handleRename}
                onUploadFiles={triggerUploadFiles}
                onUploadFolder={triggerUploadFolder}
              />
            )}
          </div>
        </div>

        {/* Sidebar Resize Handle */}
        {!sidebarCollapsed && (
          <div
            className={`w-1 cursor-col-resize hover:bg-[#007acc]/50 active:bg-[#007acc] transition-colors duration-150 shrink-0 z-30 -ml-[2px] ${
              isSidebarResizing ? 'bg-[#007acc]' : 'bg-transparent'
            }`}
            onMouseDown={handleSidebarMouseDown}
            onDoubleClick={() => setSidebarCollapsed(true)}
          />
        )}

        {/* Editor + Terminal */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Editor */}
          <div className="flex-1 relative">
            {openTabs.length > 0 ? (
              <>
                {/* Tab bar */}
                <div className="h-9 bg-[#252526] border-b border-[#3c3c3c] flex items-center overflow-x-auto scrollbar-none shrink-0 select-none">
                  {openTabs.map((path) => {
                    const filename = path.split('/').pop();
                    const isActive = activeFile === path;
                    const isDirty = fileBuffers[path]?.isDirty;

                    const getTabIcon = (name) => {
                      const ext = '.' + name.split('.').pop().toLowerCase();
                      const svgString = icons[ext];

                      if (svgString) {
                        const colorClass = iconColors[ext] || 'text-[#94a3b8]';
                        return (
                          <span 
                            className={`w-3.5 h-3.5 flex items-center justify-center shrink-0 [&>svg]:w-3.5 [&>svg]:h-3.5 [&>svg]:fill-current ${colorClass}`}
                            dangerouslySetInnerHTML={{ __html: svgString }}
                          />
                        );
                      }

                      switch (ext) {
                        case '.png':
                        case '.jpg':
                        case '.jpeg':
                        case '.gif':
                        case '.svg':
                          return <FileImage size={13} className="text-purple-400 shrink-0" />;
                        default:
                          return <File size={13} className="text-[#94a3b8] shrink-0" />;
                      }
                    };

                    return (
                      <div
                        key={path}
                        onClick={() => handleFileSelect(path)}
                        onAuxClick={(e) => {
                          if (e.button === 1) {
                            handleCloseTab(path, e);
                          }
                        }}
                        className={`group h-full flex items-center gap-2 px-3 border-r border-[#2d2d2d] cursor-pointer text-xs transition-colors duration-150 shrink-0 relative ${
                          isActive 
                            ? 'bg-[#1e1e1e] text-white font-medium border-t-2 border-t-[#007acc]' 
                            : 'bg-[#2d2d2d]/40 text-[#cccccc]/70 hover:bg-[#2d2d2d]/70 hover:text-white'
                        }`}
                      >
                        {getTabIcon(filename)}
                        <span className="truncate max-w-[120px]">{filename}</span>
                        <button
                          onClick={(e) => handleCloseTab(path, e)}
                          className="w-4 h-4 flex items-center justify-center rounded hover:bg-[#383838] transition-colors"
                        >
                          {isDirty ? (
                            <span className="text-[10px] text-yellow-400 group-hover:hidden select-none">●</span>
                          ) : null}
                          <span className={`${isDirty ? 'hidden group-hover:inline' : 'opacity-0 group-hover:opacity-100'} text-[10px] text-[#cccccc] hover:text-white`}>
                            ✕
                          </span>
                        </button>
                      </div>
                    );
                  })}
                  <div className="ml-auto flex items-center gap-2 px-4 text-xs text-[#cccccc]/40 shrink-0 select-none">
                    {activeFile && savedFiles.has(activeFile) && (
                      <span className="text-green-400/80">✓ Saved</span>
                    )}
                    {activeFile && fileBuffers[activeFile]?.isDirty && (
                      <span className="text-yellow-400/80">● Unsaved</span>
                    )}
                    <span className="text-[10px]">Ctrl+S to save</span>
                  </div>
                </div>
                <div className="absolute inset-0 top-9">
                  {activeFile ? (
                    <Editor
                      path={activeFile}
                      initialContent={fileBuffers[activeFile]?.content || ''}
                      onSave={handleFileSave}
                      onContentChange={handleFileContentChange}
                    />
                  ) : (
                    <div className="h-full flex items-center justify-center text-[#cccccc]/30 flex-col gap-3 select-none">
                      <div className="text-5xl">{'{ }'}</div>
                      <p className="text-sm">Select a tab to start editing</p>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="h-full flex items-center justify-center text-[#cccccc]/30 flex-col gap-3 select-none">
                <div className="text-5xl">{'{ }'}</div>
                <p className="text-sm">Select a file from the explorer to start editing</p>
              </div>
            )}
          </div>

          {/* Terminal Resize Handle */}
          {!terminalCollapsed && (
            <div
              className={`h-1 cursor-row-resize hover:bg-[#007acc]/50 active:bg-[#007acc] transition-colors duration-150 shrink-0 z-20 -mb-[2.5px] ${
                isTerminalResizing ? 'bg-[#007acc]' : 'bg-transparent'
              }`}
              onMouseDown={handleTerminalMouseDown}
              onDoubleClick={() => setTerminalCollapsed(true)}
            />
          )}

          {/* Terminal */}
          <div
            style={{ height: terminalCollapsed ? 0 : terminalHeight }}
            className={`border-[#3c3c3c] shrink-0 flex flex-col overflow-hidden ${
              isTerminalResizing ? '' : 'transition-[height] duration-200 ease-in-out'
            } ${terminalCollapsed ? 'border-t-0' : 'border-t'}`}
          >
            <div className="px-4 py-1.5 text-[11px] font-bold uppercase tracking-widest text-white bg-[#252526] border-b border-[#3c3c3c]/50 flex items-center justify-between">
              <span>Terminal</span>
              <button
                onClick={() => setTerminalCollapsed(true)}
                className="p-0.5 rounded hover:bg-[#3c3c3c] text-[#cccccc]/60 hover:text-white transition-colors cursor-pointer"
                title="Collapse Terminal"
              >
                <PanelBottomIcon size={13} />
              </button>
            </div>
            <div className="flex-1 overflow-hidden bg-[#1e1e1e]">
              <Terminal socket={socket} />
            </div>
          </div>
        </div>
      </div>

      {/* Hidden inputs for uploading */}
      <input
        type="file"
        multiple
        ref={fileInputRef}
        onChange={handleFileInputChange}
        className="hidden"
      />
      <input
        type="file"
        webkitdirectory="true"
        directory="true"
        multiple
        ref={folderInputRef}
        onChange={handleFolderInputChange}
        className="hidden"
      />

      {/* Upload Progress Overlay */}
      {uploadStatus && (
        <div className="fixed bottom-6 right-6 bg-[#252526] border border-[#3c3c3c] rounded-lg shadow-2xl p-4 w-80 z-50 animate-in fade-in slide-in-from-bottom-5 duration-300">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-white uppercase tracking-wider flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[#0e639c] animate-pulse" />
              Uploading...
            </span>
            <span className="text-xs text-[#cccccc]/60">
              {uploadStatus.total > 0 ? Math.round((uploadStatus.current / uploadStatus.total) * 100) : 0}%
            </span>
          </div>
          <div className="w-full bg-[#1e1e1e] h-1.5 rounded-full overflow-hidden mb-2">
            <div 
              className="bg-[#0e639c] h-full transition-all duration-300 ease-out"
              style={{ width: `${uploadStatus.total > 0 ? (uploadStatus.current / uploadStatus.total) * 100 : 0}%` }}
            />
          </div>
          <div className="text-[11px] text-[#cccccc]/50 truncate">
            {uploadStatus.name} ({uploadStatus.current}/{uploadStatus.total})
          </div>
        </div>
      )}
    </div>
  );
};

export default Workspace;
