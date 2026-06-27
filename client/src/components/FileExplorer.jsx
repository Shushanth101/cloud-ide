import { useState } from 'react';
import { 
  File, 
  Folder, 
  FolderOpen, 
  ChevronRight, 
  ChevronDown,
  FileCode,
  FileJson,
  FileText,
  FileImage
} from 'lucide-react';
import { getParentPath } from '../utils/paths';
import { icons } from '../../icons.js';

const sortNodes = (nodes) => {
  if (!nodes) return [];
  return [...nodes].sort((a, b) => {
    const aIsFolder = a.type === 'folder' || a.type === 'directory' || !!a.children;
    const bIsFolder = b.type === 'folder' || b.type === 'directory' || !!b.children;
    if (aIsFolder && !bIsFolder) return -1;
    if (!aIsFolder && bIsFolder) return 1;
    return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
  });
};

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

const getFileIcon = (filename) => {
  const ext = '.' + filename.split('.').pop().toLowerCase();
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

  // Fallback to standard Lucide icons for specific extensions not in icons.js
  switch (ext) {
    case '.png':
    case '.jpg':
    case '.jpeg':
    case '.gif':
    case '.svg':
      return <FileImage size={14} className="text-purple-400 shrink-0" />;
    default:
      return <File size={14} className="text-[#94a3b8] shrink-0" />;
  }
};

