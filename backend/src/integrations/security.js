import { config } from "../config.js";

export function scanUpload({ filename, mimeType, fileSize }) {
  return {
    provider: config.providers.antivirus,
    status: config.providers.antivirus === "log" ? "queued_for_scan" : "adapter_pending",
    scannedAt: new Date().toISOString(),
    checks: ["filename", "mime", "size"],
    threat: null,
    metadata: { filename, mimeType, fileSize: Number(fileSize || 0) },
  };
}
