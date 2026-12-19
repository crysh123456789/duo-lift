import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { EX } from "./seed.ts";
import { SPLIT, inferSplitDay, nextSplitDay, splitDayByTitle, splitExerciseIds, splitWeekSummary } from "./split.ts";

function dataWith(workouts, exerciseIdsByWorkout = {}) {
  const blocks = [];
  const stations = [];
  for (const [workoutId, exerciseIds] of Object.entries(exerciseIdsByWorkout)) {
    blocks.push({ id: `b-${workoutId}`, workoutId });
    exerciseIds.forEach((exerciseId, i) =>
      stations.push({ id: `s-${workoutId}-${i}`, blockId: `b-${workoutId}`, exerciseId }),
    );
  }
  return { workouts, blocks, stations, sets: [], reactions: [], workingLoads: {} };
}

const done = (id, title, startedAt) => ({ id, title, status: "completed", startedAt });

describe("split de 4 días", () => {
  test("son 4 días en orden pecho, espalda, pierna, glúteos", () => {
    assert.deepEqual(
      SPLIT.map((d) => d.id),
      ["pecho-hombro", "espalda-biceps-hombro", "pierna-abdomen", "gluteos-abdomen"],
    );
  });

  test("hombro y abdomen se reparten sin repetir ejercicio entre días", () => {
    const pecho = splitExerciseIds(SPLIT[0]);
    const espalda = splitExerciseIds(SPLIT[1]);
    const pierna = splitExerciseIds(SPLIT[2]);
    const gluteos = splitExerciseIds(SPLIT[3]);
    assert.ok(pecho.includes(EX.laterales) && pecho.includes(EX.frontales));
    assert.ok(espalda.includes(EX.facePull) && espalda.includes(EX.militar));
    assert.ok(pierna.includes(EX.absDisco) && pierna.includes(EX.oblicuos));
    assert.ok(gluteos.includes(EX.rodilla) && gluteos.includes(EX.plancha));
    const all = [...pecho, ...espalda, ...pierna, ...gluteos];
    assert.equal(new Set(all).size, all.length);
  });

  test("pecho trae rompecráneos y ya no trae declinado ni copa", () => {
    const pecho = splitExerciseIds(SPLIT[0]);
    assert.ok(pecho.includes(EX.rompecraneos));
    assert.equal(pecho.includes(EX.declinado), false);
    assert.equal(pecho.includes(EX.copa), false);
  });

  test("circuito de pierna es de 3 rondas", () => {
    assert.equal(SPLIT[2].circuits[0].rounds, 3);
  });
});

describe("alias de títulos viejos", () => {
  test("mapea los títulos del split de 5 días", () => {
    assert.equal(splitDayByTitle("Pecho y tríceps")?.id, "pecho-hombro");
    assert.equal(splitDayByTitle("Espalda y bíceps")?.id, "espalda-biceps-hombro");
    assert.equal(splitDayByTitle("Pierna")?.id, "pierna-abdomen");
    assert.equal(splitDayByTitle("Glúteos")?.id, "gluteos-abdomen");
    assert.equal(splitDayByTitle("Abdomen y hombros")?.id, "pecho-hombro");
  });

  test("tras Espalda del split viejo sigue Pierna y abdomen", () => {
    const data = dataWith([done("w1", "Espalda y bíceps", "2026-12-18T17:00:00.000Z")]);
    assert.equal(nextSplitDay(data).id, "pierna-abdomen");
  });

  test("la rotación de 4 días es circular", () => {
    const cases = [
      ["Pecho, tríceps y hombro", "espalda-biceps-hombro"],
      ["Espalda, bíceps y hombro", "pierna-abdomen"],
      ["Pierna y abdomen", "gluteos-abdomen"],
      ["Glúteos y abdomen", "pecho-hombro"],
    ];
    for (const [title, expected] of cases) {
      const data = dataWith([done("w1", title, "2026-12-18T17:00:00.000Z")]);
      assert.equal(nextSplitDay(data).id, expected, title);
    }
  });
});

describe("inferencia por ejercicios", () => {
  test("las anclas desempatan días con hombro/abdomen compartidos", () => {
    const workout = done("w1", "", "2026-12-18T17:00:00.000Z");
    const data = dataWith([workout], {
      w1: [EX.jalon, EX.remo, EX.facePull, EX.militar],
    });
    assert.equal(inferSplitDay(data, workout)?.id, "espalda-biceps-hombro");
  });

  test("sin título ni ejercicios suficientes no infiere", () => {
    const workout = done("w1", "", "2026-12-18T17:00:00.000Z");
    const data = dataWith([workout], { w1: [EX.laterales] });
    assert.equal(inferSplitDay(data, workout), null);
  });
});

describe("Fase 2/3: splitDayId y frecuencia semanal", () => {
  test("splitDayId manda sobre el título", () => {
    const w = { ...done("w1", "Pierna", "2026-12-18T17:00:00.000Z"), splitDayId: "gluteos-abdomen" };
    assert.equal(inferSplitDay(dataWith([w]), w).id, "gluteos-abdomen");
    assert.equal(nextSplitDay(dataWith([w])).id, "pecho-hombro");
  });
  test("splitDayId inválido cae a título/inferencia", () => {
    const w = { ...done("w1", "Espalda y bíceps", "2026-12-18T17:00:00.000Z"), splitDayId: "no-existe" };
    assert.equal(inferSplitDay(dataWith([w]), w).id, "espalda-biceps-hombro");
  });
  test("resumen semanal cuenta hombro y abdomen 2x", () => {
    const mk = (id, splitDayId, startedAt) => ({ id, title: null, status: "completed", startedAt, splitDayId, userId: "u1" });
    const data = dataWith([
      mk("a", "pecho-hombro", "2026-12-15T17:00:00.000Z"),
      mk("b", "espalda-biceps-hombro", "2026-12-16T17:00:00.000Z"),
      mk("c", "pierna-abdomen", "2026-12-17T17:00:00.000Z"),
      mk("d", "gluteos-abdomen", "2026-12-18T17:00:00.000Z"),
      mk("e", "pecho-hombro", "2026-12-01T17:00:00.000Z"),
    ]);
    const s = splitWeekSummary(data, "u1", new Date("2026-12-19T17:00:00.000Z"));
    assert.equal(s.hombro, 2);
    assert.equal(s.abdomen, 2);
    assert.deepEqual(s.days.map((d) => d.sessions), [1, 1, 1, 1]);
  });
});
