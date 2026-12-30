import axios from 'axios';

export const API_BASE_URL = import.meta.env.VITE_API_URL || '/api';
export const SOCKET_BASE_URL = import.meta.env.VITE_SOCKET_URL || '';

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 20000,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('projecthub_token') || sessionStorage.getItem('projecthub_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  const activeCompanyId = localStorage.getItem('projecthub_active_company');
  if (activeCompanyId && activeCompanyId !== 'all' && activeCompanyId !== 'none') {
    config.headers['x-company-id'] = activeCompanyId;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && !error.config?.url?.includes('/auth/login')) {
      localStorage.removeItem('projecthub_token');
      sessionStorage.removeItem('projecthub_token');
    }
    return Promise.reject(error);
  }
);

export function getAuthToken() {
  return localStorage.getItem('projecthub_token') || sessionStorage.getItem('projecthub_token') || '';
}

export function buildAuthorizedDownloadUrl(pathWithQuery) {
  const token = getAuthToken();
  const sep = pathWithQuery.includes('?') ? '&' : '?';
  return `${API_BASE_URL}${pathWithQuery}${sep}token=${encodeURIComponent(token)}`;
}

export default api;
