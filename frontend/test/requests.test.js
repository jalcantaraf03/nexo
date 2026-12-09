import test from "node:test";
import assert from "node:assert/strict";
import { latestRequestFor, latestRequestByPerson } from "../src/lib/requests.js";

const old = { id: "req-old", personId: "p1", createdAt: "2026-11-17T00:09:00Z" };
const fresh = { id: "req-new", personId: "p1", createdAt: "2026-12-02T22:30:00Z" };
const other = { id: "req-x", personId: "p2", createdAt: "2026-11-20T00:00:00Z" };

test("a person with two requests opens the newest one, whatever the order of the list", () => {
  assert.equal(latestRequestFor([old, fresh, other], "p1").id, "req-new");
  assert.equal(latestRequestFor([fresh, old, other], "p1").id, "req-new");
  assert.equal(latestRequestFor([other], "p1"), undefined);
});

test("the per-person map agrees with the single lookup", () => {
  const map = latestRequestByPerson([fresh, other, old]);
  assert.equal(map.get("p1").id, "req-new");
  assert.equal(map.get("p2").id, "req-x");
});

import { privacyConsentAt } from "../src/lib/requests.js";

test("privacy consent is read from the public field or, in the panel, from the audit event", () => {
  assert.equal(privacyConsentAt({ privacyConsentAt: "2026-12-06T15:00:00Z" }), "2026-12-06T15:00:00Z");
  assert.equal(privacyConsentAt({ audit: [{ action: "request_created", at: "a" }, { action: "privacy_consent_accepted", at: "2026-12-06T15:01:00Z" }] }), "2026-12-06T15:01:00Z");
  assert.equal(privacyConsentAt({ audit: [{ action: "request_created", at: "a" }] }), null);
  assert.equal(privacyConsentAt(null), null);
});
