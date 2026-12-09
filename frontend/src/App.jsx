import { useEffect, useMemo, useRef, useState } from "react";
import { CheckCheck,
  Accessibility,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BadgeCheck,
  BriefcaseBusiness,
  Check,
  CheckCircle2,
  ChefHat,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Clock3,
  ChevronLeft,
  ChevronDown,
  Eye,
  FileCheck2,
  FileText,
  Filter,
  Headphones,
  HelpCircle,
  LayoutDashboard,
  LockKeyhole,
  LogOut,
  Menu,
  Pencil,
  Play,
  RefreshCcw,
  Save,
  ScanText,
  Search,
  Send,
  Settings2,
  ShieldCheck,
  UploadCloud,
  UserCheck,
  UsersRound,
  X,
  Copy,
  Plus,
  UserPlus,
  Database,
} from "lucide-react";
import { IS_LOCAL_API, apiRequest, getSession, login as loginRequest, loginWithGoogle, logout as logoutRequest, openDocumentFile } from "./lib/api";
import { latestRequestFor, latestRequestByPerson, privacyConsentAt } from "./lib/requests.js";
import { channelAvailable, deliveryNotice } from "./lib/delivery";
import { validatePersonForm } from "./lib/rut";
import { demoAgentReview, demoUploadedIds, documents, getDocumentsForProfile, getProfile, people as demoPeople, profiles as profileOptions } from "./data";

const initialRequest = {
  id: "req-demo",
  token: "demo-camila",
  personId: "camila",
  profileId: "operativo",
  role: "Auxiliar de bodega",
  status: "pending",
  expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
  documents: getDocumentsForProfile("operativo").map((document) => ({ ...document, status: demoUploadedIds.includes(document.id) ? "received" : "pending", ...(demoAgentReview[document.id] || {}) })),
};

