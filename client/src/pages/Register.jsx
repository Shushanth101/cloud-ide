import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { Link } from 'react-router-dom';

const Register = () => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const { register } = useAuth();

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      setError('');
      await register(name, email, password);
    } catch (err) {
      setError(err.response?.data?.message || 'Registration failed');
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-vscode-bg">
      <div className="bg-vscode-sidebar p-8 rounded-lg shadow-xl w-full max-w-md border border-vscode-border">
        <h2 className="text-2xl font-semibold mb-6 text-vscode-textActive text-center">Create Account</h2>
        {error && <div className="bg-red-500/10 border border-red-500/50 text-red-500 p-3 rounded mb-4 text-sm">{error}</div>}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm text-vscode-text mb-1">Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full bg-vscode-bg border border-vscode-border rounded p-2 text-vscode-textActive focus:outline-none focus:border-vscode-accent transition-colors"
              required
            />
          </div>
          <div>
            <label className="block text-sm text-vscode-text mb-1">Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full bg-vscode-bg border border-vscode-border rounded p-2 text-vscode-textActive focus:outline-none focus:border-vscode-accent transition-colors"
              required
            />
          </div>
          <div>
            <label className="block text-sm text-vscode-text mb-1">Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full bg-vscode-bg border border-vscode-border rounded p-2 text-vscode-textActive focus:outline-none focus:border-vscode-accent transition-colors"
              required
            />
          </div>
          <button
            type="submit"
            className="w-full bg-vscode-accent hover:bg-opacity-90 text-white font-medium py-2 px-4 rounded transition-colors mt-4"
          >
            Register
          </button>
        </form>
        <p className="mt-6 text-center text-sm text-vscode-text">
          Already have an account? <Link to="/login" className="text-vscode-accent hover:underline">Login</Link>
        </p>
      </div>
    </div>
  );
};

export default Register;
