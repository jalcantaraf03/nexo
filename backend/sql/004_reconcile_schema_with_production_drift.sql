-- Reconcilia sql/001_schema.sql con columnas/constraints que ya existen en el
-- proyecto Supabase real pero se agregaron con ALTER TABLE sueltos durante el
-- debugging del 30-08 (recruiter_members.provider, para los reclutadores
-- auto-provisionados por Google) y en algún punto no documentado antes de eso
-- (candidates.last_activity_at, y los tres unique(organization_id, legacy_id)
-- que writeStore() da por sentado para el ON CONFLICT de recruiter_members y
-- training_cases). Nunca se capturaron como migración, así que sql/001..003
-- describían una base más pobre que la real — CI, que arranca de cero solo
-- con estos archivos, no tenía forma de saberlo. Encontrado el 03-09 cuando
-- CI creó la primera solicitud NUEVA contra Postgres y tiró
-- "column c.last_activity_at does not exist".
--
-- Nota: el proyecto Supabase real YA tiene todo esto (bajo otros nombres de
-- constraint para los tres unique). Este archivo es para que un ambiente
-- nuevo (CI, o un futuro segundo ambiente) quede igual sin depender de
-- ALTERs manuales — no hace falta ni es necesario re-aplicarlo sobre prod.

alter table candidates add column if not exists last_activity_at timestamptz;
alter table recruiter_members add column if not exists provider text;

do $$ begin
  alter table candidates add constraint candidates_org_legacy_unique unique (organization_id, legacy_id);
exception when duplicate_object then null; end $$;

do $$ begin
  alter table recruiter_members add constraint recruiter_members_org_legacy_unique unique (organization_id, legacy_id);
exception when duplicate_object then null; end $$;

do $$ begin
  alter table training_cases add constraint training_cases_org_legacy_unique unique (organization_id, legacy_id);
exception when duplicate_object then null; end $$;
