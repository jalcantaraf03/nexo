-- El dedup de entregas de WhatsApp (server.js: notificationDeliveries.some(...)) se calcula
-- contra un store leído ANTES de que writeStore() abra su propia transacción — dos entregas
-- casi simultáneas del mismo evento (Meta reintenta webhooks, comportamiento documentado
-- at-least-once) pueden pasar las dos el chequeo de aplicación y duplicar el evento de
-- auditoría. No dispara hoy (NOTIFICATIONS_PROVIDER=log, sin integración real de Meta
-- todavía), pero el endpoint ya está expuesto — el índice hace la deduplicación real,
-- a nivel de base, para cuando se prenda.

create unique index if not exists audit_events_whatsapp_dedup_uq
  on audit_events (request_id, (metadata_json->>'providerMessageId'), (metadata_json->>'status'))
  where action = 'whatsapp_status_update';
