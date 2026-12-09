import crypto from "node:crypto";
import { config } from "../config.js";

// Qué recibe contratación al cerrar el expediente, según el criterio "Resumen de ingreso" del panel
// "Entrenar agente": solo el estado, persona y documentos (por defecto), o todo más la auditoría.
function handoffPayload({ request, summary, criteria }) {
  const base = { candidate: summary.candidate, role: summary.role, formName: summary.formName };
  if (criteria?.handoff_payload === "status_only") return { candidate: { name: summary.candidate?.name }, role: summary.role, status: summary.status, readyForEntry: summary.readyForEntry };
  if (criteria?.handoff_payload === "full_audit") return { ...base, documents: summary.documents, audit: request.audit || [] };
  return { ...base, documents: summary.documents };
}

export function createHandoff({ request, summary, criteria }) {
  const queuedAt = new Date().toISOString();
  return {
    id: `handoff-${crypto.randomUUID()}`,
    provider: config.providers.onboarding,
    status: config.providers.onboarding === "log" ? "queued" : "adapter_pending",
    queuedAt,
    externalReference: `nexo-${request.id}`,
    payloadKind: criteria?.handoff_payload || "candidate_documents",
    payload: handoffPayload({ request, summary, criteria }),
  };
}
