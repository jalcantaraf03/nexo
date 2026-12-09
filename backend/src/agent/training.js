export const trainingQuestions = [
  {
    id: "validity_scope",
    category: "Vigencia",
    title: "Vigencia documental",
    prompt: "¿A qué documentos se aplica la regla de emisión máxima de 30 días?",
    options: [
      { id: "antecedents_only", label: "Solo antecedentes", description: "La regla aplica al certificado de antecedentes." },
      { id: "all_documents", label: "A todos", description: "Todo documento debe haber sido emitido hace máximo 30 días." },
      { id: "per_document", label: "Según requisito", description: "Cada documento define su propia vigencia." },
    ],
    source: "Checklist y reglas del agente",
    effect: "agent",
    effectLabel: "Cambia qué documentos se bloquean por vigencia.",
  },
  {
    id: "identity_format",
    category: "Identidad",
    title: "Cédula de identidad",
    prompt: "¿Qué debe exigir el agente para considerar válida la cédula?",
    options: [
      { id: "front_back_color", label: "Anverso y reverso", description: "Ambos lados, a color y legibles." },
      { id: "front_only", label: "Solo anverso", description: "El reverso se solicita solo si falta información." },
      { id: "any_readable", label: "Cualquier copia legible", description: "No se diferencia entre lados ni color." },
    ],
    source: "Requisito de carnet y control de legibilidad",
    effect: "agent",
    effectLabel: "Cambia si la cédula sin reverso se bloquea, se marca para revisión o se acepta.",
  },
  {
    id: "health_certificate",
    category: "Salud",
    title: "FONASA o ISAPRE",
    prompt: "¿Qué dato adicional debe alertar el agente cuando la persona presenta ISAPRE?",
    options: [
      { id: "plan_percentage", label: "Porcentaje del plan", description: "Solicitar o alertar si no viene informado." },
      { id: "provider_only", label: "Solo institución", description: "Basta con identificar FONASA o ISAPRE." },
      { id: "manual_always", label: "Siempre manual", description: "El agente no interpreta este documento." },
    ],
    source: "Carta de solicitud de la empresa",
    effect: "agent",
    effectLabel: "Cambia qué hace el agente con el certificado de salud.",
  },
  {
    id: "confidence_level",
    category: "Lectura",
    title: "Exigencia de la lectura",
    prompt: "¿Qué tan exigente debe ser el agente con la calidad de lectura de cada documento?",
    options: [
      { id: "strict", label: "Estricta", description: "Sube 10 puntos los umbrales: bloquea y avisa antes." },
      { id: "standard", label: "Estándar", description: "Usa los umbrales configurados del agente (valor actual)." },
      { id: "flexible", label: "Flexible", description: "Baja 10 puntos los umbrales: acepta lecturas menos nítidas." },
    ],
    source: "Control de legibilidad",
    effect: "agent",
    effectLabel: "Cambia cuántos documentos se bloquean o pasan con aviso por calidad de lectura.",
  },
  {
    id: "validity_days",
    category: "Vigencia",
    title: "Plazo de la vigencia",
    prompt: "Cuando la vigencia aplica a todos los documentos, ¿cuántos días de emitido se aceptan como máximo?",
    options: [
      { id: "30", label: "30 días", description: "Plazo actual de los antecedentes." },
      { id: "60", label: "60 días", description: "Acepta documentos emitidos hasta hace dos meses." },
      { id: "90", label: "90 días", description: "Acepta documentos emitidos hasta hace tres meses." },
    ],
    source: "Checklist y reglas del agente",
    effect: "agent",
    effectLabel: "Cambia el plazo de la regla «vigencia a todos los documentos».",
  },
  {
    id: "profile_scope",
    category: "Perfiles",
    title: "Reglas por cargo",
    prompt: "Cuando un perfil cambia, ¿qué debe mantenerse versionado?",
    options: [
      { id: "checklist_only", label: "Solo checklist", description: "Se versionan los documentos solicitados." },
      { id: "full_profile", label: "Perfil completo", description: "Nombre, cargos, checklist, reglas y versión." },
      { id: "role_only", label: "Solo cargo", description: "El cargo define el resto automáticamente." },
    ],
    source: "Catálogo de perfiles y arquitectura de Nexo",
    effect: "record",
    effectLabel: "Queda registrado como criterio; no cambia el comportamiento del agente.",
  },
  {
    id: "human_review",
    category: "Guardrail",
    title: "Decisión final",
    prompt: "¿Qué puede hacer el agente cuando encuentra una diferencia o baja confianza?",
    options: [
      { id: "approve", label: "Aprobar", description: "Habilitar el ingreso si la confianza supera el umbral.", disabled: true },
      { id: "flag_human", label: "Enviar a revisión", description: "Preparar evidencia y dejar la decisión a Reclutamiento." },
      { id: "reject_auto", label: "Rechazar automáticamente", description: "Cerrar el expediente con una observación.", disabled: true },
    ],
    source: "Guardrail humano del agente",
    effect: "fixed",
    effectLabel: "Fijo por diseño: el agente prepara y bloquea documentos, pero el ingreso lo decide siempre Reclutamiento.",
  },
  {
    id: "handoff_payload",
    category: "Ingreso",
    title: "Resumen de ingreso",
    prompt: "¿Qué información debe recibir onboarding para evitar redigitación?",
    options: [
      { id: "candidate_documents", label: "Persona y documentos", description: "Datos de la persona, cargo, documentos y estados." },
      { id: "status_only", label: "Solo estado", description: "Informar si el expediente está listo o pendiente." },
      { id: "full_audit", label: "Expediente y auditoría", description: "Incluir resumen, documentos válidos y trazabilidad." },
    ],
    source: "Contrato de handoff y proceso de ingreso",
    effect: "handoff",
    effectLabel: "Cambia qué se entrega a contratación al cerrar el expediente.",
  },
];

export function normalizeTrainingAnswers(answers = {}) {
  return Object.fromEntries(trainingQuestions.filter((question) => question.options.some((option) => option.id === answers[question.id] && !option.disabled)).map((question) => [question.id, answers[question.id]]));
}

// Criterios que aplica el agente, a partir de las respuestas de Reclutamiento. Sin respuesta, el valor por
// defecto es el comportamiento original (vigencia solo para antecedentes, cédula con ambos lados, etc.).
export const defaultCriteria = Object.freeze({
  validity_scope: "antecedents_only",
  identity_format: "front_back_color",
  health_certificate: "plan_percentage",
  confidence_level: "standard",
  validity_days: "30",
  human_review: "flag_human",
  handoff_payload: "candidate_documents",
});

export function agentCriteria(answers = {}) {
  const normalized = normalizeTrainingAnswers(answers);
  return { ...defaultCriteria, ...normalized, human_review: "flag_human" };
}
