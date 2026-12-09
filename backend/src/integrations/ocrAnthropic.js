import Anthropic from "@anthropic-ai/sdk";
import { config } from "../config.js";

// Adaptador real de OCR. Se activa solo con OCR_PROVIDER=anthropic y ANTHROPIC_API_KEY
// configurados; en cualquier otro caso ocr.js sigue usando el mock. Anthropic se usa
// EXCLUSIVAMENTE para leer el documento (OCR); la decisión de bloqueo/revisión humana
// se calcula igual que siempre en documentAgent.js, con las mismas reglas y umbrales.

// output_config.format obliga a la API a devolver un JSON que cumple este esquema, así
// que no hay que buscar el objeto dentro de texto libre. Campos sin valor van como "".
const EXTRACTION_SCHEMA = {
  type: "object",
  properties: {
    detectedDocumentType: { type: "string" },
    matchesExpectedType: { type: "boolean" },
    name: { type: "string" },
    rut: { type: "string" },
    issueDate: { type: "string" },
    confidence: { type: "integer" },
    frontBackComplete: { type: "boolean" },
    legible: { type: "boolean" },
    healthProvider: { type: "string", enum: ["fonasa", "isapre", ""] },
    healthPlanPercentage: { type: "string" },
  },
  required: ["detectedDocumentType", "matchesExpectedType", "name", "rut", "issueDate", "confidence", "frontBackComplete", "legible", "healthProvider", "healthPlanPercentage"],
  additionalProperties: false,
};

const EXTRACTION_PROMPT_TEMPLATE = (document, person) => `Estás leyendo un documento cargado en un portal de incorporación de personal. El requisito esperado es "${document.shortName}" y debería pertenecer a "${person.name}" (RUT ${person.rut}).

Completa los campos con lo que realmente ves en el documento:
- detectedDocumentType: tipo de documento en una palabra clave breve (ej: cedula_identidad, certificado_antecedentes, curriculum, otro).
- matchesExpectedType: true si el documento corresponde al requisito esperado.
- name: nombre completo tal como aparece, o "" si no se distingue.
- rut: RUT tal como aparece, en formato XX.XXX.XXX-X, o "" si no aparece.
- issueDate: fecha de emisión en formato YYYY-MM-DD, o "" si el documento no la indica.
- confidence: de 0 a 100, qué tan segura es tu lectura.
- frontBackComplete: true si el documento no requiere reverso, o si el reverso también está presente y es legible.
- legible: true si la información principal se puede leer.
- healthProvider: "fonasa" o "isapre" si es un certificado de afiliación de salud; "" en cualquier otro documento.
- healthPlanPercentage: si es ISAPRE, el porcentaje o valor del plan tal como aparece; "" si no aparece o no aplica.`;

let client;
function anthropicClient() {
  client ||= new Anthropic({ apiKey: config.anthropicApiKey, timeout: 60_000, maxRetries: 2 });
  return client;
}

export async function analyzeWithAnthropic({ document, person, fileBuffer, mimeType }) {
  if (!config.anthropicApiKey) throw new Error("ANTHROPIC_API_KEY no configurada.");
  const isPdf = mimeType === "application/pdf";
  const contentBlock = isPdf
    ? { type: "document", source: { type: "base64", media_type: "application/pdf", data: fileBuffer.toString("base64") } }
    : { type: "image", source: { type: "base64", media_type: mimeType || "image/jpeg", data: fileBuffer.toString("base64") } };

  const response = await anthropicClient().messages.create({
    model: config.anthropicModel,
    max_tokens: 4096,
    // Extracción simple: effort bajo reduce latencia y costo sin cambiar el resultado.
    output_config: { effort: "low", format: { type: "json_schema", schema: EXTRACTION_SCHEMA } },
    messages: [
      {
        role: "user",
        content: [contentBlock, { type: "text", text: EXTRACTION_PROMPT_TEMPLATE(document, person) }],
      },
    ],
  });

  if (response.stop_reason === "refusal") throw new Error(`Anthropic OCR rechazó leer el documento (${response.stop_details?.category || "sin categoría"}).`);
  if (response.stop_reason === "max_tokens") throw new Error("Anthropic OCR cortó la respuesta por límite de tokens.");
  const text = response.content.find((block) => block.type === "text")?.text;
  if (!text) throw new Error("Anthropic OCR no devolvió contenido.");
  const parsed = JSON.parse(text);

  return {
    detectedDocumentType: parsed.matchesExpectedType ? document.id : String(parsed.detectedDocumentType || "unknown"),
    name: parsed.name,
    rut: parsed.rut,
    issueDate: parsed.issueDate || undefined,
    confidence: parsed.confidence,
    frontBackComplete: parsed.frontBackComplete,
    legible: parsed.legible,
    healthProvider: parsed.healthProvider,
    healthPlanPercentage: parsed.healthPlanPercentage,
  };
}
