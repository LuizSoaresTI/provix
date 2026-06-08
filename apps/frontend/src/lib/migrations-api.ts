import api from './api';

export const getMigrationVersions = () => api.get('/super-admin/migrations');

export const getMigrationProviders = (version: string) =>
  api.get(`/super-admin/migrations/${version}/providers`);

export const releaseMigrationVersion = (version: string) =>
  api.post(`/super-admin/migrations/${version}/release`);

export const applyMigrationToAll = (version: string) =>
  api.post(`/super-admin/migrations/${version}/apply-all`);
