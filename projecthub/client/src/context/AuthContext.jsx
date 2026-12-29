import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import api, { getAuthToken } from '../services/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchMe = useCallback(async () => {
    const token = getAuthToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const { data } = await api.get('/auth/me');
      setUser(data.user);
    } catch {
      localStorage.removeItem('projecthub_token');
      sessionStorage.removeItem('projecthub_token');
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchMe();
  }, [fetchMe]);

  const login = async (email, password, rememberMe = true) => {
    const { data } = await api.post('/auth/login', { email, password, rememberMe });
    if (rememberMe) {
      localStorage.setItem('projecthub_token', data.token);
      sessionStorage.removeItem('projecthub_token');
    } else {
      sessionStorage.setItem('projecthub_token', data.token);
      localStorage.removeItem('projecthub_token');
    }
    setUser(data.user);
    return data.user;
  };

  const register = async (payload) => {
    const { data } = await api.post('/auth/register', payload);
    localStorage.setItem('projecthub_token', data.token);
    setUser(data.user);
    return data.user;
  };

  const logout = () => {
    localStorage.removeItem('projecthub_token');
    sessionStorage.removeItem('projecthub_token');
    setUser(null);
  };

  const hasRole = (...roles) => Boolean(user && roles.includes(user.role));

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        register,
        logout,
        refreshUser: fetchMe,
        setUser,
        hasRole,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
