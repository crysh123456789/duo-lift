import { EX, omitSeedHistory } from "./seed";
import { todayStamp } from "./nutrition";
import type { GymData, Workout } from "./types";

export type SplitStation = {
  exerciseId: string;
  kind: "straight" | "circuit";
};

export type SplitCircuit = {
  name: string;
  exerciseIds: string[];
  rounds: number;
};

export type SplitDay = {
  id: "pecho-hombro" | "espalda-biceps-hombro" | "pierna-abdomen" | "gluteos-abdomen";
  title: string;
  circuits: SplitCircuit[];
  straightIds: string[];
};

/**
 * Split de 4 días (2026-12-19): hombro va con pecho y con espalda,
 * abdomen va con pierna y con glúteos. Los ejercicios de hombro/abdomen
 * se reparten para no repetir el mismo estímulo dos veces por semana;
 * reutilizan los mismos exerciseId, así que el historial y las cargas
 * previas se comparten entre días sin duplicar el catálogo.
 */
export const SPLIT: SplitDay[] = [
  {
    id: "pecho-hombro",
    title: "Pecho, tríceps y hombro",
    circuits: [],
    straightIds: [
      EX.banca,
      EX.inclinada,
      EX.aperturas,
      EX.fondos,
      EX.poleaTriceps,
      EX.rompecraneos,
      EX.laterales,
      EX.frontales,
    ],
  },
  {
    id: "espalda-biceps-hombro",
    title: "Espalda, bíceps y hombro",
    circuits: [
      {
        name: "Jalón + Invertida",
        exerciseIds: [EX.jalon, EX.invertida],
        rounds: 3,
      },
    ],
    straightIds: [EX.remo, EX.remoManc, EX.curlInclinado, EX.martillo, EX.scott, EX.facePull, EX.militar],
  },
  {
    id: "pierna-abdomen",
    title: "Pierna y abdomen",
    circuits: [
      {
        name: "Abductores → Zancadas → Hack",
        exerciseIds: [EX.abductores, EX.zancadas, EX.hatch],
        rounds: 3,
      },
    ],
    straightIds: [EX.prensa, EX.femoral, EX.absDisco, EX.oblicuos],
  },
  {
    id: "gluteos-abdomen",
    title: "Glúteos y abdomen",
    circuits: [],
    straightIds: [EX.bulgaras, EX.deadlift, EX.hipThrust, EX.goblet, EX.rodilla, EX.plancha],
  },
];

/** Títulos del split anterior (5 días) → día equivalente del split de 4. */
const LEGACY_TITLE_ALIASES: Record<string, SplitDay["id"]> = {
  "pecho y tríceps": "pecho-hombro",
  pecho: "pecho-hombro",
  "espalda y bíceps": "espalda-biceps-hombro",
  pierna: "pierna-abdomen",
  glúteos: "gluteos-abdomen",
  gluteos: "gluteos-abdomen",
  "abdomen y hombros": "pecho-hombro",
};

/**
 * Ejercicios ancla por día: pesan más al inferir el día por ejercicios,
 * porque hombro/abdomen ahora aparecen en dos días y no deben desempatar.
 */
const ANCHOR_IDS: Record<SplitDay["id"], string[]> = {
  "pecho-hombro": [EX.banca, EX.inclinada, EX.aperturas],
  "espalda-biceps-hombro": [EX.jalon, EX.remo, EX.remoManc],
  "pierna-abdomen": [EX.prensa, EX.hatch, EX.abductores],
  "gluteos-abdomen": [EX.hipThrust, EX.bulgaras, EX.deadlift],
};

export function splitExerciseIds(day: SplitDay): string[] {
  return [...day.circuits.flatMap((c) => c.exerciseIds), ...day.straightIds];
}

