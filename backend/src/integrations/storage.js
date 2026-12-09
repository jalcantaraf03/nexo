import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "../config.js";

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
const defaultUploadsDirectory = path.join(currentDirectory, "../../data/uploads");
const uploadsDirectory = process.env.UPLOADS_DIR ? path.resolve(process.env.UPLOADS_DIR) : defaultUploadsDirectory;

export async function createUploadTarget({ requestId, documentId, filename, fileBuffer }) {
  const safeFilename = path.basename(String(filename || `${documentId}.pdf`)).replace(/[^a-zA-Z0-9._-]/g, "_") || `${documentId}.pdf`;
  const key = `requests/${requestId}/documents/${documentId}/${safeFilename}`;
  const hasBytes = Boolean(fileBuffer && fileBuffer.length);
  const isLocalPilot = config.providers.storage === "local-pilot";

  if (hasBytes && isLocalPilot) {
    const target = path.join(uploadsDirectory, key);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, fileBuffer);
  }

  return {
    provider: config.providers.storage,
    key,
    status: isLocalPilot ? (hasBytes ? "stored" : "registered") : "adapter_pending",
    bytesStored: hasBytes ? fileBuffer.length : 0,
  };
}

// Devuelve los bytes guardados para una key, o null si no hay archivo (carga sin bytes,
// o archivo perdido). Rechaza keys que apunten fuera de la carpeta de cargas.
export async function readStoredFile(key) {
  if (!key) return null;
  const target = path.resolve(uploadsDirectory, key);
  if (!target.startsWith(path.resolve(uploadsDirectory) + path.sep)) return null;
  try {
    return await fs.readFile(target);
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}
