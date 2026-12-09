# Nexo · Backend

API REST en Node.js (sin framework) con PostgreSQL. Gestiona solicitudes de documentos, el agente que valida cada archivo, la autenticación del reclutador y las notificaciones por correo.

## Correr en local

```bash
cp .env.example .env      # ajustar DATABASE_URL y PILOT_RECRUITER_PASSWORD
npm install
for f in sql/0*.sql; do node scripts/apply_schema.mjs "$f"; done
node scripts/seed_ci.mjs  # catálogo de demostración (solo en una base vacía)
npm run dev               # http://localhost:4002/api
```

## Pruebas

```bash
export DATABASE_URL="postgresql://<usuario>@localhost:<puerto>/<base>"
export PGSSLMODE=disable
export PILOT_RECRUITER_PASSWORD=clave-de-prueba-2026
npm test   # 145 pruebas: reglas del bloqueo documental, agente, autenticación, correo y rutas
```

Cada archivo de prueba levanta su propia instancia del servidor en un puerto propio. El CI (`.github/workflows/ci.yml`) aplica el esquema en un Postgres efímero, siembra el catálogo y corre la suite.

## Estructura

| Carpeta | Qué hace |
|---|---|
| `src/server.js` | Rutas HTTP, CORS y validación de entrada |
| `src/agent/` | Agente documental: reglas explicables de tipo, legibilidad, identidad y vigencia |
| `src/domain/` | Autenticación, personas (RUT, iniciales) y reglas de las solicitudes |
| `src/integrations/` | Adaptadores reemplazables: OCR (simulado o API de Claude), almacenamiento, correo, escaneo de seguridad |
| `src/store/` | Persistencia en PostgreSQL |
| `sql/` | Esquema y migraciones |

## Bloqueo documental

Si el agente detecta un tipo de documento incorrecto, otra identidad, baja confianza, ilegibilidad, vencimiento o una página faltante, la solicitud se bloquea en el acto. El candidato ve el motivo y solo puede reemplazar ese documento (`423 Locked` con `blockingDocumentId` y `reasonCode` para los demás). La revisión final siempre la hace una persona.

## OCR con Claude

Con `OCR_PROVIDER=anthropic` y `ANTHROPIC_API_KEY`, `src/integrations/ocrAnthropic.js` envía el archivo a la API de Claude para extraer tipo de documento, nombre, RUT, fecha y confianza. La decisión de bloquear se sigue calculando con las reglas de `documentAgent.js`. Si falta la clave o la API falla, cae al OCR simulado sin romper la carga.
