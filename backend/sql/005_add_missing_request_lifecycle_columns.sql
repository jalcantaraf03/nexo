-- writeStore()/readStore() (src/store/postgresStore.js) enumeran explícitamente las
-- columnas de document_requests, a diferencia del store.json original que serializaba
-- el objeto completo sin pensarlo. Al armar el esquema (001) se listaron los campos del
-- create de la solicitud pero se perdieron los que server.js va agregando durante el
-- ciclo de vida: despacho, recordatorios, handoff a Onboarding y estados de entrega de
-- WhatsApp. Cada uno de estos se resetea silenciosamente en la próxima lectura porque
-- nunca se escriben a Postgres.
--
-- Encontrado el 03-09 por CI en dos tests que si dependen de que el valor sobreviva un
-- ciclo completo write→read: CP-11 (el handoff debe ser idempotente — sin persistir
-- handoff_json, cada llamada lo ve "nunca hecho" y crea uno nuevo) y el test de
-- idempotencia del webhook de WhatsApp (sin persistir notification_deliveries, cada
-- evento se ve "nunca procesado" y no deduplica). dispatchedAt/dispatchedChannel/
-- lastReminderAt/lastReminderChannel/reminderCount tienen el mismo problema pero ningún
-- test todavía re-lee esos campos en un segundo request dentro del mismo test — igual
-- de reales, solo que sin cobertura que los agarre.

alter table document_requests
  add column if not exists dispatched_at timestamptz,
  add column if not exists dispatched_channel text,
  add column if not exists last_reminder_at timestamptz,
  add column if not exists last_reminder_channel text,
  add column if not exists reminder_count integer not null default 0,
  add column if not exists handoff_json jsonb,
  add column if not exists handed_off_at timestamptz,
  add column if not exists notification_deliveries jsonb not null default '[]'::jsonb;
