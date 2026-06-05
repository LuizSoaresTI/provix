import api from './api';

export const getServiceOrders = (params?: object) => api.get('/isp/service-orders', { params });
export const getServiceOrder = (id: number) => api.get(`/isp/service-orders/${id}`);
export const getClientServiceOrders = (clientId: string) => api.get(`/isp/service-orders/client/${clientId}`);
export const getContractServiceOrders = (contractId: string) => api.get(`/isp/service-orders/contract/${contractId}`);
export const createServiceOrder = (data: object) => api.post('/isp/service-orders', data);
export const updateServiceOrder = (id: number, data: object) => api.patch(`/isp/service-orders/${id}`, data);
export const getServiceOrderStats = () => api.get('/isp/service-orders/stats');
