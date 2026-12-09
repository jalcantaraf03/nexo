import fs from "node:fs";
import pg from "pg";

const sql = fs.readFileSync(process.argv[2], "utf8");
// Supabase exige SSL; el Postgres efímero de CI (service container, sin TLS) lo rechaza.
const ssl = process.env.PGSSLMODE === "disable" ? false : { rejectUnauthorized: false };
const client = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl });
await client.connect();
try {
  await client.query(sql);
  console.log("OK: schema aplicado");
} catch (err) {
  console.error("ERROR:", err.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
