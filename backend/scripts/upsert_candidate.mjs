// Agrega (o actualiza) una persona postulante en la base, leyendo sus datos de un JSON que
// vive FUERA del repo (nombre, RUT y teléfono reales no se commitean nunca).
//
//   DATABASE_URL=... node scripts/upsert_candidate.mjs ~/.config/nexo/demo-persona.json
//
// Formato del JSON:
//   { "id": "jose", "name": "Nombre Apellido", "email": "...", "rut": "12.345.678-9",
//     "phone": "+56 9 1234 5678", "role": "Auxiliar de bodega" }
import { readFile } from "node:fs/promises";
import pg from "pg";

const file = process.argv[2];
if (!file) {
  console.error("Uso: node scripts/upsert_candidate.mjs <ruta-al-json>");
  process.exit(1);
}
const person = JSON.parse(await readFile(file, "utf8"));
for (const field of ["id", "name", "rut", "phone"]) {
  if (!person[field]) {
    console.error(`Falta el campo "${field}" en ${file}.`);
    process.exit(1);
  }
}
const initials = person.name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join("");

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  const { rows: [organization] } = await client.query("select id from organizations order by created_at limit 1");
  if (!organization) throw new Error("La base no tiene organización: corre primero scripts/seed_ci.mjs.");
  const values = [organization.id, person.id, person.name, person.email || null, person.rut, initials, person.role || null, person.status || "Pendiente de documentos", person.phone];
  const updated = await client.query(
    `update candidates set name=$3, email=$4, rut=$5, initials=$6, role=$7, status_label=$8, phone_e164=$9
     where organization_id=$1 and legacy_id=$2`,
    values
  );
  if (updated.rowCount === 0) {
    await client.query(
      `insert into candidates (organization_id, legacy_id, name, email, rut, initials, role, status_label, phone_e164, has_disability, accommodation_notes)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,false,'')`,
      values
    );
  }
  // Solo el id: el resto son datos personales y no se imprimen.
  console.log(`OK: persona "${person.id}" ${updated.rowCount ? "actualizada" : "creada"}.`);
} finally {
  await client.end();
}
