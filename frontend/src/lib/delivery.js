// Decisiones de envío del panel, sin React para poder probarlas con node:test.

// Un canal está disponible si la API lo declara activo (`integrations.services`). Sin datos de la API no se bloquea nada.
export function channelAvailable(integrations, channel) {
  const service = integrations?.services?.find((item) => item.id === channel);
  return service ? service.state === "active" : true;
}

// Texto del aviso según lo que respondió el proveedor: solo "accepted" significa que el proveedor recibió el envío.
export function deliveryNotice(notification, { channel, to, accepted: acceptedText, action = "envío" }) {
  const label = channel === "whatsapp" ? "WhatsApp" : "correo";
  if (notification?.status === "accepted") return { accepted: true, message: acceptedText || `${label === "correo" ? "Correo" : "WhatsApp"} enviado a ${to}` };
  return { accepted: false, message: `No se envió: el ${action} por ${label} no está activo. Copia el link y compártelo.` };
}
