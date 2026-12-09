const API_URL = import.meta.env.VITE_API_URL || "http://localhost:4000/api";
// El modo local de demo (solicitudes simuladas sin API) solo tiene sentido contra un backend en localhost;
// en producción simularía datos que nunca llegaron al servidor.
export const IS_LOCAL_API = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/.test(API_URL);
const SESSION_KEY = "nexo.session";
// Evita la página de advertencia del plan gratis de ngrok cuando el backend
// se expone por un túnel; un servidor real simplemente ignora este header.
const BASE_HEADERS = { "ngrok-skip-browser-warning": "true" };

export function getSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setSession(session) {
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // localStorage puede fallar en navegación privada; la sesión sigue viva en memoria.
  }
}

export function clearSession() {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    // idem
  }
}

export async function apiRequest(path, options = {}) {
  const session = getSession();
  const headers = { "Content-Type": "application/json", ...BASE_HEADERS, ...(options.headers || {}) };
  if (session?.token) headers.Authorization = `Bearer ${session.token}`;
  const response = await fetch(`${API_URL}${path}`, { ...options, headers });
  const payload = await response.json().catch(() => ({}));
  if (response.status === 401) {
    clearSession();
    window.dispatchEvent(new CustomEvent("nexo:unauthorized"));
  }
  if (!response.ok) {
    const error = new Error(payload.message || "No pudimos completar la solicitud.");
    error.status = response.status;
    error.payload = payload;
    throw error;
  }
  return payload;
}

// Abre el archivo subido en una pestaña nueva. La ruta exige el token, así que no
// alcanza con un <a href>: se descarga como blob y se abre su URL local. La pestaña
// se abre antes del await para que el navegador no la trate como popup bloqueable.
export async function openDocumentFile(requestId, documentId) {
  const tab = window.open("", "_blank");
  const session = getSession();
  const response = await fetch(`${API_URL}/requests/${requestId}/documents/${documentId}/file`, {
    headers: { ...BASE_HEADERS, ...(session?.token ? { Authorization: `Bearer ${session.token}` } : {}) },
  });
  if (!response.ok) {
    tab?.close();
    const payload = await response.json().catch(() => ({}));
    if (response.status === 401) {
      clearSession();
      window.dispatchEvent(new CustomEvent("nexo:unauthorized"));
    }
    throw new Error(payload.message || "No pudimos abrir el archivo.");
  }
  const url = URL.createObjectURL(await response.blob());
  if (tab) tab.location.href = url;
  else window.location.assign(url);
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export async function login(email, password) {
  const response = await fetch(`${API_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...BASE_HEADERS },
    body: JSON.stringify({ email, password }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.message || "No pudimos iniciar sesión.");
  setSession({ token: payload.token, recruiter: payload.recruiter, expiresAt: payload.expiresAt });
  return payload;
}

export async function loginWithGoogle(credential) {
  const response = await fetch(`${API_URL}/auth/google`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...BASE_HEADERS },
    body: JSON.stringify({ credential }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.message || "No pudimos iniciar sesión con Google.");
  setSession({ token: payload.token, recruiter: payload.recruiter, expiresAt: payload.expiresAt });
  return payload;
}

export async function logout() {
  const session = getSession();
  clearSession();
  if (!session?.token) return;
  try {
    await fetch(`${API_URL}/auth/logout`, { method: "POST", headers: { Authorization: `Bearer ${session.token}`, ...BASE_HEADERS } });
  } catch {
    // si falla la llamada, la sesión local ya se borró; el token expira solo por TTL
  }
}

export { API_URL };
