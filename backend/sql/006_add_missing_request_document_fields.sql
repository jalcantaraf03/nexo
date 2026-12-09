-- Mismo tipo de auditoría que sql/005 (document_requests) pero para
-- request_documents: server.js setea varios campos sobre el objeto `document`
-- en memoria que nunca estuvieron en la lista de columnas de
-- postgresStore.js, así que se aceptaban en cada escritura y se descartaban
-- en silencio en la siguiente lectura.
--
-- Dos de estos son un bug visible, no solo teórico: ReviewRow (front,
-- App.jsx) lee `document.analysis?.agent?.checks` para la lista de checks
-- del agente y `document.securityScan?.status` para el estado de
-- antivirus — ambos en la pantalla de revisión humana de Reclutamiento.
-- Sin persistirlos, esa evidencia desaparece de la pantalla apenas se
-- recarga o se navega, aunque el upload haya sido exitoso: Reclutamiento
-- pierde justo la evidencia que necesita para decidir.
--
-- Los demás (mime_type, file_size, storage_json, review_note,
-- human_reviewed_at, requested_at) no tienen todavía un consumidor en el
-- frontend, pero son evidencia real que un reclutador humano generó
-- (nota de revisión) o integridad de archivo (tamaño/tipo real vs.
-- declarado) — se pierden igual de silencio, y encajan en la necesidad de
-- auditoría/exportación que P7 del roadmap deja pendiente.

alter table request_documents
  add column if not exists mime_type text,
  add column if not exists file_size bigint,
  add column if not exists analysis_json jsonb,
  add column if not exists storage_json jsonb,
  add column if not exists security_scan_json jsonb,
  add column if not exists review_note text,
  add column if not exists human_reviewed_at timestamptz,
  add column if not exists requested_at timestamptz;
