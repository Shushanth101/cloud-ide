import { createContext, useContext, useState, useEffect } from 'react';
import api from '../utils/api';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';

const AuthContext = createContext();

const isTokenValid = (token) => {
  if (!token) return false;
  try {
    const payload = JSON.parse(atob(token.split('.')[1]));
    return payload.exp * 1000 > Date.now();
  } catch {
    return false;
  }
};

export const AuthProvider = ({ children }) => {
  const [token, setToken] = useState(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    const initializeAuth = async () => {
      const storedToken = localStorage.getItem('accessToken');
      const refreshToken = localStorage.getItem('refreshToken');

      if (isTokenValid(storedToken)) {
        setToken(storedToken);
        setLoading(false);
      } else if (refreshToken) {
        // Access token is expired/invalid, but refresh token exists.
        // Attempt a silent token refresh on initial load.
        try {
          const { data } = await axios.post('http://localhost:3000/api/auth/refresh', {
            refreshToken,
          });

          setToken(data.accessToken);
          localStorage.setItem('accessToken', data.accessToken);
          localStorage.setItem('refreshToken', data.refreshToken);
        } catch (error) {
          console.error('Failed silent initial token refresh:', error);
          // Only clear session if the server explicitly rejected the refresh token (401/403)
          if (error.response && (error.response.status === 401 || error.response.status === 403)) {
            localStorage.removeItem('accessToken');
            localStorage.removeItem('refreshToken');
            setToken(null);
          } else {
            // Keep the tokens so they can be retried when connection is restored.
            // We set the token to storedToken so the user is not kicked to /login.
            setToken(storedToken);
          }
        } finally {
          setLoading(false);
        }
      } else {
        // No tokens found
        setLoading(false);
      }
    };

    initializeAuth();
  }, []);

  const login = async (email, password) => {
    try {
      const { data } = await api.post('/auth/login', { email, password });
      setToken(data.accessToken);
      localStorage.setItem('accessToken', data.accessToken);
      localStorage.setItem('refreshToken', data.refreshToken);
      navigate('/');
    } catch (error) {
      throw error;
    }
  };

  const register = async (name, email, password) => {
    try {
      await api.post('/auth/register', { name, email, password });
      navigate('/login');
    } catch (error) {
      throw error;
    }
  };

  const logout = () => {
    const refreshToken = localStorage.getItem('refreshToken');
    if (refreshToken) {
      api.post('/auth/logout', { refreshToken }).catch((err) => {
        console.error('Failed to invalidate refresh token on logout:', err);
      });
    }

    setToken(null);
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
    navigate('/login');
  };

  if (loading) return <div className="h-screen w-screen flex items-center justify-center bg-vscode-bg text-vscode-text">Loading...</div>;

  return (
    <AuthContext.Provider value={{ token, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
