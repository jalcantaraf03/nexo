// Capa de persistencia real (P2 del roadmap): readStore()/writeStore() hablan
// con Supabase Postgres en vez de data/store.json, pero devuelven EXACTAMENTE
// el mismo shape en memoria que el resto de server.js ya esperaba — así los
// ~40 route handlers no se tocan, solo el I/O.
import pg from "pg";
import { config } from "../config.js";

// Supabase exige SSL; el Postgres efímero de CI (service container, sin TLS) lo rechaza.
const ssl = process.env.PGSSLMODE === "disable" ? false : { rejectUnauthorized: false };
const pool = new pg.Pool({ connectionString: config.databaseUrl, ssl, connectionTimeoutMillis: 10000 });
// Neon cierra las conexiones idle; sin listener, el "error" emitido por el pool
// tumba el proceso Node. Solo se loguea: el pool descarta ese cliente y abre otro.
pool.on("error", (error) => {
  console.error("Error en una conexión idle del pool de Postgres:", error.message);
});

let organizationIdPromise = null;
async function getOrganizationId(client) {
  if (!organizationIdPromise) {
    organizationIdPromise = client
      .query(`insert into organizations (name, slug) values ($1,$2) on conflict (slug) do update set name = excluded.name returning id`, ["Empresa Demo SpA", "nexo"])
      .then((res) => res.rows[0].id)
      // Si la consulta falla (blip de red, pooler que todavía no acepta conexiones), la
      // promesa cacheada queda rechazada para siempre y CADA request futuro hereda ese
      // mismo rechazo sin volver a intentar — el proceso queda 500 hasta reiniciarlo a
      // mano. Resetear acá permite que la siguiente llamada reintente de cero.
      .catch((error) => {
        organizationIdPromise = null;
        throw error;
      });
  }
  return organizationIdPromise;
}

const RELATIVE_UNITS = [
  ["año", 365 * 24 * 60 * 60],
  ["mes", 30 * 24 * 60 * 60],
  ["semana", 7 * 24 * 60 * 60],
  ["día", 24 * 60 * 60],
  ["hora", 60 * 60],
  ["min", 60],
];
function relativeTime(date) {
  if (!date) return "Sin actividad";
  const diffSeconds = Math.floor((Date.now() - new Date(date).getTime()) / 1000);
  if (diffSeconds < 60) return "Recién";
  for (const [label, secondsInUnit] of RELATIVE_UNITS) {
    const amount = Math.floor(diffSeconds / secondsInUnit);
    if (amount >= 1) return `Hace ${amount} ${label}${amount > 1 && label !== "min" ? "s" : ""}`;
  }
  return "Recién";
}

function formatLongDate(date) {
  if (!date) return "";
  return new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "long", year: "numeric" }).format(new Date(date));
}

