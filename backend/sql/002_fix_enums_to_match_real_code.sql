-- Corrige document_status y review_status para que coincidan con el vocabulario
-- REAL que usa el código (server.js, documentAgent.js, requestRules.js), no con
-- el diseño aspiracional de specs/SUPABASE-MIGRATION.md.
-- Tablas vacías al momento de este fix (la migración de datos falló antes de
-- insertar nada por el desajuste), así que es seguro recrear los enums.

alter table request_documents alter column document_status drop default;
alter table request_documents alter column document_status type text;
alter table request_documents alter column review_status drop default;
alter table request_documents alter column review_status type text;

drop type document_status;
drop type review_status;

create type document_status as enum (
  'pending', 'received',
  'blocked_wrong_document', 'blocked_identity_mismatch', 'blocked_low_confidence',
  'blocked_invalid_format', 'blocked_illegible', 'blocked_expired',
  'blocked_missing_page', 'blocked_malware', 'blocked_document_mismatch'
);

create type review_status as enum (
  'not_uploaded', 'pending_human', 'needs_correction', 'correction_requested', 'validated'
);

alter table request_documents
  alter column document_status type document_status using document_status::document_status,
  alter column document_status set default 'pending';

alter table request_documents
  alter column review_status type review_status using review_status::review_status,
  alter column review_status set default 'not_uploaded';
