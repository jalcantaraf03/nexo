// Deja la base de demostración con la bandeja vacía antes de presentar: borra las solicitudes (y en
// cascada sus documentos y su auditoría) y las sesiones abiertas. No toca personas, catálogo, perfiles,
// reclutadores ni el entrenamiento del agente. Los archivos ya subidos quedan huérfanos en el disco.
// Con las variables de Google Sheets (SHEETS_PROVIDER, SHEETS_SPREADSHEET_ID, GOOGLE_SERVICE_ACCOUNT_JSON)
// también vacía las filas del espejo, dejando los encabezados.
//
//   DATABASE_URL=... node scripts/reset_demo_requests.mjs            -> solo muestra qué borraría
//   DATABASE_URL=... node scripts/reset_demo_requests.mjs --confirm  -> borra
//
// La confirmación va por argumento (no por pregunta) para que funcione también sin terminal interactiva.
import pg from "pg";
import { clearSheetRows, sheetsEnabled } from "../src/integrations/sheets.js";

const confirmed = process.argv.includes("--confirm");
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();

async function counts() {
  const { rows: [row] } = await client.query(`select
    (select count(*) from document_requests)::int as solicitudes,
    (select count(*) from request_documents)::int as documentos,
    (select count(*) from audit_events)::int as auditoria,
    (select count(*) from recruiter_sessions)::int as sesiones,
    (select count(*) from candidates)::int as personas`);
  return row;
}

try {
  console.log("antes:  ", await counts());
  if (!confirmed) {
    console.log(`Sin --confirm no se borra nada.${sheetsEnabled() ? " (También vaciaría las filas de la planilla.)" : ""}`);
  } else {
    await client.query("begin");
    await client.query("delete from document_requests");
    await client.query("delete from audit_events");
    await client.query("delete from recruiter_sessions");
    await client.query("commit");
    console.log("después:", await counts());
    console.log(sheetsEnabled() ? `planilla: ${(await clearSheetRows()) ? "filas borradas, encabezados intactos" : "sin cambios"}` : "planilla: sin configuración de Sheets, no se tocó");
  }
} catch (error) {
  await client.query("rollback").catch(() => {});
  throw error;
} finally {
  await client.end();
}
