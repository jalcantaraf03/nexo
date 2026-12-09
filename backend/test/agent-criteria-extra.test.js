import test from "node:test";
import assert from "node:assert/strict";
import { agentCriteria, trainingQuestions, normalizeTrainingAnswers } from "../src/agent/training.js";

test("los criterios nuevos tienen valor por defecto y solo aceptan opciones válidas", () => {
  const defaults = agentCriteria({});
  assert.equal(defaults.confidence_level, "standard");
  assert.equal(defaults.validity_days, "30");
  const chosen = agentCriteria({ confidence_level: "strict", validity_days: "90" });
  assert.equal(chosen.confidence_level, "strict");
  assert.equal(chosen.validity_days, "90");
  const invalid = normalizeTrainingAnswers({ confidence_level: "inventada", validity_days: "7" });
  assert.deepEqual(invalid, {});
  assert.ok(trainingQuestions.some((question) => question.id === "confidence_level" && question.options.length === 3));
});
