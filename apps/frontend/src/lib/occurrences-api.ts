import api from './api';

export const getClientOccurrences = (clientId: string) =>
  api.get(`/isp/clients/${clientId}/occurrences`);

export const getContractDataForOccurrence = (contractId: string) =>
  api.get(`/isp/contracts/${contractId}/occurrences/contract-data`);

export const getOccurrences = (contractId: string) =>
  api.get(`/isp/contracts/${contractId}/occurrences`);

export const getOccurrence = (contractId: string, id: number) =>
  api.get(`/isp/contracts/${contractId}/occurrences/${id}`);

export const createOccurrence = (contractId: string, data: object) =>
  api.post(`/isp/contracts/${contractId}/occurrences`, data);

export const updateOccurrence = (contractId: string, id: number, data: object) =>
  api.patch(`/isp/contracts/${contractId}/occurrences/${id}`, data);

export const getOccurrenceServiceOrders = (occurrenceId: number) =>
  api.get(`/isp/occurrences/${occurrenceId}/service-orders`);

export const getOccurrenceServiceOrder = (occurrenceId: number, soId: number) =>
  api.get(`/isp/occurrences/${occurrenceId}/service-orders/${soId}`);

export const createOccurrenceServiceOrder = (occurrenceId: number, data: object) =>
  api.post(`/isp/occurrences/${occurrenceId}/service-orders`, data);

export const updateOccurrenceServiceOrder = (occurrenceId: number, soId: number, data: object) =>
  api.patch(`/isp/occurrences/${occurrenceId}/service-orders/${soId}`, data);

export const getOccurrenceServiceOrderPdfData = (occurrenceId: number, soId: number) =>
  api.get(`/isp/occurrences/${occurrenceId}/service-orders/${soId}/pdf`);
