// Siembra el catálogo de demostración (src/seedCatalog.js) en una Postgres
// efímera de CI, para que test/api.test.js corra contra el mismo camino real
// (postgresStore.js) que usa producción, no un mock. Sin esto, /api/health y
// cualquier ruta se cuelgan esperando un DATABASE_URL que no apunta a nada.
import pg from "pg";
import { documents, profiles, people, recruiterSeed } from "../src/seedCatalog.js";

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();

try {
  await client.query("begin");

  const orgRes = await client.query(
    `insert into organizations (name, slug) values ($1, $2)
     on conflict (slug) do update set name = excluded.name
     returning id`,
    ["Empresa Demo SpA", "nexo"]
  );
  const orgId = orgRes.rows[0].id;

  const documentDefIdByCode = new Map();
  for (const doc of documents) {
    const res = await client.query(
      `insert into document_definitions (organization_id, code, name, short_name, rule, accepted_mime_types)
       values ($1,$2,$3,$4,$5,$6)
       on conflict (organization_id, code) do update set name = excluded.name
       returning id`,
      [orgId, doc.id, doc.name, doc.shortName, doc.rule, doc.type]
    );
    documentDefIdByCode.set(doc.id, res.rows[0].id);
  }

  for (const profile of profiles) {
    const res = await client.query(
      `insert into document_profiles (organization_id, code, name, form_name, description, roles, version, status, owner)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       on conflict (organization_id, code) do update set name = excluded.name
       returning id`,
      [orgId, profile.id, profile.name, profile.formName, profile.description, JSON.stringify(profile.roles || []), profile.version, profile.status, profile.owner]
    );
    const profileId = res.rows[0].id;
    let order = 0;
    for (const docId of profile.documentIds) {
      const defId = documentDefIdByCode.get(docId);
      await client.query(
        `insert into profile_document_requirements (profile_id, document_definition_id, sort_order)
         values ($1,$2,$3) on conflict (profile_id, document_definition_id) do update set sort_order = excluded.sort_order`,
        [profileId, defId, order++]
      );
    }
  }

  for (const person of people) {
    await client.query(
      `insert into candidates (organization_id, legacy_id, name, email, rut, initials, role, status_label, has_disability, accommodation_notes)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [orgId, person.id, person.name, person.email, person.rut, person.initials, person.role, person.status, person.hasDisability, person.accommodationNotes]
    );
  }

  // hash calculado acá (no en src/seedCatalog.js) porque depende de PILOT_RECRUITER_PASSWORD,
  // que el workflow de CI fija igual que el password que usa test/api.test.js para loguearse.
  const { hashPassword } = await import("../src/domain/auth.js");
  const password = process.env.PILOT_RECRUITER_PASSWORD || "clave-de-prueba-2026";
  for (const recruiter of recruiterSeed) {
    await client.query(
      `insert into recruiter_members (organization_id, legacy_id, name, email, password_hash, role)
       values ($1,$2,$3,$4,$5,$6)
       on conflict (email) do update set password_hash = excluded.password_hash`,
      [orgId, recruiter.id, recruiter.name, recruiter.email, hashPassword(password), "recruiter"]
    );
  }

  await client.query("commit");
  console.log("Seed CI OK");
} catch (err) {
  await client.query("rollback");
  console.error("ERROR sembrando CI, se hizo rollback:", err.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
