import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { Plus, TerminalSquare, LogOut, X, MoreVertical, Trash2, Download } from 'lucide-react';

// --- Create Project Modal ---
const CreateProjectModal = ({ onConfirm, onClose }) => {
  const [name, setName] = useState('');
  const [environments, setEnvironments] = useState(['node']);
  const [selectedEnv, setSelectedEnv] = useState('node');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchEnvs = async () => {
      try {
        const { data } = await api.get('/getContainerEnvironments');
        if (data && Array.isArray(data.environments)) {
          setEnvironments(data.environments);
          if (data.environments.length > 0) {
            setSelectedEnv(data.environments[0]);
          }
        }
      } catch (err) {
        console.error('Failed to fetch environments:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchEnvs();
  }, []);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    onConfirm(name.trim(), selectedEnv);
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={onClose}>
      <div
        className="bg-[#252526] border border-[#3c3c3c] rounded-lg p-6 w-full max-w-md shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-between items-center mb-5">
          <h3 className="text-base font-semibold text-white">New Project</h3>
          <button onClick={onClose} className="text-[#cccccc] hover:text-white transition-colors">
            <X size={18} />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm text-[#cccccc] mb-1">Project Name</label>
            <input
              autoFocus
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="my-awesome-app"
              className="w-full bg-[#1e1e1e] border border-[#3c3c3c] rounded p-2 text-white focus:outline-none focus:border-[#0e639c] transition-colors placeholder:text-[#cccccc]/30 mb-4"
            />
          </div>
          <div>
            <label className="block text-sm text-[#cccccc] mb-1">Environment</label>
            {loading ? (
              <div className="text-xs text-[#cccccc]/50 py-2">Loading environments...</div>
            ) : (
              <select
                value={selectedEnv}
                onChange={(e) => setSelectedEnv(e.target.value)}
                className="w-full bg-[#1e1e1e] border border-[#3c3c3c] rounded p-2 text-white focus:outline-none focus:border-[#0e639c] transition-colors cursor-pointer text-sm"
              >
                {environments.map((env) => (
                  <option key={env} value={env} className="bg-[#252526]">
                    {env.toUpperCase()}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className="flex gap-3 justify-end pt-4 border-t border-[#3c3c3c]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm text-[#cccccc] hover:text-white transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!name.trim() || loading}
              className="px-4 py-2 text-sm bg-[#0e639c] hover:bg-[#1177bb] text-white rounded transition-colors disabled:opacity-40"
            >
              Create
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// --- Dashboard ---
const Dashboard = () => {
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [activeDropdownId, setActiveDropdownId] = useState(null);
  const [projectToDelete, setProjectToDelete] = useState(null);
  const [deletingProjectId, setDeletingProjectId] = useState(null);
  const { logout } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    fetchProjects();
  }, []);

  useEffect(() => {
    const handleOutsideClick = () => {
      setActiveDropdownId(null);
    };
    window.addEventListener('click', handleOutsideClick);
    return () => window.removeEventListener('click', handleOutsideClick);
  }, []);

  const fetchProjects = async () => {
    try {
      setLoading(true);
      const { data } = await api.get('/listProjects');
      // Backend returns { message, projects: [...] }
      if (data && Array.isArray(data.projects)) {
        setProjects(data.projects);
      } else {
        throw new Error('Unexpected response shape');
      }
    } catch (error) {
      console.error('Failed to fetch projects', error);
      setProjects([
        { _id: 'proj-123', name: 'my-node-app', metadata: { env: 'node' } }
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateProject = async (name, env) => {
    setShowModal(false);
    try {
      setCreating(true);
      // Route appropriately for Jupyter vs standard container projects
      const isJupyter = env === 'jupyter';
      const endpoint = isJupyter ? '/createJupyterProject' : '/createNodeProject';
      const payload = isJupyter ? { projectName: name } : { projectName: name, metadata: { env } };
      
      const { data } = await api.post(endpoint, payload);
      if (data?.project) {
        setProjects((prev) => [...prev, data.project]);
      }
    } catch (error) {
      console.error('Failed to create project', error);
      setProjects((prev) => [...prev, { _id: `proj-${Date.now()}`, name, metadata: { env } }]);
    } finally {
      setCreating(false);
    }
  };

  const handleDownloadProject = async (proj) => {
    try {
      const response = await api.get('/downloadUserProject', {
        params: { projectId: proj._id },
        responseType: 'blob'
      });
      
      const blob = new Blob([response.data], { type: 'application/zip' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `${proj.name || 'workspace'}.zip`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Failed to download project:', error);
      alert('Failed to download project. Please try again.');
    }
  };

  const handleDeleteProject = async (proj) => {
    const projectId = proj._id;
    const isJupyter = proj.metadata?.env === 'jupyter';
    const deleteUrl = isJupyter ? '/deleteJupyterProject' : '/deleteUserProject';
    try {
      setDeletingProjectId(projectId);
      await api.delete(deleteUrl, {
        params: { projectId }
      });
      
      // Update local state to remove the deleted project
      setProjects((prev) => prev.filter((p) => p._id !== projectId));
      setProjectToDelete(null);
    } catch (error) {
      console.error('Failed to delete project:', error);
      alert(error.response?.data?.error || 'Failed to delete project. Please try again.');
    } finally {
      setDeletingProjectId(null);
    }
  };

  const openProject = (project) => {
    navigate(`/workspace/${project._id}`, { 
      state: { 
        projectName: project.name,
        env: project.metadata?.env || 'node'
      } 
    });
  };

  return (
    <div className="min-h-screen bg-[#1e1e1e] text-[#cccccc] p-8">
      {showModal && (
        <CreateProjectModal
          onConfirm={handleCreateProject}
          onClose={() => setShowModal(false)}
        />
      )}

      {projectToDelete && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 animate-in fade-in duration-200" onClick={() => setProjectToDelete(null)}>
          <div
            className="bg-[#252526] border border-[#3c3c3c] rounded-lg p-6 w-full max-w-md shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center mb-5">
              <h3 className="text-base font-semibold text-white">Delete Project</h3>
              <button onClick={() => setProjectToDelete(null)} className="text-[#cccccc] hover:text-white transition-colors">
                <X size={18} />
              </button>
            </div>
            <div className="space-y-4 mb-6">
              <p className="text-sm text-[#cccccc]">
                Are you sure you want to delete <span className="font-semibold text-white">"{projectToDelete.name}"</span>?
                This action is permanent and cannot be undone. All workspace files and database records will be destroyed.
              </p>
            </div>
            <div className="flex gap-3 justify-end pt-4 border-t border-[#3c3c3c]">
              <button
                type="button"
                onClick={() => setProjectToDelete(null)}
                className="px-4 py-2 text-sm text-[#cccccc] hover:text-white transition-colors"
                disabled={deletingProjectId === projectToDelete._id}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleDeleteProject(projectToDelete)}
                disabled={deletingProjectId === projectToDelete._id}
                className="px-4 py-2 text-sm bg-red-600 hover:bg-red-700 text-white rounded transition-colors flex items-center gap-2 disabled:opacity-50"
              >
                {deletingProjectId === projectToDelete._id ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="max-w-5xl mx-auto">
        <header className="flex justify-between items-center mb-8 border-b border-[#3c3c3c] pb-4">
          <h1 className="text-2xl font-semibold text-white flex items-center gap-2">
            <TerminalSquare /> Cloud IDE
          </h1>
          <button
            onClick={logout}
            className="flex items-center gap-2 text-[#cccccc] hover:text-white transition-colors"
          >
            <LogOut size={18} /> Logout
          </button>
        </header>

        <div className="flex justify-between items-center mb-6">
          <h2 className="text-xl text-white">Your Projects</h2>
          <button
            onClick={() => setShowModal(true)}
            disabled={creating}
            className="flex items-center gap-2 bg-[#0e639c] hover:bg-[#1177bb] text-white py-2 px-4 rounded transition-colors disabled:opacity-50"
          >
            <Plus size={18} /> {creating ? 'Creating...' : 'New Project'}
          </button>
        </div>

        {loading ? (
          <div className="text-center py-10 text-[#cccccc]/60">Loading projects...</div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {projects.map((proj) => (
              <div
                key={proj._id}
                onClick={() => openProject(proj)}
                className="relative bg-[#252526] border border-[#3c3c3c] p-6 rounded-lg cursor-pointer hover:border-[#0e639c] transition-colors group pr-12"
              >
                {/* Context Menu Trigger */}
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveDropdownId(activeDropdownId === proj._id ? null : proj._id);
                  }}
                  className="absolute top-4 right-4 text-[#cccccc] hover:text-white p-1 rounded hover:bg-[#333333] transition-all z-20"
                  title="Project options"
                >
                  <MoreVertical size={18} />
                </button>

                {/* Dropdown Menu */}
                {activeDropdownId === proj._id && (
                  <div
                    className="absolute right-4 top-12 bg-[#252526] border border-[#3c3c3c] rounded shadow-2xl py-1 z-30 min-w-[140px] animate-in fade-in slide-in-from-top-1 duration-100"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveDropdownId(null);
                        handleDownloadProject(proj);
                      }}
                      className="w-full text-left px-3 py-2 text-sm text-[#cccccc] hover:text-white hover:bg-[#0e639c] transition-colors flex items-center gap-2"
                    >
                      <Download size={14} /> Download
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveDropdownId(null);
                        setProjectToDelete(proj);
                      }}
                      className="w-full text-left px-3 py-2 text-sm text-red-400 hover:text-white hover:bg-red-600 transition-colors flex items-center gap-2 border-t border-[#3c3c3c]"
                    >
                      <Trash2 size={14} /> Delete
                    </button>
                  </div>
                )}

                <h3 className="text-lg text-white mb-2 group-hover:text-[#0e639c] transition-colors truncate">
                  {proj.name}
                </h3>
                <p className="text-sm text-[#cccccc]/60 mb-4">Environment: {proj.metadata?.env || 'node'}</p>
                <div className="text-sm text-[#0e639c]">Open Workspace &rarr;</div>
              </div>
            ))}
            {projects.length === 0 && (
              <div className="col-span-full text-center py-10 text-[#cccccc]/40">
                No projects yet. Create one to get started!
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default Dashboard;
