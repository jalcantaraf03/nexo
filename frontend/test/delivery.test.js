import { test } from "node:test";
import assert from "node:assert/strict";
import { channelAvailable, deliveryNotice } from "../src/lib/delivery.js";

test("el aviso confirma el envío solo cuando el proveedor respondió accepted", () => {
  const ok = deliveryNotice({ status: "accepted" }, { channel: "email", to: "a@correo.test" });
  assert.equal(ok.accepted, true);
  assert.equal(ok.message, "Correo enviado a a@correo.test");
});

test("con status queued, adapter_pending, failed o sin respuesta, el aviso dice que no se envió", () => {
  for (const notification of [{ status: "queued" }, { status: "adapter_pending" }, { status: "failed" }, undefined, null]) {
    const result = deliveryNotice(notification, { channel: "email", to: "a@correo.test" });
    assert.equal(result.accepted, false);
    assert.match(result.message, /No se envió/);
    assert.match(result.message, /Copia el link/);
  }
});

test("el aviso usa el texto propio de la acción y nombra el canal real", () => {
  assert.equal(deliveryNotice({ status: "accepted" }, { channel: "email", accepted: "Recordatorio enviado al candidato." }).message, "Recordatorio enviado al candidato.");
  assert.match(deliveryNotice({ status: "queued" }, { channel: "whatsapp", action: "recordatorio" }).message, /recordatorio por WhatsApp/);
});

const services = (whatsapp, email) => ({ services: [{ id: "whatsapp", state: whatsapp }, { id: "email", state: email }] });

test("un servicio pendiente no está disponible; activo o sin datos de la API, sí", () => {
  assert.equal(channelAvailable(services("pending", "active"), "whatsapp"), false);
  assert.equal(channelAvailable(services("pending", "active"), "email"), true);
  assert.equal(channelAvailable(null, "whatsapp"), true);
  assert.equal(channelAvailable({ services: [] }, "whatsapp"), true);
});
