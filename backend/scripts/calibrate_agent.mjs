// Calibración del agente con documentos reales: pasa cada archivo por el mismo camino que una carga
// (lectura con la IA + reglas + criterios) y compara la decisión con la esperada. No toca la base.
//
//   OCR_PROVIDER=anthropic ANTHROPIC_API_KEY="$(cat ~/.config/nexo/anthropic-api-key)" \
//     node scripts/calibrate_agent.mjs <carpeta>
//
// La carpeta lleva los archivos y un `casos.json` (fuera del repo si los documentos son reales):
//   {
//     "persona": { "name": "Nombre Apellido", "rut": "12.345.678-9" },
//     "criterios": { "identity_format": "front_only" },          // opcional; sin esto, los por defecto
//     "casos": [
//       { "archivo": "cedula.jpg", "documento": "identity", "espera": "recibido" },
//       { "archivo": "cv-de-otro.pdf", "documento": "cv", "espera": "bloqueado:identity_mismatch" }
//     ]
//   }
// Cada lectura con IA cuesta (≈ US$0,006 con claude-sonnet-5-5, medido el 01-11-2026): para revisar un cambio puntual,
// correr solo los casos afectados con `--solo archivo1.pdf,archivo2.jpg`.
// `espera`: "recibido" (pasa a revisión humana) o "bloqueado:<código>" (wrong_document_type, identity_mismatch,
// low_confidence, legibility, validity, missing_page, format). Deja un informe `calibracion-<fecha>.md` en la carpeta.
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { reviewDocument } from "../src/agent/documentAgent.js";
import { agentCriteria } from "../src/agent/training.js";
import { config } from "../src/config.js";
import { documents } from "../src/seedCatalog.js";

const mimeByExtension = { ".pdf": "application/pdf", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png" };

const folder = process.argv[2];
if (!folder) {
  console.error("Uso: node scripts/calibrate_agent.mjs <carpeta con casos.json y los documentos>");
  process.exit(1);
}
const plan = JSON.parse(await readFile(path.join(folder, "casos.json"), "utf8"));
const soloIndex = process.argv.indexOf("--solo");
if (soloIndex > -1) {
  const only = new Set(String(process.argv[soloIndex + 1] || "").split(",").filter(Boolean));
  plan.casos = plan.casos.filter((item) => only.has(item.archivo));
  if (!plan.casos.length) throw new Error("--solo no coincide con ningún archivo de casos.json.");
}
const criteria = agentCriteria(plan.criterios || {});
const realAi = config.providers.ocr === "anthropic" && Boolean(config.anthropicApiKey);
if (!realAi) console.warn("⚠️  Sin OCR_PROVIDER=anthropic y ANTHROPIC_API_KEY: corre con la lectura SIMULADA (decide por el nombre del archivo).");

function decisionOf(analysis) {
  return analysis.status === "blocked" ? `bloqueado:${analysis.blockReason?.code}` : "recibido";
}

const rows = [];
for (const item of plan.casos) {
  const document = documents.find((entry) => entry.id === item.documento);
  if (!document) throw new Error(`Documento desconocido en casos.json: ${item.documento}`);
  const fileBuffer = await readFile(path.join(folder, item.archivo));
  const mimeType = mimeByExtension[path.extname(item.archivo).toLowerCase()] || "application/octet-stream";
  const started = Date.now();
  const analysis = await reviewDocument({
    document,
    person: plan.persona,
    // Primera carga, como la hace el postulante: es el caso más estricto.
    replacement: false,
    mimeType,
    fileSize: fileBuffer.length,
    signals: { filename: item.archivo, mimeType, fileContent: fileBuffer.toString("base64") },
    criteria,
  });
  const decision = decisionOf(analysis);
  rows.push({
    archivo: item.archivo,
    documento: item.documento,
    espera: item.espera,
    decision,
    ok: decision === item.espera,
    lectura: analysis.mode,
    tipoLeido: analysis.detectedDocumentType,
    nombre: analysis.extracted?.name || "",
    rut: analysis.extracted?.rut || "",
    confianza: analysis.extracted?.confidence ?? "",
    emision: analysis.extracted?.issueDate || "",
    avisos: analysis.alerts.map((alert) => alert.code).join(", "),
    ms: Date.now() - started,
  });
  console.log(`${decision === item.espera ? "✓" : "✗"} ${item.archivo} → ${decision} (esperado ${item.espera}) · ${analysis.mode} · ${Date.now() - started} ms`);
}

const total = rows.length;
const hits = rows.filter((row) => row.ok).length;
const falseBlocks = rows.filter((row) => row.espera === "recibido" && row.decision.startsWith("bloqueado")).length;
const falsePasses = rows.filter((row) => row.espera.startsWith("bloqueado") && row.decision === "recibido").length;
const wrongReason = rows.filter((row) => row.espera.startsWith("bloqueado") && row.decision.startsWith("bloqueado") && !row.ok).length;
const unread = rows.filter((row) => row.lectura !== "live").length;
const times = rows.map((row) => row.ms).sort((a, b) => a - b);
const median = times.length ? times[Math.floor((times.length - 1) / 2)] : 0;

const summary = { total, aciertos: hits, falsosBloqueos: falseBlocks, falsosPases: falsePasses, motivoDistinto: wrongReason, sinLecturaReal: unread, msMediana: median, msMaximo: times.at(-1) || 0, iaReal: realAi, modelo: config.anthropicModel, umbrales: config.agent, criterios: criteria };
const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const cell = (value) => String(value).replace(/\|/g, "/");
const report = [
  `# Calibración del agente · ${new Date().toLocaleString("es-CL", { timeZone: "America/Santiago" })}`,
  "",
  `Lectura: **${realAi ? `IA real (${config.anthropicModel})` : "SIMULADA"}** · umbrales de confianza: bloquea < ${config.agent.blockConfidence}, revisar < ${config.agent.reviewConfidence}`,
  "",
  `**${hits}/${total} aciertos** · falsos bloqueos: ${falseBlocks} · falsos pases: ${falsePasses} · bloqueado por otro motivo: ${wrongReason} · sin lectura real: ${unread} · tiempo mediano ${median} ms (máx. ${summary.msMaximo} ms)`,
  "",
  `Criterios: ${Object.entries(criteria).map(([key, value]) => `${key}=${value}`).join(", ")}`,
  "",
  "| ok | archivo | documento | esperado | decisión | tipo leído | nombre | RUT | confianza | emisión | avisos | ms |",
  "|---|---|---|---|---|---|---|---|---|---|---|---|",
  ...rows.map((row) => `| ${row.ok ? "✓" : "✗"} | ${cell(row.archivo)} | ${row.documento} | ${row.espera} | ${row.decision} | ${cell(row.tipoLeido)} | ${cell(row.nombre)} | ${cell(row.rut)} | ${row.confianza} | ${row.emision} | ${row.avisos} | ${row.ms} |`),
  "",
].join("\n");
const reportPath = path.join(folder, `calibracion-${stamp}.md`);
await writeFile(reportPath, report);
console.log(`\n${hits}/${total} aciertos · falsos bloqueos ${falseBlocks} · falsos pases ${falsePasses} · sin lectura real ${unread}`);
console.log(`Informe: ${reportPath}`);
console.log(JSON.stringify(summary));
process.exit(hits === total ? 0 : 2);