const cn = (...classes) => classes.filter(Boolean).join(" ");
const tourKey = (value) => `page-${value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
function Sparkles(props) { return <FileCheck2 {...props} />; }

function formatDate(value) {
  if (!value) return "Plazo configurable";
  return new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "long", year: "numeric" }).format(new Date(value));
}

function formatDateTime(value) {
  if (!value) return "Sin fecha";
  return new Intl.DateTimeFormat("es-CL", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(value));
}

function expiryLabel(value) {
  if (!value) return "Sin vencimiento informado";
  const days = Math.ceil((new Date(value).getTime() - Date.now()) / (24 * 60 * 60 * 1000));
  if (days < 0) return "Link vencido";
  if (days === 0) return "Vence hoy";
  return `Vence en ${days} día${days === 1 ? "" : "s"}`;
}

function documentsForRequest(request, fallbackProfileId) {
  return request?.documents || getDocumentsForProfile(fallbackProfileId);
}

export function isAllowedFile(file, document) {
  if (!document) return true;
  const filename = file.name.toLowerCase();
  const isPhoto = document.type.includes("JPG");
  return isPhoto ? ["image/jpeg", "image/png"].includes(file.type) || /\.(jpg|jpeg|png)$/.test(filename) : file.type === "application/pdf" || filename.endsWith(".pdf");
}

export function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
    reader.onerror = () => reject(reader.error || new Error("No pudimos leer el archivo."));
    reader.readAsDataURL(file);
  });
}

function recruiterInitials(name) {
  if (!name) return "RN";
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] || "") + (parts[1]?.[0] || "")).toUpperCase() || "RN";
}

function LoginScreen({ onLogin, onGoogleLogin, loading, error }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const googleButtonRef = useRef(null);
  const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;

  function handleSubmit(event) {
    event.preventDefault();
    onLogin(email, password);
  }

  useEffect(() => {
    if (!googleClientId) return undefined;
    let cancelled = false;
    let attempts = 0;
    function tryInit() {
      if (cancelled) return;
      if (!window.google?.accounts?.id) {
        if (attempts++ < 40) window.setTimeout(tryInit, 150);
        return;
      }
      window.google.accounts.id.initialize({
        client_id: googleClientId,
        callback: (response) => onGoogleLogin(response.credential),
      });
      if (googleButtonRef.current) {
        googleButtonRef.current.innerHTML = "";
        window.google.accounts.id.renderButton(googleButtonRef.current, { theme: "outline", size: "large", width: 320, text: "signin_with", locale: "es" });
      }
    }
    tryInit();
    return () => { cancelled = true; };
  }, [googleClientId, onGoogleLogin]);

  return (
    <div className="grid min-h-screen place-items-center bg-[#122833] px-4">
      <div className="w-full max-w-[400px] rounded-surface bg-white p-8 shadow-overlay">
        <Brand compact />
        <div className="eyebrow mt-6">Acceso interno</div>
        <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-nexo-ink">Ingresa a Reclutamiento</h1>
        <p className="mt-2 text-sm leading-5 text-slate-500">Panel interno. El acceso de la persona postulante se hace por su link individual, no por acá.</p>
        {googleClientId ? (
          <div className="mt-6 grid justify-items-center gap-3">
            <div ref={googleButtonRef} />
            <div className="flex w-full items-center gap-3 text-xs text-slate-400"><span className="h-px flex-1 bg-slate-200" />o con correo<span className="h-px flex-1 bg-slate-200" /></div>
          </div>
        ) : null}
        <form onSubmit={handleSubmit} className="mt-5 grid gap-3.5">
          <label className="grid gap-1.5 text-sm font-medium text-slate-700">
            Correo corporativo
            <input type="email" required autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="nombre@empresa.cl" className="h-11 rounded-control border border-slate-300 bg-white px-3.5 text-sm text-nexo-ink outline-none transition focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15" />
          </label>
          <label className="grid gap-1.5 text-sm font-medium text-slate-700">
            Contraseña
            <input type="password" required autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="••••••••" className="h-11 rounded-control border border-slate-300 bg-white px-3.5 text-sm text-nexo-ink outline-none transition focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15" />
          </label>
          {error && <div role="alert" className="rounded-control bg-rose-50 px-3 py-2.5 text-xs font-semibold text-rose-700">{error}</div>}
          <button type="submit" disabled={loading} className="btn btn-primary mt-1.5 h-11 w-full text-sm disabled:cursor-wait disabled:opacity-60">
            {loading ? <><RefreshCcw size={14} className="animate-spin" />Ingresando...</> : <><LockKeyhole size={14} />Iniciar sesión</>}
          </button>
        </form>
        {!googleClientId && <p className="mt-4 text-xs leading-4 text-amber-600">Login con Google no configurado en este ambiente (falta <code>VITE_GOOGLE_CLIENT_ID</code>).</p>}
        <p className="mt-5 text-xs leading-5 text-slate-400">Acceso del piloto de Reclutamiento.</p>
      </div>
    </div>
  );
}

function App() {
  const [view, setView] = useState("dashboard");
  // Contra la API real las listas salen SOLO de la base de datos; los datos de ejemplo solo existen en el modo local sin backend.
  const [people, setPeople] = useState(IS_LOCAL_API ? demoPeople : []);
  const [requests, setRequests] = useState(IS_LOCAL_API ? [initialRequest] : []);
  const [savedRecord, setSavedRecord] = useState(null);
  const [sentRecord, setSentRecord] = useState(null);
  const [profiles, setProfiles] = useState(profileOptions);
  const [selectedPersonId, setSelectedPersonId] = useState("camila");
  const [selectedRequest, setSelectedRequest] = useState(initialRequest);
  const [profileId, setProfileId] = useState("operativo");
  const [role, setRole] = useState("Auxiliar de bodega");
  const [query, setQuery] = useState("");
  const [requestSent, setRequestSent] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [toast, setToast] = useState("");
  const [addingPerson, setAddingPerson] = useState(false);
  const [justAdded, setJustAdded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [uploadingDocumentId, setUploadingDocumentId] = useState(null);
  const [processingUpload, setProcessingUpload] = useState(null);
  const [reviewingDocumentId, setReviewingDocumentId] = useState(null);
  const [apiOnline, setApiOnline] = useState(false);
  const [integrations, setIntegrations] = useState(null);
  const [agentStatus, setAgentStatus] = useState(null);
  const [requestAction, setRequestAction] = useState(null);
  const [trainingOpen, setTrainingOpen] = useState(false);
  const [criteriaOpen, setCriteriaOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [requestsFilter, setRequestsFilter] = useState("all");
  const [session, setSessionState] = useState(() => getSession());
  const [loginError, setLoginError] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);

  const selectedPerson = people.find((person) => person.id === selectedPersonId) || people[0];
  const selectedProfile = profiles.find((profile) => profile.id === profileId) || getProfile(profileId);
  const checklist = useMemo(() => selectedProfile.documentIds.map((id) => documents.find((document) => document.id === id)).filter(Boolean), [selectedProfile]);

  useEffect(() => {
    function handleUnauthorized() {
      setSessionState(null);
    }
    window.addEventListener("nexo:unauthorized", handleUnauthorized);
    return () => window.removeEventListener("nexo:unauthorized", handleUnauthorized);
  }, []);

  useEffect(() => {
    if (!session) return undefined;
    let mounted = true;
    Promise.all([apiRequest("/people"), apiRequest("/requests"), apiRequest("/profiles"), apiRequest("/integrations/status"), apiRequest("/agent/status")])
      .then(([peopleResponse, requestsResponse, profilesResponse, integrationsResponse, agentResponse]) => {
        if (!mounted) return;
        if (!IS_LOCAL_API || peopleResponse.people?.length) setPeople(peopleResponse.people || []);
        if (!IS_LOCAL_API || requestsResponse.requests?.length) setRequests(requestsResponse.requests || []);
        if (requestsResponse.requests?.length) setSelectedRequest(requestsResponse.requests[0]);
        if (profilesResponse.profiles?.length) setProfiles(profilesResponse.profiles.map((profile) => ({ ...profileOptions.find((item) => item.id === profile.id), ...profile })));
        setIntegrations(integrationsResponse.integrations || null);
        setAgentStatus(agentResponse.agent || integrationsResponse.agent || null);
        setApiOnline(true);
      })
      .catch(() => setApiOnline(false));
    return () => { mounted = false; };
  }, [session]);

  // Tiempo real: el panel se actualiza solo cada 3 s (documentos que llegan, verificación del agente, trazabilidad).
  useEffect(() => {
    if (!session) return undefined;
    const timer = window.setInterval(async () => {
      if (document.hidden || reviewingDocumentId || loading) return;
      try {
        const response = await apiRequest("/requests");
        const list = response.requests || [];
        if (IS_LOCAL_API && !list.length) return;
        setRequests(list);
        setSelectedRequest((current) => (current ? list.find((item) => item.id === current.id) || current : list[0] || current));
      } catch { /* sin conexión: se reintenta en el siguiente ciclo */ }
    }, 3000);
    return () => window.clearInterval(timer);
  }, [session, reviewingDocumentId, loading]);

  async function handleLogin(email, password) {
    setLoginLoading(true);
    setLoginError("");
    try {
      const result = await loginRequest(email, password);
      setSessionState({ token: result.token, recruiter: result.recruiter, expiresAt: result.expiresAt });
    } catch (error) {
      setLoginError(error.message || "No pudimos iniciar sesión.");
    } finally {
      setLoginLoading(false);
    }
  }

  async function handleGoogleLogin(credential) {
    setLoginLoading(true);
    setLoginError("");
    try {
      const result = await loginWithGoogle(credential);
      setSessionState({ token: result.token, recruiter: result.recruiter, expiresAt: result.expiresAt });
    } catch (error) {
      setLoginError(error.message || "No pudimos iniciar sesión con Google.");
    } finally {
      setLoginLoading(false);
    }
  }

  async function handleLogout() {
    await logoutRequest();
    setSessionState(null);
  }

  useEffect(() => {
    if (!session) return undefined;
    try {
      if (localStorage.getItem("nexo.recruiter-tour.v4")) return undefined;
      const timer = window.setTimeout(() => setTourOpen(true), 700);
      return () => window.clearTimeout(timer);
    } catch {
      return undefined;
    }
  }, [session]);

  useEffect(() => {
    if (view !== "review" || !selectedRequest?.id || !apiOnline) return undefined;
    let mounted = true;
    apiRequest(`/requests/${selectedRequest.id}/activity`)
      .then((response) => {
        if (!mounted || !response.activity) return;
        setSelectedRequest((current) => current?.id === selectedRequest.id ? { ...current, audit: response.activity } : current);
        setRequests((current) => current.map((item) => item.id === selectedRequest.id ? { ...item, audit: response.activity } : item));
      })
      .catch(() => undefined);
    return () => { mounted = false; };
  }, [apiOnline, selectedRequest?.id, view]);

  function notify(message) {
    setToast(message);
    window.setTimeout(() => setToast(""), 3200);
  }

function navigate(nextView) {
    setView(nextView);
    setRequestSent(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function openRequestsStage(filterKey) {
    setRequestsFilter(filterKey);
    navigate("requests");
  }

  function startRequest(nextProfileId = profileId) {
    const nextProfile = profiles.find((profile) => profile.id === nextProfileId) || getProfile(nextProfileId);
    setProfileId(nextProfile.id);
    setRole(nextProfile.roles[0]);
    setRequestSent(false);
    navigate("request");
  }

  function startRequestForPerson(personId) {
    setSelectedPersonId(personId);
    setQuery("");
    startRequest(profileId);
  }

  function choosePerson(personId) {
    setSelectedPersonId(personId);
    setQuery("");
    setRequestSent(false);
  }

  // Alta de una persona nueva desde "Nueva solicitud": la API valida y guarda; luego queda seleccionada.
  async function addPerson(data) {
    try {
      const response = await apiRequest("/people", { method: "POST", body: JSON.stringify(data) });
      setPeople((current) => [...current.filter((item) => item.id !== response.person.id), response.person]);
      choosePerson(response.person.id);
      // Se vuelve a leer de la base: lo que se muestra es lo que quedó guardado, no lo que se escribió.
      try {
        const readback = await apiRequest(`/people?query=${encodeURIComponent(response.person.email)}`);
        setSavedRecord(readback.people?.find((item) => item.id === response.person.id) || response.person);
      } catch {
        setSavedRecord(response.person);
      }
      // El perfil sigue al cargo elegido: el que lo incluya y tenga más documentos.
      const match = profiles.filter((item) => (item.roles || []).includes(response.person.role)).sort((x, y) => (y.documentIds?.length || 0) - (x.documentIds?.length || 0))[0];
      if (match) { setProfileId(match.id); setRole(response.person.role); }
      setAddingPerson(false);
      setJustAdded(true);
      window.setTimeout(() => setJustAdded(false), 4000);
      notify(`${response.person.name} quedó registrada y seleccionada.`);
      return { ok: true };
    } catch (error) {
      if (error.status === 409 && error.payload?.person) {
        setPeople((current) => (current.some((item) => item.id === error.payload.person.id) ? current : [...current, error.payload.person]));
        choosePerson(error.payload.person.id);
      }
      return { error: error.status ? error.message : "No pudimos guardar a la persona (sin conexión). Intenta de nuevo." };
    }
  }

  function chooseProfile(nextProfileId) {
    const nextProfile = profiles.find((profile) => profile.id === nextProfileId) || getProfile(nextProfileId);
    setProfileId(nextProfileId);
    setRole(nextProfile.roles[0]);
    setRequestSent(false);
  }

  async function saveProfile(nextProfile) {
    const previousProfiles = profiles;
    setProfiles((current) => current.map((profile) => profile.id === nextProfile.id ? nextProfile : profile));
    try {
      const response = await apiRequest(`/profiles/${nextProfile.id}`, { method: "PATCH", body: JSON.stringify(nextProfile) });
      if (response.profile) setProfiles((current) => current.map((profile) => profile.id === response.profile.id ? { ...profile, ...response.profile } : profile));
      setApiOnline(true);
      notify("Plantilla guardada y disponible para nuevas solicitudes.");
    } catch (error) {
      setProfiles(previousProfiles);
      setApiOnline(false);
      notify(error.message || "No pudimos guardar la plantilla.");
    }
  }

  // Plantilla nueva de postulante: se guarda en la base y queda disponible en «Nueva solicitud».
  async function createProfile(draft) {
    try {
      const response = await apiRequest("/profiles", { method: "POST", body: JSON.stringify({ name: draft.name, description: draft.description, formName: draft.formName, roles: draft.roles, documentIds: draft.documentIds }) });
      setProfiles((current) => [...current, { ...profileOptions.find((item) => item.id === response.profile.id), ...response.profile }]);
      setApiOnline(true);
      notify(`Plantilla «${response.profile.name}» creada. Ya puedes usarla en una solicitud.`);
      return response.profile;
    } catch (error) {
      notify(error.message || "No pudimos crear la plantilla.");
      return null;
    }
  }

  function closeTour() {
    try { localStorage.setItem("nexo.recruiter-tour.v4", new Date().toISOString()); } catch {}
    setTourOpen(false);
  }

  // Solicitud en un solo paso: guarda a la persona (o reutiliza a la que ya existe), crea la solicitud y envía el link por correo.
  async function submitQuick(data) {
    setLoading(true);
    setSentRecord(null);
    setRequestSent(false);
    try {
      let person;
      let existing = false;
      try {
        const saved = await apiRequest("/people", { method: "POST", body: JSON.stringify({ name: data.name, rut: data.rut, email: data.email, role }) });
        person = saved.person;
      } catch (error) {
        if (error.status === 409 && error.payload?.person) { person = error.payload.person; existing = true; } else throw error;
      }
      setPeople((current) => [...current.filter((item) => item.id !== person.id), person]);
      const created = await apiRequest("/requests", { method: "POST", body: JSON.stringify({ personId: person.id, profileId, role, documentIds: checklist.map((document) => document.id) }) });
      let createdRequest = created.request;
      let delivered = false;
      let message = "";
      try {
        const dispatched = await apiRequest(`/requests/${createdRequest.id}/dispatch`, { method: "POST", body: JSON.stringify({ channel: "email" }) });
        createdRequest = dispatched.request || createdRequest;
        const notice = deliveryNotice(dispatched.notification, { channel: "email", to: person.email });
        delivered = notice.accepted;
        message = notice.accepted ? notice.message : `Solicitud creada. ${notice.message}`;
      } catch (error) {
        createdRequest = error.payload?.request || createdRequest;
        message = error.status ? error.message : "La solicitud se creó, pero no pudimos enviar el link (sin conexión). Reenvíalo desde Solicitudes.";
      }
      setRequests((current) => [createdRequest, ...current.filter((item) => item.id !== createdRequest.id)]);
      setSelectedRequest(createdRequest);
      setSentRecord(createdRequest);
      setRequestSent(delivered);
      setApiOnline(true);
      notify(message);
      return { ok: true, person, request: createdRequest, delivered, message, existing };
    } catch (error) {
      return { error: error.status ? error.message : "Sin conexión con el servidor. No se creó la solicitud; intenta de nuevo." };
    } finally {
      setLoading(false);
    }
  }

  async function sendRequest() {
    setLoading(true);
    let message = "";
    let delivered = false;
    // El correo es el único canal operativo del piloto.
    const channel = "email";
    const payload = { personId: selectedPerson.id, profileId, role, documentIds: checklist.map((document) => document.id) };
    try {
      const response = await apiRequest("/requests", { method: "POST", body: JSON.stringify(payload) });
      if (response.request) {
        let createdRequest = response.request;
        try {
          const dispatchResponse = await apiRequest(`/requests/${createdRequest.id}/dispatch`, { method: "POST", body: JSON.stringify({ channel }) });
          createdRequest = dispatchResponse.request || createdRequest;
          // El texto sale de lo que respondió el proveedor, no de lo que se intentó: "accepted" = el proveedor lo recibió.
          const notice = deliveryNotice(dispatchResponse.notification, { channel, to: selectedPerson.email });
          message = notice.accepted ? notice.message : `Solicitud creada. ${notice.message}`;
          delivered = notice.accepted;
        } catch (error) {
          // La solicitud ya existe en la API (aunque el fallo sea de red): se muestra la real, con el motivo del envío fallido.
          createdRequest = error.payload?.request || createdRequest;
          message = error.status ? error.message : "La solicitud se creó, pero no pudimos enviar el link (sin conexión). Intenta enviarlo de nuevo.";
        }
        setRequests((current) => [createdRequest, ...current.filter((item) => item.id !== createdRequest.id)]);
        setSelectedRequest(createdRequest);
        setSentRecord(createdRequest);
      }
      setApiOnline(true);
    } catch (error) {
      // Un error de la API se muestra tal cual. Sin status HTTP es un fallo de red: solo contra un
      // backend en localhost se cae a modo local; en producción se informa y no se fabrica nada.
      if (error.status) {
        setApiOnline(true);
        message = error.message;
        return;
      }
      if (!IS_LOCAL_API) {
        setApiOnline(false);
        message = "Sin conexión con el servidor. No se creó la solicitud; intenta de nuevo.";
        return;
      }
      delivered = true;
      message = "Link preparado en modo local. Conecta la API para enviarlo.";
      setApiOnline(false);
      const localRequest = { ...initialRequest, id: `req-${Date.now()}`, personId: selectedPerson.id, profileId, role, token: `demo-${selectedPerson.id}`, documents: checklist.map((document) => ({ ...document, status: "pending" })) };
      setRequests((current) => [localRequest, ...current]);
      setSelectedRequest(localRequest);
    } finally {
      setLoading(false);
      setRequestSent(delivered);
      notify(message);
    }
  }

  // Vista previa desde el panel: la autorización se registra igual que desde el link de la persona.
  async function acceptPrivacyConsent(choices) {
    await apiRequest(`/candidate/${selectedRequest.token}/consent`, { method: "POST", body: JSON.stringify(choices) });
    const { request: refreshed } = await apiRequest(`/requests/${selectedRequest.id}`);
    setSelectedRequest(refreshed);
    setRequests((current) => current.map((request) => (request.id === refreshed.id ? refreshed : request)));
  }

  async function uploadDocument(documentId, file) {
    const documentDefinition = documentsForRequest(selectedRequest, profileId).find((document) => document.id === documentId);
    if (file && !isAllowedFile(file, documentDefinition)) {
      notify(`Formato no válido. ${documentDefinition?.type || "Revisa el requisito"}.`);
      return;
    }
    setUploadingDocumentId(documentId);
    setProcessingUpload({ documentName: documentDefinition?.shortName || documentDefinition?.name || "tu documento", phase: "processing", message: "" });
    const previousRequest = selectedRequest;
    const updateDocuments = (request) => ({ ...request, documents: request.documents.map((document) => document.id === documentId ? { ...document, status: "received", reviewStatus: "pending_human", correctionMessage: null, filename: file?.name || document.filename || `${documentId}.pdf` } : document) });
    let uploadSucceeded = false;
    let uploadBlocked = null;
    setSelectedRequest(updateDocuments(selectedRequest));
    setRequests((current) => current.map((request) => request.id === selectedRequest.id ? updateDocuments(request) : request));
    try {
      const fileContent = file ? await fileToBase64(file) : null;
      const response = await apiRequest(`/requests/${selectedRequest.id}/documents/${documentId}/upload`, { method: "POST", body: JSON.stringify({ filename: file?.name || `${documentId}.pdf`, mimeType: file?.type, fileSize: file?.size, fileContent }) });
      if (response.request) {
        setSelectedRequest(response.request);
        setRequests((current) => current.map((request) => request.id === response.request.id ? response.request : request));
      }
      uploadBlocked = response.candidateBlock || null;
      setApiOnline(true);
      uploadSucceeded = true;
      setProcessingUpload((current) => current && { ...current, phase: uploadBlocked ? "blocked" : "success", message: uploadBlocked?.message || "" });
    } catch (error) {
      setApiOnline(false);
      if (error.status === 423 && error.payload?.candidateAccessStatus === "blocked_document_mismatch") {
        const blockedRequest = { ...previousRequest, status: "blocked", candidateAccessStatus: error.payload.candidateAccessStatus, blockingDocumentId: error.payload.blockingDocumentId, blockReasonCode: error.payload.reasonCode, blockMessage: error.payload.message, documents: previousRequest.documents.map((document) => document.id === error.payload.blockingDocumentId ? { ...document, status: "blocked_" + (error.payload.reasonCode || "document_mismatch"), reviewStatus: "needs_correction", correctionMessage: error.payload.message, blockReasonCode: error.payload.reasonCode } : document) };
        setSelectedRequest(blockedRequest);
        setRequests((current) => current.map((request) => request.id === previousRequest.id ? blockedRequest : request));
      } else {
        setSelectedRequest(previousRequest);
        setRequests((current) => current.map((request) => request.id === previousRequest.id ? previousRequest : request));
      }
      setProcessingUpload((current) => current && { ...current, phase: "error", message: error.message || "No pudimos recibir el archivo." });
      notify(error.message || "No pudimos recibir el archivo.");
    } finally {
      setUploadingDocumentId(null);
    }
    if (uploadSucceeded) notify(uploadBlocked ? "Proceso pausado: " + uploadBlocked.message : "Archivo recibido. Quedará en revisión de Reclutamiento.");
  }

  async function requestCorrection(documentId) {
    const previousRequest = selectedRequest;
    const updateDocuments = (request) => ({ ...request, documents: request.documents.map((document) => document.id === documentId ? { ...document, reviewStatus: "correction_requested", status: document.status?.startsWith("blocked_") ? document.status : "received", correctionMessage: document.alert || "Necesitamos un archivo más legible o vigente." } : document) });
    const nextRequest = updateDocuments(selectedRequest);
    setSelectedRequest(nextRequest);
    setRequests((current) => current.map((request) => request.id === selectedRequest.id ? updateDocuments(request) : request));
    try {
      await apiRequest(`/requests/${selectedRequest.id}/documents/${documentId}/request-correction`, { method: "POST", body: JSON.stringify({ message: nextRequest.documents.find((document) => document.id === documentId)?.correctionMessage }) });
      setApiOnline(true);
    } catch (error) {
      setApiOnline(false);
      setSelectedRequest(previousRequest);
      setRequests((current) => current.map((request) => request.id === previousRequest.id ? previousRequest : request));
      notify(error.message || "No pudimos solicitar la corrección.");
      return;
    }
    notify("Se solicitó nuevamente solo ese documento.");
  }

  async function markReadyForEntry() {
    const previousRequest = selectedRequest;
    const nextRequest = { ...selectedRequest, status: "ready_for_entry" };
    setSelectedRequest(nextRequest);
    setRequests((current) => current.map((request) => request.id === selectedRequest.id ? nextRequest : request));
    try {
      await apiRequest(`/requests/${selectedRequest.id}`, { method: "PATCH", body: JSON.stringify({ status: "ready_for_entry" }) });
      setApiOnline(true);
    } catch (error) {
      setApiOnline(false);
      setSelectedRequest(previousRequest);
      setRequests((current) => current.map((request) => request.id === previousRequest.id ? previousRequest : request));
      notify(error.message || "No pudimos actualizar el expediente.");
      return;
    }
    notify("Expediente marcado como listo para ingreso.");
  }

  async function handoffRequest() {
    if (!selectedRequest?.id) return;
    setRequestAction("handoff");
    try {
      const response = await apiRequest(`/requests/${selectedRequest.id}/handoff`, { method: "POST", body: JSON.stringify({ actor: "recruitment" }) });
      if (response.request) {
        setSelectedRequest(response.request);
        setRequests((current) => current.map((request) => request.id === response.request.id ? response.request : request));
      }
      setApiOnline(true);
      notify("Expediente enviado a ingreso.");
    } catch (error) {
      setApiOnline(false);
      notify(error.message || "No pudimos enviar el expediente a ingreso.");
    } finally {
      setRequestAction(null);
    }
  }

  async function humanReview(documentId, decision, note) {
    const previousRequest = selectedRequest;
    setReviewingDocumentId(documentId);
    const updateDocuments = (request) => ({ ...request, documents: request.documents.map((document) => document.id === documentId ? { ...document, reviewStatus: decision === "approved" ? "validated" : "needs_correction", reviewNote: note || null, correctionMessage: decision === "approved" ? null : note || "Revisa el archivo y cárgalo nuevamente." } : document) });
    const nextRequest = updateDocuments(selectedRequest);
    setSelectedRequest(nextRequest);
    setRequests((current) => current.map((request) => request.id === selectedRequest.id ? updateDocuments(request) : request));
    try {
      const response = await apiRequest(`/requests/${selectedRequest.id}/documents/${documentId}/review`, { method: "POST", body: JSON.stringify({ decision, note, actor: "recruitment" }) });
      if (response.request) {
        setSelectedRequest(response.request);
        setRequests((current) => current.map((request) => request.id === response.request.id ? response.request : request));
      }
      setApiOnline(true);
    } catch (error) {
      setApiOnline(false);
      setSelectedRequest(previousRequest);
      setRequests((current) => current.map((request) => request.id === previousRequest.id ? previousRequest : request));
      notify(error.message || "No pudimos registrar la revisión.");
      return;
    } finally {
      setReviewingDocumentId(null);
    }
    notify(decision === "approved" ? "Documento aprobado por Reclutamiento." : "Documento enviado a corrección.");
  }

  async function sendReminder() {
    if (!selectedRequest?.id) return;
    setRequestAction("remind");
    try {
      const response = await apiRequest(`/requests/${selectedRequest.id}/remind`, { method: "POST", body: JSON.stringify({ channel: selectedRequest.dispatchedChannel || "email" }) });
      if (response.request) {
        setSelectedRequest(response.request);
        setRequests((current) => current.map((request) => request.id === response.request.id ? response.request : request));
      }
      setApiOnline(true);
      const channel = response.notification?.channel || selectedRequest.dispatchedChannel || "email";
      notify(deliveryNotice(response.notification, { channel, accepted: "Recordatorio enviado al candidato.", action: "recordatorio" }).message);
    } catch (error) {
      if (!error.status) setApiOnline(false);
      notify(error.message || "No pudimos preparar el recordatorio.");
    } finally {
      setRequestAction(null);
    }
  }

  async function revokeLink() {
    if (!selectedRequest?.id || !window.confirm("¿Revocar este link? La persona ya no podrá cargar documentos con este enlace.")) return;
    setRequestAction("revoke");
    try {
      const response = await apiRequest(`/requests/${selectedRequest.id}/revoke`, { method: "POST", body: JSON.stringify({ actor: "recruitment" }) });
      if (response.request) {
        setSelectedRequest(response.request);
        setRequests((current) => current.map((request) => request.id === response.request.id ? response.request : request));
      }
      setApiOnline(true);
      notify("Link revocado. El expediente queda protegido.");
    } catch (error) {
      setApiOnline(false);
      notify(error.message || "No pudimos revocar el link.");
    } finally {
      setRequestAction(null);
    }
  }

  async function resendLink() {
    if (!selectedRequest?.id) return;
    setRequestAction("resend");
    try {
      const response = await apiRequest(`/requests/${selectedRequest.id}/resend`, { method: "POST", body: JSON.stringify({ channel: selectedRequest.dispatchedChannel || "email" }) });
      if (response.request) {
        setSelectedRequest(response.request);
        setRequests((current) => current.map((request) => request.id === response.request.id ? response.request : request));
      }
      setApiOnline(true);
      const channel = response.notification?.channel || selectedRequest.dispatchedChannel || "email";
      notify(deliveryNotice(response.notification, { channel, accepted: "Nuevo link generado y enviado al candidato.", action: "envío" }).message);
    } catch (error) {
      if (!error.status) setApiOnline(false);
      notify(error.message || "No pudimos reenviar el link.");
    } finally {
      setRequestAction(null);
    }
  }

  function openPerson(personId) {
    const related = latestRequestFor(requests, personId) || selectedRequest;
    setSelectedPersonId(personId);
    setSelectedRequest(related);
    navigate("review");
  }

  function openCandidatePreview() {
    setSelectedRequest({
      ...selectedRequest,
      personId: selectedPerson.id,
      person: selectedPerson,
      profileId,
      profileName: selectedProfile.name,
      formName: selectedProfile.formName,
      role,
      documents: checklist.map((document) => {
        const previous = selectedRequest.profileId === profileId ? selectedRequest.documents?.find((item) => item.id === document.id) : null;
        return { ...document, ...previous, status: previous?.status || "pending" };
      }),
    });
    navigate("candidate");
  }

  const filteredPeople = people.filter((person) => [person.name, person.email, person.rut].some((field) => field.toLowerCase().includes(query.toLowerCase())));
  const dashboardStats = useMemo(() => {
    const requestRecords = requests.filter((request) => !["ready_for_entry", "revoked", "closed"].includes(request?.status));
    const documents = requests.flatMap((request) => request.documents || []);
    const received = documents.filter((document) => document.status === "received").length;
    const attention = documents.filter((document) => ["pending_human", "needs_correction", "correction_requested"].includes(document.reviewStatus)).length;
    return {
      activeRequests: requestRecords.length,
      attention,
      completion: documents.length ? Math.round((received / documents.length) * 100) : 0,
      readyRequests: requests.filter((request) => request?.status === "ready_for_entry").length,
      pendingDocuments: documents.filter((document) => document.status !== "received").length,
    };
  }, [requests]);

  return (
    <>
      {!session ? (
        <LoginScreen onLogin={handleLogin} onGoogleLogin={handleGoogleLogin} loading={loginLoading} error={loginError} />
      ) : view === "candidate" && selectedRequest?.token && !privacyConsentAt(selectedRequest) ? (
        <PrivacyConsentGate personName={selectedPerson?.name} onBack={() => navigate("dashboard")} onAccept={acceptPrivacyConsent} />
      ) : view === "candidate" ? (
        <CandidateUploadWizard person={selectedPerson} request={selectedRequest} profile={profiles.find((profile) => profile.id === (selectedRequest.profileId || profileId)) || selectedProfile} onBack={() => navigate("dashboard")} onUpload={uploadDocument} uploadingDocumentId={uploadingDocumentId} />
      ) : (
        <RecruiterShell view={view} requests={requests} onNavigate={navigate} onGuide={() => setGuideOpen(true)} onStartTour={() => setTourOpen(true)} apiOnline={apiOnline} integrations={integrations} recruiter={session.recruiter} onLogout={handleLogout}>
          {view === "dashboard" && <Dashboard people={people} requests={requests} stats={dashboardStats} onNew={startRequest} onOpenPerson={openPerson} onNavigate={navigate} onOpenStage={openRequestsStage} onGuide={() => setGuideOpen(true)} onTrainAgent={(mode) => (mode === "criteria" ? setCriteriaOpen(true) : setTrainingOpen(true))} integrations={integrations} agentStatus={agentStatus} apiOnline={apiOnline} />}
          {view === "people" && <PeopleViewPolished people={people} requests={requests} onOpenPerson={openPerson} onStartPerson={startRequestForPerson} />}
          {view === "request" && <RequestBuilder profiles={profiles} profileId={profileId} onChooseProfile={chooseProfile} role={role} setRole={setRole} checklist={checklist} profile={selectedProfile} loading={loading} integrations={integrations} requestSent={requestSent} sentRecord={sentRecord} onSubmit={submitQuick} onBack={() => navigate("dashboard")} />}
          {view === "requests" && <RequestsViewPolished requests={requests} people={people} onOpenPerson={openPerson} onNew={startRequest} initialFilter={requestsFilter} />}
          {view === "profiles" && <ProfilesView profiles={profiles} documents={documents} agentStatus={agentStatus} onNew={startRequest} onSave={saveProfile} onCreate={createProfile} onTrainAgent={(mode) => (mode === "criteria" ? setCriteriaOpen(true) : setTrainingOpen(true))} />}
          {view === "reports" && <ReportsView requests={requests} stats={dashboardStats} />}
          {view === "criteria" && <AgentCriteriaView onNotify={notify} />}
          {view === "settings" && <SettingsView integrations={integrations} agentStatus={agentStatus} onGuide={() => setGuideOpen(true)} />}
          {view === "review" && !(IS_LOCAL_API || requests.some((item) => item.id === selectedRequest?.id)) && <div className="animate-fade-up"><PageHeading eyebrow="Revisión humana" title="Revisión humana" description="Revisa cada archivo y habilita los expedientes completos." /><div className="surface p-8 text-center"><Database size={22} className="mx-auto text-slate-300" /><strong className="mt-3 block text-sm text-nexo-ink">Todavía no hay solicitudes en la base de datos</strong><span className="mt-1 block text-xs text-slate-500">Crea una solicitud y, cuando la persona suba documentos, aparecerán aquí para revisarlos.</span><button onClick={() => navigate("request")} className="btn btn-primary mt-4">Nueva solicitud</button></div></div>}{view === "review" && (IS_LOCAL_API || requests.some((item) => item.id === selectedRequest?.id)) && <ReviewView person={selectedPerson} request={selectedRequest} agentStatus={{ ...(agentStatus || {}), audit: selectedRequest?.audit }} onTrainAgent={(mode) => (mode === "criteria" ? setCriteriaOpen(true) : setTrainingOpen(true))} requestAction={requestAction} onRemind={sendReminder} onRevoke={revokeLink} onResend={resendLink} onBack={() => navigate("requests")} onApprove={markReadyForEntry} onHandoff={handoffRequest} onRequestCorrection={requestCorrection} onHumanReview={humanReview} reviewingDocumentId={reviewingDocumentId} />}
        </RecruiterShell>
      )}
      {processingUpload && <AgentProcessingOverlay documentName={processingUpload.documentName} phase={processingUpload.phase} message={processingUpload.message} onDismiss={() => setProcessingUpload(null)} />}
      {guideOpen && <GuideModal onClose={() => setGuideOpen(false)} />}
      {trainingOpen && <AgentTrainingCaseLab agentStatus={agentStatus} onClose={() => setTrainingOpen(false)} />}{criteriaOpen && <AgentTrainingModal agentStatus={agentStatus} onClose={() => setCriteriaOpen(false)} />}
      {session && tourOpen && <ContextualRecruiterTourV2 onNavigate={navigate} onClose={closeTour} />}
      {toast && <Toast message={toast} />}
    </>
  );
}

function RecruiterShell({ view, requests, onNavigate, onGuide, onStartTour, apiOnline, integrations, recruiter, onLogout, children }) {
  const [mobileNav, setMobileNav] = useState(false);
  const reviewCount = (requests || []).flatMap((request) => request.documents || []).filter((document) => ["pending_human", "needs_correction", "correction_requested"].includes(document.reviewStatus)).length;
  const activeRequestCount = (requests || []).filter((request) => !["ready_for_entry", "revoked", "closed"].includes(request.status)).length;
  const navItems = [
    { id: "dashboard", label: "Centro de control", icon: LayoutDashboard },
    { id: "people", label: "Personas", icon: UsersRound },
    { id: "requests", label: "Solicitudes", icon: Send, badge: activeRequestCount ? String(activeRequestCount) : null },
    { id: "profiles", label: "Perfiles", icon: BriefcaseBusiness },
    { id: "reports", label: "Indicadores", icon: BarChart3 },
    { id: "review", label: "Revisión humana", icon: ClipboardCheck, badge: reviewCount ? String(reviewCount) : null },
    { id: "criteria", label: "Criterios del agente", icon: ShieldCheck },
    { id: "settings", label: "Configuración", icon: Settings2 },
  ];
  const title = { criteria: "Criterios del agente", dashboard: "Centro de control", people: "Personas", request: "Nueva solicitud", requests: "Solicitudes", profiles: "Perfiles documentales", reports: "Indicadores", settings: "Configuración", review: "Revisión humana" }[view];
  return (
    <div className="flex min-h-screen bg-transparent text-nexo-ink">
      <aside className={cn("fixed inset-y-0 left-0 z-30 flex w-64 -translate-x-full flex-col bg-[#0b2230] px-4 py-7 text-slate-200 shadow-overlay transition-transform md:sticky md:top-0 md:h-screen md:translate-x-0 md:shadow-none", mobileNav && "translate-x-0")}>
        <Brand />
        <div className="mb-3 px-3 text-xs font-bold text-[#72949a]">Operación de personas</div>
        <nav className="grid gap-1.5">
          {navItems.map(({ id, label, icon: Icon, badge }) => <button key={id} data-tour={id} onClick={() => { onNavigate(id); setMobileNav(false); }} className={cn("flex items-center gap-3 rounded-tile px-3 py-3 text-left text-xs font-semibold text-[#a8c2c4] transition hover:bg-white/10 hover:text-white", view === id && "bg-white/10 text-white")}><Icon size={18} className={cn(view === id ? "text-[#a9e2d7]" : "text-[#89b3b3")} /><span className="flex-1">{label}</span>{badge && <span className="rounded-full bg-[#d67b53] px-2 py-0.5 text-xs text-white">{badge}</span>}</button>)}
        </nav>
        <div className="flex-1" />
        <div className="mb-5 grid gap-2"><button onClick={onStartTour} className="flex items-center gap-2.5 rounded-tile bg-white/5 px-3 py-3 text-left transition hover:bg-white/10"><span className="grid h-7 w-7 place-items-center rounded-control bg-white/10 text-[#9dd8d0]"><Play size={14} /></span><span className="flex-1"><strong className="block text-sm">Ver recorrido</strong><small className="mt-1 block text-xs text-[#8db5b7]">Conoce Nexo en 2 minutos</small></span><ArrowRight size={14} className="text-[#91c8c2]" /></button><button onClick={onGuide} className="flex items-center gap-2.5 rounded-tile bg-white/5 px-3 py-3 text-left transition hover:bg-white/10"><span className="grid h-7 w-7 place-items-center rounded-control bg-white/10 text-[#9dd8d0]"><HelpCircle size={15} /></span><span className="flex-1"><strong className="block text-sm">Ayuda del proceso</strong><small className="mt-1 block text-xs text-[#8db5b7]">Ver guía de operación</small></span><ArrowRight size={14} className="text-[#91c8c2]" /></button></div>
        <div className="flex items-center gap-2 border-t border-white/10 px-1 pt-4"><Avatar initials={recruiterInitials(recruiter?.name)} small /><div className="min-w-0 flex-1"><strong className="block truncate text-sm text-white">{recruiter?.name || "Reclutamiento"}</strong><small className="mt-0.5 block text-xs text-[#8aa8ac]">Reclutamiento</small></div><button onClick={onLogout} aria-label="Cerrar sesión" title="Cerrar sesión" className="rounded-control p-1.5 text-[#88a8aa] hover:bg-white/10 hover:text-white"><LogOut size={16} /></button></div>
      </aside>
      {mobileNav && <button aria-label="Cerrar navegación" onClick={() => setMobileNav(false)} className="fixed inset-0 z-20 bg-nexo-navy/50 md:hidden" />}
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-10 flex h-[70px] items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-8"><div className="flex items-center gap-3"><button aria-label="Abrir navegación" onClick={() => setMobileNav(true)} className="rounded-control p-2 text-slate-500 hover:bg-slate-100 md:hidden"><Menu size={19} /></button><div className="hidden items-center gap-2 text-xs text-slate-400 sm:flex"><span>Nexo</span><span className="text-slate-300">/</span></div><strong className="text-xs text-nexo-ink">{title}</strong></div><div className="flex items-center gap-3"><span className="hidden items-center gap-1.5 text-xs text-slate-500 lg:flex"><span className={cn("h-1.5 w-1.5 rounded-full", apiOnline ? "bg-emerald-500" : "bg-amber-500")} />{apiOnline ? "Conectado" : "Sin conexión"}</span><span className="hidden border-l border-slate-200 pl-3 text-xs text-slate-500 sm:inline">Empresa Demo SpA</span><Avatar initials={recruiterInitials(recruiter?.name)} /></div></header>
        <main className="mx-auto max-w-[1500px] px-4 py-8 sm:px-8 sm:py-10">{children}</main>
      </div>
    </div>
  );
}

function NexoMark() { return <svg aria-hidden="true" viewBox="0 0 40 40" className="h-9 w-9 shrink-0"><rect x="1" y="1" width="38" height="38" rx="7" fill="#0F766E" /><path d="M10 27V13h4.4l11.2 8.6V13H30v14h-4.4l-11.2-8.6V27H10Z" fill="white" /><circle cx="30" cy="10" r="3" fill="#E4A873" /></svg>; }
function Brand({ compact = false }) { return <div className={cn("flex items-center gap-2.5", !compact && "mb-9 px-2")}><NexoMark /><div><div className={cn("text-[20px] font-semibold leading-none tracking-tight", compact ? "text-nexo-ink" : "text-white")}>nexo</div><div className={cn("mt-1 text-xs", compact ? "text-slate-500" : "text-[#9db8bc]")}>Gestión documental</div></div></div>; }
function Avatar({ initials, small = false, large = false }) { return <div className={cn("grid shrink-0 place-items-center rounded-full bg-[#dff1ed] font-semibold text-[#36867f]", small ? "h-8 w-8 text-xs" : large ? "h-16 w-16 text-lg" : "h-9 w-9 text-sm")}>{initials}</div>; }
function PageHeading({ eyebrow, title, description, action }) { return <div data-tour={tourKey(eyebrow)} className="mb-6 flex flex-col items-start justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end"><div><span className="sr-only">{eyebrow}</span><h1 className="max-w-3xl text-2xl font-semibold leading-tight tracking-tight text-nexo-ink sm:text-[28px]">{title}</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">{description}</p></div>{action}</div>; }
function StatusPill({ status }) { const success = status.includes("Completo") || status.includes("Enviado"); const review = status.includes("revisión"); const danger = status.includes("Falta") || status.includes("vencido") || status.includes("Bloqueado"); const revoked = status.includes("revocado"); const neutral = status.includes("Sin solicitud"); return <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1.5 text-xs font-semibold", revoked || neutral ? "bg-slate-100 text-slate-600" : success ? "bg-emerald-50 text-emerald-700" : review ? "bg-amber-50 text-amber-700" : danger ? "bg-rose-50 text-rose-700" : "bg-orange-50 text-orange-700")}><span className="h-1.5 w-1.5 rounded-full bg-current" />{status}</span>; }

function Dashboard({ people, requests, stats, onNew, onOpenPerson, onNavigate, onOpenStage, onGuide, onTrainAgent, integrations, agentStatus, apiOnline }) {
  const recentPeople = people.slice(0, 4).map((person) => { const request = latestRequestFor(requests, person.id); return { ...person, ...requestState(request, person.status), expiresAt: request?.expiresAt, role: request?.role || person.role }; });
  return <div className="animate-fade-up">
    <PageHeading eyebrow="Centro de control" title="Control de ingresos" description="Qué atender, qué corregir y qué ya puede pasar a ingreso." action={<div className="flex flex-wrap gap-2"><button onClick={onGuide} className="btn btn-secondary"><HelpCircle size={14} />Cómo funciona</button><button className="btn btn-primary" onClick={onNew}><Plus size={15} />Nueva solicitud</button></div>} />
    <section className="dashboard-command mb-5 overflow-hidden rounded-card bg-[#173744] text-white"><div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-end sm:justify-between sm:p-6"><div><div className="flex items-center gap-2 text-xs font-bold text-[#8fcac0]"><span className="h-1.5 w-1.5 rounded-full bg-[#8fcac0]" />Bandeja de hoy</div><h2 className="mt-2 text-xl font-bold tracking-tight">Prioriza lo que necesita atención</h2><p className="mt-2 max-w-xl text-sm leading-5 text-[#b6cace]">El siguiente paso está visible en cada expediente: solicitar, revisar, corregir o enviar a ingreso.</p></div><div className="grid grid-cols-3 divide-x divide-white/15 rounded-md border border-white/10 bg-white/5"><div className="px-4 py-3"><strong className="block text-xl font-bold">{stats.activeRequests}</strong><span className="mt-1 block text-xs text-[#b6cace]">Activas</span></div><div className="px-4 py-3"><strong className="block text-xl font-bold text-[#f0bd88]">{stats.attention}</strong><span className="mt-1 block text-xs text-[#b6cace]">Atención</span></div><div className="px-4 py-3"><strong className="block text-xl font-bold text-[#9bd8cb]">{stats.readyRequests}</strong><span className="mt-1 block text-xs text-[#b6cace]">Listas</span></div></div></div><div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 bg-black/10 px-5 py-3 text-xs text-[#b6cace] sm:px-6"><span><strong className="text-white">Regla del día:</strong> cada documento recibido espera confirmación humana.</span><button onClick={() => onNavigate("review")} className="font-bold text-[#9bd8cb] hover:text-white">Abrir revisión <ArrowRight size={13} className="ml-1 inline" /></button></div></section>
    <div className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4"><Metric value={stats.activeRequests} label="Solicitudes activas" note={`${stats.pendingDocuments} documentos aún pendientes`} tone="positive" /><Metric value={stats.attention} label="Requieren atención" note="Alertas o revisión humana" tone="warning" /><Metric value={`${stats.completion}%`} label="Documentación completa" note="Calculado sobre la cola actual" tone="positive" /><Metric value={stats.readyRequests} label="Listas para ingreso" note="Sin faltantes ni alertas" tone="neutral" /></div>
    <OperationalFlow requests={requests} onOpenStage={onOpenStage} onGuide={onGuide} />
    <div className="mb-5 grid items-start gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(300px,.65fr)]"><section className="surface overflow-hidden"><div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-100 p-5"><div><PanelHeading eyebrow="Trabajo pendiente" title="Expedientes que requieren atención" /></div><button onClick={() => onNavigate("requests")} className="btn btn-quiet !min-h-8 !px-1 text-xs">Ver cola completa <ArrowRight size={14} /></button></div><div className="px-2 pb-2 sm:px-5 sm:pb-4"><QueueTable people={recentPeople} onOpenPerson={onOpenPerson} /></div></section><section className="surface p-5"><PanelHeading eyebrow="Acciones frecuentes" title="Atajos de operación" /><div className="divide-y divide-slate-100"><QuickAction icon={Send} tone="teal" title="Enviar documentación" text="Crear un link para un candidato" onClick={onNew} /><QuickAction icon={ClipboardCheck} tone="orange" title="Revisión humana" text="Revisa los archivos pendientes" onClick={() => onNavigate("review")} /><QuickAction icon={BriefcaseBusiness} tone="blue" title="Perfiles documentales" text="Ver plantillas y alcance de cada ingreso" onClick={() => onNavigate("profiles")} /></div></section></div>
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"><section className="surface p-5"><PanelHeading eyebrow="Salud de la plataforma" title="Servicios y controles" /><IntegrationStatus integrations={integrations} apiOnline={apiOnline} /></section><section className="surface p-5"><AgentStatusCard agentStatus={agentStatus} onTrainAgent={onTrainAgent} /></section></div>
  </div>;
}

function MiniStageStepper({ currentStage }) {
  const stages = [
    { key: "pending", label: "En carga", icon: Send },
    { key: "review", label: "Revisión", icon: ClipboardCheck },
    { key: "ready", label: "Listo", icon: BadgeCheck },
    { key: "closed", label: "Entregado", icon: UserCheck },
  ];
  const currentIndex = stages.findIndex((stage) => stage.key === currentStage);
  const isBlocked = currentStage === "blocked";
  return (
    <div className="mb-5 flex items-center gap-1 overflow-x-auto rounded-control border border-slate-200 bg-white px-3 py-2.5">
      {stages.map((stage, index) => {
        const done = !isBlocked && index < currentIndex;
        const active = !isBlocked && index === currentIndex;
        return (
          <div key={stage.key} className="flex items-center gap-1">
            <span className={cn("flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1.5 text-xs font-semibold", done ? "bg-emerald-50 text-emerald-700" : active ? "bg-nexo-teal text-white" : "bg-slate-50 text-slate-400")}>
              {done ? <Check size={11} /> : <stage.icon size={11} />}{stage.label}
            </span>
            {index < stages.length - 1 && <ArrowRight size={11} className="text-slate-300" />}
          </div>
        );
      })}
      {isBlocked && <span className="ml-1 flex items-center gap-1.5 whitespace-nowrap rounded-full bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700"><LockKeyhole size={11} />Bloqueado · rama de excepción</span>}
    </div>
  );
}

function OperationalFlow({ requests, onOpenStage, onGuide }) {
  const buckets = { pending: 0, blocked: 0, review: 0, ready: 0, closed: 0 };
  (requests || []).forEach((request) => {
    const { filter } = requestState(request, "");
    if (filter in buckets) buckets[filter] += 1;
  });
  const stages = [
    { key: "pending", label: "Documentos en carga", note: "La persona está cargando archivos", icon: Send, tone: "teal" },
    { key: "review", label: "Revisión humana", note: "Espera confirmación de Reclutamiento", icon: ClipboardCheck, tone: "amber" },
    { key: "ready", label: "Listo para ingreso", note: "Sin faltantes ni alertas", icon: BadgeCheck, tone: "emerald" },
    { key: "closed", label: "Entregado", note: "Expediente enviado a ingreso", icon: UserCheck, tone: "slate" },
  ];
  const toneClasses = {
    teal: "text-teal-700",
    amber: "text-amber-700",
    emerald: "text-emerald-700",
    slate: "text-slate-500",
    rose: "text-rose-700",
  };
  return (
    <section className="surface mb-5 overflow-hidden p-5" data-tour="operational-flow">
      <PanelHeading eyebrow="Flujo operativo" title="Del examen al ingreso, en vivo" action={<button onClick={onGuide} aria-label="Ver guía del proceso" className="grid h-7 w-7 place-items-center rounded-md border border-slate-200 text-xs text-teal-700">?</button>} />
      <div className="relative">
        <div className="flex items-stretch gap-0 overflow-x-auto pb-2">
          {stages.map((stage, index) => (
            <div key={stage.key} className="flex items-stretch">
              <button onClick={() => onOpenStage(stage.key)} className="motion-surface flex min-w-[180px] flex-col items-start gap-2 rounded-card border border-slate-200 bg-white p-3.5 text-left">
                <div className="flex w-full items-center justify-between">
                  <span className="grid h-8 w-8 place-items-center rounded-tile bg-slate-100 text-slate-600"><stage.icon size={16} /></span>
                  <strong className={cn("text-2xl font-semibold tracking-tight", toneClasses[stage.tone])}>{buckets[stage.key]}</strong>
                </div>
                <strong className="block text-sm leading-4 text-nexo-ink">{stage.label}</strong>
                <small className="block text-xs leading-4 text-slate-500">{stage.note}</small>
              </button>
              {index < stages.length - 1 && (
                <div className="flex w-10 shrink-0 items-center justify-center">
                  <svg width="40" height="16" viewBox="0 0 40 16" fill="none" aria-hidden="true"><path d="M0 8h32" stroke="#cbd5e1" strokeWidth="1.5" strokeDasharray="3 3" /><path d="M27 3l7 5-7 5" stroke="#cbd5e1" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
                </div>
              )}
            </div>
          ))}
        </div>
        {buckets.blocked > 0 && (
          <div className="mt-3 flex items-center gap-3 border-t border-dashed border-rose-200 pt-3">
            <svg width="16" height="24" viewBox="0 0 16 24" fill="none" aria-hidden="true" className="shrink-0"><path d="M8 0v10M8 10l-6 6M8 10l6 6" stroke="#fda4af" strokeWidth="1.5" strokeDasharray="3 3" /></svg>
            <button onClick={() => onOpenStage("blocked")} className={cn("motion-surface flex min-w-[220px] items-center gap-3 rounded-tile border-2 p-3 text-left transition hover:-translate-y-0.5 hover:shadow-md", toneClasses.rose)}>
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-control bg-white/80"><LockKeyhole size={16} /></span>
              <span className="min-w-0 flex-1"><strong className="block text-sm">Bloqueados por documento</strong><small className="block text-xs opacity-80">Rama de excepción: esperan que la persona reemplace el archivo observado</small></span>
              <strong className="text-2xl font-bold tracking-tight">{buckets.blocked}</strong>
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

function Metric({ value, label, note, tone }) { return <div className="rounded-card border border-slate-200 bg-white p-4 shadow-hairline"><div className="text-sm font-medium text-slate-600">{label}</div><div className="mt-1 text-[28px] font-semibold leading-tight tracking-tight text-nexo-ink">{value}</div><div className={cn("mt-3 text-xs font-semibold", tone === "positive" ? "text-emerald-600" : tone === "warning" ? "text-orange-600" : "text-slate-500")}>{note}</div></div>; }
// Estado real de cada servicio, tal como lo calcula la API (`integrations.services`).
const serviceStates = { active: ["bg-emerald-500", "text-emerald-700", "Activo"], pending: ["bg-amber-500", "text-amber-700", "Pendiente"], error: ["bg-rose-500", "text-rose-700", "Con error"], out_of_scope: ["bg-slate-300", "text-slate-500", "Fuera de alcance"] };
function ServiceList({ services }) {
  if (!services?.length) return <p className="text-xs text-slate-500">Sin conexión con la API: no se puede leer el estado de los servicios.</p>;
  return <div className="divide-y divide-slate-100">{services.map((service) => { const [dot, text, label] = serviceStates[service.state] || serviceStates.pending; return <div key={service.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0"><span className={cn("h-2 w-2 shrink-0 rounded-full", dot)} /><span className="min-w-0 flex-1"><strong className="block text-sm text-slate-700">{service.label}</strong><small className="mt-1 block truncate text-xs text-slate-500" title={service.detail}>{service.detail}</small></span><span className={cn("shrink-0 text-xs font-semibold", text)}>{label}</span></div>; })}</div>;
}

function IntegrationStatus({ integrations }) { return <div className="mt-1 border-t border-slate-100 pt-4"><ServiceList services={integrations?.services} /></div>; }
function AgentStatusCard({ agentStatus, onTrainAgent }) { const rules = agentStatus?.rules || ["Formato", "Legibilidad", "Identidad", "Vigencia"]; return <div><div className="flex items-center gap-2"><span className="grid h-8 w-8 place-items-center rounded-tile bg-slate-100 text-teal-700"><ShieldCheck size={15} /></span><span className="min-w-0 flex-1"><strong className="block text-xs text-slate-700">Controles automáticos</strong><small className="mt-0.5 block text-xs text-slate-500">Revisa formato, legibilidad, identidad y vigencia.</small></span><span className="text-[11px] font-bold text-slate-400">Apoyo</span></div><div className="mt-3 flex flex-wrap gap-1.5">{rules.map((rule) => <span key={rule} className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-bold text-slate-500">{rule}</span>)}</div><div className="mt-3 flex items-center gap-1.5 border-t border-slate-200 pt-2 text-xs text-slate-500"><ShieldCheck size={12} className="text-emerald-600" />La decisión final siempre es de Reclutamiento</div>{onTrainAgent && <div className="mt-3 grid grid-cols-2 gap-2"><button onClick={() => onTrainAgent("criteria")} className="btn btn-secondary min-h-8 !px-2 text-xs"><Settings2 size={12} />Criterios del agente</button><button onClick={() => onTrainAgent("cases")} className="btn btn-secondary min-h-8 !px-2 text-xs"><ClipboardCheck size={12} />Probar casos</button></div>}{agentStatus?.audit?.length ? <AuditTimeline events={agentStatus.audit} /> : null}</div>; }
function AuditTimeline({ events = [] }) { const labels = { request_created: "Solicitud creada", privacy_consent_accepted: "Autorizó el uso de sus datos (Ley 19.628)", request_dispatched: "Link enviado", reminder_sent: "Recordatorio enviado", link_revoked: "Link revocado", link_resent: "Link renovado", document_uploaded: "Documento recibido", candidate_blocked: "Proceso bloqueado", candidate_unblocked: "Proceso desbloqueado", correction_requested: "Corrección solicitada", human_review: "Revisión registrada", request_handed_off: "Enviado a ingreso", whatsapp_sent: "WhatsApp enviado", whatsapp_send_failed: "WhatsApp no enviado", email_sent: "Correo enviado", email_send_failed: "Correo no enviado", reminder_not_delivered: "Recordatorio no enviado" }; const whatsappStatus = { sent: "WhatsApp: salió de Meta", delivered: "WhatsApp: entregado", read: "WhatsApp: leído", failed: "WhatsApp: no entregado" }; const label = (event) => event.action === "whatsapp_status_update" ? whatsappStatus[event.status] || "WhatsApp: estado actualizado" : labels[event.action] || event.action; return <div className="mt-3 border-t border-slate-200 pt-3"><div className="mb-2 flex items-center justify-between"><span className="eyebrow !text-[11px]">Trazabilidad</span><span className="text-[11px] font-bold text-slate-400">{events.length} eventos</span></div><div className="grid gap-2">{events.slice(-4).reverse().map((event, index) => <div key={`${event.action}-${event.at}-${index}`} className="flex items-start gap-2"><span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-teal-500" /><span className="min-w-0 flex-1"><strong className="block text-xs text-slate-600">{label(event)}</strong><small className="mt-0.5 block text-[11px] text-slate-400">{({ agent: "Agente", candidate: "Postulante", recruitment: "Reclutamiento", whatsapp_webhook: "WhatsApp" })[event.actor] || event.actor || "Sistema"} · {formatDateTime(event.at)}</small></span></div>)}</div></div>; }
function PanelHeading({ eyebrow, title, action }) { return <div className="mb-4 flex items-start justify-between gap-3"><div><span className="sr-only">{eyebrow}</span><h2 className="text-[17px] font-semibold tracking-tight text-nexo-ink">{title}</h2></div>{action}</div>; }
function FlowStep({ number, title, text, done, active }) { return <div className="flex gap-2.5"><span className={cn("grid h-7 w-7 shrink-0 place-items-center rounded-control text-xs font-bold", done ? "motion-check bg-emerald-50 text-emerald-600" : active ? "bg-nexo-teal text-white" : "bg-slate-100 text-slate-400")}>{done ? <Check size={14} /> : number}</span><span><strong className="block text-sm text-nexo-ink">{title}</strong><small className="mt-1 block text-xs leading-4 text-slate-400">{text.replace("OCR prepara y persona revisa", "Se revisan archivos y una persona confirma")}</small></span></div>; }
function QuickAction({ icon: Icon, tone, title, text, onClick }) { const displayText = text.replace("3 expedientes esperan decisión", "Revisa los archivos pendientes"); return <button onClick={onClick} className="group flex w-full items-center gap-3 py-3 text-left transition hover:px-1"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-tile bg-slate-100 text-slate-600 transition group-hover:bg-[#eaf6f3] group-hover:text-teal-700"><Icon size={17} /></span><span className="min-w-0 flex-1"><strong className="block text-sm text-slate-700">{title}</strong><small className="mt-1 block text-xs text-slate-400">{displayText}</small></span><ArrowRight size={15} className="text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-teal-700" /></button>; }
function QueueTable({ people, onOpenPerson }) { return <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-left"><thead><tr className="text-xs font-bold text-slate-400"><th className="pb-3 pl-2">Candidato</th><th className="pb-3">Cargo / perfil</th><th className="pb-3">Estado</th><th className="pb-3">Vencimiento</th><th className="pb-3" /></tr></thead><tbody>{people.map((person) => <tr key={person.id} className="border-t border-slate-100 transition hover:bg-slate-50/70"><td className="py-3 pl-2"><div className="flex items-center gap-2.5"><Avatar initials={person.initials} small /><span><strong className="flex items-center gap-1.5 text-sm text-nexo-ink">{person.name}{person.hasDisability && <span title={person.accommodationNotes || "Persona con discapacidad — requiere ajustes razonables (Ley 21.015)"} className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-1.5 py-0.5 text-[11px] font-bold text-teal-700"><Accessibility size={11} />Ajustes</span>}</strong><small className="mt-1 block text-xs text-slate-400">{person.email}</small></span></div></td><td className="text-sm text-slate-600">{person.role}</td><td><StatusPill status={person.label || person.status} /></td><td className={cn("text-xs", person.expiresAt && expiryLabel(person.expiresAt) === "Link vencido" ? "font-bold text-rose-600" : "text-slate-400")}>{person.expiresAt ? expiryLabel(person.expiresAt) : person.time}</td><td><button onClick={() => onOpenPerson(person.id)} className="text-xs font-semibold text-teal-700">Abrir <ArrowRight size={13} className="ml-1 inline" /></button></td></tr>)}</tbody></table></div>; }

function RequestBuilder({ profiles, profileId, onChooseProfile, role, setRole, checklist, profile, loading, integrations, requestSent, sentRecord, onSubmit, onBack }) {
  const empty = { name: "", rut: "", email: "" };
  const [form, setForm] = useState(empty);
  const [touched, setTouched] = useState(false);
  const [step, setStep] = useState(-1);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const options = profiles.filter((item) => item.id !== "actualizacion");
  const roles = profile.roles || [];
  const problems = validatePersonForm({ ...form, role: role || "x" }, { requireAddress: false });
  const complete = !problems.name && !problems.rut && !problems.email;
  const emailReady = channelAvailable(integrations, "email");
  const steps = ["Revisando el RUT", "Validando el correo", "Comprobando que no esté duplicada", "Guardando y enviando el link"];
  const set = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));
  const pause = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms));
  const field = (key) => cn("h-11 rounded-control border bg-white px-3 text-sm font-medium text-nexo-ink outline-none focus:border-teal-400 disabled:opacity-60", touched && problems[key] ? "border-red-300" : "border-slate-200");
  const note = (key) => touched && problems[key] ? <span className="text-[11px] font-semibold text-red-600">{problems[key]}</span> : null;
  const running = step >= 0;
  async function submit(event) {
    event.preventDefault();
    setTouched(true);
    setError("");
    if (!complete || running) return;
    for (let index = 0; index < steps.length - 1; index += 1) { setStep(index); await pause(450); }
    setStep(steps.length - 1);
    const outcome = await onSubmit(form);
    setStep(-1);
    if (outcome?.ok) setResult(outcome); else setError(outcome?.error || "No pudimos crear la solicitud.");
  }
  function again() { setForm(empty); setTouched(false); setResult(null); setError(""); }
  return <div className="animate-fade-up grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_380px]"><div><PageHeading eyebrow="Nueva solicitud" title="Nueva solicitud" description="Escribe los datos de la persona, elige su cargo y envía el link por correo." action={<button onClick={onBack} className="btn btn-secondary"> <ArrowLeft size={14} /> Volver al centro</button>} />
    {result ? <section className="surface p-6"><div className="flex items-start gap-3"><span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-tile", result.delivered ? "bg-emerald-50 text-emerald-600" : "bg-amber-50 text-amber-600")}>{result.delivered ? <Check size={20} /> : <AlertTriangle size={20} />}</span><div className="min-w-0 flex-1"><h3 className="text-lg font-bold tracking-tight text-nexo-ink">{result.delivered ? `Link enviado a ${result.person.email}` : "Solicitud creada, pero el correo no salió"}</h3><p className="mt-1 text-sm text-slate-500">{result.message}</p>{result.existing && <p className="mt-1 text-xs font-semibold text-amber-700">Esa persona ya estaba registrada: se usó su registro existente.</p>}</div></div>{sentRecord && <DbRecord title="Solicitud guardada en la base de datos" source="Tabla document_requests · PostgreSQL (Neon)" rows={[["id", sentRecord.id], ["persona", result.person.name], ["perfil", sentRecord.profileId], ["cargo", sentRecord.role], ["estado", sentRecord.status], ["canal", sentRecord.dispatchedChannel], ["enviada", sentRecord.dispatchedAt], ["vence", sentRecord.expiresAt], ["documentos", String(sentRecord.documents?.length ?? "")]]} />}<div className="mt-5 flex flex-wrap gap-2"><button onClick={again} className="btn btn-primary"><UserPlus size={15} />Crear otra solicitud</button>{result.request?.token && <a href={`/candidate/${result.request.token}`} target="_blank" rel="noreferrer" className="btn btn-secondary">Abrir el link de la persona <ArrowRight size={14} /></a>}</div></section>
    : <form onSubmit={submit} noValidate className="surface grid gap-5 p-6"><div className="grid gap-4 sm:grid-cols-2"><label className="grid gap-1.5 text-xs font-semibold text-slate-500">Perfil documental<select value={profileId} onChange={(event) => onChooseProfile(event.target.value)} disabled={running} className={field("profile")}>{options.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label className="grid gap-1.5 text-xs font-semibold text-slate-500">Cargo<select value={role} onChange={(event) => setRole(event.target.value)} disabled={running} className={field("role")}>{roles.map((item) => <option key={item}>{item}</option>)}</select></label></div><div className="grid gap-4 sm:grid-cols-2"><label className="grid gap-1.5 text-xs font-semibold text-slate-500">Nombre completo<input value={form.name} onChange={set("name")} placeholder="Nombre y apellidos" autoComplete="off" disabled={running} className={field("name")} />{note("name")}</label><label className="grid gap-1.5 text-xs font-semibold text-slate-500">RUT<input value={form.rut} onChange={set("rut")} placeholder="12.345.678-5" autoComplete="off" disabled={running} className={field("rut")} />{note("rut")}</label></div><label className="grid gap-1.5 text-xs font-semibold text-slate-500">Correo al que se enviará el link<input type="email" value={form.email} onChange={set("email")} placeholder="persona@correo.com" autoComplete="off" disabled={running} className={field("email")} />{note("email")}</label>
      {running && <div className="grid gap-2 rounded-tile border border-teal-200 bg-teal-50/40 p-3">{steps.map((label, index) => <div key={label} className={cn("flex items-center gap-2 text-xs font-semibold", index <= step ? "text-teal-800" : "text-slate-300")}>{index < step ? <Check size={13} className="text-emerald-600" /> : index === step ? <RefreshCcw size={13} className="animate-spin" /> : <span className="h-3 w-3 rounded-full border border-slate-200" />}{label}</div>)}</div>}
      {error && <div className="flex gap-2 rounded-control bg-red-50 p-3 text-xs font-semibold text-red-700"><AlertTriangle size={14} className="shrink-0" />{error}</div>}
      {!emailReady && <div className="flex gap-2 rounded-control bg-amber-50 p-3 text-xs font-semibold text-amber-800"><AlertTriangle size={14} className="shrink-0" />El correo no está conectado: no se puede enviar el link.</div>}
      <button type="submit" disabled={loading || running || !emailReady} className="btn btn-primary w-full disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto sm:justify-self-start"><Send size={14} />Enviar link por correo</button></form>}
  </div><aside className="xl:sticky xl:top-24"><div className="surface p-5 shadow-hairline"><div className="eyebrow !text-[11px]">Qué recibirá la persona</div><h3 className="mt-2 text-base font-bold tracking-tight text-nexo-ink">{profile.formName}</h3><p className="mt-1 text-xs text-slate-500">Un link personal con estos {checklist.length} documentos, uno por pantalla. Vence solo y se puede revocar.</p><div className="mt-4 grid gap-1.5">{checklist.map((document, index) => <div key={document.id} className="flex items-center gap-2 text-xs text-slate-600"><span className="w-5 font-bold text-slate-400">{String(index + 1).padStart(2, "0")}</span><span className="min-w-0 flex-1 truncate">{document.shortName || document.name}</span><span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500">{document.type}</span></div>)}</div></div></aside></div>;
}

function AddPersonForm({ onAdd, roles, onOpenChange }) {
  const empty = { name: "", rut: "", email: "", phone: "", address: "", commune: "", role: "" };
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(empty);
  const [touched, setTouched] = useState(false);
  const [step, setStep] = useState(-1);
  const [error, setError] = useState("");
  const problems = validatePersonForm(form);
  const required = ["name", "rut", "email", "address", "commune", "role"];
  const filled = required.filter((key) => !problems[key]).length;
  const complete = filled === required.length && !problems.phone;
  const running = step >= 0;
  const steps = ["Revisando el RUT", "Validando el correo", "Comprobando que no esté duplicada", "Asignando el perfil de documentos"];
  const set = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));
  const toggle = (value) => { setOpen(value); onOpenChange?.(value); };
  const pause = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms));
  async function submit(event) {
    event.preventDefault();
    setTouched(true);
    setError("");
    if (!complete) return;
    for (let index = 0; index < steps.length; index += 1) { setStep(index); await pause(520); }
    const result = await onAdd(form);
    if (result?.ok) { setStep(steps.length); await pause(700); setForm(empty); setTouched(false); setStep(-1); toggle(false); }
    else { setStep(-1); setError(result?.error || "No pudimos guardar a la persona."); }
  }
  if (!open) return <button type="button" onClick={() => toggle(true)} className="btn btn-primary mb-3"><UserPlus size={15} />Agregar persona</button>;
  const field = (key) => cn("h-10 rounded-control border bg-white px-3 text-xs font-medium text-nexo-ink outline-none focus:border-teal-400 disabled:opacity-60", touched && problems[key] ? "border-red-300" : "border-slate-200");
  const note = (key) => touched && problems[key] ? <span className="text-[11px] font-semibold text-red-600">{problems[key]}</span> : null;
  return <form onSubmit={submit} noValidate className="mt-3 grid gap-3 rounded-tile border border-teal-200 bg-teal-50/30 p-4"><div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-sm text-nexo-ink">Datos de la persona</strong><span className="text-xs font-semibold text-teal-700">{filled} de {required.length} campos listos</span></div><div className="h-1.5 overflow-hidden rounded-full bg-teal-100"><div className="h-full rounded-full bg-nexo-teal transition-all duration-500" style={{ width: `${(filled / required.length) * 100}%` }} /></div><fieldset disabled={running} className="grid gap-3 sm:grid-cols-2"><label className="grid gap-1.5 text-xs font-semibold text-slate-500">Nombre completo<input value={form.name} onChange={set("name")} placeholder="Nombre y apellidos" autoComplete="off" className={field("name")} />{note("name")}</label><label className="grid gap-1.5 text-xs font-semibold text-slate-500">RUT<input value={form.rut} onChange={set("rut")} placeholder="12.345.678-5" autoComplete="off" className={field("rut")} />{note("rut")}</label><label className="grid gap-1.5 text-xs font-semibold text-slate-500">Correo<input type="email" value={form.email} onChange={set("email")} placeholder="persona@correo.com" autoComplete="off" className={field("email")} />{note("email")}</label><label className="grid gap-1.5 text-xs font-semibold text-slate-500">Cargo<select value={form.role} onChange={set("role")} className={field("role")}><option value="">Elige un cargo</option>{roles.map((item) => <option key={item} value={item}>{item}</option>)}</select>{note("role")}</label><label className="grid gap-1.5 text-xs font-semibold text-slate-500">Dirección<input value={form.address} onChange={set("address")} placeholder="Calle y número" autoComplete="off" className={field("address")} />{note("address")}</label><label className="grid gap-1.5 text-xs font-semibold text-slate-500">Comuna<input value={form.commune} onChange={set("commune")} placeholder="Comuna" autoComplete="off" className={field("commune")} />{note("commune")}</label><label className="grid gap-1.5 text-xs font-semibold text-slate-500 sm:col-span-2">Teléfono <span className="font-normal text-slate-400">(opcional)</span><input value={form.phone} onChange={set("phone")} placeholder="+56 9 1234 5678" autoComplete="off" className={field("phone")} />{note("phone")}</label></fieldset>{running && <ol className="grid gap-1.5 rounded-control bg-white p-3 text-xs" aria-live="polite">{steps.map((label, index) => <li key={label} className={cn("flex items-center gap-2 transition-opacity duration-300", index > step ? "opacity-30" : "opacity-100")}>{index < step || step >= steps.length ? <CheckCircle2 size={14} className="text-emerald-600" /> : index === step ? <RefreshCcw size={14} className="animate-spin text-teal-600" /> : <span className="h-3.5 w-3.5 rounded-full border border-slate-300" />}<span className={index <= step ? "font-semibold text-nexo-ink" : "text-slate-400"}>{label}</span></li>)}{step >= steps.length && <li className="mt-1 flex items-center gap-2 font-bold text-emerald-700"><BadgeCheck size={15} />Datos listos: ya puedes enviar el link</li>}</ol>}{error && <div role="alert" className="rounded-control bg-red-50 p-2.5 text-xs font-semibold text-red-700">{error}</div>}<div className="flex flex-wrap gap-2"><button type="submit" disabled={running || (touched && !complete)} className="btn btn-primary disabled:cursor-not-allowed disabled:opacity-60">{running ? "Evaluando..." : <><Check size={14} />Evaluar y guardar</>}</button><button type="button" disabled={running} onClick={() => { toggle(false); setTouched(false); setError(""); }} className="btn btn-secondary disabled:opacity-60">Cancelar</button></div></form>;
}

function DbRecord({ title, source, rows }) {
  return <div className="mt-3 rounded-tile border border-emerald-200 bg-emerald-50/50 p-3"><div className="flex items-center gap-2 text-xs font-bold text-emerald-800"><Database size={14} />{title}</div><div className="mt-0.5 text-[11px] text-emerald-700/80">{source}</div><dl className="mt-2 grid gap-1 font-mono text-[11px] text-slate-700">{rows.map(([key, value]) => <div key={key} className="grid grid-cols-[84px_minmax(0,1fr)] gap-2"><dt className="text-slate-400">{key}</dt><dd className="break-words">{value || "—"}</dd></div>)}</dl></div>;
}

function SectionHeading({ number, title, text, badge }) { return <div className="mb-5 flex items-start gap-3"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-control bg-teal-50 text-xs font-bold text-teal-700">{number}</span><div className="min-w-0 flex-1"><h2 className="text-lg font-bold tracking-tight text-nexo-ink">{title}</h2><p className="mt-1 text-sm leading-5 text-slate-400">{text}</p></div>{badge && <span className="whitespace-nowrap rounded-full bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-500">{badge}</span>}</div>; }
function ProfileCard({ profile, selected, onClick }) { const Icon = profile.id === "cocina" ? ChefHat : profile.id === "actualizacion" ? RefreshCcw : profile.id === "atencion" ? Headphones : BriefcaseBusiness; return <button onClick={onClick} className={cn("motion-surface flex min-h-[150px] flex-col items-start rounded-tile border p-3 text-left transition hover:-translate-y-0.5", selected ? "border-teal-300 bg-teal-50/70 shadow-raised shadow-teal-900/5" : "border-slate-200 bg-white hover:border-teal-200 hover:bg-teal-50/30")}><span className="flex w-full items-center justify-between"><span className="grid h-7 w-7 place-items-center rounded-control bg-teal-50 text-teal-700"><Icon size={15} /></span><span className={cn("grid h-4 w-4 place-items-center rounded-full border text-white", selected ? "border-teal-600 bg-teal-600" : "border-slate-300")}>{selected && <Check className="motion-pop" size={10} />}</span></span><strong className="mt-3 text-sm text-nexo-ink">{profile.name}</strong><span className="mt-1 min-h-7 text-xs leading-4 text-slate-400">{profile.description}</span><small className="mt-auto pt-2 text-xs font-semibold leading-4 text-teal-700">{profile.documentIds.length} documentos · {profile.formName}</small></button>; }

function requestState(request, fallback) {
  if (!request) return { label: fallback, filter: fallback.includes("Completo") ? "ready" : fallback.includes("Falta") || fallback.includes("Pendiente") ? "pending" : fallback.includes("revisión") ? "review" : "all" };
  const documents = request.documents || [];
  const pending = documents.some((document) => document.status !== "received");
  const reviewed = documents.some((document) => ["pending_human", "validated", "needs_correction", "correction_requested"].includes(document.reviewStatus));
  if (request.status === "revoked" || request.revokedAt) return { label: "Link revocado", filter: "revoked" };
  if (request.status === "closed") return { label: "Enviado a ingreso", filter: "closed" };
  if (request.expiresAt && new Date(request.expiresAt).getTime() <= Date.now()) return { label: "Link vencido", filter: "expired" };
  if (request.status === "blocked" || request.candidateAccessStatus === "blocked_document_mismatch" || documents.some((document) => document.status?.startsWith("blocked_"))) return { label: "Bloqueado por documento", filter: "blocked" };
  if (request.status === "ready_for_entry") return { label: "Completo para ingreso", filter: "ready" };
  if (reviewed && !pending) return { label: "En revisión humana", filter: "review" };
  if (reviewed) return { label: "En revisión humana", filter: "review" };
  return { label: "Pendiente de documentos", filter: "pending" };
}

function RequestsViewPolished({ requests, people, onOpenPerson, onNew, initialFilter = "all" }) {
  const [activeFilter, setActiveFilter] = useState(initialFilter);
  const [query, setQuery] = useState("");
  useEffect(() => { setActiveFilter(initialFilter); }, [initialFilter]);
  const requestByPerson = latestRequestByPerson(requests);
  const rows = people.map((person) => { const request = requestByPerson.get(person.id); return { ...person, ...requestState(request, person.status), expiresAt: request?.expiresAt, role: request?.role || person.role }; });
  const normalizedQuery = query.trim().toLowerCase();
  const visibleRows = rows.filter((person) => (activeFilter === "all" || person.filter === activeFilter) && [person.name, person.email, person.rut, person.role].some((field) => field.toLowerCase().includes(normalizedQuery)));
  const counts = { all: rows.length, pending: rows.filter((person) => person.filter === "pending").length, review: rows.filter((person) => person.filter === "review").length, blocked: rows.filter((person) => person.filter === "blocked").length, ready: rows.filter((person) => person.filter === "ready").length, closed: rows.filter((person) => person.filter === "closed").length, expired: rows.filter((person) => person.filter === "expired").length, revoked: rows.filter((person) => person.filter === "revoked").length };
  const filters = [["pending", "Pendientes", "bg-orange-500"], ["blocked", "Bloqueadas", "bg-rose-500"], ["review", "Revisión", "bg-amber-500"], ["ready", "Listas", "bg-emerald-500"], ["expired", "Vencidas", "bg-rose-500"]];
  return <div className="animate-fade-up"><PageHeading eyebrow="Solicitudes" title="Solicitudes" description="Filtra por estado y abre cada expediente para resolver el siguiente paso." action={<button className="btn btn-primary" onClick={onNew}><Plus size={15} />Nueva solicitud</button>} /><section className="surface overflow-hidden"><div className="flex flex-col gap-4 border-b border-slate-100 p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><div className="eyebrow">Bandeja documental</div><h2 className="mt-1 text-lg font-bold tracking-tight text-nexo-ink">{counts.all} expedientes registrados</h2></div><span className="text-xs text-slate-400">{visibleRows.length} visibles · actualización en vivo</span></div><div className="flex flex-col gap-2 sm:flex-row"><div className="flex min-h-10 flex-1 items-center gap-2 rounded-md border border-slate-200 bg-slate-50/60 px-3 focus-within:border-teal-400 focus-within:bg-white"><Search size={14} className="text-slate-400" /><input value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Filtrar solicitudes" placeholder="Buscar por nombre, correo, RUT o cargo" className="min-w-0 flex-1 bg-transparent text-sm text-nexo-ink outline-none" />{query && <button aria-label="Limpiar filtro" onClick={() => setQuery("")} className="text-slate-400"><X size={14} /></button>}</div><button onClick={() => { setActiveFilter("all"); setQuery(""); }} className="btn btn-secondary !min-h-10 text-xs"><Filter size={12} />Restablecer</button></div><div className="flex gap-1 overflow-x-auto border-t border-slate-100 pt-3">{[["all", "Todas"], ["pending", "Pendientes"], ["blocked", "Bloqueadas"], ["review", "En revisión"], ["ready", "Listas"], ["closed", "Enviadas"], ["expired", "Vencidas"], ["revoked", "Revocadas"]].map(([key, label]) => <button key={key} aria-pressed={activeFilter === key} onClick={() => setActiveFilter(key)} className={cn("whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-bold transition", activeFilter === key ? "bg-[#173744] text-white" : "text-slate-400 hover:bg-slate-100 hover:text-slate-700")}>{label}<span className="ml-1 opacity-60">{counts[key]}</span></button>)}</div></div>{visibleRows.length ? <div className="px-2 pb-3 sm:px-5 sm:pb-5"><QueueTable people={visibleRows} onOpenPerson={onOpenPerson} /></div> : <div className="mx-5 mb-5 border border-dashed border-slate-200 p-10 text-center"><Search size={20} className="mx-auto text-slate-300" /><strong className="mt-3 block text-xs text-slate-600">No encontramos solicitudes</strong><span className="mt-1 block text-xs text-slate-400">Prueba con otro filtro o limpia la búsqueda.</span></div>}</section></div>;
}

function RequestsView({ requests, people, onOpenPerson, onNew }) {
  const [activeFilter, setActiveFilter] = useState("all");
  const [query, setQuery] = useState("");
  const requestByPerson = latestRequestByPerson(requests);
  const rows = people.map((person) => { const request = requestByPerson.get(person.id); return { ...person, ...requestState(request, person.status), expiresAt: request?.expiresAt, role: request?.role || person.role }; });
  const normalizedQuery = query.trim().toLowerCase();
  const visibleRows = rows.filter((person) => (activeFilter === "all" || person.filter === activeFilter) && [person.name, person.email, person.rut, person.role].some((field) => field.toLowerCase().includes(normalizedQuery)));
  const counts = { all: rows.length, pending: rows.filter((person) => person.filter === "pending").length, review: rows.filter((person) => person.filter === "review").length, ready: rows.filter((person) => person.filter === "ready").length, closed: rows.filter((person) => person.filter === "closed").length, expired: rows.filter((person) => person.filter === "expired").length, revoked: rows.filter((person) => person.filter === "revoked").length };
  const tabs = [["all", "Todas"], ["pending", "Pendientes"], ["review", "En revisión"], ["ready", "Listas"], ["closed", "Enviadas a ingreso"], ["expired", "Vencidas"], ["revoked", "Revocadas"]];
  return <div className="animate-fade-up"><PageHeading eyebrow="Solicitudes" title="Solicitudes" description="Cada link tiene estado, responsable, vencimiento y trazabilidad." action={<button className="btn btn-primary" onClick={onNew}><Plus size={15} />Nueva solicitud</button>} /><section className="surface overflow-hidden p-5"><div className="mb-5 flex flex-col gap-3"><div className="flex flex-wrap items-center justify-between gap-3"><div className="flex gap-1 overflow-x-auto">{tabs.map(([key, label]) => <button key={key} aria-pressed={activeFilter === key} onClick={() => setActiveFilter(key)} className={cn("rounded-control px-3 py-2 text-xs font-semibold transition", activeFilter === key ? "bg-teal-50 text-teal-700" : "text-slate-400 hover:bg-slate-50 hover:text-slate-600")}>{label}<span className="ml-1 opacity-60">{counts[key]}</span></button>)}</div><span className="hidden text-xs text-slate-400 sm:block">{visibleRows.length} de {rows.length} visibles</span></div><div className="flex items-center gap-2 rounded-tile border border-slate-200 bg-slate-50/60 px-3 transition focus-within:border-teal-400 focus-within:ring-4 focus-within:ring-teal-50"><Search size={14} className="text-slate-400" /><input value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Filtrar solicitudes" placeholder="Filtrar por nombre, correo, RUT o cargo" className="h-10 min-w-0 flex-1 bg-transparent text-xs text-nexo-ink outline-none" />{query && <button aria-label="Limpiar filtro" onClick={() => setQuery("")} className="rounded-md p-1 text-slate-400 hover:bg-white hover:text-slate-700"><X size={14} /></button>}<button onClick={() => { setActiveFilter("all"); setQuery(""); }} className="btn btn-secondary !min-h-8 !px-2.5 text-xs"><Filter size={12} />Limpiar</button></div></div>{visibleRows.length ? <QueueTable people={visibleRows} onOpenPerson={onOpenPerson} /> : <div className="rounded-tile border border-dashed border-slate-200 p-10 text-center"><Search size={20} className="mx-auto text-slate-300" /><strong className="mt-3 block text-xs text-slate-600">No encontramos solicitudes</strong><span className="mt-1 block text-xs text-slate-400">Prueba con otro filtro o limpia la búsqueda.</span></div>}</section></div>;
}

const BLANK_PROFILE = Object.freeze({ id: null, name: "", description: "", formName: "", roles: [], documentIds: [], version: "v1.0" });
function ProfilesView({ profiles, documents, agentStatus, onNew: onNewRequest, onSave, onCreate, onTrainAgent }) {
  const [activeId, setActiveId] = useState(profiles[0]?.id);
  const [workspace, setWorkspace] = useState("detail");
  const activeProfile = profiles.find((profile) => profile.id === activeId) || profiles[0];
  const onNew = () => onNewRequest(activeProfile?.id);
  const workspaceRef = useRef(null);
  // El editor y la vista de la persona se abren debajo del catálogo: se lleva la pantalla hasta ellos para que se vean.
  useEffect(() => {
    if (workspace !== "detail") window.setTimeout(() => workspaceRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  }, [workspace]);
  useEffect(() => {
    if (!profiles.some((profile) => profile.id === activeId)) setActiveId(profiles[0]?.id);
  }, [profiles, activeId]);
  return <div className="animate-fade-up"><PageHeading eyebrow="Perfiles documentales" title="Perfiles documentales" description="Cada perfil define los cargos y los documentos que se piden." action={<div className="flex flex-wrap gap-2"><button className="btn btn-secondary" onClick={() => onTrainAgent("criteria")}><Settings2 size={14} />Criterios del agente</button><button className="btn btn-secondary" onClick={() => setWorkspace("new")}><Plus size={15} />Agregar plantilla</button><button className="btn btn-primary" onClick={onNew}><Plus size={15} />Usar un perfil</button></div>} /><div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_330px]"><section className="surface p-5"><div className="mb-5 flex items-center justify-between"><div><div className="eyebrow">Catálogo activo</div><h2 className="mt-1.5 text-lg font-bold tracking-tight text-nexo-ink">Perfiles de la empresa</h2></div><span className="rounded-full bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700">{profiles.length} plantillas</span></div><div className="grid gap-3 sm:grid-cols-2">{profiles.map((profile) => <button key={profile.id} onClick={() => { setActiveId(profile.id); setWorkspace("detail"); }} aria-pressed={activeId === profile.id} className={cn("motion-surface rounded-card border p-4 text-left transition", activeId === profile.id ? "border-teal-300 bg-teal-50/70 shadow-raised shadow-teal-900/5" : "border-slate-200 bg-white hover:border-teal-200 hover:bg-teal-50/30")}><div className="flex items-start justify-between gap-3"><span className="grid h-9 w-9 place-items-center rounded-tile bg-white text-teal-700 shadow-sm"><BriefcaseBusiness size={17} /></span><span className={cn("rounded-full px-2 py-1 text-[11px] font-bold", activeId === profile.id ? "bg-teal-600 text-white" : "bg-slate-100 text-slate-500")}>{profile.status || "Activa"}</span></div><strong className="mt-4 block text-sm text-nexo-ink">{profile.name}</strong><p className="mt-1.5 min-h-9 text-xs leading-4 text-slate-400">{profile.description}</p><div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs"><span className="font-bold text-slate-500">{profile.documentIds.length} documentos</span><span className="font-semibold text-teal-700">{profile.version || "v1.0"}</span></div></button>)}</div></section><aside className="grid gap-4 lg:sticky lg:top-24"><section className="surface p-5"><div className="eyebrow">Detalle del perfil</div><h2 className="mt-2 text-xl font-bold tracking-tight text-nexo-ink">{activeProfile?.formName}</h2><p className="mt-2 text-xs leading-5 text-slate-500">Este panel documenta el alcance que se aplicará al crear una nueva solicitud.</p><div className="mt-5 grid gap-2">{[["Cargos", activeProfile?.roles?.join(" · ")], ["Documentos", `${activeProfile?.documentIds?.length || 0} requisitos`], ["Responsable", activeProfile?.owner || "Reclutamiento"], ["Actualizado", activeProfile?.updatedAt || "Piloto actual"]].map(([label, value]) => <div key={label} className="rounded-tile border border-slate-100 bg-slate-50/60 p-3"><small className="block text-xs text-slate-400">{label}</small><strong className="mt-1 block text-xs leading-4 text-slate-700">{value}</strong></div>)}</div><div className="mt-4 grid gap-2"><button className="btn btn-primary w-full" onClick={onNew}>Crear con este perfil <ArrowRight size={14} /></button><div className="grid grid-cols-2 gap-2"><button className="btn btn-secondary !px-2 text-xs" onClick={() => setWorkspace("edit")}><Pencil size={13} />Editar</button><button className="btn btn-secondary !px-2 text-xs" onClick={() => setWorkspace("preview")}><Eye size={13} />Vista persona</button></div></div></section><section className="surface bg-slate-50 p-5"><AgentStatusCard agentStatus={agentStatus} onTrainAgent={onTrainAgent} /><p className="mt-3 text-xs leading-4 text-slate-500">La plantilla define qué pedir y los controles indican qué revisar antes de habilitar el ingreso.</p></section></aside></div>{workspace !== "detail" && <div ref={workspaceRef} className="scroll-mt-24" />}{workspace === "new" && <ProfileEditor profile={BLANK_PROFILE} isNew documents={documents} onSave={async (nextProfile) => { const created = await onCreate(nextProfile); if (created) { setActiveId(created.id); setWorkspace("detail"); } }} onCancel={() => setWorkspace("detail")} />}{workspace === "edit" && <ProfileEditor profile={activeProfile} documents={documents} onSave={(nextProfile) => { onSave(nextProfile); setWorkspace("detail"); }} onCancel={() => setWorkspace("detail")} />}{workspace === "preview" && <CandidateFlowPreview profile={activeProfile} documents={documents} onClose={() => setWorkspace("detail")} onEdit={() => setWorkspace("edit")} />}</div>;
}

function ProfileEditor({ profile, documents, onSave, onCancel, isNew = false }) {
  const [draft, setDraft] = useState(profile);
  const [rolesText, setRolesText] = useState((profile.roles || []).join("\n"));
  useEffect(() => { setDraft(profile); setRolesText((profile.roles || []).join("\n")); }, [profile]);
  const toggleDocument = (documentId) => setDraft((current) => ({ ...current, documentIds: current.documentIds.includes(documentId) ? current.documentIds.filter((id) => id !== documentId) : [...current.documentIds, documentId] }));
  const save = (event) => {
    event.preventDefault();
    const currentVersion = Number.parseFloat(String(profile.version || "v1.0").replace("v", "")) || 1;
    onSave({ ...draft, roles: rolesText.split("\n").map((role) => role.trim()).filter(Boolean), version: isNew ? "v1.0" : `v${(currentVersion + 0.1).toFixed(1)}`, updatedAt: new Date().toISOString() });
  };
  return <section className="surface mt-5 overflow-hidden"><div className="flex flex-col gap-3 border-b border-slate-100 bg-slate-50/60 p-5 sm:flex-row sm:items-center sm:justify-between"><div><div className="eyebrow">Editor de plantilla</div><h2 className="mt-1.5 text-lg font-bold tracking-tight text-nexo-ink">{isNew ? "Nueva plantilla de postulante" : `Ajusta el alcance de ${profile.name}`}</h2><p className="mt-1 text-xs text-slate-500">{isNew ? "Define el nombre, los cargos y marca los documentos que deberá subir la persona. Queda disponible en «Nueva solicitud»." : "Los cambios aplican a nuevas solicitudes y quedan versionados."}</p></div><button className="btn btn-secondary" onClick={onCancel}><ChevronLeft size={14} />Volver al detalle</button></div><form onSubmit={save} className="grid gap-5 p-5 lg:grid-cols-[.85fr_1.15fr]"><div className="grid content-start gap-4"><label className="grid gap-1.5"><span className="text-xs font-semibold text-slate-600">Nombre visible</span><input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} className="h-10 rounded-control border border-slate-200 px-3 text-xs text-nexo-ink outline-none focus:border-teal-400" /></label><label className="grid gap-1.5"><span className="text-xs font-semibold text-slate-600">Nombre del formulario para la persona</span><input value={draft.formName} onChange={(event) => setDraft({ ...draft, formName: event.target.value })} className="h-10 rounded-control border border-slate-200 px-3 text-xs text-nexo-ink outline-none focus:border-teal-400" /></label><label className="grid gap-1.5"><span className="text-xs font-semibold text-slate-600">Descripción operativa</span><textarea value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} rows="3" className="rounded-control border border-slate-200 px-3 py-2 text-xs leading-5 text-nexo-ink outline-none focus:border-teal-400" /></label><label className="grid gap-1.5"><span className="text-xs font-semibold text-slate-600">Cargos, uno por línea</span><textarea value={rolesText} onChange={(event) => setRolesText(event.target.value)} rows="5" className="rounded-control border border-slate-200 px-3 py-2 text-xs leading-5 text-nexo-ink outline-none focus:border-teal-400" /></label><div className="flex gap-2"><button type="submit" className="btn btn-primary"><Save size={14} />{isNew ? "Crear plantilla" : `Guardar v${(Number.parseFloat(String(profile.version || "v1.0").replace("v", "")) + 0.1).toFixed(1)}`}</button><button type="button" className="btn btn-secondary" onClick={onCancel}>Cancelar</button></div></div><div><div className="mb-3 flex items-center justify-between"><div><div className="eyebrow">Checklist por perfil</div><h3 className="mt-1 text-sm font-bold text-nexo-ink">{draft.documentIds.length} documentos activos</h3></div><span className="text-xs text-slate-400">Selecciona los requisitos que verá la persona.</span></div><div className="grid gap-2 sm:grid-cols-2">{documents.map((document) => { const selected = draft.documentIds.includes(document.id); return <button type="button" key={document.id} aria-pressed={selected} onClick={() => toggleDocument(document.id)} className={cn("flex items-start gap-2.5 rounded-tile border p-3 text-left transition", selected ? "border-teal-200 bg-teal-50/50" : "border-slate-200 bg-white opacity-70 hover:opacity-100")}><span className={cn("mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md border", selected ? "border-teal-600 bg-teal-600 text-white" : "border-slate-300 text-transparent")}><Check size={12} /></span><span className="min-w-0"><strong className="block text-xs leading-4 text-slate-700">{document.shortName}</strong><small className="mt-1 block text-xs leading-4 text-slate-400">{document.rule}</small></span></button>; })}</div></div></form></section>;
}

function CandidateFlowPreview({ profile, documents, onClose, onEdit }) {
  const profileDocuments = profile.documentIds.map((id) => documents.find((document) => document.id === id)).filter(Boolean);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [statuses, setStatuses] = useState({});
  const currentDocument = profileDocuments[currentIndex];
  const received = Object.values(statuses).filter((status) => status === "received").length;
  const markReceived = () => setStatuses((current) => ({ ...current, [currentDocument.id]: "received" }));
  return <section className="surface mt-5 overflow-hidden"><div className="flex flex-col gap-3 border-b border-slate-100 bg-slate-50/60 p-5 sm:flex-row sm:items-center sm:justify-between"><div><div className="eyebrow">Vista de persona · modo prueba</div><h2 className="mt-1.5 text-lg font-bold tracking-tight text-nexo-ink">Así verá {profile.formName}</h2><p className="mt-1 text-xs text-slate-500">Recorre el formulario sin enviar mensajes ni guardar documentos reales.</p></div><div className="flex gap-2"><button className="btn btn-secondary" onClick={onEdit}><Pencil size={14} />Editar plantilla</button><button className="btn btn-secondary" onClick={onClose}><ChevronLeft size={14} />Cerrar vista</button></div></div><div className="grid gap-5 p-5 lg:grid-cols-[240px_minmax(0,1fr)_260px]"><aside className="rounded-tile border border-slate-200 bg-white p-3"><div className="mb-3 flex items-center justify-between"><span className="eyebrow !text-xs">Flujo de carga</span><span className="text-xs font-bold text-slate-400">{received}/{profileDocuments.length}</span></div><div className="grid gap-1.5">{profileDocuments.map((document, index) => <button key={document.id} onClick={() => setCurrentIndex(index)} className={cn("flex items-center gap-2 rounded-control px-2.5 py-2 text-left text-xs transition", currentIndex === index ? "bg-teal-50 font-semibold text-teal-800" : "text-slate-500 hover:bg-slate-50")}><span className={cn("grid h-5 w-5 shrink-0 place-items-center rounded-md text-[11px] font-bold", statuses[document.id] === "received" ? "bg-emerald-100 text-emerald-700" : currentIndex === index ? "bg-teal-600 text-white" : "bg-slate-100 text-slate-400")}>{statuses[document.id] === "received" ? <Check size={11} /> : String(index + 1).padStart(2, "0")}</span><span className="min-w-0 flex-1 truncate">{document.shortName}</span><ChevronDown size={12} className={cn("-rotate-90", currentIndex === index && "text-teal-600")} /></button>)}</div></aside><section className="rounded-card border border-slate-200 bg-[#f8fbfa] p-5 sm:p-7"><div className="mx-auto max-w-[560px]"><div className="flex items-center justify-between"><span className="text-xs font-bold text-teal-700">{profile.formName}</span><span className="rounded-full bg-white px-2.5 py-1 text-xs font-bold text-slate-500">Prueba admin</span></div><div className="mt-7 rounded-card border border-slate-200 bg-white p-5 shadow-sm"><div className="flex items-center gap-3"><span className="grid h-9 w-9 place-items-center rounded-tile bg-teal-50 text-teal-700"><FileText size={17} /></span><div><div className="eyebrow !text-[11px]">Documento {currentIndex + 1} de {profileDocuments.length}</div><h3 className="mt-1 text-lg font-bold text-nexo-ink">{currentDocument?.name}</h3></div></div><p className="mt-4 text-sm leading-5 text-slate-500">{currentDocument?.rule}</p><div className="mt-5 grid place-items-center rounded-tile border border-dashed border-slate-300 bg-slate-50 py-10"><UploadCloud size={25} className="text-teal-600" /><strong className="mt-3 text-xs text-teal-800">Carga tu archivo aquí</strong><small className="mt-1 text-xs text-slate-500">{currentDocument?.type.includes("JPG") ? "JPG o PNG" : "PDF"}</small></div><div className="mt-5 flex flex-wrap justify-between gap-2"><button className="btn btn-secondary !min-h-9 !px-3 text-xs" disabled={currentIndex === 0} onClick={() => setCurrentIndex((index) => Math.max(0, index - 1))}><ChevronLeft size={13} />Anterior</button><button className="btn btn-primary !min-h-9 !px-3 text-xs" onClick={markReceived}>{statuses[currentDocument?.id] === "received" ? "Documento recibido" : "Simular carga"}<Play size={12} /></button><button className="btn btn-secondary !min-h-9 !px-3 text-xs" disabled={currentIndex === profileDocuments.length - 1} onClick={() => setCurrentIndex((index) => Math.min(profileDocuments.length - 1, index + 1))}>Siguiente <ArrowRight size={13} /></button></div></div></div></section><aside className="grid content-start gap-3"><div className="rounded-tile border border-slate-200 bg-white p-4"><div className="eyebrow !text-xs">Panel de prueba</div><h3 className="mt-1.5 text-sm font-bold text-nexo-ink">Qué se valida</h3><div className="mt-4 grid gap-3">{[["Formato", currentDocument?.type.includes("JPG") ? "JPG / PNG" : "PDF"], ["Requisito", "Legibilidad y vigencia"], ["Estado", statuses[currentDocument?.id] === "received" ? "Recibido" : "Pendiente"]].map(([label, value]) => <div key={label} className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2 text-xs last:border-0 last:pb-0"><span className="text-slate-400">{label}</span><strong className="text-right text-slate-700">{value}</strong></div>)}</div></div><div className="rounded-tile border border-slate-200 bg-slate-50 p-4 text-xs leading-4 text-slate-500"><strong className="block text-xs text-teal-800">Resultado del flujo</strong><span className="mt-1 block">La persona avanza documento por documento y conserva los archivos correctos si uno requiere corrección.</span></div></aside></div></section>;
}

function PeopleViewPolished({ people, requests, onOpenPerson, onStartPerson }) {
  const [query, setQuery] = useState("");
  const [onlyDisability, setOnlyDisability] = useState(false);
  const requestByPerson = latestRequestByPerson(requests);
  const visiblePeople = people
    .filter((person) => [person.name, person.email, person.rut, person.role].some((field) => field.toLowerCase().includes(query.trim().toLowerCase())))
    .filter((person) => !onlyDisability || person.hasDisability);
  const linkedPeople = people.filter((person) => requestByPerson.has(person.id)).length;
  const readyPeople = people.filter((person) => requestState(requestByPerson.get(person.id), person.status).filter === "ready").length;
  const disabilityCount = people.filter((person) => person.hasDisability).length;
  return <div className="animate-fade-up"><PageHeading eyebrow="Personas" title="Personas" description="Busca a una persona y abre su expediente o inicia una solicitud." action={<button className="btn btn-primary" onClick={() => onStartPerson(people[0]?.id)}><Plus size={15} />Nueva solicitud</button>} /><div className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4"><Metric value={people.length} label="Personas registradas" note="Base disponible" tone="neutral" /><Metric value={linkedPeople} label="Con expediente" note="Solicitudes activas o cerradas" tone="positive" /><Metric value={people.length - linkedPeople} label="Sin solicitud" note="Disponibles para iniciar" tone="warning" /><Metric value={readyPeople} label="Listas para ingreso" note="Documentación completa" tone="positive" /></div><section className="surface overflow-hidden"><div className="flex flex-col gap-4 border-b border-slate-100 p-5 sm:flex-row sm:items-end sm:justify-between"><div><div className="eyebrow">Directorio operativo</div><h2 className="mt-1 text-lg font-bold tracking-tight text-nexo-ink">Personas y expedientes</h2><p className="mt-1 text-xs text-slate-400">{visiblePeople.length} de {people.length} personas visibles</p></div><div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center"><button type="button" aria-pressed={onlyDisability} onClick={() => setOnlyDisability((value) => !value)} className={cn("flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md border px-3 text-xs font-bold transition", onlyDisability ? "border-teal-600 bg-teal-50 text-teal-700" : "border-slate-200 bg-white text-slate-500 hover:border-slate-300")}><Accessibility size={14} />Con discapacidad{disabilityCount > 0 && <span className={cn("ml-0.5 rounded-full px-1.5 py-0.5 text-[11px]", onlyDisability ? "bg-teal-600 text-white" : "bg-slate-100 text-slate-500")}>{disabilityCount}</span>}</button><div className="flex w-full items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 focus-within:border-teal-400 focus-within:bg-white sm:w-72"><Search size={14} className="text-slate-400" /><input value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Buscar personas" placeholder="Nombre, correo, RUT o cargo" className="h-9 min-w-0 flex-1 bg-transparent text-xs text-nexo-ink outline-none" />{query && <button aria-label="Limpiar búsqueda" onClick={() => setQuery("")} className="text-slate-400"><X size={14} /></button>}</div></div></div>{visiblePeople.length ? <div className="overflow-x-auto px-2 pb-3 sm:px-5 sm:pb-5"><table className="w-full min-w-[760px] text-left"><thead><tr className="border-b border-slate-100 text-xs font-bold text-slate-400"><th className="px-2 py-3">Persona</th><th className="py-3">Cargo</th><th className="py-3">Expediente</th><th className="py-3">Última actividad</th><th className="py-3" /></tr></thead><tbody>{visiblePeople.map((person) => { const request = requestByPerson.get(person.id); const state = requestState(request, "Sin solicitud"); return <tr key={person.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50/70"><td className="px-2 py-3"><div className="flex items-center gap-2.5"><Avatar initials={person.initials} small /><span><strong className="flex items-center gap-1.5 text-sm text-nexo-ink">{person.name}{person.hasDisability && <span title={person.accommodationNotes || "Persona con discapacidad — requiere ajustes razonables (Ley 21.015)"} className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-1.5 py-0.5 text-[11px] font-bold text-teal-700"><Accessibility size={11} />Ajustes razonables</span>}</strong><small className="mt-1 block text-xs text-slate-400">{person.email} · {person.rut}</small></span></div></td><td className="text-xs text-slate-600">{person.role}</td><td><StatusPill status={state.label} /></td><td className="text-xs text-slate-400">{request?.audit?.length ? formatDateTime(request.audit[request.audit.length - 1].at) : "Sin actividad"}</td><td className="text-right">{request ? <button onClick={() => onOpenPerson(person.id)} className="text-xs font-semibold text-teal-700">Abrir expediente <ArrowRight size={13} className="ml-1 inline" /></button> : <button onClick={() => onStartPerson(person.id)} className="text-xs font-semibold text-teal-700">Crear solicitud <ArrowRight size={13} className="ml-1 inline" /></button>}</td></tr>; })}</tbody></table></div> : <div className="mx-5 mb-5 border border-dashed border-slate-200 p-10 text-center"><UsersRound size={22} className="mx-auto text-slate-300" /><strong className="mt-3 block text-xs text-slate-600">No encontramos personas</strong><span className="mt-1 block text-xs text-slate-400">Prueba con otro nombre, correo, RUT o cargo.</span></div>}</section></div>;
}

function PeopleView({ people, requests, onOpenPerson, onStartPerson }) {
  const [query, setQuery] = useState("");
  const requestByPerson = latestRequestByPerson(requests);
  const normalizedQuery = query.trim().toLowerCase();
  const visiblePeople = people.filter((person) => [person.name, person.email, person.rut, person.role].some((field) => field.toLowerCase().includes(normalizedQuery)));
  const linkedPeople = people.filter((person) => requestByPerson.has(person.id)).length;
  const availablePeople = people.length - linkedPeople;
  return <div className="animate-fade-up"><PageHeading eyebrow="Personas" title="Personas" description="Busca a una persona y abre su expediente o inicia una solicitud." action={<button className="btn btn-primary" onClick={() => onStartPerson(people[0]?.id)}><Plus size={15} />Nueva solicitud</button>} /><div className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4"><Metric value={people.length} label="Personas registradas" note="Base disponible" tone="neutral" /><Metric value={linkedPeople} label="Con solicitud" note="Expedientes activos o cerrados" tone="positive" /><Metric value={availablePeople} label="Sin solicitud" note="Disponibles para iniciar" tone="warning" /><Metric value={people.filter((person) => requestByPerson.get(person.id)?.status === "ready_for_entry").length} label="Listas para ingreso" note="Documentación completa" tone="positive" /></div><section className="surface overflow-hidden p-5"><div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div><div className="eyebrow">Directorio</div><h2 className="mt-1.5 text-lg font-bold tracking-tight text-nexo-ink">Personas y expedientes</h2></div><div className="flex w-full items-center gap-2 rounded-control border border-slate-200 bg-slate-50 px-3 sm:w-80"><Search size={14} className="text-slate-400" /><input value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Buscar personas" placeholder="Nombre, correo, RUT o cargo" className="h-9 min-w-0 flex-1 bg-transparent text-sm text-nexo-ink outline-none" />{query && <button aria-label="Limpiar búsqueda" onClick={() => setQuery("")} className="text-slate-400"><X size={14} /></button>}</div></div>{visiblePeople.length ? <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left"><thead><tr className="border-b border-slate-100 text-xs font-bold text-slate-400"><th className="pb-3 pl-2">Persona</th><th className="pb-3">Cargo</th><th className="pb-3">Expediente</th><th className="pb-3">Actualización</th><th className="pb-3" /></tr></thead><tbody>{visiblePeople.map((person) => { const request = requestByPerson.get(person.id); const state = requestState(request, "Sin solicitud"); return <tr key={person.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50/70"><td className="py-3 pl-2"><div className="flex items-center gap-2.5"><Avatar initials={person.initials} small /><span><strong className="block text-sm text-nexo-ink">{person.name}</strong><small className="mt-1 block text-xs text-slate-400">{person.email} · {person.rut}</small></span></div></td><td className="text-xs text-slate-600">{person.role}</td><td><StatusPill status={state.label} /></td><td className="text-xs text-slate-400">{request?.audit?.length ? formatDateTime(request.audit[request.audit.length - 1].at) : "Sin actividad"}</td><td className="text-right">{request ? <button onClick={() => onOpenPerson(person.id)} className="text-xs font-semibold text-teal-700">Abrir expediente <ArrowRight size={13} className="ml-1 inline" /></button> : <button onClick={() => onStartPerson(person.id)} className="text-xs font-semibold text-teal-700">Crear solicitud <ArrowRight size={13} className="ml-1 inline" /></button>}</td></tr>; })}</tbody></table></div> : <div className="rounded-control border border-dashed border-slate-200 p-10 text-center"><UsersRound size={22} className="mx-auto text-slate-300" /><strong className="mt-3 block text-xs text-slate-600">No encontramos personas</strong><span className="mt-1 block text-xs text-slate-400">Prueba con otro nombre, correo, RUT o cargo.</span></div>}<div className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-4 text-xs text-slate-400"><span className="grid h-4 w-4 place-items-center rounded bg-slate-100 font-bold text-slate-500">i</span><span>Una persona puede tener un expediente activo. Las solicitudes y correcciones se administran desde su detalle.</span></div></section></div>;
}

function ReportsView({ requests, stats }) {
  const documents = requests.flatMap((request) => request.documents || []);
  const reviewed = documents.filter((document) => ["validated", "needs_correction", "correction_requested"].includes(document.reviewStatus)).length;
  const corrections = documents.filter((document) => ["needs_correction", "correction_requested"].includes(document.reviewStatus)).length;
  const readyRate = requests.length ? Math.round((stats.readyRequests / requests.length) * 100) : 0;
  const handedOff = requests.filter((request) => request.status === "closed").length;
  const reportRows = [
    ["Solicitudes listas", stats.readyRequests, "Sin documentos pendientes ni observaciones", "bg-emerald-500"],
    ["Entregadas a ingreso", handedOff, "Handoff registrado sin duplicar", "bg-teal-500"],
    ["En revisión", requests.filter((request) => request.status === "human_review" || (request.documents || []).some((document) => document.reviewStatus === "pending_human")).length, "Requieren una decisión de Reclutamiento", "bg-amber-500"],
    ["Con observaciones", corrections, "Documentos que deben volver a cargarse", "bg-orange-500"],
    ["Documentos revisados", reviewed, "Con una decisión registrada", "bg-teal-500"],
  ];
  return <div className="animate-fade-up"><PageHeading eyebrow="Indicadores" title="Indicadores" description="Estado documental de la cola actual." action={<span className="text-xs font-semibold text-slate-400">Acumulado actual</span>} /><div className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4"><Metric value={stats.activeRequests} label="Solicitudes activas" note="Pendientes de cierre" tone="positive" /><Metric value={`${readyRate}%`} label="Tasa de expedientes listos" note="Sobre la cola actual" tone="positive" /><Metric value={corrections} label="Correcciones abiertas" note="Requieren seguimiento" tone="warning" /><Metric value={handedOff} label="Entregadas a ingreso" note="Handoff registrado" tone="positive" /></div><div className="grid items-start gap-5 lg:grid-cols-[1.25fr_.75fr]"><section className="surface p-5"><PanelHeading eyebrow="Estado de la operación" title="Dónde poner el foco" /><div className="grid gap-4">{reportRows.map(([label, value, note, tone]) => <div key={label} className="flex items-center gap-3"><span className={cn("h-2 w-2 shrink-0 rounded-full", tone)} /><div className="min-w-0 flex-1"><div className="flex items-center justify-between gap-3"><strong className="text-sm text-slate-700">{label}</strong><b className="text-sm text-nexo-ink">{value}</b></div><div className="mt-1 flex items-center gap-3"><div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100"><span className={cn("block h-full rounded-full", tone)} style={{ width: `${Math.min(100, (value / Math.max(requests.length, documents.length, 1)) * 100)}%` }} /></div><small className="w-48 text-right text-xs text-slate-400">{note}</small></div></div></div>)}</div></section><section className="surface p-5"><PanelHeading eyebrow="Criterio de éxito" title="Qué debe mejorar" /><div className="grid gap-3">{[["01", "Menos documentos faltantes", "El candidato recibe una lista clara y completa."], ["02", "Menos reprocesos", "Las observaciones quedan asociadas a un archivo."], ["03", "Más velocidad", "El expediente llega ordenado a ingreso."]].map(([number, title, text]) => <div key={number} className="flex gap-3 border-b border-slate-100 pb-3 last:border-0 last:pb-0"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-control bg-slate-100 text-xs font-bold text-slate-500">{number}</span><span><strong className="block text-sm text-slate-700">{title}</strong><small className="mt-1 block text-xs leading-4 text-slate-400">{text}</small></span></div>)}</div></section></div></div>;
}

// Reglas que aplica hoy el agente, a partir de los criterios guardados (panel "Criterios del agente").
function activeRules(criteria = {}) {
  const validity = criteria.validity_scope === "all_documents" ? "Todo documento con fecha de emisión: máximo 30 días." : "Antecedentes emitidos hace máximo 30 días.";
  const idCard = { front_only: "Cédula: basta el anverso; sin reverso pasa con aviso.", any_readable: "Cédula: cualquier copia legible." }[criteria.identity_format] || "Cédula: anverso y reverso; sin reverso se bloquea.";
  const health = { manual_always: "Siempre revisión manual.", provider_only: "Basta identificar FONASA o ISAPRE." }[criteria.health_certificate] || "ISAPRE sin porcentaje del plan pasa con aviso.";
  return [["Formato", "PDF para documentos; JPG o PNG para fotografías."], ["Vigencia", validity], ["Identidad", `El RUT, si el documento lo trae, y el nombre deben corresponder a la persona. ${idCard}`], ["Salud", health], ["Revisión", "Toda decisión final queda en manos de Reclutamiento."]];
}


// Módulo «Criterios del agente»: preguntas con opciones fijas, agrupadas por tema. Cada elección se guarda al instante
// (POST /agent/training) y el agente la aplica en la siguiente carga de documentos.
const effectTags = { agent: ["Cambia la lectura del agente", "bg-teal-50 text-teal-700"], record: ["Solo registro", "bg-slate-100 text-slate-600"], handoff: ["Cambia el envío a ingreso", "bg-sky-50 text-sky-700"], fixed: ["Fijo: decide una persona", "bg-amber-50 text-amber-700"] };
function AgentCriteriaView({ onNotify }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState("");
  useEffect(() => {
    let mounted = true;
    apiRequest("/agent/training").then((response) => { if (mounted) setData(response); }).catch((failure) => { if (mounted) setError(failure.message || "No pudimos leer los criterios."); });
    return () => { mounted = false; };
  }, []);
  async function save(answers, key) {
    setSaving(key);
    try {
      const response = await apiRequest("/agent/training", { method: "POST", body: JSON.stringify({ answers, actor: "recruitment" }) });
      setData((current) => ({ ...current, training: response.training }));
      onNotify?.("Criterio guardado. El agente lo aplica desde la próxima carga.");
    } catch (failure) {
      onNotify?.(failure.message || "No pudimos guardar el criterio.");
    } finally { setSaving(""); }
  }
  if (error) return <div className="animate-fade-up"><PageHeading eyebrow="Criterios del agente" title="Criterios del agente" description="Reglas que aplica el agente al leer los documentos." /><div className="surface p-5 text-sm text-red-700">{error}</div></div>;
  if (!data) return <div className="animate-fade-up"><PageHeading eyebrow="Criterios del agente" title="Criterios del agente" description="Reglas que aplica el agente al leer los documentos." /><div className="surface p-5 text-sm text-slate-500">Cargando criterios…</div></div>;
  const answers = data.training?.answers || {};
  const defaults = data.defaults || { validity_scope: "antecedents_only", identity_format: "front_back_color", health_certificate: "plan_percentage", confidence_level: "standard", validity_days: "30", human_review: "flag_human", handoff_payload: "candidate_documents", profile_scope: "full_profile" };
  const questions = data.questions || [];
  const categories = [...new Set(questions.map((question) => question.category))];
  const changed = questions.filter((question) => answers[question.id] && answers[question.id] !== defaults[question.id]).length;
  return <div className="animate-fade-up">
    <PageHeading eyebrow="Criterios del agente" title="Criterios del agente" description="Elige cómo se comporta el agente al leer cada documento. Son opciones fijas: no se crean reglas libres, y la decisión final siempre es de una persona." action={<button disabled={Boolean(saving) || !Object.keys(answers).length} onClick={() => save({}, "reset")} className="btn btn-secondary disabled:opacity-50"><RefreshCcw size={14} />Restablecer valores por defecto</button>} />
    <div className="mb-5 grid gap-3 sm:grid-cols-3">
      <div className="surface p-4"><div className="eyebrow !text-[11px]">Criterios</div><strong className="mt-1 block text-2xl text-nexo-ink">{questions.length}</strong><small className="text-xs text-slate-500">en {categories.length} temas</small></div>
      <div className="surface p-4"><div className="eyebrow !text-[11px]">Distintos al valor por defecto</div><strong className="mt-1 block text-2xl text-nexo-ink">{changed}</strong><small className="text-xs text-slate-500">el resto usa el comportamiento original</small></div>
      <div className="surface p-4"><div className="eyebrow !text-[11px]">Último cambio</div><strong className="mt-1 block text-sm text-nexo-ink">{data.training?.updatedAt ? new Date(data.training.updatedAt).toLocaleString("es-CL") : "Sin cambios"}</strong><small className="text-xs text-slate-500">{data.training?.updatedAt ? `por ${data.training.actor === "recruitment" ? "Reclutamiento" : data.training.actor}` : "se aplican los valores por defecto"}</small></div>
    </div>
    {categories.map((category) => <section key={category} className="mb-5"><h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-500">{category}</h3><div className="grid gap-4">{questions.filter((question) => question.category === category).map((question) => {
      const current = answers[question.id] || defaults[question.id];
      const [tagLabel, tagClass] = effectTags[question.effect] || effectTags.record;
      return <div key={question.id} className="surface p-5"><div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><strong className="block text-base text-nexo-ink">{question.title}</strong><p className="mt-1 text-sm text-slate-500">{question.prompt}</p></div><span className={cn("rounded-full px-2.5 py-1 text-[11px] font-bold", tagClass)}>{tagLabel}</span></div>
        <div className="mt-4 grid gap-2 sm:grid-cols-3">{question.options.map((option) => { const active = current === option.id; return <button key={option.id} type="button" disabled={option.disabled || Boolean(saving) || question.effect === "fixed"} onClick={() => save({ ...answers, [question.id]: option.id }, question.id)} className={cn("rounded-tile border p-3 text-left transition disabled:cursor-not-allowed", active ? "border-teal-500 bg-teal-50/60 ring-2 ring-teal-100" : "border-slate-200 bg-white hover:border-teal-300 disabled:opacity-60")}><span className="flex items-center justify-between gap-2 text-sm font-semibold text-nexo-ink">{option.label}{active && <Check size={14} className="text-teal-700" />}</span><small className="mt-1 block text-xs leading-4 text-slate-500">{option.description}</small>{defaults[question.id] === option.id && <small className="mt-2 inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500">Por defecto</small>}</button>; })}</div>
        <p className="mt-3 text-xs text-slate-400"><strong className="text-slate-500">Qué cambia:</strong> {question.effectLabel} <span className="ml-1">· Fuente: {question.source}</span>{saving === question.id && <span className="ml-2 font-semibold text-teal-700">Guardando…</span>}</p></div>;
    })}</div></section>)}
  </div>;
}

function SettingsView({ integrations, agentStatus, onGuide }) {
  return <div className="animate-fade-up"><PageHeading eyebrow="Configuración" title="Configuración" description="Políticas de la operación y estado de los conectores." action={<button onClick={onGuide} className="btn btn-secondary">Ver guía <HelpCircle size={14} /></button>} /><div className="grid items-start gap-5 lg:grid-cols-2"><section className="surface p-5"><PanelHeading eyebrow="Recepción documental" title="Reglas activas" /><div className="divide-y divide-slate-100">{activeRules(integrations?.criteria).map(([title, text]) => <div key={title} className="flex gap-3 py-3 first:pt-0 last:pb-0"><CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-600" /><span><strong className="block text-sm text-slate-700">{title}</strong><small className="mt-1 block text-xs leading-4 text-slate-500">{text}</small></span></div>)}</div></section><section className="surface p-5"><PanelHeading eyebrow="Conectores" title="Estado de los servicios" /><ServiceList services={integrations?.services} /></section><section className="surface p-5"><PanelHeading eyebrow="Link de la persona" title="Política de acceso" /><div className="grid grid-cols-2 gap-3">{[["Duración", "7 días"], ["Carga máxima", "10 MB"], ["Canal inicial", "Correo"], ["Acceso vencido", "Bloqueado"]].map(([label, value]) => <div key={label} className="rounded-control border border-slate-200 bg-slate-50 p-3"><small className="block text-xs text-slate-400">{label}</small><strong className="mt-1 block text-sm text-slate-700">{value}</strong></div>)}</div></section><section className="surface p-5"><PanelHeading eyebrow="Lectura y controles" title="Versión operativa" /><div className="flex items-start gap-3"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-control bg-slate-100 text-slate-600"><ClipboardCheck size={16} /></span><div><strong className="block text-sm text-slate-700">Controles documentales {agentStatus?.version || "v0.1.0"}</strong><p className="mt-1 text-xs leading-5 text-slate-500">El sistema prepara datos y observaciones para acelerar la revisión. No habilita ingresos por sí solo.</p></div></div></section></div></div>;
}

function ReviewView({ person, request, agentStatus, onTrainAgent, requestAction, onRemind, onRevoke, onResend, onBack, onApprove, onHandoff, onRequestCorrection, onHumanReview, reviewingDocumentId }) {
  const reviewDocuments = request?.documents || getDocumentsForProfile("operativo");
  const received = reviewDocuments.filter((document) => document.status === "received").length;
  const total = reviewDocuments.length || 14;
  const missing = reviewDocuments.filter((document) => document.status !== "received").length;
  const alerts = reviewDocuments.filter((document) => ["needs_correction", "correction_requested"].includes(document.reviewStatus));
  const blockedDocuments = reviewDocuments.filter((document) => document.status?.startsWith("blocked_"));
  const isBlocked = request?.status === "blocked" || request?.candidateAccessStatus === "blocked_document_mismatch" || blockedDocuments.length > 0;
  const humanReviewPending = reviewDocuments.filter((document) => document.status === "received" && document.reviewStatus !== "validated").length;
  const pendingApproval = reviewDocuments.filter((document) => document.status === "received" && document.reviewStatus === "pending_human");
  const [bulkRunning, setBulkRunning] = useState(false);
  async function approveAll() {
    setBulkRunning(true);
    try { for (const document of pendingApproval) await onHumanReview(document.id, "approved"); } finally { setBulkRunning(false); }
  }
  const isReady = request?.status === "ready_for_entry";
  const isClosed = request?.status === "closed";
  const isRevoked = request?.status === "revoked" || Boolean(request?.revokedAt);
  const isExpired = request?.expiresAt && new Date(request.expiresAt).getTime() <= Date.now();
  const isLinkUnavailable = isRevoked || isExpired;
  const currentStage = isClosed ? "closed" : isBlocked ? "blocked" : isReady ? "ready" : missing === 0 ? "review" : "pending";
  return <div className="animate-fade-up">
    <PageHeading eyebrow="Revisión humana" title="Revisión humana" description="Revisa cada archivo, resuelve observaciones y habilita los expedientes completos." action={<button onClick={onBack} className="btn btn-secondary"><ArrowLeft size={14} />Ver solicitudes</button>} />
    <MiniStageStepper currentStage={currentStage} />
    <section className="surface mb-5 flex flex-col items-start justify-between gap-4 p-5 sm:flex-row sm:items-center">
      <div className="flex items-center gap-4"><Avatar initials={person.initials} large /><div><div className="eyebrow">Expediente · {isRevoked ? "Link revocado" : isExpired ? "Link vencido" : "Activo"}</div><h2 className="mt-1 flex items-center gap-2 text-xl font-bold tracking-tight text-nexo-ink">{person.name}{person.hasDisability && <span title={person.accommodationNotes || "Persona con discapacidad — requiere ajustes razonables (Ley 21.015)"} className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2 py-0.5 text-xs font-bold text-teal-700"><Accessibility size={12} />Ajustes razonables</span>}</h2><p className="mt-1 text-sm text-slate-500">{request?.role || person.role} · {person.email} · {person.rut}</p>{person.hasDisability && person.accommodationNotes && <p className="mt-1.5 flex items-start gap-1.5 text-xs leading-4 text-teal-700"><Accessibility size={13} className="mt-0.5 shrink-0" />{person.accommodationNotes}</p>}</div></div>
      <div className="flex flex-col items-start gap-2 sm:items-end"><span className={cn("rounded-full px-2.5 py-1.5 text-xs font-semibold", isClosed ? "bg-emerald-50 text-emerald-700" : isLinkUnavailable ? "bg-slate-100 text-slate-600" : isBlocked ? "bg-rose-50 text-rose-700" : isReady ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700")}>{isClosed ? "Enviado a ingreso" : isRevoked ? "Link revocado" : isExpired ? "Link vencido" : isBlocked ? "Bloqueado por documento" : isReady ? "Listo para ingreso" : "◌ Revisión humana pendiente"}</span>{isClosed ? <button disabled className="btn btn-secondary cursor-default opacity-70">Enviado a ingreso <Check size={15} /></button> : <button disabled={missing > 0 || alerts.length > 0 || humanReviewPending > 0 || isLinkUnavailable || isBlocked || Boolean(requestAction)} onClick={isReady ? onHandoff : onApprove} className="btn btn-primary disabled:cursor-not-allowed disabled:opacity-45">{requestAction === "handoff" ? "Enviando..." : isReady ? "Enviar a ingreso" : "Marcar listo para ingreso"} {requestAction === "handoff" ? <RefreshCcw size={15} className="animate-spin" /> : <BadgeCheck size={15} />}</button>}</div>
    </section>
    <RequestLinkActions request={request} requestAction={requestAction} onRemind={onRemind} onRevoke={onRevoke} onResend={onResend} />
    {alerts.length > 0 && <section role="alert" className={cn("mb-5 rounded-tile border border-slate-200 bg-white p-4 shadow-hairline", isBlocked ? "" : "")}><div className="flex items-start gap-3"><span className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-control text-white", isBlocked ? "bg-rose-600" : "bg-amber-500")}><AlertTriangle size={16} /></span><div className="min-w-0 flex-1"><strong className="block text-xs text-nexo-ink">{isBlocked ? "Proceso pausado: hay un documento que no corresponde" : `Hay ${alerts.length} documento${alerts.length === 1 ? "" : "s"} que requieren acción`}</strong><p className="mt-1 text-xs leading-5 text-slate-600">{isBlocked ? "La persona no puede cargar otros requisitos. Debe reemplazar el archivo observado antes de continuar." : "Solicita nuevamente solo los archivos observados. El resto del expediente permanece válido."}</p><div className="mt-3 flex flex-wrap gap-2">{alerts.map((document) => <button key={document.id} onClick={() => onRequestCorrection(document.id)} className={cn("rounded-control border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold", isBlocked ? "text-rose-700" : "text-amber-700")}>{document.shortName} · {document.status?.startsWith("blocked_") ? "Bloqueo activo" : document.reviewStatus === "correction_requested" ? "Solicitada" : "Solicitar corrección"}</button>)}</div></div></div></section>}
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(270px,.75fr)]">
      <section className="surface p-5"><PanelHeading eyebrow="Checklist" title={received + "/" + total + " documentos recibidos"} action={<div className="flex items-center gap-3">{pendingApproval.length > 0 && <button disabled={Boolean(reviewingDocumentId) || bulkRunning} onClick={approveAll} className="btn btn-primary !min-h-9 !px-3 text-xs disabled:opacity-60"><CheckCheck size={14} />{bulkRunning ? "Aprobando..." : `Aprobar los ${pendingApproval.length} pendientes`}</button>}<span className="motion-pop grid h-11 w-11 place-items-center rounded-full border-[5px] border-teal-50 border-t-teal-600 text-xs font-bold text-teal-700">{Math.round((received / total) * 100)}%</span></div>} /><div>{reviewDocuments.map((document) => <ReviewRow key={document.id} requestId={request?.id} document={document} onRequestCorrection={onRequestCorrection} onHumanReview={onHumanReview} reviewing={reviewingDocumentId === document.id} />)}</div></section>
      <section className="surface p-5"><div className="eyebrow">Resumen de controles</div><h2 className="mt-2 text-lg font-bold tracking-tight text-nexo-ink">El expediente se decide aquí</h2><div className="mt-4"><AgentStatusCard agentStatus={agentStatus} onTrainAgent={onTrainAgent} /></div><div className="mt-5 grid gap-4"><Validation icon={ScanText} title="Lectura del documento" text="Nombre, RUT, fechas y tipo de documento" tone="blue" /><Validation icon={Check} title="Formato y legibilidad" text="PDF o imagen según requisito" tone="success" /><Validation icon={AlertTriangle} title="Vigencia y diferencias" text="Antecedentes: máximo 30 días" tone="warning" /><Validation icon={UserCheck} title="Confirmación obligatoria" text="Reclutamiento confirma siempre" tone="blue" /></div><div className="mt-6 rounded-control bg-teal-50 p-3 text-xs leading-4 text-slate-500"><strong className="block text-xs text-teal-800">Resumen para ingreso</strong><span className="mt-1 block">{missing === 0 && alerts.length === 0 && humanReviewPending === 0 ? "Expediente completo, revisado y sin alertas. Puede pasar a procesamiento de ingreso." : `${missing > 0 ? `${missing} documento${missing === 1 ? "" : "s"} pendiente${missing === 1 ? "" : "s"}. ` : ""}${alerts.length > 0 ? `${alerts.length} alerta${alerts.length === 1 ? "" : "s"}. ` : ""}${humanReviewPending > 0 ? `${humanReviewPending} documento${humanReviewPending === 1 ? "" : "s"} esperan aprobación humana.` : "Completa las cargas y resuelve las alertas antes de habilitar el ingreso."}`}</span></div></section>
    </div>
  </div>;
}
// Respaldo del envío: si el WhatsApp no llega, Reclutamiento copia el link público y lo pasa por otro medio.
// Si el navegador no deja escribir en el portapapeles, el link queda visible para copiarlo a mano.
function CopyCandidateLink({ token }) {
  const [state, setState] = useState("idle");
  const link = `${window.location.origin}/candidate/${token}`;
  const copy = () => navigator.clipboard.writeText(link).then(() => { setState("copied"); window.setTimeout(() => setState("idle"), 2000); }).catch(() => setState("manual"));
  if (state === "manual") return <input readOnly value={link} onFocus={(event) => event.target.select()} aria-label="Link del candidato" className="min-h-9 w-full rounded-control border border-slate-200 px-2 text-xs text-slate-600 sm:w-72" />;
  return <button onClick={copy} className="btn btn-secondary !min-h-9 !px-3 text-xs">{state === "copied" ? <Check size={13} /> : <Copy size={13} />}{state === "copied" ? "Link copiado" : "Copiar link"}</button>;
}

function RequestLinkActions({ request, requestAction, onRemind, onRevoke, onResend }) {
  if (request?.status === "closed") return <section className="surface mb-5 flex items-center gap-3 p-4"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-control bg-emerald-100 text-emerald-700"><Check size={15} /></span><div><strong className="block text-xs text-emerald-900">Expediente entregado a ingreso</strong><span className="mt-1 block text-xs leading-4 text-emerald-900/65">La solicitud quedó cerrada en Reclutamiento y conserva su trazabilidad.</span></div></section>;
  const isRevoked = request?.status === "revoked" || Boolean(request?.revokedAt);
  const isExpired = request?.expiresAt && new Date(request.expiresAt).getTime() <= Date.now();
  const isUnavailable = isRevoked || isExpired;
  return <section className="surface mb-5 flex flex-col gap-3 border-slate-200/80 p-4 sm:flex-row sm:items-center sm:justify-between"><div className="flex items-start gap-2.5"><span className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-control", isUnavailable ? "bg-slate-100 text-slate-600" : "bg-teal-50 text-teal-700")}>{isUnavailable ? <LockKeyhole size={15} /> : <Send size={15} />}</span><div><strong className="block text-xs text-slate-700">{isRevoked ? "El enlace está bloqueado" : isExpired ? "El enlace venció" : "Gestiona el enlace del candidato"}</strong><span className="mt-1 block text-xs leading-4 text-slate-400">{isUnavailable ? "Genera un enlace nuevo para que la persona pueda continuar." : `Vence ${request?.expiresAt ? formatDate(request.expiresAt) : "según la política definida"}.`}</span></div></div><div className="flex flex-wrap gap-2">{!isUnavailable && request?.token && <CopyCandidateLink token={request.token} />}<button disabled={Boolean(requestAction)} onClick={isUnavailable ? onResend : onRemind} className="btn btn-secondary !min-h-9 !px-3 text-xs disabled:cursor-wait disabled:opacity-55">{requestAction === (isUnavailable ? "resend" : "remind") ? <RefreshCcw size={13} className="animate-spin" /> : isUnavailable ? <RefreshCcw size={13} /> : <Send size={13} />}{requestAction === (isUnavailable ? "resend" : "remind") ? isUnavailable ? "Generando..." : "Preparando..." : isRevoked ? "Reenviar link" : isExpired ? "Renovar link" : "Recordar"}</button>{!isUnavailable && <button disabled={Boolean(requestAction)} onClick={onRevoke} className="btn !min-h-9 !border-slate-200 !bg-white !px-3 text-xs font-semibold !text-slate-600 hover:!border-slate-300 hover:!bg-slate-50 disabled:cursor-wait disabled:opacity-55"><LockKeyhole size={13} />Revocar link</button>}</div></section>;
}
function ReviewRow({ requestId, document, onRequestCorrection, onHumanReview, reviewing }) {
  const [fileError, setFileError] = useState(null);
  const hasFile = requestId && document.storage?.status === "stored";
  const openFile = () => { setFileError(null); openDocumentFile(requestId, document.id).catch((error) => setFileError(error.message)); };
  const received = document.status === "received";
  const correction = ["needs_correction", "correction_requested"].includes(document.reviewStatus);
  const reviewPending = received && !correction && document.reviewStatus !== "validated";
  const extracted = document.extracted;
  // Avisos del agente que no bloquean: Reclutamiento los tiene que ver al revisar.
  const reviewNotes = (document.alerts || []).filter((alert) => ["missing_back_review", "confidence_review", "health_plan_review", "manual_by_criteria", "ai_unavailable"].includes(alert.code));
  return <div className={cn("border-t py-3", correction ? "border-slate-100" : "border-slate-100")}>
    <div className="flex items-center gap-2.5"><span className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-control text-xs font-bold", correction ? "bg-amber-500 text-white" : received ? "motion-check bg-emerald-600 text-white" : "bg-slate-100 text-slate-400")}>{correction ? <AlertTriangle size={13} /> : received ? <Check size={13} /> : <span className="h-2 w-2 rounded-full border-[1.5px] border-slate-400" />}</span><span className="min-w-0 flex-1"><strong className="block text-xs text-slate-700">{document.shortName || document.name}</strong><small className={cn("mt-1 block text-xs", correction ? "text-orange-600" : received ? "text-emerald-600" : "text-slate-400")}>{correction ? document.reviewStatus === "correction_requested" ? "Corrección solicitada" : "Observación detectada" : received ? "Recibido · revisión humana pendiente" : "Pendiente de carga"}</small></span><span className="hidden max-w-[185px] text-xs leading-4 text-slate-400 md:block">{document.rule}</span>{hasFile && <button onClick={openFile} className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-teal-700"><Eye size={12} />Ver archivo</button>}{correction ? <button onClick={() => onRequestCorrection(document.id)} className="text-xs font-semibold text-orange-700">{document.reviewStatus === "correction_requested" ? "Solicitada" : "Solicitar corrección"} <ArrowRight size={12} className="ml-1 inline" /></button> : reviewPending ? <button disabled={reviewing} onClick={() => onHumanReview(document.id, "approved")} className="inline-flex min-w-[62px] items-center justify-end text-xs font-semibold text-teal-700 disabled:cursor-wait disabled:opacity-60">{reviewing ? <><RefreshCcw size={12} className="animate-spin" />Revisando</> : <>Aprobar <Check size={12} className="ml-1 inline" /></>}</button> : <span className="text-xs font-bold text-slate-400">{received ? "Validado" : "Esperando"}</span>}</div>
    {(correction || extracted || document.securityScan || reviewNotes.length > 0) && <div className="ml-8 mt-2 flex flex-wrap items-center gap-2 rounded-control bg-slate-50 px-2.5 py-2 text-xs text-slate-500">{extracted?.name && <span><strong className="text-slate-700">Nombre:</strong> {extracted.name}</span>}{extracted?.rut && <span><strong className="text-slate-700">RUT:</strong> {extracted.rut}</span>}{extracted?.issueDate && <span><strong className="text-slate-700">Emitido:</strong> {extracted.issueDate}</span>}{extracted?.confidence && <span className="text-teal-700"><strong>Confianza:</strong> {extracted.confidence}%</span>}{document.securityScan?.status && <span className="text-slate-600"><strong>Seguridad:</strong> {document.securityScan.status === "queued_for_scan" ? "Sin escaneo de seguridad configurado" : document.securityScan.status === "adapter_pending" ? "Proveedor de seguridad sin conectar" : document.securityScan.status}</span>}{correction && <span className="w-full text-orange-700"><strong>Observación:</strong> {document.correctionMessage || document.alert}</span>}{!correction && reviewNotes.map((note) => <span key={note.code} className="w-full text-amber-800"><strong>Para revisar:</strong> {note.message}</span>)}</div>}
    {fileError && <p role="alert" className="ml-8 mt-2 text-xs text-orange-700">{fileError}</p>}
    <AgentCheckList checks={document.analysis?.agent?.checks} />
  </div>;
}
function AgentCheckList({ checks }) { if (!checks?.length) return null; return <div className="ml-8 mt-2 flex flex-wrap gap-1.5">{checks.map((item) => <span key={item.id} title={item.detail} className="flex items-center gap-1.5 rounded-tile border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-600"><span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", item.status === "passed" ? "bg-emerald-500" : item.status === "alert" ? "bg-rose-500" : item.status === "review" ? "bg-amber-500" : "bg-slate-300")} />{item.label}: {item.status === "passed" ? "OK" : item.status === "alert" ? "Alerta" : item.status === "review" ? "Revisar" : item.status === "not_evaluated" ? "Sin verificar" : "Revisar"}</span>)}</div>; }
function Validation({ icon: Icon, title, text, tone }) { return <div className="flex items-start gap-2.5"><span className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-control text-sm", tone === "success" ? "bg-emerald-50 text-emerald-600" : tone === "warning" ? "bg-orange-50 text-orange-600" : "bg-blue-50 text-blue-600")}><Icon size={13} /></span><span><strong className="block text-sm text-slate-700">{title}</strong><small className="mt-1 block text-xs text-slate-400">{text}</small></span></div>; }

const PRIVACY_CHECKS = [
  ["dataProcessing", "Autorizo a la empresa a tratar mis datos personales y los documentos que suba, solo con fines de selección e incorporación laboral, según la Ley 19.628 sobre protección de la vida privada."],
  ["automatedReview", "Entiendo que un sistema automático lee mis documentos para revisar que correspondan a lo pedido, y que la decisión final la toma una persona de Reclutamiento."],
];

// Primera pantalla del link: sin las dos autorizaciones no se ve la carga y la API responde 428 a cualquier archivo.
export function PrivacyConsentGate({ personName, onAccept, onBack }) {
  const [checked, setChecked] = useState({ dataProcessing: false, automatedReview: false });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const ready = PRIVACY_CHECKS.every(([key]) => checked[key]);
  const firstName = String(personName || "").trim().split(/\s+/)[0];
  async function accept() {
    if (!ready || saving) return;
    setSaving(true);
    setError("");
    try {
      await onAccept(checked);
    } catch (acceptError) {
      setError(acceptError?.message || "No pudimos guardar tu autorización. Intenta de nuevo.");
      setSaving(false);
    }
  }
  const facts = [
    ["Qué datos", "Tu nombre, RUT y correo, y los documentos que subas (certificados, cédula, currículum)."],
    ["Para qué", "Solo para revisar tu documentación de ingreso a la empresa. No se usan para publicidad ni se entregan a terceros con otros fines."],
    ["Quién los ve", "El equipo de Reclutamiento de la empresa y los proveedores tecnológicos que hacen funcionar esta plataforma."],
    ["Cuánto tiempo", "Mientras dure tu proceso de ingreso."],
    ["Tus derechos", "Puedes pedir acceso, corrección o eliminación de tus datos, y retirar esta autorización cuando quieras."],
  ];
  return <div data-tour="candidate-view" className="flex min-h-screen flex-col bg-slate-50">
    <header className="sticky top-0 z-10 flex min-h-[60px] items-center justify-between gap-4 border-b border-slate-200 bg-white px-4">
      <Brand compact />
      {onBack && <button onClick={onBack} className="btn btn-secondary !min-h-8 !px-3 text-xs">Vista de reclutamiento <ArrowRight size={13} /></button>}
    </header>
    <main className="flex flex-1 justify-center px-4 py-8">
      <section className="surface w-full max-w-md p-6">
        <span className="grid h-10 w-10 place-items-center rounded-tile bg-teal-50 text-teal-700"><ShieldCheck size={20} /></span>
        <h1 className="mt-4 text-xl font-bold tracking-tight text-nexo-ink">{firstName ? `Hola, ${firstName}. ` : ""}Antes de subir tus documentos</h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">Necesitamos tu autorización para usar tus datos personales durante tu proceso de ingreso.</p>
        <dl className="mt-5 divide-y divide-slate-100 rounded-control border border-slate-200 bg-white">
          {facts.map(([title, text]) => <div key={title} className="px-3 py-2.5"><dt className="text-xs font-bold text-slate-700">{title}</dt><dd className="mt-0.5 text-xs leading-5 text-slate-500">{text}</dd></div>)}
        </dl>
        <div className="mt-5 space-y-3">
          {PRIVACY_CHECKS.map(([key, text]) => <label key={key} className="flex cursor-pointer items-start gap-3 rounded-control border border-slate-200 bg-white p-3 text-sm leading-5 text-slate-700 hover:border-slate-300">
            <input type="checkbox" name={key} checked={checked[key]} onChange={(event) => setChecked((current) => ({ ...current, [key]: event.target.checked }))} className="mt-0.5 h-4 w-4 shrink-0 accent-teal-700" />
            <span>{text}</span>
          </label>)}
        </div>
        <a href="/privacidad" target="_blank" rel="noreferrer" className="mt-4 inline-block text-xs font-semibold text-teal-700 underline">Leer la política de privacidad completa</a>
        {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
        <button type="button" onClick={accept} disabled={!ready || saving} className="btn btn-primary mt-5 w-full disabled:cursor-not-allowed disabled:opacity-55">{saving ? "Guardando..." : "Aceptar y continuar"}</button>
        <p className="mt-3 text-center text-xs leading-5 text-slate-400">Si no aceptas, no podrás subir documentos. Puedes cerrar esta página y contactar a Reclutamiento.</p>
      </section>
    </main>
  </div>;
}

export function CandidateUploadWizard({ person, request, profile, onBack, onUpload, uploadingDocumentId }) {
  const baseRequestDocuments = request?.documents || getDocumentsForProfile(profile.id);
  const linkExpired = request?.expiresAt && new Date(request.expiresAt).getTime() <= Date.now();
  const linkUnavailable = request?.status === "revoked" || Boolean(request?.revokedAt) || linkExpired;
  if (linkUnavailable) return <CandidateUnavailable onBack={onBack} revoked={request?.status === "revoked" || Boolean(request?.revokedAt)} />;

  const globallyBlocked = request?.candidateAccessStatus === "blocked_document_mismatch" || request?.status === "blocked";
  const blockingDoc = baseRequestDocuments.find((document) => document.id === request?.blockingDocumentId) || baseRequestDocuments.find((document) => document.status?.startsWith("blocked_"));
  const requestDocuments = baseRequestDocuments.map((document) => ({ ...document, candidateBlocked: globallyBlocked && document.id !== blockingDoc?.id, blockingDocument: globallyBlocked && document.id === blockingDoc?.id }));

  const total = requestDocuments.length;
  const receivedCount = requestDocuments.filter((document) => document.status === "received").length;
  const forcedIndex = globallyBlocked ? requestDocuments.findIndex((document) => document.blockingDocument) : -1;
  const firstPendingIndex = requestDocuments.findIndex((document) => document.status !== "received");

  const [activeIndex, setActiveIndex] = useState(() => (forcedIndex >= 0 ? forcedIndex : firstPendingIndex >= 0 ? firstPendingIndex : total));
  const [justUploadedId, setJustUploadedId] = useState(null);
  const activeDocument = activeIndex < total ? requestDocuments[activeIndex] : null;

  // Un mismatch detectado por el agente bloquea TODO el expediente (regla existente,
  // no la excepción "saltear y volver" que se pidió en el diseño) — si aparece, salta ahí y se queda.
  useEffect(() => {
    if (forcedIndex >= 0 && activeIndex !== forcedIndex) setActiveIndex(forcedIndex);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [forcedIndex]);

  // Avanza solo cuando ESTE paso terminó de subirse recién ahora (justUploadedId),
  // nunca al volver a revisar un paso ya recibido — ahí se espera un tap en "Continuar".
  useEffect(() => {
    if (globallyBlocked || !justUploadedId || !activeDocument) return undefined;
    if (activeDocument.id !== justUploadedId || activeDocument.status !== "received") return undefined;
    const timer = window.setTimeout(() => {
      setJustUploadedId(null);
      setActiveIndex((current) => Math.min(current + 1, total));
    }, 1900);
    return () => window.clearTimeout(timer);
  }, [justUploadedId, activeDocument?.status, activeDocument?.id, total, globallyBlocked]);

  function handleStepUpload(documentId, file) {
    setJustUploadedId(documentId);
    onUpload(documentId, file);
  }

  const goBack = () => setActiveIndex((current) => Math.max(current - 1, 0));
  const skip = () => setActiveIndex((current) => Math.min(current + 1, total));
  const jumpTo = (index) => setActiveIndex(index);

  return <div data-tour="candidate-view" className="flex min-h-screen flex-col bg-slate-50">
    <header className="sticky top-0 z-10 flex min-h-[60px] items-center justify-between gap-4 border-b border-slate-200 bg-white px-4">
      <Brand compact />
      {onBack && <button onClick={onBack} className="btn btn-secondary !min-h-8 !px-3 text-xs">Vista de reclutamiento <ArrowRight size={13} /></button>}
    </header>
    {!globallyBlocked && <div className="border-b border-slate-200 bg-white px-4 py-3">
      <div className="mx-auto flex max-w-md items-center justify-between text-xs font-bold text-slate-500">
        <span>{activeIndex < total ? `Paso ${activeIndex + 1} de ${total}` : "Resumen"}</span>
        <span className="text-teal-700">{receivedCount} de {total} completos</span>
      </div>
      <div className="mx-auto mt-2 h-1.5 max-w-md overflow-hidden rounded-full bg-slate-100">
        <span className="motion-progress block h-full rounded-full bg-nexo-teal transition-all duration-500" style={{ width: `${total ? Math.round((receivedCount / total) * 100) : 0}%` }} />
      </div>
    </div>}
    <main className="flex flex-1 items-start justify-center px-4 pb-8 pt-6 sm:items-center sm:py-8">
      {activeIndex >= total
        ? <CandidateWizardSummary key="summary" person={person} requestDocuments={requestDocuments} onJump={jumpTo} />
        : <CandidateWizardStep key={activeDocument?.id ?? activeIndex} document={activeDocument} index={activeIndex} total={total} person={person} onUpload={handleStepUpload} uploading={uploadingDocumentId === activeDocument?.id} onBackStep={activeIndex > 0 && !globallyBlocked ? goBack : null} onSkip={!globallyBlocked && activeDocument?.status !== "received" ? skip : null} onContinue={activeDocument?.status === "received" ? skip : null} />}
    </main>
  </div>;
}

function CandidateWizardStep({ document, index, total, person, onUpload, uploading, onBackStep, onSkip, onContinue }) {
  const received = document.status === "received";
  const correction = ["needs_correction", "correction_requested"].includes(document.reviewStatus) || document.status?.startsWith("blocked_");
  const locked = Boolean(document.candidateBlocked);
  const blockingDocument = Boolean(document.blockingDocument);
  const accept = document.type.includes("JPG") ? ".jpg,.jpeg,.png" : ".pdf";
  const tone = locked ? "slate" : blockingDocument ? "red" : correction ? "orange" : received ? "emerald" : "teal";
  const toneClasses = { slate: "bg-slate-100 text-slate-400", red: "bg-rose-600 text-white", orange: "bg-amber-500 text-white", emerald: "bg-emerald-600 text-white", teal: "bg-teal-50 text-teal-600" };

  return <section className="motion-pop w-full max-w-md rounded-card border border-slate-200 bg-white p-6 shadow-hairline">
    {index === 0 && !received && <p className="mb-4 text-center text-xs leading-5 text-slate-500">Hola, {person.name.split(" ")[0]}. Completemos tu documentación un paso a la vez.</p>}
    <div className="text-center">
      <span className={cn("mx-auto grid h-14 w-14 place-items-center rounded-card transition-colors", toneClasses[tone], received && !correction && "motion-check")}>{locked ? <LockKeyhole size={24} /> : blockingDocument || correction ? <AlertTriangle size={24} /> : received ? <Check size={24} /> : <FileText size={24} />}</span>
      <div className="eyebrow mt-4">Documento {index + 1} de {total}</div>
      <h1 className="mt-1 text-lg font-bold leading-5 tracking-tight text-nexo-ink">{document.name}</h1>
      <p className="mt-2 text-xs leading-5 text-slate-500">{document.rule}</p>
    </div>
    {blockingDocument && <div role="alert" className="mt-5 flex items-start gap-3 rounded-tile border border-slate-200 bg-white p-3 text-left shadow-hairline"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-rose-600 text-white"><AlertTriangle size={13} /></span><span className="min-w-0 flex-1 text-xs leading-4 text-slate-600"><strong className="block text-xs text-nexo-ink">Proceso pausado: reemplazo obligatorio</strong>{document.correctionMessage || "El archivo no corresponde al requisito."}</span></div>}
    {locked && <div className="mt-5 flex items-start gap-3 rounded-tile border border-slate-200 bg-white p-3 text-left shadow-hairline"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-400"><LockKeyhole size={13} /></span><span className="min-w-0 flex-1 text-xs leading-4 text-slate-500">Este documento queda bloqueado hasta que se corrija el documento observado.</span></div>}
    {correction && !blockingDocument && !locked && <div role="alert" className="mt-5 flex items-start gap-3 rounded-tile border border-slate-200 bg-white p-3 text-left shadow-hairline"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-amber-500 text-white"><AlertTriangle size={13} /></span><span className="min-w-0 flex-1 text-xs leading-4 text-slate-600"><strong className="block text-xs text-nexo-ink">Corrección solicitada</strong>{document.correctionMessage || document.alert || "Revisa la legibilidad y vigencia del archivo."}</span></div>}
    {received && !correction && <div className="motion-pop mt-5 flex items-center justify-center gap-2.5 rounded-tile border border-slate-200 bg-white p-3 text-center shadow-hairline"><span className="motion-check grid h-6 w-6 shrink-0 place-items-center rounded-full bg-emerald-600 text-white"><Check size={13} /></span><span className="text-xs leading-4 text-slate-600"><strong className="block text-xs text-nexo-ink">Recibido</strong>Quedará en revisión de Reclutamiento.</span></div>}
    <div className="mt-6">
      {!locked && <>
        <input id={"wizard-file-" + document.id} className="hidden" type="file" accept={accept} disabled={uploading} onChange={(event) => { const file = event.target.files?.[0]; if (file) onUpload(document.id, file); event.target.value = ""; }} />
        <label htmlFor={"wizard-file-" + document.id} aria-disabled={uploading} className={cn("btn w-full !min-h-11 cursor-pointer", uploading ? "pointer-events-none cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400" : blockingDocument ? "btn-primary" : received ? "btn-secondary" : "btn-primary")}>
          {uploading ? <><RefreshCcw size={14} className="animate-spin" />Analizando...</> : blockingDocument ? "Reemplazar documento" : correction ? "Cargar nuevamente" : received ? <><RefreshCcw size={13} className="mr-1 inline" />Cambiar archivo</> : <><UploadCloud size={14} className="mr-1 inline" />Subir archivo</>}
        </label>
      </>}
      {locked && <button disabled className="btn btn-secondary w-full !min-h-11 cursor-not-allowed opacity-60">Bloqueado</button>}
    </div>
    {(onBackStep || onSkip || onContinue) && <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4 text-xs font-bold">
      {onBackStep ? <button onClick={onBackStep} className="flex items-center gap-1 text-slate-500 hover:text-slate-700"><ChevronLeft size={14} />Atrás</button> : <span />}
      {onContinue ? <button onClick={onContinue} className="flex items-center gap-1 text-teal-700 hover:text-teal-800">Continuar<ChevronRight size={14} /></button> : onSkip ? <button onClick={onSkip} className="flex items-center gap-1 text-slate-400 hover:text-slate-600">Más tarde<ChevronRight size={14} /></button> : <span />}
    </div>}
  </section>;
}

function CandidateWizardSummary({ person, requestDocuments, onJump }) {
  const completed = requestDocuments.filter((document) => document.status === "received");
  const pending = requestDocuments.filter((document) => document.status !== "received");
  const allDone = pending.length === 0;
  return <section className="motion-pop w-full max-w-md overflow-hidden rounded-card border border-slate-200 bg-white p-6 shadow-hairline">
    <div className="text-center">
      <span className={cn("mx-auto grid h-14 w-14 place-items-center rounded-card", allDone ? "bg-emerald-600 text-white" : "bg-teal-50 text-teal-600")}>{allDone ? <CheckCircle2 size={26} /> : <ClipboardList size={24} />}</span>
      <div className="eyebrow mt-4">Resumen</div>
      <h1 className="mt-1 text-lg font-bold tracking-tight text-nexo-ink">{allDone ? `¡Listo, ${person.name.split(" ")[0]}!` : "Revisa lo que falta"}</h1>
      <p className="mt-2 text-xs leading-5 text-slate-500">{allDone ? "Cargaste todos los documentos. Reclutamiento revisará tu expediente." : `${completed.length} de ${requestDocuments.length} completos.`}</p>
    </div>
    <div className="mt-6 grid max-h-[360px] gap-2 overflow-y-auto">
      {requestDocuments.map((document, index) => { const done = document.status === "received"; return <button key={document.id} onClick={() => onJump(index)} className={cn("flex w-full min-w-0 items-center gap-3 rounded-tile border border-slate-200 bg-white p-2.5 text-left transition", !done && "hover:border-teal-200 hover:bg-teal-50/30")}><span className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-control", done ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-400")}>{done ? <Check size={14} /> : <FileText size={14} />}</span><span className="min-w-0 flex-1"><strong className="block truncate text-xs text-slate-700">{document.name}</strong><small className="text-xs text-slate-400">{done ? "Recibido" : "Pendiente"}</small></span>{!done && <span className="shrink-0 text-xs font-semibold text-teal-700">Completar <ChevronRight size={11} className="inline" /></span>}</button>; })}
    </div>
    {!allDone && <p className="mt-5 border-t border-slate-100 pt-4 text-center text-xs leading-4 text-slate-400">Tu progreso se guarda. Puedes volver cuando tengas los documentos que faltan.</p>}
  </section>;
}

function CandidateUnavailable({ onBack, revoked }) { return <div className="min-h-screen bg-slate-50"><header className="flex min-h-[78px] items-center justify-between border-b border-slate-200/80 bg-white/90 px-4 shadow-sm shadow-slate-200/20 sm:px-[6vw]"><Brand compact /><span className="flex items-center gap-1.5 text-xs text-slate-500"><LockKeyhole size={12} className="text-slate-500" />Acceso protegido</span></header><main className="grid min-h-[calc(100vh-78px)] place-items-center px-4 py-12"><section className="surface w-full max-w-md p-8 text-center shadow-hairline"><span className="mx-auto grid h-14 w-14 place-items-center rounded-card bg-slate-100 text-slate-500"><LockKeyhole size={24} /></span><div className="eyebrow mt-5">Link no disponible</div><h1 className="mt-2 text-2xl font-bold tracking-tight text-nexo-ink">Este enlace ya no está disponible</h1><p className="mx-auto mt-3 max-w-sm text-xs leading-5 text-slate-500">{revoked ? "Reclutamiento revocó este enlace para proteger el expediente." : "El plazo de este enlace terminó y ya no permite cargar documentos."} Solicita a RR. HH. un nuevo acceso para continuar.</p><button onClick={onBack} className="btn btn-secondary mt-6 w-full">Volver a la vista de Reclutamiento <ArrowRight size={14} /></button></section></main></div>; }

const AGENT_PROCESSING_STEPS = [
  { icon: UploadCloud, label: "Subiendo archivo", desc: "Enviando tu documento de forma segura" },
  { icon: ScanText, label: "Extrayendo información", desc: "El agente lee el documento con IA" },
  { icon: UserCheck, label: "Verificando identidad", desc: "Compara los datos con tu perfil" },
  { icon: ShieldCheck, label: "Validando reglas del documento", desc: "Revisa vigencia, formato y legibilidad" },
];

export function AgentProcessingOverlay({ documentName, phase, message, onDismiss, checks = [], extracted = null }) {
  const [stepIndex, setStepIndex] = useState(0);
  const settled = phase !== "processing";

  useEffect(() => {
    if (settled || stepIndex >= AGENT_PROCESSING_STEPS.length - 1) return undefined;
    const timer = window.setTimeout(() => setStepIndex((current) => current + 1), 620);
    return () => window.clearTimeout(timer);
  }, [stepIndex, settled]);

  useEffect(() => {
    if (phase !== "success") return undefined;
    const timer = window.setTimeout(onDismiss, checks.length ? 4500 : 1700);
    return () => window.clearTimeout(timer);
  }, [phase, onDismiss, checks.length]);

  const result = phase === "success" ? { icon: CheckCircle2, tone: "emerald", label: "Documento recibido", desc: "Quedará en revisión de Reclutamiento." }
    : phase === "blocked" ? { icon: AlertTriangle, tone: "orange", label: "Necesita corrección", desc: message || "El documento no cumple un requisito. Revisa el detalle e inténtalo de nuevo." }
    : phase === "error" ? { icon: AlertTriangle, tone: "rose", label: "No pudimos procesar el archivo", desc: message || "Intenta nuevamente en unos segundos." }
    : null;

  return <div className="fixed inset-0 z-50 grid place-items-end bg-[#0b2230]/55 sm:place-items-center sm:p-4">
    <section role="dialog" aria-modal="true" aria-labelledby="agent-processing-title" className="motion-pop w-full max-w-sm rounded-t-2xl border border-slate-200 bg-white p-5 shadow-overlay sm:rounded-card">
      <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-tile bg-teal-600 text-white"><Sparkles size={17} /></span>
        <div className="min-w-0 flex-1">
          <div className="eyebrow !text-[11px]">Nexo Document Agent</div>
          <h2 id="agent-processing-title" className="truncate text-sm font-bold text-nexo-ink">{documentName}</h2>
        </div>
      </div>
      <div className="mt-4 grid gap-1">
        {AGENT_PROCESSING_STEPS.map((step, index) => {
          const Icon = step.icon;
          const state = settled || index < stepIndex ? "done" : index === stepIndex ? "active" : "pending";
          return <div key={step.label} className={cn("flex items-center gap-3 rounded-tile p-2.5 transition", state === "active" && "bg-teal-50/70")}>
            <span className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-control transition", state === "done" ? "motion-check bg-emerald-600 text-white" : state === "active" ? cn("motion-pulse bg-teal-600 text-white", index === 1 && "motion-scanline") : "bg-slate-100 text-slate-300")}>
              {state === "done" ? <Check size={15} /> : <Icon size={15} />}
            </span>
            <span className="min-w-0 flex-1">
              <strong className={cn("block text-xs leading-4", state === "pending" ? "text-slate-400" : "text-slate-700")}>{step.label}</strong>
              {state === "active" && <small className="mt-0.5 block text-xs leading-4 text-teal-700">{step.desc}</small>}
            </span>
            {state === "active" && <span className="motion-shimmer h-1.5 w-10 shrink-0 rounded-full bg-teal-100" />}
          </div>;
        })}
        {settled && checks.length > 0 && <div className="motion-pop mt-1 rounded-tile border border-slate-200 bg-slate-50/70 p-3"><div className="eyebrow !text-[11px]">Lo que verificó el agente</div><div className="mt-2 grid gap-1.5">{checks.map((check) => <div key={check.id || check.label} className="flex items-start gap-2 text-xs"><span className={cn("mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full text-white", check.status === "passed" ? "bg-emerald-600" : check.status === "failed" ? "bg-rose-600" : "bg-amber-500")}>{check.status === "passed" ? <Check size={10} /> : <AlertTriangle size={9} />}</span><span className="min-w-0 flex-1"><strong className="text-slate-700">{check.label}</strong>{check.detail ? <span className="text-slate-500"> · {check.detail}</span> : null}</span></div>)}</div>{extracted && Object.entries(extracted).filter(([, value]) => typeof value === "string" || typeof value === "number").slice(0, 4).length > 0 && <div className="mt-2 border-t border-slate-200 pt-2 text-[11px] text-slate-500">{Object.entries(extracted).filter(([, value]) => typeof value === "string" || typeof value === "number").slice(0, 4).map(([key, value]) => <div key={key} className="flex justify-between gap-2"><span>{key}</span><strong className="truncate text-slate-700">{String(value)}</strong></div>)}</div>}</div>}
        {result && <div className={cn("motion-pop mt-1 flex items-start gap-3 rounded-tile border border-slate-200 bg-white p-3 shadow-hairline", result.tone === "emerald" ? "" : result.tone === "orange" ? "" : "")}>
          <span className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-control text-white", result.tone === "emerald" ? "motion-check bg-emerald-600" : result.tone === "orange" ? "bg-amber-500" : "bg-rose-600")}>
            <result.icon size={16} />
          </span>
          <span className="min-w-0 flex-1">
            <strong className="block text-xs text-nexo-ink">{result.label}</strong>
            <span className="mt-1 block text-xs leading-4 text-slate-600">{result.desc}</span>
          </span>
        </div>}
      </div>
      {(phase === "blocked" || phase === "error") && <button onClick={onDismiss} className="btn btn-secondary mt-4 w-full !min-h-9 text-xs">Entendido</button>}
    </section>
  </div>;
}

function trainingFilenameFromScenario(value) {
  const scenario = String(value || "").toLowerCase();
  if (scenario.includes("equivocado") || scenario.includes("no corresponde") || scenario.includes("otro documento")) return "documento-equivocado.pdf";
  if (scenario.includes("vencid") || scenario.includes("30 días") || scenario.includes("30 dias")) return "certificado-vencido.pdf";
  if (scenario.includes("nombre distinto") || scenario.includes("rut distinto") || scenario.includes("otra persona")) return "nombre-distinto.pdf";
  if (scenario.includes("malware") || scenario.includes("virus") || scenario.includes("infectado")) return "archivo-malware.pdf";
  if (scenario.includes("ilegible") || scenario.includes("borros") || scenario.includes("reverso")) return "reverso-faltante.pdf";
  return "training-document.pdf";
}

const trainingDecisionLabels = {
  approved: "Aprobado",
  needs_correction: "Pedir corrección",
  human_review: "Revisión humana",
};

function AgentTrainingCaseLab({ agentStatus, onClose }) {
  const [cases, setCases] = useState([]);
  const [selectedDocumentId, setSelectedDocumentId] = useState(documents[0]?.id);
  const [title, setTitle] = useState("Cédula ilegible por el reverso");
  const [scenario, setScenario] = useState("La persona carga un PDF donde el anverso se ve, pero el reverso no permite leer los datos.");
  const [reviewerNote, setReviewerNote] = useState("Solicitar nuevamente ambos lados a color y con buena resolución.");
  const [expectedDecision, setExpectedDecision] = useState("needs_correction");
  const [simulation, setSimulation] = useState(null);
  const [running, setRunning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const selectedDocument = documents.find((document) => document.id === selectedDocumentId) || documents[0];
  const simulationFilename = trainingFilenameFromScenario(scenario);

  useEffect(() => {
    apiRequest("/agent/training/cases").then((response) => setCases(response.cases || [])).catch(() => setNotice("La base de casos no está disponible todavía."));
  }, []);

  const runCase = async () => {
    if (!selectedDocument) return;
    setRunning(true);
    try {
      const response = await apiRequest("/agent/simulate", { method: "POST", body: JSON.stringify({ personId: "camila", documentId: selectedDocument.id, filename: simulationFilename, mimeType: selectedDocument.type.includes("JPG") ? "image/jpeg" : "application/pdf", fileSize: 180000 }) });
      setSimulation(response.analysis);
      setNotice("Caso ejecutado. Compara la decisión esperada con la evidencia detectada.");
    } catch (error) {
      setNotice(error.message || "No pudimos ejecutar el caso.");
    } finally {
      setRunning(false);
    }
  };

  const saveCase = async () => {
    if (!simulation || !selectedDocument) return;
    setSaving(true);
    try {
      const response = await apiRequest("/agent/training/cases", { method: "POST", body: JSON.stringify({ personId: "camila", documentId: selectedDocument.id, filename: simulationFilename, title, scenario, reviewerNote, expectedDecision, mimeType: selectedDocument.type.includes("JPG") ? "image/jpeg" : "application/pdf", fileSize: 180000, actor: "recruitment" }) });
      setCases(response.cases || []);
      setNotice("Caso guardado en la base de entrenamiento.");
    } catch (error) {
      setNotice(error.message || "No pudimos guardar el caso.");
    } finally {
      setSaving(false);
    }
  };

  const actualDecision = simulation?.status === "blocked" || simulation?.status === "needs_correction" ? "needs_correction" : "human_review";
  return <div className="fixed inset-0 z-50 grid place-items-center bg-[#102b38]/55 p-3"><section role="dialog" aria-modal="true" aria-labelledby="agent-training-title" className="flex max-h-[94vh] w-full max-w-[1280px] flex-col overflow-hidden rounded-control border border-slate-200 bg-white shadow-overlay"><header className="flex flex-col gap-3 border-b border-slate-200 bg-[#f7f9fa] p-5 sm:flex-row sm:items-start sm:justify-between"><div className="flex items-start gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-control bg-[#0f766e] text-white"><ShieldCheck size={19} /></span><div><div className="eyebrow">Laboratorio de casos</div><h2 id="agent-training-title" className="mt-1 text-xl font-bold tracking-tight text-nexo-ink">Casos de prueba del agente</h2><p className="mt-1 max-w-3xl text-xs leading-5 text-slate-500">Arma un caso, define la respuesta esperada y compárala con lo que decide el agente. Usa la lectura simulada; no modifica expedientes reales.</p></div></div><button onClick={onClose} aria-label="Cerrar entrenamiento" className="grid h-8 w-8 place-items-center rounded-md bg-white text-slate-400 hover:text-slate-700"><X size={16} /></button></header><div className="grid min-h-0 flex-1 gap-4 overflow-y-auto bg-[#f4f6f7] p-4 lg:grid-cols-[240px_minmax(0,1fr)_300px]"><aside className="rounded-control border border-slate-200 bg-white p-3"><div className="flex items-center justify-between"><div><div className="eyebrow !text-[11px]">Base de entrenamiento</div><h3 className="mt-1 text-sm font-bold text-nexo-ink">Casos guardados</h3></div><span className="rounded bg-slate-100 px-2 py-1 text-xs font-bold text-slate-500">{cases.length}</span></div><p className="mt-2 text-xs leading-4 text-slate-500">Cada caso conserva escenario, criterio humano, resultado del agente y fecha.</p><div className="mt-4 grid gap-2">{cases.length ? cases.map((trainingCase) => <button key={trainingCase.id} onClick={() => { setTitle(trainingCase.title); setScenario(trainingCase.scenario); setReviewerNote(trainingCase.reviewerNote); setExpectedDecision(trainingCase.expectedDecision); setSelectedDocumentId(trainingCase.input.documentId); setSimulation(trainingCase.analysis); }} className="rounded border border-slate-200 p-2.5 text-left hover:border-teal-300 hover:bg-teal-50/30"><div className="flex items-start justify-between gap-2"><strong className="line-clamp-2 text-xs leading-4 text-slate-700">{trainingCase.title}</strong><span className={cn("shrink-0 rounded px-1.5 py-1 text-[11px] font-bold", trainingCase.status === "aligned" ? "bg-emerald-50 text-emerald-700" : "bg-orange-50 text-orange-700")}>{trainingCase.status === "aligned" ? "Alineado" : "Revisar"}</span></div><small className="mt-2 block text-[11px] text-slate-400">{trainingDecisionLabels[trainingCase.expectedDecision]} · {formatDateTime(trainingCase.createdAt)}</small></button>) : <div className="border border-dashed border-slate-300 p-3 text-xs leading-4 text-slate-400">Todavía no hay casos. El primero quedará disponible para revisar y reutilizar.</div>}</div></aside><section className="rounded-control border border-slate-200 bg-white p-4 sm:p-5"><div className="flex flex-col justify-between gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-start"><div><div className="eyebrow !text-[11px]">01 · Preparar escenario</div><h3 className="mt-1 text-base font-bold text-nexo-ink">Nuevo caso de evaluación</h3></div><span className="text-xs text-slate-400">No modifica expedientes reales</span></div><div className="mt-4 grid gap-3 sm:grid-cols-2"><label className="grid gap-1.5 sm:col-span-2"><span className="text-xs font-semibold text-slate-500">Nombre del caso</span><input value={title} onChange={(event) => setTitle(event.target.value)} className="field" /></label><label className="grid gap-1.5"><span className="text-xs font-semibold text-slate-500">Documento</span><select value={selectedDocumentId} onChange={(event) => { setSelectedDocumentId(event.target.value); setSimulation(null); }} className="field">{documents.map((document) => <option key={document.id} value={document.id}>{document.shortName}</option>)}</select></label><div className="rounded border border-slate-100 bg-slate-50 p-2.5"><span className="block text-xs font-semibold text-slate-500">Regla activa</span><span className="mt-1 block text-xs leading-4 text-slate-600">{selectedDocument?.rule}</span></div><label className="grid gap-1.5 sm:col-span-2"><span className="text-xs font-semibold text-slate-500">Situación simulada</span><textarea value={scenario} onChange={(event) => setScenario(event.target.value)} rows={3} className="field resize-none" /></label><label className="grid gap-1.5 sm:col-span-2"><span className="text-xs font-semibold text-slate-500">Nota de Reclutamiento</span><textarea value={reviewerNote} onChange={(event) => setReviewerNote(event.target.value)} rows={2} className="field resize-none" /></label></div><div className="mt-4 border-t border-slate-100 pt-4"><div className="eyebrow !text-[11px]">02 · Decisión esperada</div><div className="mt-2 grid gap-2 sm:grid-cols-3">{Object.entries(trainingDecisionLabels).map(([decision, label]) => <button key={decision} onClick={() => setExpectedDecision(decision)} aria-pressed={expectedDecision === decision} className={cn("rounded border px-3 py-2.5 text-left text-xs font-semibold transition", expectedDecision === decision ? "border-teal-500 bg-teal-50 text-teal-800" : "border-slate-200 text-slate-600 hover:border-teal-200")}>{label}<small className="mt-1 block font-normal text-slate-400">{decision === "approved" ? "Listo para continuar" : decision === "needs_correction" ? "Pedir un nuevo archivo" : "Escalar a revisión"}</small></button>)}</div></div><div className="mt-5 flex flex-col gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end"><button onClick={runCase} disabled={running} className="btn btn-primary">{running ? <RefreshCcw size={13} className="animate-spin" /> : <Play size={13} />}{running ? "Ejecutando caso..." : "Simular caso"}</button><button onClick={saveCase} disabled={!simulation || saving} className="btn btn-secondary">{saving ? <RefreshCcw size={13} className="animate-spin" /> : <Save size={13} />}{saving ? "Guardando..." : "Guardar caso en base de entrenamiento"}</button></div></section><aside className="grid content-start gap-4"><section className="rounded-control border border-slate-200 bg-white p-4"><div className="eyebrow !text-[11px]">03 · Evidencia</div><h3 className="mt-1 text-base font-bold text-nexo-ink">Resultado del caso</h3>{simulation ? <><div className="mt-4 grid gap-2"><div className="flex items-center justify-between border-b border-slate-100 pb-2 text-xs"><span className="text-slate-500">Decisión esperada</span><strong className="text-slate-700">{trainingDecisionLabels[expectedDecision]}</strong></div><div className="flex items-center justify-between border-b border-slate-100 pb-2 text-xs"><span className="text-slate-500">Resultado detectado</span><strong className={actualDecision === expectedDecision ? "text-emerald-600" : "text-orange-600"}>{trainingDecisionLabels[actualDecision]}</strong></div><div className="flex items-center justify-between text-xs"><span className="text-slate-500">Confianza</span><strong className="text-teal-700">{simulation.extracted?.confidence || 0}%</strong></div></div><div className="mt-4 grid gap-2">{simulation.agent?.checks?.map((check) => <div key={check.id} className="flex items-center justify-between text-xs"><span className="text-slate-500">{check.label}</span><strong className={check.status === "passed" ? "text-emerald-600" : "text-orange-600"}>{check.status === "passed" ? "OK" : check.status === "alert" ? "Alerta" : "Revisar"}</strong></div>)}</div><div className={cn("mt-4 border p-3 text-xs leading-4", actualDecision === expectedDecision ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-orange-200 bg-orange-50 text-orange-800")}>{actualDecision === expectedDecision ? "El caso está alineado con el criterio definido." : "El resultado no coincide: revisar el caso antes de incorporarlo al set de entrenamiento."}</div></> : <div className="mt-4 border border-dashed border-slate-300 p-3 text-xs leading-4 text-slate-400">Ejecuta la simulación para ver extracción, controles y decisión provisional.</div>}</section><section className="rounded-control border border-slate-200 bg-slate-50 p-4"><div className="flex items-center gap-2"><ShieldCheck size={15} className="text-teal-700" /><strong className="text-xs text-teal-900">Guardrail de operación</strong></div><p className="mt-2 text-xs leading-4 text-slate-600">{agentStatus?.description || "El agente prepara evidencia y alertas; Reclutamiento decide."}</p><div className="mt-3 border-t border-slate-200 pt-2 text-xs font-bold text-teal-800">Versión {agentStatus?.version || "v0.1.0"}</div></section></aside></div><footer className="flex flex-col gap-2 border-t border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between"><span className="text-xs text-slate-400">{notice || "Los casos quedan guardados para volver a probarlos."}</span><button onClick={onClose} className="btn btn-secondary">Cerrar laboratorio</button></footer></section></div>;
}

const fallbackTrainingQuestions = [
  { id: "validity_scope", category: "Vigencia", title: "Vigencia documental", prompt: "¿La regla de 30 días aplica solo a antecedentes o según cada requisito?", options: [{ id: "antecedents_only", label: "Solo antecedentes" }, { id: "all_documents", label: "A todos" }, { id: "per_document", label: "Según requisito" }] },
  { id: "identity_format", category: "Identidad", title: "Cédula de identidad", prompt: "¿Qué debe exigir el agente para validar la cédula?", options: [{ id: "front_back_color", label: "Anverso y reverso" }, { id: "front_only", label: "Solo anverso" }, { id: "any_readable", label: "Cualquier copia legible" }] },
  { id: "health_certificate", category: "Salud", title: "FONASA o ISAPRE", prompt: "¿Qué dato adicional debe revisar en ISAPRE?", options: [{ id: "plan_percentage", label: "Porcentaje del plan" }, { id: "provider_only", label: "Solo institución" }, { id: "manual_always", label: "Siempre manual" }] },
  { id: "profile_scope", category: "Perfiles", title: "Reglas por cargo", prompt: "¿Qué debe versionarse cuando cambia una plantilla?", options: [{ id: "checklist_only", label: "Solo checklist" }, { id: "full_profile", label: "Perfil completo" }, { id: "role_only", label: "Solo cargo" }] },
  { id: "human_review", category: "Guardrail", title: "Decisión final", prompt: "¿Qué debe hacer el agente ante una diferencia?", options: [{ id: "approve", label: "Aprobar" }, { id: "flag_human", label: "Enviar a revisión" }, { id: "reject_auto", label: "Rechazar automáticamente" }] },
  { id: "handoff_payload", category: "Ingreso", title: "Resumen de ingreso", prompt: "¿Qué debe recibir onboarding para evitar redigitación?", options: [{ id: "candidate_documents", label: "Persona y documentos" }, { id: "status_only", label: "Solo estado" }, { id: "full_audit", label: "Expediente y auditoría" }] },
];

function AgentTrainingModal({ agentStatus, onClose }) {
  const [questions, setQuestions] = useState(fallbackTrainingQuestions);
  const [answers, setAnswers] = useState({});
  const [training, setTraining] = useState(null);
  const [selectedDocumentId, setSelectedDocumentId] = useState(documents[0]?.id);
  const [simulation, setSimulation] = useState(null);
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    apiRequest("/agent/training").then((response) => { setQuestions(response.questions || fallbackTrainingQuestions); setAnswers(response.training?.answers || {}); setTraining(response.training || null); }).catch(() => undefined);
  }, []);
  const answered = Object.keys(answers).length;
  const saveTraining = async () => {
    setSaving(true);
    try {
      const response = await apiRequest("/agent/training", { method: "POST", body: JSON.stringify({ answers, actor: "recruitment" }) });
      setTraining(response.training);
      setNotice("Criterios guardados para la siguiente validación del agente.");
    } catch (error) {
      setNotice(error.message || "No pudimos guardar los criterios.");
    } finally {
      setSaving(false);
    }
  };
  const runSimulation = async () => {
    const document = documents.find((item) => item.id === selectedDocumentId);
    if (!document) return;
    setRunning(true);
    try {
      const response = await apiRequest("/agent/simulate", { method: "POST", body: JSON.stringify({ personId: "camila", documentId: document.id, mimeType: document.type.includes("JPG") ? "image/jpeg" : "application/pdf", fileSize: 180000 }) });
      setSimulation(response.analysis);
      setNotice("El agente preparó una lectura de prueba. La decisión sigue siendo humana.");
    } catch (error) {
      setNotice(error.message || "No pudimos ejecutar la prueba.");
    } finally {
      setRunning(false);
    }
  };
  return <div className="fixed inset-0 z-50 grid place-items-center bg-[#0b2230]/45 p-3"><section role="dialog" aria-modal="true" aria-labelledby="agent-training-title" className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-card border border-slate-200 bg-white shadow-overlay"><header className="flex flex-col gap-3 border-b border-slate-100 bg-slate-50/70 p-5 sm:flex-row sm:items-start sm:justify-between"><div className="flex items-start gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-tile bg-teal-600 text-white"><ShieldCheck size={19} /></span><div><div className="eyebrow">Nexo Document Agent · calibración</div><h2 id="agent-training-title" className="mt-1 text-xl font-bold tracking-tight text-nexo-ink">Entrena los criterios que debe aplicar</h2><p className="mt-1 max-w-2xl text-xs leading-5 text-slate-500">Estas preguntas salen del checklist de la empresa, las reglas del backend y el flujo de ingreso. Guardan criterios operativos; no habilitan decisiones automáticas.</p></div></div><button onClick={onClose} aria-label="Cerrar entrenamiento" className="grid h-8 w-8 place-items-center rounded-control bg-white text-slate-400 hover:text-slate-700"><X size={16} /></button></header><div className="grid min-h-0 flex-1 gap-5 overflow-y-auto p-5 lg:grid-cols-[minmax(0,1fr)_310px]"><section><div className="mb-4 flex items-center justify-between"><div><div className="eyebrow !text-xs">Preguntas de operación</div><h3 className="mt-1 text-sm font-bold text-nexo-ink">{answered} de {questions.length} respondidas</h3></div><span className="text-xs text-slate-400">Las respuestas se pueden actualizar.</span></div><div className="grid gap-3">{questions.map((question, index) => <article key={question.id} className="rounded-tile border border-slate-200 bg-white p-4"><div className="flex items-start gap-3"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-slate-100 text-xs font-bold text-slate-500">{String(index + 1).padStart(2, "0")}</span><div className="min-w-0 flex-1"><div className="eyebrow !text-[11px]">{question.category}</div><h4 className="mt-1 text-xs font-bold text-nexo-ink">{question.title}</h4><p className="mt-1 text-xs leading-5 text-slate-500">{question.prompt}</p>{question.effectLabel && <p className={cn("mt-2 text-xs font-medium", question.effect === "record" ? "text-slate-500" : "text-teal-800")}>{question.effectLabel}</p>}<div className="mt-3 grid gap-2">{question.options.map((option) => <button key={option.id} disabled={option.disabled} title={option.disabled ? "No permitido: el ingreso lo decide siempre Reclutamiento." : undefined} onClick={() => setAnswers((current) => ({ ...current, [question.id]: option.id }))} aria-pressed={answers[question.id] === option.id} className={cn("flex items-center gap-2 rounded-control border px-3 py-2 text-left text-xs transition disabled:cursor-not-allowed disabled:opacity-45", answers[question.id] === option.id ? "border-teal-300 bg-teal-50 text-teal-800" : "border-slate-200 text-slate-600 hover:border-teal-200 hover:bg-slate-50")}><span className={cn("grid h-4 w-4 shrink-0 place-items-center rounded-full border", answers[question.id] === option.id ? "border-teal-600 bg-teal-600 text-white" : "border-slate-300")}>{answers[question.id] === option.id && <Check size={10} />}</span><span><strong className="font-semibold">{option.label}</strong>{option.description && <small className="ml-1 text-slate-400">{option.description}</small>}</span></button>)}</div>{question.source && <small className="mt-3 block text-xs text-slate-400">Fuente: {question.source}</small>}</div></div></article>)}</div></section><aside className="grid content-start gap-4"><section className="rounded-tile border border-slate-200 bg-slate-50 p-4"><div className="eyebrow !text-xs">Prueba controlada</div><h3 className="mt-1.5 text-sm font-bold text-nexo-ink">Invocar agente</h3><p className="mt-1 text-xs leading-5 text-slate-500">Ejecuta las reglas actuales sobre un documento del catálogo sin modificar un expediente.</p><label className="mt-4 grid gap-1.5"><span className="text-xs font-semibold text-slate-500">Documento de prueba</span><select value={selectedDocumentId} onChange={(event) => setSelectedDocumentId(event.target.value)} className="h-9 rounded-control border border-slate-200 bg-white px-2 text-xs text-slate-700 outline-none focus:border-teal-400">{documents.map((document) => <option key={document.id} value={document.id}>{document.shortName}</option>)}</select></label><button onClick={runSimulation} disabled={running} className="btn btn-primary mt-3 w-full !min-h-9 text-xs">{running ? <RefreshCcw size={13} className="animate-spin" /> : <Play size={13} />}{running ? "Analizando..." : "Ejecutar agente"}</button>{simulation && <div className="mt-4 rounded-control border border-slate-200 bg-white p-3"><div className="flex items-center justify-between"><strong className="text-xs text-slate-700">Resultado</strong><span className={cn("rounded-full px-2 py-1 text-[11px] font-bold", simulation.status === "needs_correction" ? "bg-orange-50 text-orange-700" : "bg-blue-50 text-blue-700")}>{simulation.status === "needs_correction" ? "Observación" : "Revisión humana"}</span></div>{simulation.extracted && <div className="mt-3 grid gap-1 text-xs text-slate-500"><span>Nombre: <strong className="text-slate-700">{simulation.extracted.name}</strong></span><span>RUT: <strong className="text-slate-700">{simulation.extracted.rut}</strong></span><span>Confianza: <strong className="text-teal-700">{simulation.extracted.confidence}%</strong></span></div>}<div className="mt-3 grid gap-1.5">{simulation.agent?.checks?.map((check) => <div key={check.id} className="flex items-center justify-between text-xs"><span className="text-slate-500">{check.label}</span><strong className={check.status === "passed" ? "text-emerald-600" : "text-orange-600"}>{check.status === "passed" ? "OK" : "Revisar"}</strong></div>)}</div></div>}</section><section className="rounded-tile border border-slate-200 bg-slate-50 p-4"><div className="flex items-center gap-2"><ShieldCheck size={15} className="text-teal-700" /><strong className="text-xs text-teal-900">Guardrail activo</strong></div><p className="mt-2 text-xs leading-4 text-slate-600">{agentStatus?.description || "El agente prepara evidencia y alertas; Reclutamiento decide."}</p><div className="mt-3 text-xs font-bold text-teal-800">Versión {agentStatus?.version || "v0.1.0"}</div></section></aside></div><footer className="flex flex-col gap-2 border-t border-slate-100 bg-white p-4 sm:flex-row sm:items-center sm:justify-between"><span className="text-xs text-slate-400">{notice || (training?.updatedAt ? `Última actualización ${formatDateTime(training.updatedAt)}` : "Sin respuestas guardadas")}</span><div className="flex gap-2"><button onClick={onClose} className="btn btn-secondary">Cerrar</button><button onClick={saveTraining} disabled={!answered || saving} className="btn btn-primary">{saving ? <RefreshCcw size={13} className="animate-spin" /> : <Save size={13} />}{saving ? "Guardando..." : "Guardar criterios"}</button></div></footer></section></div>;
}

const recruiterTourSteps = [
  { view: "dashboard", target: "page-centro-de-control", label: "01 · Centro de control", title: "Empieza por lo urgente", body: "Este resumen te muestra qué expedientes necesitan atención hoy y cuáles están listos para avanzar.", task: "Prioriza la cola del día." },
  { view: "people", target: "page-personas", label: "02 · Personas", title: "Encuentra el expediente correcto", body: "Busca por nombre, correo, RUT o cargo. Desde aquí abres la trazabilidad o inicias una solicitud.", task: "Evita revisar planillas separadas." },
  { view: "request", target: "page-nueva-solicitud", label: "03 · Nueva solicitud", title: "Crea el link en tres decisiones", body: "Selecciona persona, perfil y cargo. El checklist se arma según la plantilla y queda listo para compartir.", task: "Genera un proceso completo." },
  { view: "candidate", target: "candidate-view", label: "04 · Vista persona", title: "Comprueba lo que recibe el candidato", body: "La persona avanza documento por documento, ve instrucciones claras y conserva sus archivos correctos.", task: "Prueba la experiencia antes de enviarla." },
  { view: "profiles", target: "page-perfiles-documentales", label: "05 · Perfiles", title: "Controla las reglas una sola vez", body: "Edita cargos, documentos, nombre del formulario y versión. La vista de prueba muestra el resultado final.", task: "Mantén plantillas versionadas." },
  { view: "profiles", target: "page-perfiles-documentales", label: "06 · Entrenamiento", title: "Calibra con casos reales", body: "Abre Entrenar agente para simular documentos, comparar la decisión esperada y guardar casos alineados en la base.", task: "Entrena sin tocar expedientes." },
  { view: "requests", target: "page-solicitudes", label: "07 · Solicitudes", title: "Controla cada link", body: "Filtra por estado, revisa vencimientos y abre el expediente sin perder el contexto de la persona.", task: "Trabaja desde una cola única." },
  { view: "review", target: "page-revision-humana", label: "08 · Revisión humana", title: "Decide con evidencia", body: "El agente prepara extracción y alertas. Reclutamiento confirma cada documento y solicita correcciones puntuales.", task: "Resuelve excepciones." },
  { view: "reports", target: "page-indicadores", label: "09 · Indicadores", title: "Mide dónde se va el tiempo", body: "Consulta pendientes, correcciones, expedientes listos y entregas a ingreso para medir el impacto del proceso.", task: "Detecta cuellos de botella." },
  { view: "settings", target: "page-configuracion", label: "10 · Configuración", title: "Revisa las reglas operativas", body: "Consulta vigencia, formatos, límites, conectores y el guardrail de revisión humana.", task: "Mantén la operación consistente." },
];

function ContextualRecruiterTour({ onNavigate, onClose }) {
  const [stepIndex, setStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState(null);
  const step = recruiterTourSteps[stepIndex];
  useEffect(() => { onNavigate(step.view); }, [stepIndex]);
  useEffect(() => {
    let timeoutId;
    let frameId;
    const measure = () => {
      const target = document.querySelector(`[data-tour="${step.target}"]`) || (step.target === "candidate-view" ? document.querySelector("main") : null);
      if (!target) { setTargetRect(null); return; }
      const rect = target.getBoundingClientRect();
      setTargetRect({ top: rect.top, left: rect.left, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height });
    };
    timeoutId = window.setTimeout(() => { frameId = window.requestAnimationFrame(measure); }, 90);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => { window.clearTimeout(timeoutId); window.cancelAnimationFrame(frameId); window.removeEventListener("resize", measure); window.removeEventListener("scroll", measure, true); };
  }, [stepIndex, step.target, step.view]);
  const next = () => { if (stepIndex >= recruiterTourSteps.length - 1) onClose(); else setStepIndex((current) => current + 1); };
  const cardWidth = Math.min(390, window.innerWidth - 32);
  const cardTop = targetRect ? (targetRect.bottom + 18 + 250 <= window.innerHeight ? targetRect.bottom + 18 : Math.max(16, targetRect.top - 266)) : undefined;
  const cardLeft = targetRect ? Math.max(16, Math.min(window.innerWidth - cardWidth - 16, targetRect.right + 18)) : undefined;
  return <><div aria-hidden="true" className={cn("tour-spotlight fixed z-[54] pointer-events-none rounded-md border-2 border-[#77d0c3]", !targetRect && "inset-3 rounded-control border-dashed")} style={targetRect ? { top: targetRect.top - 7, left: targetRect.left - 7, width: targetRect.width + 14, height: targetRect.height + 14, boxShadow: "0 0 0 9999px rgba(16, 43, 56, .46)" } : { boxShadow: "0 0 0 9999px rgba(16, 43, 56, .46)" }} /> <section role="dialog" aria-modal="false" aria-labelledby="tour-title" aria-describedby="tour-body" className="tour-callout fixed z-[55] w-[min(390px,calc(100vw-2rem))] rounded-control border border-slate-200 bg-white p-5 shadow-overlay" style={targetRect ? { top: cardTop, left: cardLeft } : { bottom: 20, right: 20 }}><span aria-hidden="true" className="absolute -left-2 top-7 h-3 w-3 rotate-45 border-b border-l border-slate-200 bg-white" /><div className="flex items-start gap-3"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-[#0f766e] text-white"><ClipboardCheck size={15} /></span><div className="min-w-0 flex-1"><div className="eyebrow !text-[11px]">Recorrido operativo · {stepIndex + 1}/{recruiterTourSteps.length}</div><strong id="tour-title" className="mt-1 block text-[13px] leading-5 text-nexo-ink">{step.title}</strong></div><button onClick={onClose} aria-label="Cerrar recorrido" className="text-slate-400 hover:text-slate-700"><X size={15} /></button></div><div className="mt-4 flex gap-1">{recruiterTourSteps.map((item, index) => <span key={item.target} className={cn("h-1 flex-1 rounded-full", index <= stepIndex ? "bg-[#0f766e]" : "bg-slate-200")} />)}</div><div className="mt-4 flex items-center justify-between"><span className="text-xs font-semibold text-[#0f766e]">{step.label}</span><span className="text-xs text-slate-400">{step.task}</span></div><p id="tour-body" className="mt-2 text-sm leading-5 text-slate-500">{step.body}</p><div className="mt-4 flex items-center justify-between gap-2"><button onClick={onClose} className="btn btn-secondary !min-h-8 !px-3 text-xs">Omitir</button><button onClick={next} className="btn btn-primary !min-h-8 !px-3 text-xs">{stepIndex === recruiterTourSteps.length - 1 ? "Terminar" : "Siguiente"}<ArrowRight size={13} /></button></div></section></>;
}

function ContextualRecruiterTourV2({ onNavigate, onClose }) {
  const [stepIndex, setStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState(null);
  const step = recruiterTourSteps[stepIndex];
  const goTo = (index) => setStepIndex(Math.max(0, Math.min(recruiterTourSteps.length - 1, index)));
  const next = () => { if (stepIndex >= recruiterTourSteps.length - 1) onClose(); else goTo(stepIndex + 1); };
  const previous = () => goTo(stepIndex - 1);
  useEffect(() => { onNavigate(step.view); }, [stepIndex]);
  useEffect(() => {
    let timeoutId;
    let frameId;
    const measure = () => {
      const target = document.querySelector(`[data-tour="${step.target}"]`) || (step.target === "candidate-view" ? document.querySelector("main") : null);
      if (!target) { setTargetRect(null); return; }
      const rect = target.getBoundingClientRect();
      setTargetRect({ top: rect.top, left: rect.left, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height });
    };
    timeoutId = window.setTimeout(() => {
      const target = document.querySelector(`[data-tour="${step.target}"]`) || (step.target === "candidate-view" ? document.querySelector("main") : null);
      if (target && step.target !== "candidate-view") target.scrollIntoView({ block: "center", behavior: "smooth" });
      frameId = window.requestAnimationFrame(measure);
    }, 120);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => { window.clearTimeout(timeoutId); window.cancelAnimationFrame(frameId); window.removeEventListener("resize", measure); window.removeEventListener("scroll", measure, true); };
  }, [stepIndex, step.target, step.view]);
  useEffect(() => {
    const handleKey = (event) => { if (event.key === "Escape") onClose(); if (event.key === "ArrowRight") next(); if (event.key === "ArrowLeft") previous(); };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [stepIndex]);
  const cardWidth = Math.min(390, window.innerWidth - 32);
  const cardTop = targetRect ? (targetRect.bottom + 18 + 250 <= window.innerHeight ? targetRect.bottom + 18 : Math.max(16, targetRect.top - 266)) : undefined;
  const cardLeft = targetRect ? Math.max(16, Math.min(window.innerWidth - cardWidth - 16, targetRect.left)) : undefined;
  return <><span aria-hidden="true" className="tour-beacon fixed z-[54]" style={targetRect ? { top: targetRect.top - 5, left: targetRect.left - 5 } : { display: "none" }} /><section role="dialog" aria-modal="false" aria-labelledby="tour-title-v2" aria-describedby="tour-body-v2" className="tour-callout fixed z-[55] w-[min(390px,calc(100vw-2rem))] rounded-control border border-slate-200 bg-white p-5 shadow-overlay" style={targetRect ? { top: cardTop, left: cardLeft } : { bottom: 20, right: 20 }}><div className="flex items-start gap-3"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-[#0f766e] text-white"><ClipboardCheck size={15} /></span><div className="min-w-0 flex-1"><div className="eyebrow !text-[11px]">Recorrido operativo · {stepIndex + 1}/{recruiterTourSteps.length}</div><strong id="tour-title-v2" className="mt-1 block text-[13px] leading-5 text-nexo-ink">{step.title}</strong></div><button onClick={onClose} aria-label="Cerrar recorrido" className="text-slate-400 hover:text-slate-700"><X size={15} /></button></div><div className="mt-4 flex gap-1">{recruiterTourSteps.map((item, index) => <span key={item.target + index} className={cn("h-1 flex-1 rounded-full", index <= stepIndex ? "bg-[#0f766e]" : "bg-slate-200")} />)}</div><div className="mt-4 flex items-center justify-between gap-3"><span className="text-xs font-semibold text-[#0f766e]">{step.label}</span><span className="text-right text-xs text-slate-400">{step.task}</span></div><p id="tour-body-v2" className="mt-2 text-sm leading-5 text-slate-500">{step.body}</p><div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3"><button onClick={onClose} className="btn btn-secondary !min-h-8 !px-3 text-xs">Omitir</button><div className="flex items-center gap-2"><button onClick={previous} disabled={stepIndex === 0} className="btn btn-secondary !min-h-8 !px-2.5 text-xs disabled:cursor-not-allowed disabled:opacity-35"><ChevronLeft size={13} />Anterior</button><button onClick={next} className="btn btn-primary !min-h-8 !px-3 text-xs">{stepIndex === recruiterTourSteps.length - 1 ? "Terminar" : "Siguiente"}<ArrowRight size={13} /></button></div></div><div className="mt-3 text-right text-[11px] text-slate-400">Usa ← → para avanzar · Esc para cerrar</div></section></>;
}

function RecruiterTour({ onNavigate, onClose }) {
  const [stepIndex, setStepIndex] = useState(0);
  const step = recruiterTourSteps[stepIndex];
  useEffect(() => { onNavigate(step.view); }, [stepIndex]);
  const next = () => { if (stepIndex >= recruiterTourSteps.length - 1) onClose(); else setStepIndex((current) => current + 1); };
  return <div className="fixed bottom-5 right-5 z-[55] w-[min(390px,calc(100vw-2rem))] rounded-card border border-slate-200 bg-white p-5 shadow-overlay shadow-[#0b2230]/20"><div className="flex items-center gap-2"><span className="grid h-8 w-8 place-items-center rounded-tile bg-teal-600 text-white"><ShieldCheck size={15} /></span><div className="min-w-0 flex-1"><div className="eyebrow !text-[11px]">Nexo · recorrido inicial</div><strong className="mt-1 block text-sm text-nexo-ink">{step.title}</strong></div><button onClick={onClose} aria-label="Cerrar recorrido" className="text-slate-400 hover:text-slate-700"><X size={15} /></button></div><div className="mt-4 h-1 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full bg-teal-600 transition-all" style={{ width: `${((stepIndex + 1) / recruiterTourSteps.length) * 100}%` }} /></div><div className="mt-4 flex items-center justify-between"><span className="text-xs font-semibold text-teal-700">{step.label}</span><span className="text-xs text-slate-400">{stepIndex + 1} de {recruiterTourSteps.length}</span></div><p className="mt-2 text-sm leading-5 text-slate-500">{step.body}</p><div className="mt-4 flex items-center justify-between gap-2"><button onClick={onClose} className="btn btn-secondary !min-h-8 !px-3 text-xs">Omitir</button><div className="flex gap-2">{stepIndex > 0 && <button onClick={() => setStepIndex((current) => current - 1)} className="btn btn-secondary !min-h-8 !px-3 text-xs"><ChevronLeft size={13} />Anterior</button>}<button onClick={next} className="btn btn-primary !min-h-8 !px-3 text-xs">{stepIndex === recruiterTourSteps.length - 1 ? "Terminar" : "Siguiente"}<ArrowRight size={13} /></button></div></div></div>;
}

function GuideModal({ onClose }) { return <div className="fixed inset-0 z-50 grid place-items-center bg-nexo-navy/60 p-4"><div role="dialog" aria-modal="true" aria-labelledby="guide-title" className="relative w-full max-w-xl rounded-tile bg-white p-6 shadow-overlay sm:p-8"><button onClick={onClose} aria-label="Cerrar guía" className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-full bg-slate-100 text-slate-500"><X size={16} /></button><div className="eyebrow">Guía de operación</div><h2 id="guide-title" className="mt-2 max-w-md text-2xl font-bold tracking-tight text-nexo-ink">Una bandeja más simple para Reclutamiento</h2><p className="mt-2 max-w-lg text-xs leading-5 text-slate-500">Gestiona el flujo completo: crea una solicitud, recibe archivos, revisa observaciones y habilita el ingreso.</p><div className="mt-6 grid gap-2 sm:grid-cols-2">{[["01", "Selecciona", "Busca a la persona por nombre, correo o RUT."], ["02", "Configura", "Elige perfil, cargo y checklist de la empresa."], ["03", "Envía", "Genera un link seguro para la persona."], ["04", "Confirma", "Revisa los documentos y habilita solo expedientes completos."]].map(([number, title, text]) => <div key={number} className="flex gap-2.5 rounded-control border border-slate-100 p-3"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-control bg-teal-50 text-xs font-bold text-teal-700">{number}</span><span><strong className="block text-sm text-slate-700">{title}</strong><small className="mt-1 block text-xs leading-4 text-slate-400">{text}</small></span></div>)}</div><div className="mt-5 rounded-control bg-slate-50 p-3 text-xs leading-4 text-slate-500"><strong className="block text-xs text-slate-700">Regla del proceso</strong><span className="mt-1 block">La plataforma organiza datos y observaciones. La decisión final siempre corresponde a RR. HH.</span></div><button onClick={onClose} className="btn btn-primary mt-5 w-full">Entendido</button></div></div>; }
function Toast({ message }) { return <div role="status" aria-live="polite" className="motion-toast fixed bottom-5 right-5 z-[60] flex items-center gap-2 rounded-tile bg-[#163c45] px-4 py-3 text-sm text-white shadow-overlay"><span className="motion-check grid h-5 w-5 place-items-center rounded-full bg-[#53ad95]"><Check size={12} /></span>{message}</div>; }

export default App;
