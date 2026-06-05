import api from './api';

export const getCompanyData = () => api.get('/company');
export const updateCompanyData = (data: object) => api.patch('/company', data);
