import api from './api';

export const getUsers = () => api.get('/isp/users');
export const getUser = (id: string) => api.get(`/isp/users/${id}`);
export const getTechnicians = () => api.get('/isp/users/technicians');
export const getUserOptions = () => api.get('/isp/users/options');
export const getUserPermissions = (id: string) => api.get(`/isp/users/${id}/permissions`);
export const createUser = (data: Record<string, unknown>) => api.post('/isp/users', data);
export const updateUser = (id: string, data: Record<string, unknown>) =>
  api.patch(`/isp/users/${id}`, data);
export const updatePermissions = (id: string, permissions: Record<string, unknown> | null) =>
  api.patch(`/isp/users/${id}/permissions`, { permissions });
export const toggleUserActive = (id: string) => api.patch(`/isp/users/${id}/toggle`);
