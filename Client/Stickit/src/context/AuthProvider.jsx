import { useCallback, useEffect, useState } from 'react';
import api from '../api/Axios';
import { AuthContext } from './AuthContext';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(() => localStorage.getItem('stickit_token'));
  const [loading, setLoading] = useState(() =>
    Boolean(localStorage.getItem('stickit_token'))
  );

  const clearSession = useCallback(() => {
    localStorage.removeItem('stickit_token');
    setToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    let active = true;
    const storedToken = localStorage.getItem('stickit_token');

    if (storedToken) {
      api
        .get('/auth/me')
        .then(({ data }) => {
          if (active) {
            setUser(data.user);
            setToken(storedToken);
          }
        })
        .catch(() => {
          if (active) clearSession();
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }

    const handleUnauthorized = () => clearSession();
    window.addEventListener('stickit:unauthorized', handleUnauthorized);

    return () => {
      active = false;
      window.removeEventListener('stickit:unauthorized', handleUnauthorized);
    };
  }, [clearSession]);

  const login = useCallback(async ({ email, password }) => {
    const { data } = await api.post('/auth/login', { email, password });
    localStorage.setItem('stickit_token', data.token);
    setToken(data.token);
    setUser(data.user);
    return data.user;
  }, []);

  const register = useCallback(async ({ name, email, password }) => {
    const { data } = await api.post('/auth/register', { name, email, password });
    localStorage.setItem('stickit_token', data.token);
    setToken(data.token);
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // Ignore network errors during logout
    } finally {
      clearSession();
    }
  }, [clearSession]);

  const updateUser = useCallback((nextUser) => {
    setUser(nextUser);
  }, []);

  return (
    <AuthContext.Provider
      value={{ user, token, loading, login, register, logout, updateUser }}
    >
      {children}
    </AuthContext.Provider>
  );
}
