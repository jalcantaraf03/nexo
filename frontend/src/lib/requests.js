// A person can have more than one request over time (a re-send, a new role). Every list of the panel shows one row per
// person, so they must all agree on which request that row stands for: the newest one.
const stamp = (request) => String(request?.createdAt || request?.sentAt || request?.expiresAt || "");

export const latestRequestFor = (requests, personId) =>
  (requests || [])
    .filter((request) => request.personId === personId)
    .reduce((latest, request) => (latest === null || stamp(request) >= stamp(latest) ? request : latest), null) || undefined;

export const latestRequestByPerson = (requests) => {
  const byPerson = new Map();
  for (const request of requests || []) {
    const current = byPerson.get(request.personId);
    if (!current || stamp(request) >= stamp(current)) byPerson.set(request.personId, request);
  }
  return byPerson;
};

// Consent to process personal data (Ley 19.628, art. 4). The public link returns privacyConsentAt; the panel gets the full
// record, where the proof is the append-only audit event. Both shapes must answer the same.
export const privacyConsentAt = (request) =>
  request?.privacyConsentAt || (request?.audit || []).find((event) => event.action === "privacy_consent_accepted")?.at || null;
