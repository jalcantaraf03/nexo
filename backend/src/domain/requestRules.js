const requestStatuses = new Set(["pending", "collecting", "blocked", "human_review", "ready_for_entry", "closed", "revoked"]);
const reviewDecisions = new Set(["approved", "needs_correction"]);

export function isValidRequestStatus(status) {
  return requestStatuses.has(status);
}

export function isValidReviewDecision(decision) {
  return reviewDecisions.has(decision);
}

export function canRequestCorrection(document) {
  return document?.status === "received" || document?.status?.startsWith("blocked_");
}

export function canReviewDocument(document) {
  return document?.status === "received";
}

export function isCandidateBlocked(requestRecord) {
  return requestRecord?.candidateAccessStatus === "blocked_document_mismatch" || requestRecord?.status === "blocked";
}

export function canCandidateUpload(requestRecord, documentId) {
  return !isCandidateBlocked(requestRecord) || requestRecord.blockingDocumentId === documentId;
}

export function requestReadiness(requestRecord) {
  const pending = requestRecord.documents.filter((document) => document.status !== "received");
  const alerts = requestRecord.documents.filter((document) => ["needs_correction", "correction_requested"].includes(document.reviewStatus));
  const blocked = requestRecord.documents.filter((document) => document.status?.startsWith("blocked_"));
  const humanReview = requestRecord.documents.filter((document) => document.status === "received" && document.reviewStatus !== "validated");
  return { ready: pending.length === 0 && alerts.length === 0 && blocked.length === 0 && humanReview.length === 0, pending, alerts, blocked, humanReview };
}