export async function readStore() {
  const orgId = await getOrganizationId(pool);

  // pool.query() (no un solo client reusado) para que estas consultas corran
  // en paralelo de verdad, cada una con su propia conexión — con un client
  // compartido, pg las encola y termina corriendo todo en serie igual.
  const [candidatesRes, profilesRes, requirementsRes, recruitersRes, sessionsRes, requestsRes, requestDocsRes, auditRes, trainingRes, trainingStateRes] = await Promise.all([
      pool.query(`select * from candidates where organization_id = $1 order by created_at`, [orgId]),
      pool.query(`select * from document_profiles where organization_id = $1 order by created_at`, [orgId]),
      pool.query(
        `select r.profile_id, d.code as document_code, r.sort_order
         from profile_document_requirements r join document_definitions d on d.id = r.document_definition_id
         join document_profiles p on p.id = r.profile_id where p.organization_id = $1 order by r.profile_id, r.sort_order`,
        [orgId]
      ),
      pool.query(`select * from recruiter_members where organization_id = $1 order by created_at`, [orgId]),
      pool.query(
        `select s.token_hash as token, s.recruiter_id, s.expires_at, s.created_at, r.legacy_id as recruiter_legacy_id
         from recruiter_sessions s join recruiter_members r on r.id = s.recruiter_id where r.organization_id = $1`,
        [orgId]
      ),
      pool.query(
        `select dr.*, c.legacy_id as candidate_legacy_id, c.name as candidate_name, c.email as candidate_email, c.rut as candidate_rut,
                c.initials as candidate_initials, c.role as candidate_role, c.status_label as candidate_status_label,
                c.last_activity_at as candidate_last_activity_at, c.has_disability as candidate_has_disability,
                c.accommodation_notes as candidate_accommodation_notes,
                p.code as profile_code, p.name as profile_name, p.form_name as profile_form_name
         from document_requests dr
         join candidates c on c.id = dr.candidate_id
         left join document_profiles p on p.id = dr.profile_id
         where dr.organization_id = $1 order by dr.created_at`,
        [orgId]
      ),
      pool.query(
        `select rd.*, dd.name as doc_name, dd.short_name as doc_short_name, dd.rule as doc_rule, dd.accepted_mime_types as doc_type
         from request_documents rd
         join document_requests dr on dr.id = rd.request_id
         left join document_definitions dd on dd.id = rd.document_definition_id
         where dr.organization_id = $1 order by rd.request_id, rd.sort_order`,
        [orgId]
      ),
      pool.query(`select * from audit_events where organization_id = $1 order by request_id, created_at`, [orgId]),
      pool.query(`select case_json from training_cases where organization_id = $1 order by created_at`, [orgId]),
      pool.query(`select answers_json, actor, updated_at from agent_training_state where organization_id = $1`, [orgId]),
  ]);
  {

    const people = candidatesRes.rows.map((c) => ({
      id: c.legacy_id || c.id,
      name: c.name,
      email: c.email,
      phone: c.phone_e164 || "",
      address: c.address || "",
      commune: c.commune || "",
      createdAt: c.created_at,
      rut: c.rut,
      initials: c.initials,
      role: c.role,
      status: c.status_label,
      time: relativeTime(c.last_activity_at || c.created_at),
      hasDisability: c.has_disability,
      accommodationNotes: c.accommodation_notes || "",
    }));
    const personByCandidateId = new Map(candidatesRes.rows.map((c) => [c.id, people.find((p) => p.id === (c.legacy_id || c.id))]));

    const requirementsByProfileId = new Map();
    for (const row of requirementsRes.rows) {
      if (!requirementsByProfileId.has(row.profile_id)) requirementsByProfileId.set(row.profile_id, []);
      requirementsByProfileId.get(row.profile_id).push(row.document_code);
    }
    const profiles = profilesRes.rows.map((p) => ({
      id: p.code,
      name: p.name,
      description: p.description,
      formName: p.form_name,
      roles: p.roles || [],
      documentIds: requirementsByProfileId.get(p.id) || [],
      version: p.version,
      status: p.status,
      owner: p.owner,
      updatedAt: formatLongDate(p.updated_at),
    }));
    const profileById = new Map(profilesRes.rows.map((p) => [p.id, p.code]));

    const recruiters = recruitersRes.rows.map((r) => {
      const out = { id: r.legacy_id || r.id, name: r.name, email: r.email, passwordHash: r.password_hash };
      if (r.provider) out.provider = r.provider;
      return out;
    });
    const recruiterInternalIdByLegacy = new Map(recruitersRes.rows.map((r) => [r.legacy_id || r.id, r.id]));
    const recruiterLegacyByInternal = new Map(recruitersRes.rows.map((r) => [r.id, r.legacy_id || r.id]));

    const sessions = sessionsRes.rows.map((s) => ({
      token: s.token,
      recruiterId: recruiterLegacyByInternal.get(s.recruiter_id) || s.recruiter_id,
      createdAt: s.created_at,
      expiresAt: s.expires_at,
    }));
    const sessionsSnapshot = JSON.stringify(sessions);
    const recruitersSnapshot = JSON.stringify(recruitersRes.rows.map((r) => [r.legacy_id || r.id, r.name, r.email, r.password_hash, r.provider]));

    const docsByRequestId = new Map();
    for (const row of requestDocsRes.rows) {
      if (!docsByRequestId.has(row.request_id)) docsByRequestId.set(row.request_id, []);
      const alerts = row.alerts_json || [];
      docsByRequestId.get(row.request_id).push({
        id: row.document_code,
        name: row.doc_name,
        shortName: row.doc_short_name,
        rule: row.doc_rule,
        type: row.doc_type,
        status: row.document_status,
        reviewStatus: row.review_status,
        correctionMessage: row.correction_message,
        uploadedAt: row.uploaded_at,
        filename: row.filename,
        mimeType: row.mime_type,
        fileSize: row.file_size ? Number(row.file_size) : null,
        extracted: row.extracted_json,
        alerts,
        alert: alerts[0]?.message || null,
        analysis: row.analysis_json,
        storage: row.storage_json,
        securityScan: row.security_scan_json,
        reviewNote: row.review_note,
        humanReviewedAt: row.human_reviewed_at,
        requestedAt: row.requested_at,
      });
    }
    const auditByRequestId = new Map();
    for (const row of auditRes.rows) {
      if (!row.request_id) continue;
      if (!auditByRequestId.has(row.request_id)) auditByRequestId.set(row.request_id, []);
      const meta = row.metadata_json || {};
      auditByRequestId.get(row.request_id).push({ ...meta, action: row.action, at: row.created_at, actor: row.actor_type });
    }

    const requests = requestsRes.rows.map((r) => ({
      id: r.legacy_id || r.id,
      token: r.token_hash,
      personId: r.candidate_legacy_id,
      person: personByCandidateId.get(r.candidate_id) || {
        id: r.candidate_legacy_id,
        name: r.candidate_name,
        email: r.candidate_email,
        rut: r.candidate_rut,
        initials: r.candidate_initials,
        role: r.candidate_role,
        status: r.candidate_status_label,
        time: relativeTime(r.candidate_last_activity_at),
        hasDisability: r.candidate_has_disability,
        accommodationNotes: r.candidate_accommodation_notes || "",
      },
      profileId: r.profile_code || null,
      profileName: r.profile_name || r.profile_version || null,
      formName: r.profile_form_name || null,
      role: r.role,
      status: r.request_status,
      candidateAccessStatus: r.candidate_access_status,
      blockingDocumentId: r.blocking_document_id,
      blockReasonCode: r.block_reason_code,
      blockMessage: r.block_message,
      createdAt: r.created_at,
      expiresAt: r.expires_at,
      revokedAt: r.revoked_at,
      dispatchedAt: r.dispatched_at,
      dispatchedChannel: r.dispatched_channel,
      lastReminderAt: r.last_reminder_at,
      lastReminderChannel: r.last_reminder_channel,
      reminderCount: r.reminder_count || 0,
      handoff: r.handoff_json || null,
      handedOffAt: r.handed_off_at,
      notificationDeliveries: r.notification_deliveries || [],
      documents: docsByRequestId.get(r.id) || [],
      audit: auditByRequestId.get(r.id) || [],
    }));

    const agentTrainingCases = trainingRes.rows.map((row) => row.case_json);
    const trainingStateRow = trainingStateRes.rows[0];
    const agentTraining = trainingStateRow
      ? { answers: trainingStateRow.answers_json || {}, updatedAt: trainingStateRow.updated_at, answered: Object.keys(trainingStateRow.answers_json || {}).length, actor: trainingStateRow.actor }
      : { answers: {}, updatedAt: null, answered: 0 };

    // Snapshots para que writeStore() solo reescriba lo que realmente cambió en esta
    // request-response (evita ~100 upserts secuenciales por escritura cuando en la
    // práctica un login o una carga de documento solo tocan 1 solicitud o ninguna).
    const candidateSnapshots = new Map(people.map((p) => [p.id, JSON.stringify(p)]));
    const requestSnapshots = new Map(requests.map((r) => [r.id, JSON.stringify(r)]));
    const profileSnapshots = new Map(profiles.map((p) => [p.id, JSON.stringify(p)]));

    return {
      people, profiles, recruiters, sessions, requests, agentTrainingCases, agentTraining,
      _recruiterInternalIdByLegacy: recruiterInternalIdByLegacy,
      _profileInternalIdByCode: new Map(profilesRes.rows.map((p) => [p.code, p.id])),
      _candidateSnapshots: candidateSnapshots,
      _requestSnapshots: requestSnapshots,
      _profileSnapshots: profileSnapshots,
      _sessionsSnapshot: sessionsSnapshot,
      _recruitersSnapshot: recruitersSnapshot,
      _agentTrainingSnapshot: JSON.stringify(agentTraining),
    };
  }
}

