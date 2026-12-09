<div align="center">

<img src="docs/img/logo.png" alt="Nexo" width="96">

# Nexo

**Portal de documentos de incorporación con un agente de IA que revisa cada archivo en el momento en que se sube.**

[![Backend](https://github.com/jalcantaraf03/nexo/actions/workflows/backend.yml/badge.svg)](https://github.com/jalcantaraf03/nexo/actions/workflows/backend.yml)
[![Frontend](https://github.com/jalcantaraf03/nexo/actions/workflows/frontend.yml/badge.svg)](https://github.com/jalcantaraf03/nexo/actions/workflows/frontend.yml)
![Node.js](https://img.shields.io/badge/Node.js-22-339933?logo=nodedotjs&logoColor=white)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![Claude API](https://img.shields.io/badge/Claude_API-OCR-D97757)

Proyecto de título · Ingeniería en Computación e Informática · Universidad Andrés Bello · 2026 · **nota 7,0**

</div>

![Panel del reclutador](docs/img/panel-control.png)

## El problema

Para contratar a una persona, una empresa pide una docena de documentos: cédula, certificado de antecedentes, AFP, salud, estudios. Si eso se hace por WhatsApp y llamadas, el proceso puede tomar semanas. Los errores (un certificado vencido, la cédula de otra persona, una foto ilegible) se descubren tarde, y los datos personales quedan repartidos en chats.

## Qué hace Nexo

| Para el candidato | Para el reclutador |
|---|---|
| Recibe un enlace único y sube cada documento desde el celular, sin crear cuenta. | Ve en un panel qué expedientes están en carga, cuáles necesitan revisión y cuáles están listos. |
| Sabe al instante si el documento sirve. Si no, ve el motivo y reemplaza solo ese archivo. | Revisa y aprueba cada documento. La decisión final siempre es de una persona. |
| Da su consentimiento explícito antes de entregar datos personales (Ley 19.628). | Ajusta los criterios del agente con opciones fijas, sin escribir reglas libres. |

## Cómo funciona

```mermaid
sequenceDiagram
    actor C as Candidato
    participant W as Portal web
    participant A as API
    participant O as OCR (Claude)
    participant R as Reglas del agente
    actor H as Reclutador

    C->>W: Sube un documento
    W->>A: POST /requests/:id/documents/:doc/upload
    A->>O: Archivo
    O-->>A: Tipo, nombre, RUT, fecha, confianza
    A->>R: Datos extraídos + ficha de la persona
    alt No corresponde (otro documento, otra persona, vencido, ilegible)
        R-->>A: Bloqueo con motivo
        A-->>W: 423 + reasonCode
        W-->>C: "Reemplaza este documento: ..."
    else Corresponde
        R-->>A: Pasa a revisión
        A-->>H: Aparece en la cola de revisión humana
        H->>A: Aprueba
    end
```

La IA **lee** el documento y las reglas **deciden**. Separarlo así hace que cada bloqueo sea explicable (el candidato ve exactamente qué falló) y que el comportamiento se pueda probar con tests deterministas, sin depender de la respuesta del modelo.

<table>
<tr>
<td width="34%"><img src="docs/img/agente-bloqueo.jpg" alt="Resultado del agente en el celular"></td>
<td>

**Lo que ve el candidato cuando sube un certificado vencido.**

El agente muestra cada control: formato, tipo de documento, legibilidad, identidad (nombre y RUT), vigencia, páginas y seguridad. El proceso se pausa solo para ese documento; el resto del expediente sigue válido.

Bloqueos posibles: tipo de documento incorrecto, identidad distinta, baja confianza de lectura, ilegible, vencido, página faltante, archivo inseguro.

</td>
</tr>
</table>

## Resultados

| Métrica | Valor |
|---|---|
| Decisiones correctas en la calibración del agente | **26 / 26** |
| Tiempo de lectura por documento | 1,9 – 3,7 s |
| Costo por documento con la API de Claude | ~US$0,006 |
| Pruebas automatizadas | **154** (145 backend · 9 frontend) |

## Capturas

| Revisión humana | Criterios del agente |
|---|---|
| ![Revisión humana](docs/img/revision-humana.png) | ![Criterios del agente](docs/img/criterios-agente.png) |

## Arquitectura

```mermaid
flowchart LR
    subgraph frontend [frontend · React + Vite · PWA]
        P[Portal del candidato]
        D[Panel del reclutador]
    end
    subgraph backend [backend · Node.js]
        S[API REST]
        AG[Agente documental<br/>reglas explicables]
        subgraph ad [Adaptadores reemplazables]
            OCR[OCR<br/>simulado · Claude]
            ST[Almacenamiento]
            N[Correo]
            SEC[Escaneo de seguridad]
        end
    end
    DB[(PostgreSQL)]
    P --> S
    D --> S
    S --> AG
    AG --> OCR
    S --> ST
    S --> N
    S --> SEC
    S --> DB
```

**Decisiones de diseño**

- **Adaptadores para todo lo externo.** OCR, almacenamiento, correo y antivirus están detrás de una interfaz (`src/integrations/`). En desarrollo y en CI corren simulados; en producción se cambia una variable de entorno.
- **Si la IA falla, la carga no se rompe.** Sin clave de API o con error del proveedor, el OCR cae al modo simulado y deja registrado el motivo.
- **Corregir un documento no reinicia el expediente.** El bloqueo apunta a un solo `blockingDocumentId`; el resto se conserva.
- **Enlaces con vencimiento y revocables.** Cada enlace dura 7 días por defecto y responde `410` cuando ya no es válido.
- **API sin framework.** Node.js nativo para mantener el backend chico y explícito durante el piloto.

## Estructura del repositorio

Es un monorepo con dos aplicaciones independientes, cada una con su propio `package.json` y su propio workflow de CI:

```
nexo/
├── backend/            API REST, agente documental, adaptadores, esquema SQL y 145 pruebas
│   ├── src/agent/      reglas del bloqueo documental
│   ├── src/domain/     autenticación, personas (RUT), reglas de las solicitudes
│   ├── src/integrations/  OCR (simulado y Claude), correo, almacenamiento, seguridad
│   ├── src/store/      persistencia en PostgreSQL
│   └── sql/            esquema y migraciones
├── frontend/           portal del candidato y panel del reclutador (React, Vite, Tailwind, PWA)
├── docs/img/           capturas
└── .github/workflows/  CI del backend (con Postgres efímero) y del frontend
```

## Correr en local

Requisitos: Node.js 22 y PostgreSQL.

```bash
# Backend
cd backend
cp .env.example .env            # DATABASE_URL y PILOT_RECRUITER_PASSWORD
npm install
for f in sql/0*.sql; do node scripts/apply_schema.mjs "$f"; done
node scripts/seed_ci.mjs        # datos de demostración
npm run dev                     # http://localhost:4002/api

# Frontend (otra terminal)
cd frontend
npm install
VITE_API_URL=http://localhost:4002/api npm run dev
```

Para usar la lectura real con Claude: `OCR_PROVIDER=anthropic` y `ANTHROPIC_API_KEY` en `backend/.env`.

## Pruebas

```bash
cd backend && npm test     # 145: bloqueo documental, agente, auth, correo, rutas (requiere DATABASE_URL)
cd frontend && npm test    # 9: validación de RUT y del formulario
```

## Cómo se construyó

Lo desarrollé con **Claude Code** como herramienta principal: agentes para escribir, probar y revisar código, y cada cambio validado con pruebas y CI antes de integrarse. El agente documental se calibró con un set de casos de prueba (26/26 decisiones correctas).

---

<sub>Los datos personales que aparecen en las pruebas y en las capturas son ficticios.</sub>
