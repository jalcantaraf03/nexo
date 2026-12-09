import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import http from "node:http";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// La herramienta de calibración contra un Anthropic local (ANTHROPIC_BASE_URL): cada documento de prueba
// trae en su contenido lo que "ve" el modelo, y el servidor falso responde con la forma real de la API.

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(currentDirectory, "../scripts/calibrate_agent.mjs");
const port = 4992;
let server;
let folder;
const received = [];

function readMarkers(base64) {
  const text = Buffer.from(base64, "base64").toString("utf8");
  return Object.fromEntries(text.split(";").map((pair) => pair.split("=")).filter((pair) => pair.length === 2));
}

before(async () => {
  server = http.createServer((request, response) => {
    let raw = "";
    request.on("data", (chunk) => { raw += chunk; });
    request.on("end", () => {
      const body = JSON.parse(raw);
      received.push(body);
      const block = body.messages[0].content.find((item) => item.type === "document" || item.type === "image");
      const seen = readMarkers(block.source.data);
      const expected = body.messages[0].content.find((item) => item.type === "text").text.match(/requisito esperado es "([^"]+)"/)[1];
      const reading = {
        detectedDocumentType: seen.TIPO,
        matchesExpectedType: seen.COINCIDE === "si",
        name: seen.NOMBRE || "",
        rut: seen.RUT || "",
        issueDate: seen.FECHA || "",
        confidence: Number(seen.CONF || 95),
        frontBackComplete: seen.REVERSO !== "no",
        legible: true,
        healthProvider: "",
        healthPlanPercentage: "",
      };
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ id: "msg_test", type: "message", role: "assistant", model: body.model, content: [{ type: "text", text: JSON.stringify(reading) }], stop_reason: "end_turn", stop_details: null, usage: { input_tokens: 10, output_tokens: 10 }, expected }));
    });
  });
  await new Promise((resolve) => server.listen(port, resolve));

  folder = await mkdtemp(path.join(tmpdir(), "nexo-calibracion-"));
  const files = {
    "cedula.pdf": "TIPO=cedula_identidad;COINCIDE=si;NOMBRE=JOSE ANTONIO ALCANTARA FUENTES;RUT=18.765.432-1;CONF=94",
    "cv-de-otro.pdf": "TIPO=curriculum;COINCIDE=si;NOMBRE=Juan Pérez;CONF=95",
    "foto.jpg": "TIPO=fotografia;COINCIDE=si;CONF=72",
    "finiquito-que-parece-otro.pdf": "TIPO=otro;COINCIDE=no;CONF=90",
  };
  for (const [name, content] of Object.entries(files)) await writeFile(path.join(folder, name), content);
  await writeFile(path.join(folder, "casos.json"), JSON.stringify({
    persona: { name: "José Alcántara", rut: "18.765.432-1" },
    casos: [
      { archivo: "cedula.pdf", documento: "identity", espera: "recibido" },
      { archivo: "cv-de-otro.pdf", documento: "cv", espera: "bloqueado:identity_mismatch" },
      { archivo: "foto.jpg", documento: "photoCarnet", espera: "recibido" },
      // A propósito: el modelo lo lee como otro documento, así que el informe debe contarlo como falso bloqueo.
      { archivo: "finiquito-que-parece-otro.pdf", documento: "finiquito", espera: "recibido" },
    ],
  }));
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await rm(folder, { recursive: true, force: true });
});

test("la calibración corre cada documento por la IA y las reglas, y cuenta aciertos y falsos bloqueos", async () => {
  const result = await new Promise((resolve) => {
    execFile(process.execPath, [script, folder], { env: { ...process.env, OCR_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "sk-ant-prueba-local", ANTHROPIC_BASE_URL: `http://localhost:${port}` } }, (error, stdout, stderr) => resolve({ code: error?.code ?? 0, stdout, stderr }));
  });
  assert.equal(result.code, 2, "con un caso fallido el script termina con código 2");
  const summary = JSON.parse(result.stdout.trim().split("\n").at(-1));
  assert.equal(summary.total, 4);
  assert.equal(summary.aciertos, 3);
  assert.equal(summary.falsosBloqueos, 1);
  assert.equal(summary.falsosPases, 0);
  assert.equal(summary.sinLecturaReal, 0, "las cuatro lecturas fueron de la IA (servidor local), no simuladas");
  assert.equal(summary.iaReal, true);

  assert.equal(received.length, 4);
  assert.equal(received[0].model, "claude-sonnet-5-5");
  assert.equal(received[0].output_config.format.type, "json_schema");
  assert.equal(received.find((body) => body.messages[0].content.some((item) => item.type === "image")).messages[0].content[0].source.media_type, "image/jpeg");

  const report = (await readdir(folder)).find((name) => name.startsWith("calibracion-"));
  assert.ok(report, "deja el informe en la carpeta");
  const text = await readFile(path.join(folder, report), "utf8");
  assert.match(text, /\*\*3\/4 aciertos\*\* · falsos bloqueos: 1/);
  assert.match(text, /\| ✗ \| finiquito-que-parece-otro\.pdf \| finiquito \| recibido \| bloqueado:wrong_document_type \|/);
  assert.match(text, /confidence_review/, "la foto con 72% pasa con aviso de revisión");
});
