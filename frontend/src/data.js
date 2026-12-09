export const documents = [
  { id: "antecedentes", name: "Certificado de antecedentes para fines especiales", shortName: "Antecedentes para fines especiales", rule: "PDF original, emitido hace máximo 30 días", type: "PDF" },
  { id: "afp-afiliacion", name: "Certificado de afiliación AFP", shortName: "Afiliación AFP", rule: "PDF descargado desde la AFP", type: "PDF" },
  { id: "afp-cotizaciones", name: "Certificado de las 12 últimas cotizaciones AFP", shortName: "12 últimas cotizaciones AFP", rule: "PDF descargado desde la AFP", type: "PDF" },
  { id: "salud", name: "Certificado de afiliación FONASA o ISAPRE", shortName: "Afiliación de salud", rule: "PDF e indicar porcentaje del plan si corresponde", type: "PDF" },
  { id: "identity", name: "Cédula de identidad por ambos lados", shortName: "Cédula de identidad", rule: "PDF a color, anverso y reverso legibles", type: "PDF" },
  { id: "cv", name: "Currículum vitae actualizado", shortName: "Currículum vitae", rule: "PDF actualizado a la fecha", type: "PDF" },
  { id: "finiquito", name: "Finiquito del empleo más reciente", shortName: "Finiquito o declaración jurada", rule: "PDF original, copia legalizada o declaración jurada legalizada", type: "PDF" },
  { id: "photoCarnet", name: "Fotografía tamaño carnet con nombre completo y RUT", shortName: "Foto tamaño carnet", rule: "JPG o PNG, rostro visible y buena iluminación", type: "JPG / PNG" },
  { id: "photoDigital", name: "Fotografía digital para credencial", shortName: "Foto para credencial", rule: "JPG o PNG, fondo limpio y rostro visible", type: "JPG / PNG" },
  { id: "residence", name: "Certificado de residencia actual", shortName: "Certificado de residencia", rule: "PDF emitido ante notario o junta de vecinos", type: "PDF" },
  { id: "studies", name: "Certificado de estudios", shortName: "Certificado de estudios", rule: "PDF descargado desde mineduc.cl, a color", type: "PDF" },
  { id: "mobility", name: "Pase de Movilidad", shortName: "Pase de Movilidad", rule: "PDF o comprobante según política vigente", type: "PDF" },
  { id: "induction", name: "Certificado de inducción", shortName: "Inducción", rule: "PDF emitido por la empresa", type: "PDF" },
  { id: "entryForm", name: "Ficha de ingreso", shortName: "Ficha de ingreso", rule: "PDF completo y firmado cuando corresponda", type: "PDF" },
];

export const profiles = [
  { id: "operativo", name: "Operativo general", description: "Ingreso estándar para cargos operativos", formName: "Ingreso operativo", roles: ["Auxiliar de aseo", "Auxiliar de servicios", "Auxiliar de bodega", "Control ventas", "Recepcionista"], documentIds: documents.map((document) => document.id), version: "v1.0", status: "Activa", owner: "Reclutamiento Nexo", updatedAt: "20 de agosto, 2026" },
  { id: "cocina", name: "Área de cocina", description: "Ingreso para ayudantes y maestros de cocina", formName: "Ingreso área de cocina", roles: ["Ayudante de cocina", "Maestro de cocina"], documentIds: documents.map((document) => document.id), version: "v1.0", status: "Activa", owner: "Reclutamiento Nexo", updatedAt: "20 de agosto, 2026" },
  { id: "atencion", name: "Atención y control", description: "Perfiles de recepción, control y servicio", formName: "Ingreso atención y control", roles: ["Control ventas", "Recepcionista", "Auxiliar de servicios"], documentIds: documents.map((document) => document.id), version: "v1.0", status: "Activa", owner: "Reclutamiento Nexo", updatedAt: "20 de agosto, 2026" },
  { id: "actualizacion", name: "Actualización documental", description: "Renueva solo los antecedentes que necesitan revisión", formName: "Actualización de antecedentes", roles: ["Actualización documental"], documentIds: ["antecedentes", "identity", "cv"], version: "v1.0", status: "Activa", owner: "Reclutamiento Nexo", updatedAt: "20 de agosto, 2026" },
];

export const people = [
  { id: "camila", name: "Camila Rojas", email: "camila.rojas@ejemplo.cl", rut: "19.234.567-8", initials: "CR", role: "Ejecutiva de Customer Success", status: "Pendiente de documentos", time: "Hace 18 min", hasDisability: false, accommodationNotes: "" },
  { id: "juan", name: "Juan Pérez", email: "juan.perez@ejemplo.cl", rut: "17.842.331-2", initials: "JP", role: "Ayudante de cocina", status: "En revisión humana", time: "Hace 1 h", hasDisability: false, accommodationNotes: "" },
  { id: "valentina", name: "Valentina Soto", email: "valentina.soto@ejemplo.cl", rut: "20.118.442-5", initials: "VS", role: "Auxiliar de aseo", status: "Completo para ingreso", time: "Ayer", hasDisability: true, accommodationNotes: "Solicita instrucciones por escrito además de orales (Ley 21.015)." },
  { id: "diego", name: "Diego Muñoz", email: "diego.munoz@ejemplo.cl", rut: "18.555.208-9", initials: "DM", role: "Auxiliar de bodega", status: "Falta documentación", time: "Ayer", hasDisability: false, accommodationNotes: "" },
];

export const demoUploadedIds = ["identity", "cv", "photoDigital", "induction"];

export const demoAgentReview = {
  identity: {
    reviewStatus: "needs_correction",
    alert: "El reverso de la cédula no se distingue con claridad.",
    extracted: { name: "Camila Rojas", rut: "19.234.567-8", issueDate: "2025-11-04", confidence: 96 },
  },
  cv: {
    reviewStatus: "pending_human",
    extracted: { name: "Camila Rojas", rut: "19.234.567-8", issueDate: "2026-08-11", confidence: 94 },
  },
  photoDigital: {
    reviewStatus: "validated",
    extracted: { name: "Camila Rojas", rut: "19.234.567-8", confidence: 99 },
  },
  induction: {
    reviewStatus: "pending_human",
    extracted: { name: "Camila Rojas", rut: "19.234.567-8", issueDate: "2026-08-12", confidence: 98 },
  },
};

export function getDocumentsForProfile(profileId) {
  const profile = profiles.find((item) => item.id === profileId) || profiles[0];
  return profile.documentIds.map((id) => documents.find((document) => document.id === id)).filter(Boolean);
}

export function getProfile(profileId) {
  return profiles.find((profile) => profile.id === profileId) || profiles[0];
}