export async function writeStore(store) {
  const client = await pool.connect();
  try {
    await client.query("begin");
    const orgId = await getOrganizationId(client);

    // recruiters (incluye altas nuevas, ej. auto-provisión de Google) — solo si la lista cambió
    const recruiterInternalIdByLegacy = new Map(store._recruiterInternalIdByLegacy || []);
    const recruitersChanged = store._recruitersSnapshot !== JSON.stringify((store.recruiters || []).map((r) => [r.id, r.name, r.email, r.passwordHash || null, r.provider || null]));
    if (recruitersChanged) {
      for (const rec of store.recruiters || []) {
        const res = await client.query(
          `insert into recruiter_members (organization_id, legacy_id, name, email, password_hash, provider)
           values ($1,$2,$3,$4,$5,$6)
           on conflict (organization_id, legacy_id) do update set name = excluded.name, email = excluded.email, password_hash = excluded.password_hash, provider = excluded.provider
           returning id`,
          [orgId, rec.id, rec.name, rec.email, rec.passwordHash || null, rec.provider || null]
        );
        recruiterInternalIdByLegacy.set(rec.id, res.rows[0].id);
      }
    }

    // sessions: solo se reescriben si la lista cambió (login agrega una, logout saca una)
    if (store._sessionsSnapshot !== JSON.stringify(store.sessions || [])) {
      await client.query(`delete from recruiter_sessions using recruiter_members rm where recruiter_sessions.recruiter_id = rm.id and rm.organization_id = $1`, [orgId]);
      for (const session of store.sessions || []) {
        const recruiterInternalId = recruiterInternalIdByLegacy.get(session.recruiterId);
        if (!recruiterInternalId) continue;
        await client.query(`insert into recruiter_sessions (recruiter_id, token_hash, expires_at, created_at) values ($1,$2,$3,$4)`, [recruiterInternalId, session.token, session.expiresAt, session.createdAt || new Date().toISOString()]);
      }
    }

    // candidatos: solo si cambiaron respecto de lo que se leyó al inicio de esta request
    const candidateSnapshots = store._candidateSnapshots || new Map();
    for (const person of store.people || []) {
      if (candidateSnapshots.get(person.id) === JSON.stringify(person)) continue;
      if (!candidateSnapshots.has(person.id)) {
        // persona nueva (alta desde el panel): todavía no existe en candidates
        await client.query(
          `insert into candidates (organization_id, legacy_id, name, email, rut, initials, role, status_label, has_disability, accommodation_notes, phone_e164, address, commune)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
           on conflict (organization_id, legacy_id) do nothing`,
          [orgId, person.id, person.name, person.email, person.rut, person.initials, person.role, person.status, Boolean(person.hasDisability), person.accommodationNotes || "", person.phone || null, person.address || null, person.commune || null]
        );
        continue;
      }
      await client.query(
        `update candidates set name=$3, email=$4, rut=$5, initials=$6, role=$7, status_label=$8, has_disability=$9, accommodation_notes=$10, phone_e164=$11, address=$12, commune=$13
         where organization_id=$1 and legacy_id=$2`,
        [orgId, person.id, person.name, person.email, person.rut, person.initials, person.role, person.status, Boolean(person.hasDisability), person.accommodationNotes || "", person.phone || null, person.address || null, person.commune || null]
      );
    }

    const profileInternalIdByCode = new Map(store._profileInternalIdByCode || []);
    const requestSnapshots = store._requestSnapshots || new Map();

    // perfiles: nunca se escribían — PATCH /api/profiles/:id respondía 200 con el
    // perfil "guardado" pero writeStore() no tenía ningún camino para document_profiles
    // ni profile_document_requirements, así que el cambio se perdía apenas se releía.
    const profileSnapshots = store._profileSnapshots || new Map();
    for (const profile of store.profiles || []) {
      if (profileSnapshots.get(profile.id) === JSON.stringify(profile)) continue;
      let profileInternalId = profileInternalIdByCode.get(profile.id);
      if (!profileInternalId) {
        // Plantilla nueva (POST /api/profiles): se inserta; sus requisitos se escriben justo abajo.
        const inserted = await client.query(
          `insert into document_profiles (organization_id, code, name, description, form_name, roles, version, status, owner)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9)
           on conflict (organization_id, code) do update set name = excluded.name returning id`,
          [orgId, profile.id, profile.name, profile.description, profile.formName, JSON.stringify(profile.roles || []), profile.version || "v1.0", profile.status || "Activa", profile.owner]
        );
        profileInternalId = inserted.rows[0].id;
        profileInternalIdByCode.set(profile.id, profileInternalId);
      } else {
        await client.query(
          `update document_profiles set name=$2, description=$3, form_name=$4, owner=$5, roles=$6, version=$7, status=$8, updated_at=now() where id=$1`,
          [profileInternalId, profile.name, profile.description, profile.formName, profile.owner, JSON.stringify(profile.roles || []), profile.version, profile.status]
        );
      }
      await client.query(`delete from profile_document_requirements where profile_id=$1`, [profileInternalId]);
      let requirementOrder = 0;
      for (const docId of profile.documentIds || []) {
        await client.query(
          `insert into profile_document_requirements (profile_id, document_definition_id, sort_order)
           values ($1,(select id from document_definitions where organization_id=$2 and code=$3),$4)`,
          [profileInternalId, orgId, docId, requirementOrder++]
        );
      }
    }

    // solicitudes + documentos + auditoría — se saltea por completo cualquier
    // solicitud idéntica a como se leyó (mismo truco que candidatos, arriba).
    for (const request of store.requests || []) {
      if (requestSnapshots.get(request.id) === JSON.stringify(request)) continue;
      const profileInternalId = profileInternalIdByCode.get(request.profileId) || null;
      const reqRes = await client.query(
        `insert into document_requests
          (organization_id, legacy_id, candidate_id, profile_id, profile_version, role, request_status, candidate_access_status,
           blocking_document_id, block_reason_code, block_message, token_hash, expires_at, revoked_at, created_at,
           dispatched_at, dispatched_channel, last_reminder_at, last_reminder_channel, reminder_count,
           handoff_json, handed_off_at, notification_deliveries)
         values ($1,$2,(select id from candidates where organization_id=$1 and legacy_id=$3),$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23)
         on conflict (organization_id, legacy_id) do update set
           request_status=excluded.request_status, candidate_access_status=excluded.candidate_access_status,
           blocking_document_id=excluded.blocking_document_id, block_reason_code=excluded.block_reason_code,
           block_message=excluded.block_message, token_hash=excluded.token_hash, expires_at=excluded.expires_at, revoked_at=excluded.revoked_at,
           dispatched_at=excluded.dispatched_at, dispatched_channel=excluded.dispatched_channel,
           last_reminder_at=excluded.last_reminder_at, last_reminder_channel=excluded.last_reminder_channel,
           reminder_count=excluded.reminder_count, handoff_json=excluded.handoff_json, handed_off_at=excluded.handed_off_at,
           notification_deliveries=excluded.notification_deliveries, updated_at=now()
         returning id`,
        [
          orgId, request.id, request.personId, profileInternalId, request.profileName || null, request.role,
          request.status || "pending", request.candidateAccessStatus || "active", request.blockingDocumentId,
          request.blockReasonCode, request.blockMessage, request.token, request.expiresAt, request.revokedAt || null,
          request.createdAt || new Date().toISOString(),
          request.dispatchedAt || null, request.dispatchedChannel || null,
          request.lastReminderAt || null, request.lastReminderChannel || null, request.reminderCount || 0,
          request.handoff ? JSON.stringify(request.handoff) : null, request.handedOffAt || null,
          JSON.stringify(request.notificationDeliveries || []),
        ]
      );
      const requestInternalId = reqRes.rows[0].id;

      let order = 0;
      for (const doc of request.documents || []) {
        await client.query(
          `insert into request_documents
            (request_id, document_definition_id, document_code, document_status, review_status, correction_message, filename, uploaded_at,
             extracted_json, alerts_json, sort_order, mime_type, file_size, analysis_json, storage_json, security_scan_json,
             review_note, human_reviewed_at, requested_at)
           values ($1,(select id from document_definitions where organization_id=$2 and code=$3),$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
           on conflict (request_id, document_code) do update set
             document_status=excluded.document_status, review_status=excluded.review_status, correction_message=excluded.correction_message,
             filename=excluded.filename, uploaded_at=excluded.uploaded_at, extracted_json=excluded.extracted_json, alerts_json=excluded.alerts_json,
             mime_type=excluded.mime_type, file_size=excluded.file_size, analysis_json=excluded.analysis_json, storage_json=excluded.storage_json,
             security_scan_json=excluded.security_scan_json, review_note=excluded.review_note, human_reviewed_at=excluded.human_reviewed_at,
             requested_at=excluded.requested_at, updated_at=now()`,
          [
            requestInternalId, orgId, doc.id, doc.status || "pending", doc.reviewStatus || "not_uploaded", doc.correctionMessage || null, doc.filename || null, doc.uploadedAt || null,
            doc.extracted ? JSON.stringify(doc.extracted) : null, JSON.stringify(doc.alerts || []), order++,
            doc.mimeType || null, doc.fileSize || null, doc.analysis ? JSON.stringify(doc.analysis) : null, doc.storage ? JSON.stringify(doc.storage) : null,
            doc.securityScan ? JSON.stringify(doc.securityScan) : null, doc.reviewNote || null, doc.humanReviewedAt || null, doc.requestedAt || null,
          ]
        );
      }

      // auditoría: append-only — solo insertar eventos que todavía no existen (por acción+timestamp)
      const existing = await client.query(`select action, created_at from audit_events where request_id = $1`, [requestInternalId]);
      const existingKeys = new Set(existing.rows.map((r) => `${r.action}|${new Date(r.created_at).toISOString()}`));
      for (const event of request.audit || []) {
        const key = `${event.action}|${new Date(event.at).toISOString()}`;
        if (existingKeys.has(key)) continue;
        await client.query(
          `insert into audit_events (organization_id, request_id, actor_type, action, metadata_json, created_at) values ($1,$2,$3,$4,$5,$6)
           on conflict (request_id, (metadata_json->>'providerMessageId'), (metadata_json->>'status')) where action = 'whatsapp_status_update' do nothing`,
          [orgId, requestInternalId, event.actor || "recruitment", event.action, JSON.stringify(event), event.at || new Date().toISOString()]
        );
      }
    }

    // casos de entrenamiento (append-only por legacy_id)
    for (const trainingCase of store.agentTrainingCases || []) {
      await client.query(
        `insert into training_cases (organization_id, legacy_id, case_json, scenario, expected_decision, actual_decision, alignment_status, created_at)
         values ($1,$2,$3,$4,$5,$6,$7,$8)
         on conflict (organization_id, legacy_id) do update set case_json = excluded.case_json, actual_decision = excluded.actual_decision, alignment_status = excluded.alignment_status`,
        [orgId, trainingCase.id, JSON.stringify(trainingCase), trainingCase.scenario, trainingCase.expectedDecision, trainingCase.actualDecision, trainingCase.status, trainingCase.createdAt || new Date().toISOString()]
      );
    }

    // respuestas de calibración del agente: fila única por organización, sin tabla
    // antes de esto — writeStore() no tenía ningún camino para store.agentTraining.
    if (store.agentTraining && JSON.stringify(store.agentTraining) !== store._agentTrainingSnapshot) {
      await client.query(
        `insert into agent_training_state (organization_id, answers_json, actor, updated_at)
         values ($1,$2,$3,$4)
         on conflict (organization_id) do update set answers_json = excluded.answers_json, actor = excluded.actor, updated_at = excluded.updated_at`,
        [orgId, JSON.stringify(store.agentTraining.answers || {}), store.agentTraining.actor || null, store.agentTraining.updatedAt || new Date().toISOString()]
      );
    }

    await client.query("commit");
  } catch (err) {
    await client.query("rollback");
    throw err;
  } finally {
    client.release();
  }
}
