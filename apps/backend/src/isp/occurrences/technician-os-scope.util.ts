export type RequestUserLike = {
  id?: string | number;
  role?: string;
  nocSupport?: boolean;
};

/** Tecnico autenticado: so ve/acessa OS com technician_id = o proprio usuario. Admin/atendente nao restringe. */
export function technicianScopeUserId(user?: RequestUserLike | null): number | null {
  if (!user || user.nocSupport === true) return null;
  if (user.role !== 'technician') return null;
  const id = Number(user.id);
  if (!Number.isInteger(id) || id <= 0) return null;
  return id;
}
