// Deja la lista de personas en el estado de partida de la exposición: quita las personas agregadas desde el panel
// (legacy_id «p-…»), a la persona de legacy_id «jose» y a las 4 personas de ejemplo del seed (camila, juan, valentina, diego),
// y deja UNA sola «Persona de Prueba» (legacy_id «prueba», correo de prueba) como respaldo si el formulario falla.
// No toca el catálogo, los perfiles ni los reclutadores. Corre ANTES scripts/reset_demo_requests.mjs --confirm:
// si alguna de estas personas todavía tiene solicitudes, se detiene sin borrar nada.
//
//   DATABASE_URL=... node scripts/reset_demo_people.mjs            -> solo muestra a quién borraría
//   DATABASE_URL=... node scripts/reset_demo_people.mjs --confirm  -> borra
import pg from "pg";

const confirmed = process.argv.includes("--confirm");
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();

const where = "(legacy_id like 'p-%' or legacy_id in ('jose','camila','juan','valentina','diego'))";
const TEST = ["prueba", "Persona de Prueba", "persona.prueba@ejemplo.cl", "11.111.111-1", "PP", "Auxiliar de aseo", "Sin solicitud", "+56912345678", "Av. Providencia 1234", "Providencia"];
try {
  const { rows: people } = await client.query(`select id, legacy_id, name, email from candidates where ${where} order by created_at`);
  console.log("personas a quitar:", people.length ? people.map((p) => `${p.name} <${p.email}>`).join(" · ") : "ninguna");
  const { rows: [pending] } = await client.query(`select count(*)::int as n from document_requests where candidate_id in (select id from candidates where ${where})`);
  if (pending.n > 0) throw new Error(`Hay ${pending.n} solicitud(es) de esas personas. Corre primero reset_demo_requests.mjs --confirm.`);
  if (!confirmed) {
    console.log("Sin --confirm no se borra nada.");
  } else {
    const { rowCount } = await client.query(`delete from candidates where ${where}`);
    const { rows: [org] } = await client.query("select id from organizations order by created_at limit 1");
    const exists = await client.query("select 1 from candidates where organization_id = $1 and legacy_id = 'prueba'", [org.id]);
    if (!exists.rowCount) {
      await client.query(
        `insert into candidates (organization_id, legacy_id, name, email, rut, initials, role, status_label, phone_e164, address, commune, has_disability, accommodation_notes)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,false,'')`,
        [org.id, ...TEST]
      );
    }
    const { rows: [left] } = await client.query("select count(*)::int as n from candidates");
    console.log(`borradas: ${rowCount} · quedan ${left.n} personas`);
  }
} finally {
  await client.end();
}
