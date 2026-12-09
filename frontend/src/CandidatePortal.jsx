import { useEffect, useState } from "react";
import { AgentProcessingOverlay, CandidateUploadWizard, PrivacyConsentGate, fileToBase64, isAllowedFile } from "./App.jsx";
import { apiRequest } from "./lib/api";

// Punto de entrada público real de la persona postulante: /candidate/:token.
// No requiere sesión de Reclutamiento — el token del link es el único acceso.
// Antes de esto, la "vista de la persona" solo se podía abrir desde dentro del
// panel autenticado (como previsualización), nunca desde un link real.

const NETWORK_ERROR_MESSAGE = "Sin conexión. Revisa tu señal e intenta de nuevo.";

// fetch sin respuesta HTTP: TypeError ("Failed to fetch") o timeout/abort. Un error de la API
// siempre trae status y conserva el mensaje del back.
function isNetworkError(error) {
  return error?.status === undefined && (error instanceof TypeError || error?.name === "TimeoutError" || error?.name === "AbortError");
}

function CenteredMessage({ title, description }) {
  return (
    <div className="grid min-h-screen place-items-center bg-[#f4f6f7] px-4 text-center">
      <div>
        <h1 className="text-lg font-bold text-nexo-ink">{title}</h1>
        {description && <p className="mt-2 max-w-sm text-sm leading-6 text-slate-500">{description}</p>}
      </div>
    </div>
  );
}

export default function CandidatePortal({ token }) {
  const [status, setStatus] = useState("loading");
  const [errorMessage, setErrorMessage] = useState("");
  const [request, setRequest] = useState(null);
  const [uploadingDocumentId, setUploadingDocumentId] = useState(null);
  const [processingUpload, setProcessingUpload] = useState(null);
  const [toast, setToast] = useState("");

  useEffect(() => {
    let mounted = true;
    apiRequest(`/candidate/${token}`)
      .then((response) => {
        if (!mounted) return;
        setRequest(response.request);
        setStatus("ready");
      })
      .catch((error) => {
        if (!mounted) return;
        setErrorMessage(error.message || "No pudimos abrir este link.");
        setStatus("error");
      });
    return () => { mounted = false; };
  }, [token]);

  function notify(message) {
    setToast(message);
    window.setTimeout(() => setToast(""), 3200);
  }

  async function uploadDocument(documentId, file) {
    const documentDefinition = request.documents.find((document) => document.id === documentId);
    if (file && !isAllowedFile(file, documentDefinition)) {
      notify(`Formato no válido. ${documentDefinition?.type || "Revisa el requisito"}.`);
      return;
    }
    setUploadingDocumentId(documentId);
    setProcessingUpload({ documentName: documentDefinition?.shortName || documentDefinition?.name || "tu documento", phase: "processing", message: "" });
    const previousRequest = request;
    const updateDocuments = (current) => ({
      ...current,
      documents: current.documents.map((document) => (document.id === documentId ? { ...document, status: "received", reviewStatus: "pending_human", correctionMessage: null, filename: file?.name || document.filename || `${documentId}.pdf` } : document)),
    });
    setRequest(updateDocuments(request));
    try {
      const fileContent = file ? await fileToBase64(file) : null;
      const response = await apiRequest(`/requests/${request.id}/documents/${documentId}/upload`, {
        method: "POST",
        // Sin tope, una red colgada deja el overlay de "procesando" para siempre.
        signal: AbortSignal.timeout(120000),
        body: JSON.stringify({ filename: file?.name || `${documentId}.pdf`, mimeType: file?.type, fileSize: file?.size, fileContent }),
      });
      if (response.request) setRequest(response.request);
      setProcessingUpload((current) => current && { ...current, phase: response.candidateBlock ? "blocked" : "success", message: response.candidateBlock?.message || "", checks: response.analysis?.agent?.checks || [], extracted: response.document?.extracted || null });
      notify(response.candidateBlock ? `Proceso pausado: ${response.candidateBlock.message}` : "Archivo recibido. Quedará en revisión de Reclutamiento.");
    } catch (error) {
      if (error.status === 423 && error.payload?.candidateAccessStatus === "blocked_document_mismatch") {
        const block = error.payload;
        setRequest({
          ...previousRequest,
          status: "blocked",
          candidateAccessStatus: block.candidateAccessStatus,
          blockingDocumentId: block.blockingDocumentId,
          blockReasonCode: block.reasonCode,
          blockMessage: block.message,
          documents: previousRequest.documents.map((document) => (document.id === block.blockingDocumentId ? { ...document, status: `blocked_${block.reasonCode || "document_mismatch"}`, reviewStatus: "needs_correction", correctionMessage: block.message, blockReasonCode: block.reasonCode } : document)),
        });
      } else {
        setRequest(previousRequest);
      }
      const message = isNetworkError(error) ? NETWORK_ERROR_MESSAGE : error.message || "No pudimos recibir el archivo.";
      setProcessingUpload((current) => current && { ...current, phase: "error", message });
      notify(message);
    } finally {
      setUploadingDocumentId(null);
    }
  }

  if (status === "loading") return <CenteredMessage title="Cargando tu expediente..." />;
  if (status === "error") return <CenteredMessage title="No pudimos abrir este link" description={errorMessage} />;

  // Primera pantalla del link: autorización para tratar los datos (Ley 19.628). Sin ella la API no recibe archivos.
  if (!request.privacyConsentAt) {
    return <PrivacyConsentGate personName={request.person?.name} onAccept={async (choices) => {
      const response = await apiRequest(`/candidate/${token}/consent`, { method: "POST", body: JSON.stringify(choices) });
      setRequest(response.request);
    }} />;
  }

  const profile = { id: request.profileId, formName: request.formName };
  return (
    <>
      <CandidateUploadWizard person={request.person} request={request} profile={profile} onBack={null} onUpload={uploadDocument} uploadingDocumentId={uploadingDocumentId} />
      {processingUpload && <AgentProcessingOverlay documentName={processingUpload.documentName} phase={processingUpload.phase} message={processingUpload.message} checks={processingUpload.checks || []} extracted={processingUpload.extracted} onDismiss={() => setProcessingUpload(null)} />}
      {toast && <div role="status" className="fixed bottom-4 right-4 z-50 max-w-xs rounded-control bg-[#0b2230] px-4 py-3 text-xs text-white shadow-overlay">{toast}</div>}
    </>
  );
}