export function splitDayByTitle(title: string | null | undefined): SplitDay | null {
  if (!title?.trim()) return null;
  const needle = title.trim().toLowerCase();
  const exact = SPLIT.find((d) => d.title.toLowerCase() === needle);
  if (exact) return exact;
  const aliasId = LEGACY_TITLE_ALIASES[needle];
  if (aliasId) return SPLIT.find((d) => d.id === aliasId) ?? null;
  return (
    SPLIT.find(
      (d) =>
        d.title.toLowerCase().startsWith(`${needle} `) ||
        d.title.toLowerCase().startsWith(`${needle} y`) ||
        needle.startsWith(d.title.toLowerCase().split(" y ")[0] ?? ""),
    ) ?? null
  );
}

export function inferSplitDay(data: GymData, workout: Workout): SplitDay | null {
  const byId = SPLIT.find((d) => d.id === workout.splitDayId);
  if (byId) return byId;
  const byTitle = splitDayByTitle(workout.title);
  if (byTitle) return byTitle;

  const blockIds = data.blocks.filter((b) => b.workoutId === workout.id).map((b) => b.id);
  const exerciseIds = new Set(
    data.stations.filter((s) => blockIds.includes(s.blockId)).map((s) => s.exerciseId),
  );
  if (exerciseIds.size === 0) return null;

  let best: SplitDay | null = null;
  let bestScore = 0;
  let bestHits = 0;
  for (const day of SPLIT) {
    const ids = splitExerciseIds(day);
    const hits = ids.filter((id) => exerciseIds.has(id)).length;
    const anchorHits = ANCHOR_IDS[day.id].filter((id) => exerciseIds.has(id)).length;
    const score = hits + anchorHits * 3;
    if (score > bestScore) {
      best = day;
      bestScore = score;
      bestHits = hits;
    }
  }
  return bestHits >= 2 ? best : null;
}

export function lastCompletedWorkout(data: GymData): Workout | undefined {
  data = omitSeedHistory(data);
  return [...data.workouts]
    .filter((w) => w.status === "completed")
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
}

export function nextSplitDay(data: GymData): SplitDay {
  const last = lastCompletedWorkout(data);
  if (!last) return SPLIT[0]!;
  const day = inferSplitDay(data, last);
  if (!day) return SPLIT[0]!;
  const idx = SPLIT.findIndex((d) => d.id === day.id);
  return SPLIT[(idx + 1) % SPLIT.length]!;
}

export function trainedToday(data: GymData, userId: string, now = new Date()): boolean {
  data = omitSeedHistory(data);
  const stamp = todayStamp(now);
  return data.workouts.some(
    (w) =>
      w.userId === userId &&
      w.status === "completed" &&
      todayStamp(new Date(w.startedAt)) === stamp,
  );
}

export function splitHeadline(data: GymData, userId: string): { day: SplitDay; kicker: string } {
  const day = nextSplitDay(data);
  const kicker = trainedToday(data, userId) ? `Siguiente: ${day.title}` : `Hoy toca: ${day.title}`;
  return { day, kicker };
}

/** Fase 3: sesiones completadas por día del split en los últimos 7 días. */
export function splitWeekSummary(data: GymData, userId: string, now = new Date()) {
  const since = now.getTime() - 7 * 24 * 60 * 60 * 1000;
  const counts = new Map<SplitDay["id"], number>(SPLIT.map((d) => [d.id, 0]));
  for (const w of omitSeedHistory(data).workouts) {
    if (w.userId !== userId || w.status !== "completed") continue;
    if (new Date(w.startedAt).getTime() < since) continue;
    const day = inferSplitDay(data, w);
    if (day) counts.set(day.id, (counts.get(day.id) ?? 0) + 1);
  }
  return {
    days: SPLIT.map((d) => ({ id: d.id, title: d.title, sessions: counts.get(d.id) ?? 0 })),
    hombro: (counts.get("pecho-hombro") ?? 0) + (counts.get("espalda-biceps-hombro") ?? 0),
    abdomen: (counts.get("pierna-abdomen") ?? 0) + (counts.get("gluteos-abdomen") ?? 0),
  };
}
