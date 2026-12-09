-- writeStore() en src/store/postgresStore.js hace
--   insert into document_requests (...) on conflict (organization_id, legacy_id) do update ...
-- pero 001_schema.sql nunca declaró esa unicidad (a diferencia de document_definitions y
-- document_profiles, que sí la tienen). Postgres exige un unique/exclusion constraint que
-- calce exactamente con el ON CONFLICT, si no, tira "no unique or exclusion constraint
-- matching the ON CONFLICT specification" — 500 en CUALQUIER creación de solicitud nueva.
-- Encontrado el 03-09 por el CI recién agregado (nunca se había probado crear una solicitud
-- NUEVA de punta a punta contra Postgres; el round-trip verificado antes solo modificaba una
-- solicitud ya migrada, que usa UPDATE, no este INSERT).

alter table document_requests
  add constraint document_requests_org_legacy_unique unique (organization_id, legacy_id);
