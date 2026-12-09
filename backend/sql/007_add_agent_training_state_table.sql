-- POST /api/agent/training (respuestas de calibración del agente, distinto de
-- agentTrainingCases/training_cases que sí tenía tabla) no tenía NINGUNA tabla
-- de respaldo: readStore() nunca reconstruía `store.agentTraining` y
-- writeStore() no tenía ningún camino para escribirlo. Cada GET devolvía el
-- default vacío ({answers:{}, updatedAt:null}) incluso justo después de un
-- POST exitoso, en el mismo proceso — la respuesta 200 de "guardado" era una
-- ficción total, ni siquiera sobrevivía a la siguiente petición HTTP.
--
-- Singleton por organización (una fila): las respuestas de calibración son
-- una configuración global del piloto, no algo versionado por reclutador.

create table if not exists agent_training_state (
  organization_id uuid primary key references organizations(id) on delete cascade,
  answers_json jsonb not null default '{}'::jsonb,
  actor text,
  updated_at timestamptz
);
