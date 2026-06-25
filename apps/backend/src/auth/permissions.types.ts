export type PermissionAction = 'view' | 'create' | 'edit' | 'delete';

export type CrudModulePermissions = {
  view: boolean;
  create: boolean;
  edit: boolean;
  delete: boolean;
};

export type SettingsModulePermissions = {
  view: boolean;
  users: boolean;
};

export type RolePermissions = {
  dashboard: boolean;
  clients: CrudModulePermissions;
  contracts: CrudModulePermissions;
  service_orders: CrudModulePermissions;
  financial: CrudModulePermissions;
  network: CrudModulePermissions;
  stock: CrudModulePermissions;
  reports: boolean;
  settings: SettingsModulePermissions;
};
