export const STOCK_ITEM_COLS = `si.id, si.product_id, si.serial_number, si.tombamento_code, si.status,
  si.current_location_id, si.current_technician_id, si.notes, si.created_at, si.updated_at`;

export const STOCK_PRODUCT_COLS = `sp.id, sp.internal_code, sp.name, sp.barcode, sp.category, sp.manufacturer,
  sp.unit_cost, sp.unit_price, sp.unit_of_measure, sp.tracks_serial, sp.min_stock_alert,
  sp.default_location_id, sp.is_active`;

export const STOCK_LOCATION_COLS =
  'sl.id, sl.name, sl.type, sl.city, sl.is_active';

export const STOCK_MOVEMENT_COLS = `sm.id, sm.movement_type, sm.item_id, sm.product_id, sm.quantity,
  sm.origin_location_id, sm.destination_location_id, sm.destination_technician_id,
  sm.contract_id, sm.performed_by_user_id, sm.occurred_at, sm.notes, sm.created_at`;
