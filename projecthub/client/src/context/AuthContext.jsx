import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import api, { getAuthToken } from '../services/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [companies, setCompanies] = useState([]);
  const [activeCompanyId, setActiveCompanyId] = useState(
    () => localStorage.getItem('projecthub_active_company') || 'all'
  );
  const [currentCompany, setCurrentCompany] = useState(null);

  const fetchCompanyContext = useCallback(async (loadedUser) => {
    if (!loadedUser) {
      setCompanies([]);
      setCurrentCompany(null);
      return;
    }
    try {
      if (loadedUser.role === 'Super Admin') {
        const { data } = await api.get('/companies');
        setCompanies(data.companies || []);
        const selectedId = localStorage.getItem('projecthub_active_company') || 'all';
        const match = (data.companies || []).find((c) => c._id === selectedId) || null;
        setCurrentCompany(match);
      } else {
        const { data } = await api.get('/companies/current');
        setCurrentCompany(data.company || null);
      }
    } catch {
      // Non-fatal
    }
  }, []);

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
      await fetchCompanyContext(data.user);
    } catch {
      localStorage.removeItem('projecthub_token');
      sessionStorage.removeItem('projecthub_token');
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, [fetchCompanyContext]);

  useEffect(() => {
    fetchMe();
  }, [fetchMe]);

  const switchCompany = (companyId) => {
    const val = !companyId || companyId === 'all' || companyId === 'none' ? '' : companyId;
    if (val) {
      localStorage.setItem('projecthub_active_company', val);
    } else {
      localStorage.removeItem('projecthub_active_company');
    }
    setActiveCompanyId(val);
    const match = val ? companies.find((c) => c._id === val) || null : null;
    setCurrentCompany(match);
  };

  const refreshCompanies = () => fetchCompanyContext(user);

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
    await fetchCompanyContext(data.user);
    return data.user;
  };

  const register = async (payload) => {
    const { data } = await api.post('/auth/register', payload);
    localStorage.setItem('projecthub_token', data.token);
    setUser(data.user);
    await fetchCompanyContext(data.user);
    return data.user;
  };

  const logout = () => {
    localStorage.removeItem('projecthub_token');
    sessionStorage.removeItem('projecthub_token');
    localStorage.removeItem('projecthub_active_company');
    setUser(null);
    setCompanies([]);
    setCurrentCompany(null);
  };

  const hasRole = (...roles) => {
    if (!user) return false;
    if (user.role === 'Super Admin') return true;
    return roles.includes(user.role);
  };

  const hasPermission = (permKey) => {
    if (!user) return false;
    if (user.role === 'Super Admin' || user.role === 'Admin') return true;
    return Boolean(user.permissions && user.permissions[permKey]);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        companies,
        activeCompanyId,
        currentCompany,
        switchCompany,
        refreshCompanies,
        login,
        register,
        logout,
        refreshUser: fetchMe,
        setUser,
        hasRole,
        hasPermission,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