const FileNode = ({ 
  node, 
  depth, 
  openFolders, 
  toggleFolder, 
  activeFile, 
  onSelect, 
  onContextMenu 
}) => {
  const isFolder = node.type === 'folder' || node.type === 'directory' || !!node.children;
  const isOpen = !!openFolders[node.path];

  const handleClick = (e) => {
    e.stopPropagation();
    if (isFolder) {
      toggleFolder(node.path);
    } else {
      onSelect(node.path);
    }
  };

  const handleContextMenu = (e) => {
    e.preventDefault();
    e.stopPropagation();
    onContextMenu(e.clientX, e.clientY, node);
  };

  const sortedChildren = isFolder ? sortNodes(node.children) : [];

  return (
    <div className="w-full">
      {/* Node Row */}
      <div
        onClick={handleClick}
        onContextMenu={handleContextMenu}
        style={{ paddingLeft: `${depth * 12 + 12}px` }}
        className={`flex items-center gap-1.5 py-1.5 pr-4 cursor-pointer text-sm transition-colors select-none border-l-2 ${
          activeFile === node.path
            ? 'bg-vscode-hover text-vscode-textActive font-medium border-vscode-accent'
            : 'hover:bg-vscode-hover text-[#cccccc] hover:text-vscode-textActive border-transparent'
        }`}
      >
        {isFolder ? (
          <>
            <span className="text-[#cccccc]/60 shrink-0">
              {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </span>
            {isOpen ? (
              <FolderOpen size={14} className="text-[#3b82f6] shrink-0" />
            ) : (
              <Folder size={14} className="text-[#3b82f6] shrink-0" />
            )}
          </>
        ) : (
          <>
            <span className="w-[14px] shrink-0"></span> {/* Indent spacing instead of Chevron */}
            {getFileIcon(node.name)}
          </>
        )}
        <span className="truncate text-[13px]">{node.name}</span>
      </div>

      {/* Children rendering */}
      {isFolder && isOpen && sortedChildren.length > 0 && (
        <div className="w-full">
          {sortedChildren.map((child) => (
            <FileNode
              key={child.path}
              node={child}
              depth={depth + 1}
              openFolders={openFolders}
              toggleFolder={toggleFolder}
              activeFile={activeFile}
              onSelect={onSelect}
              onContextMenu={onContextMenu}
            />
          ))}
        </div>
      )}
    </div>
  );
};

const FileExplorer = ({ 
  files, 
  activeFile, 
  onSelect,
  onCreateFile,
  onCreateFolder,
  onDelete,
  onRename,
  onUploadFiles,
  onUploadFolder
}) => {
  const [openFolders, setOpenFolders] = useState({});
  const [contextMenu, setContextMenu] = useState(null);

  const toggleFolder = (path) => {
    setOpenFolders((prev) => ({
      ...prev,
      [path]: !prev[path],
    }));
  };

  const handleContextMenu = (clientX, clientY, node) => {
    setContextMenu({ x: clientX, y: clientY, node });
  };

  const sortedFiles = sortNodes(files);

  return (
    <div className="relative py-2 flex flex-col w-full overflow-x-hidden">
      {sortedFiles.map((node) => (
        <FileNode
          key={node.path}
          node={node}
          depth={0}
          openFolders={openFolders}
          toggleFolder={toggleFolder}
          activeFile={activeFile}
          onSelect={onSelect}
          onContextMenu={handleContextMenu}
        />
      ))}

      {/* Context Menu Overlay */}
      {contextMenu && (
        <div 
          className="fixed inset-0 z-50 cursor-default"
          onClick={() => setContextMenu(null)}
          onContextMenu={(e) => { e.preventDefault(); setContextMenu(null); }}
        >
          <div 
            className="fixed bg-[#252526] border border-[#3c3c3c] shadow-lg rounded py-1 w-40 z-50 text-[#cccccc]"
            style={{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }}
          >
            <button 
              className="w-full text-left px-3 py-1.5 text-xs hover:bg-[#2a2d2e] hover:text-white transition-colors cursor-pointer"
              onClick={() => {
                const node = contextMenu.node;
                const isDir = node.type === 'folder' || node.type === 'directory' || !!node.children;
                const baseDir = isDir ? node.path : getParentPath(node.path);
                onCreateFile(baseDir);
                setContextMenu(null);
              }}
            >
              New File
            </button>
            <button 
              className="w-full text-left px-3 py-1.5 text-xs hover:bg-[#2a2d2e] hover:text-white transition-colors cursor-pointer"
              onClick={() => {
                const node = contextMenu.node;
                const isDir = node.type === 'folder' || node.type === 'directory' || !!node.children;
                const baseDir = isDir ? node.path : getParentPath(node.path);
                onCreateFolder(baseDir);
                setContextMenu(null);
              }}
            >
              New Folder
            </button>
            <div className="border-t border-[#3c3c3c] my-1"></div>
            <button 
              className="w-full text-left px-3 py-1.5 text-xs hover:bg-[#2a2d2e] hover:text-white transition-colors cursor-pointer"
              onClick={() => {
                const node = contextMenu.node;
                const isDir = node.type === 'folder' || node.type === 'directory' || !!node.children;
                const baseDir = isDir ? node.path : getParentPath(node.path);
                onUploadFiles(baseDir);
                setContextMenu(null);
              }}
            >
              Upload Files...
            </button>
            <button 
              className="w-full text-left px-3 py-1.5 text-xs hover:bg-[#2a2d2e] hover:text-white transition-colors cursor-pointer"
              onClick={() => {
                const node = contextMenu.node;
                const isDir = node.type === 'folder' || node.type === 'directory' || !!node.children;
                const baseDir = isDir ? node.path : getParentPath(node.path);
                onUploadFolder(baseDir);
                setContextMenu(null);
              }}
            >
              Upload Folder...
            </button>
            <div className="border-t border-[#3c3c3c] my-1"></div>
            <button 
              className="w-full text-left px-3 py-1.5 text-xs hover:bg-[#2a2d2e] hover:text-white transition-colors cursor-pointer"
              onClick={() => {
                onRename(contextMenu.node.path);
                setContextMenu(null);
              }}
            >
              Rename
            </button>
            <button 
              className="w-full text-left px-3 py-1.5 text-xs hover:bg-[#2a2d2e] hover:text-white text-red-400 transition-colors cursor-pointer"
              onClick={() => {
                onDelete(contextMenu.node.path);
                setContextMenu(null);
              }}
            >
              Delete
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default FileExplorer;
