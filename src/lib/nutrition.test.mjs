import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { dueReminders, DEFAULT_REMINDERS } from "./reminders.ts";
import {
  BODY_WEIGHT_ERROR,
  BODY_WEIGHT_NUMERIC_ERROR,
  collapseFoodDays,
  copiedDayMeals,
  copyMealEntry,
  dayTotals,
  diaryProteinGoal,
  emptyMeals,
  formatDayTotals,
  formatTotals,
  macroKcal,
  manualProteinGoal,
  mergeFoodDayPair,
  parseBodyWeightInput,
  proteinGoalAfterConfirm,
  proteinGoalNeedsConfirm,
  WEIGHT_PROTEIN_ACTION,
  weightProteinLabel,
  weightProteinSuggestion,
  mealSummary,
  mealTotals,
  normalizeMealEntry,
  normalizeMealLog,
  nutritionComment,
  parseMealDump,
  previousLoggedFoodDay,
  proteinTargetG,
  upsertFoodDay,
} from "./nutrition.ts";
import { collectTombstones, mergeRemoteSnapshot } from "./sync/merge.ts";
import { prepareSyncSnapshot } from "./sync/round.ts";
import { toSyncPayload } from "./sync/payload.ts";
import { gymFromRows } from "./sync/rows.ts";
import { canonicalize } from "./sync/snapshot.ts";
import { stableStringify } from "./sync/stable.ts";

const cristian = {
  id: "user-cristian",
  email: "cristian@duo.lift",
  displayName: "Cristian",
  avatarHue: 78,
  unitSystem: "kg",
  heightCm: 167,
  weightKg: 60,
  nutritionGoal: "surplus_muscle",
  createdAt: "2026-01-01T00:00:00.000Z",
};

const reminders = {
  enabled: false,
  lastFired: {},
  meals: {
    desayuno: { enabled: true, time: "08:00" },
    mediaManana: { enabled: true, time: "11:00" },
    almuerzo: { enabled: true, time: "13:00" },
    mediaTarde: { enabled: true, time: "16:30" },
    cena: { enabled: true, time: "20:00" },
  },
  gym: { enabled: true, time: "18:00" },
};

function gym(patch = {}) {
  return {
    users: [cristian],
    duo: { id: "duo-1", name: "Duo Lift", inviteCode: "GYM2", createdAt: "2026-01-01T00:00:00.000Z" },
    members: [{ duoId: "duo-1", userId: "user-cristian", role: "owner", joinedAt: "2026-01-01T00:00:00.000Z" }],
    exercises: [],
    workouts: [],
    blocks: [],
    stations: [],
    sets: [],
    reactions: [],
    workingLoads: {},
    foodDays: [],
    reminders,
    ...patch,
  };
}

const huevo = { id: "huevo", name: "Huevo", grams: 100, proteinG: 13, carbsG: 1, fatG: 11 };
const avena = { id: "avena", name: "Avena", grams: 60, proteinG: 8, carbsG: 40, fatG: 4 };
const leche = { id: "leche", name: "Leche", grams: 200, proteinG: 7, carbsG: 10, fatG: 6 };

function breakfastLog() {
  const meals = emptyMeals();
  meals.desayuno = { time: "08:30", note: "", items: [huevo, avena, leche] };
  return meals;
}

describe("day totals", () => {
  test("sums P/C/G and derives kcal with 4, 4 and 9", () => {
    const meal = mealTotals({ time: "08:30", note: "", items: [huevo, avena, leche] });
    assert.equal(meal.proteinG, 28);
    assert.equal(meal.carbsG, 51);
    assert.equal(meal.fatG, 21);
    assert.equal(meal.kcal, macroKcal(28, 51, 21));
    assert.equal(meal.kcal, 505);

    const meals = breakfastLog();
    meals.almuerzo = {
      time: "13:00",
      note: "",
      items: [{ id: "pollo", name: "Pollo", grams: 150, proteinG: 40, carbsG: 0, fatG: 5 }],
    };
    const day = dayTotals(meals);
    assert.equal(day.proteinG, 68);
    assert.equal(day.carbsG, 51);
    assert.equal(day.fatG, 26);
    assert.equal(day.kcal, macroKcal(68, 51, 26));
    assert.equal(formatTotals(day, proteinTargetG(60)), "P 68/108 · C 51 · G 26 · 710 kcal");
    assert.equal(mealSummary(meals.desayuno), "3 ítems · 28g prot");
    assert.equal(mealSummary({ time: null, note: "", items: [huevo] }), "1 ítem · 13g prot");
  });

  test("null macros count as zero and do not erase the item", () => {
    const meal = mealTotals({
      time: null,
      note: "",
      items: [{ id: "pan", name: "Pan", grams: 40, proteinG: null, carbsG: 20, fatG: null }],
    });
    assert.equal(meal.proteinG, 0);
    assert.equal(meal.carbsG, 20);
    assert.equal(meal.kcal, 80);
  });
});

describe("manual nutrition goals", () => {
  test("the diary uses a manual protein goal, otherwise 1.8 g per kilo of body weight", () => {
    assert.equal(manualProteinGoal({ proteinTargetG: 90, weightKg: 60 }), 90);
    assert.equal(manualProteinGoal({ weightKg: 60 }), null);
    assert.equal(manualProteinGoal({ proteinTargetG: 0, weightKg: 60 }), 0);
    assert.equal(diaryProteinGoal({ proteinTargetG: 90, weightKg: 60 }), 90);
    assert.equal(diaryProteinGoal({ weightKg: 60 }), 108);
    assert.equal(diaryProteinGoal({ proteinTargetG: 0, weightKg: 60 }), 0);
    assert.equal(diaryProteinGoal({ weightKg: 10 }), null);
    assert.equal(proteinTargetG(60), 108);
    const day = dayTotals(breakfastLog());
    assert.equal(formatTotals(day, manualProteinGoal({ weightKg: 60 })), "P 28/— · C 51 · G 21 · 505 kcal");
    assert.equal(formatTotals(day, manualProteinGoal({ proteinTargetG: 90, weightKg: 60 })), "P 28/90 · C 51 · G 21 · 505 kcal");
    assert.equal(
      formatDayTotals(day, { proteinTargetG: 120, kcalTarget: 2500, weightKg: 60 }),
      "P 28/120 · C 51 · G 21 · 505/2500 kcal",
    );
    assert.equal(formatDayTotals(day, { weightKg: 60 }), "P 28/108 · C 51 · G 21 · 505 kcal");
    assert.equal(formatDayTotals(day, { weightKg: 60.4 }), "P 28/109 · C 51 · G 21 · 505 kcal");
    assert.equal(formatDayTotals(day, {}), "P 28/— · C 51 · G 21 · 505 kcal");

    const withGoal = nutritionComment({ ...cristian, proteinTargetG: 90 }, breakfastLog());
    assert.match(withGoal, /90 g/);
    assert.equal(/108/.test(withGoal), false);
    const unset = nutritionComment(cristian, breakfastLog());
    assert.match(unset, /108 g/);
    const noteOnly = { ...emptyMeals(), desayuno: { time: "08:00", items: [], note: "avena" } };
    assert.match(nutritionComment(cristian, noteOnly), /108 g de proteína/);
    assert.match(nutritionComment({ ...cristian, proteinTargetG: 90, kcalTarget: 2200 }, noteOnly), /90 g de proteína y 2200 kcal/);
    assert.equal(/108/.test(nutritionComment({ ...cristian, proteinTargetG: 90, kcalTarget: 2200 }, noteOnly)), false);
  });

  test("weight never rewrites the stored protein goal; the suggestion applies only after confirm", () => {
    assert.equal(weightProteinSuggestion(60), 108);
    assert.equal(weightProteinSuggestion(60.4), 109);
    assert.equal(weightProteinSuggestion(60.44), null);
    assert.equal(weightProteinSuggestion(10), null);
    assert.equal(weightProteinSuggestion(400.5), null);
    assert.equal(weightProteinSuggestion(null), null);
    assert.equal(weightProteinSuggestion(0), null);
    assert.equal(weightProteinLabel(60), "60 kg → 108 g");
    assert.equal(weightProteinLabel(60.4), "60,4 kg → 109 g");
    assert.equal(weightProteinLabel(10), null);
    assert.equal(weightProteinLabel(null), null);
    assert.equal(WEIGHT_PROTEIN_ACTION, "Calcular según mi peso");

    assert.equal(proteinGoalAfterConfirm(120, 108, false), 120);
    assert.equal(proteinGoalAfterConfirm(120, weightProteinSuggestion(60), false), 120);
    assert.equal(proteinGoalAfterConfirm(120, 108, true), 108);
    assert.equal(proteinGoalAfterConfirm(null, 108, false), null);
    assert.equal(proteinGoalAfterConfirm(null, 108, true), 108);
    assert.equal(proteinGoalAfterConfirm(120, null, true), 120);
    assert.equal(proteinGoalNeedsConfirm(null, 108), true);
    assert.equal(proteinGoalNeedsConfirm(120, 108), true);
    assert.equal(proteinGoalNeedsConfirm(108, 108), false);
    assert.equal(proteinGoalNeedsConfirm(90, null), false);

    const store = readFileSync(new URL("./store.ts", import.meta.url), "utf8");
    assert.equal(/proteinGoalAfterWeightChange|proteinTargetG = driven/.test(store), false);
    const control = readFileSync(new URL("../components/weight-protein-control.tsx", import.meta.url), "utf8");
    assert.match(control, /\{WEIGHT_PROTEIN_ACTION\}/);
    assert.match(control, /proteinGoalAfterConfirm\(/);
    const confirmCall = control.indexOf("proteinGoalAfterConfirm(");
    const applyCall = control.indexOf("onApply(next)");
    assert.equal(confirmCall >= 0 && applyCall > confirmCall, true);
    assert.match(readFileSync(new URL("../app/profile/page.tsx", import.meta.url), "utf8"), /WeightProteinControl/);
    assert.match(
      readFileSync(new URL("../components/nutrition-diary.tsx", import.meta.url), "utf8"),
      /WeightProteinControl/,
    );
  });

  test("the weight field accepts one comma decimal and rejects anything else", () => {
    assert.equal(BODY_WEIGHT_ERROR, "Usa un número entre 20 y 400, con máximo un decimal");
    assert.equal(BODY_WEIGHT_NUMERIC_ERROR, "El peso debe ser un número");
    assert.deepEqual(parseBodyWeightInput("60,4"), { state: "ok", weightKg: 60.4 });
    assert.deepEqual(parseBodyWeightInput("60.4"), { state: "ok", weightKg: 60.4 });
    assert.deepEqual(parseBodyWeightInput(" 20 "), { state: "ok", weightKg: 20 });
    assert.deepEqual(parseBodyWeightInput("400"), { state: "ok", weightKg: 400 });
    assert.deepEqual(parseBodyWeightInput(""), { state: "empty", weightKg: null });
    assert.deepEqual(parseBodyWeightInput("   "), { state: "empty", weightKg: null });
    assert.deepEqual(parseBodyWeightInput("60,"), { state: "incomplete" });
    assert.deepEqual(parseBodyWeightInput("60."), { state: "incomplete" });
    assert.deepEqual(parseBodyWeightInput("abc"), { state: "error", message: BODY_WEIGHT_NUMERIC_ERROR });
    assert.deepEqual(parseBodyWeightInput("60.4.1"), { state: "error", message: BODY_WEIGHT_NUMERIC_ERROR });
    assert.deepEqual(parseBodyWeightInput("60,44"), { state: "error", message: BODY_WEIGHT_ERROR });
    assert.deepEqual(parseBodyWeightInput("10"), { state: "error", message: BODY_WEIGHT_ERROR });
    assert.deepEqual(parseBodyWeightInput("400.5"), { state: "error", message: BODY_WEIGHT_ERROR });
    assert.deepEqual(parseBodyWeightInput("-1"), { state: "error", message: BODY_WEIGHT_ERROR });
    const field = readFileSync(new URL("../components/body-weight-field.tsx", import.meta.url), "utf8");
    assert.match(field, /inputMode="decimal"/);
    assert.match(field, /\{message\}/);
    assert.match(field, /role="alert"/);
  });

  test("manual targets round-trip through the sync payload", () => {
    const user = {
      ...cristian,
      id: "11111111-1111-4111-8111-111111111111",
      proteinTargetG: 90,
      kcalTarget: 2200,
    };
    const payload = toSyncPayload(gym({ users: [user] }), []);
    assert.equal(payload.users[0].protein_target_g, 90);
    assert.equal(payload.users[0].kcal_target, 2200);
    const untouched = toSyncPayload(gym({ users: [cristian] }), []);
    assert.equal(Object.hasOwn(untouched.users[0], "protein_target_g"), false);
    assert.equal(Object.hasOwn(untouched.users[0], "kcal_target"), false);
    assert.equal(Object.hasOwn(untouched.users[0], "targets_updated_at"), false);
    const cleared = toSyncPayload(
      gym({
        users: [
          {
            ...cristian,
            proteinTargetG: null,
            kcalTarget: null,
            proteinTargetUpdatedAt: "2026-10-24T16:00:00.000Z",
            kcalTargetUpdatedAt: "2026-10-24T16:00:00.000Z",
          },
        ],
      }),
      [],
    );
    assert.equal(cleared.users[0].protein_target_g, null);
    assert.equal(cleared.users[0].kcal_target, null);
    assert.equal(cleared.users[0].targets_updated_at, "2026-10-24T16:00:00.000Z");
    const { data } = gymFromRows({
      duo: { id: "duo-1", name: "Duo Lift", invite_code: "GYM2", created_at: "2026-01-01T00:00:00.000Z" },
      users: [
        {
          id: user.id,
          email: user.email,
          display_name: user.displayName,
          avatar_hue: 78,
          unit_system: "kg",
          height_cm: "167",
          weight_kg: "60",
          nutrition_goal: "surplus_muscle",
          protein_target_g: "90",
          kcal_target: "2200",
          targets_updated_at: "2026-10-24T15:00:00.000Z",
          created_at: "2026-01-01T00:00:00.000Z",
        },
      ],
      members: [],
      exercises: [],
      workouts: [],
      blocks: [],
      stations: [],
      sets: [],
      reactions: [],
      foodDays: [],
      loads: [],
      reminders: null,
    });
    assert.equal(data.users[0].proteinTargetG, 90);
    assert.equal(data.users[0].kcalTarget, 2200);
    assert.equal(data.users[0].targetsUpdatedAt, "2026-10-24T15:00:00.000Z");
  });

  test("the sync payload rounds weight to 1 decimal and clamps targets before send", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    const sent = (patch) =>
      toSyncPayload(gym({ users: [{ ...cristian, id, ...patch }] }), []).users[0];
    assert.equal(sent({ weightKg: 60.4 }).weight_kg, 60.4);
    assert.equal(sent({ weightKg: 60.44 }).weight_kg, 60.4);
    assert.equal(sent({ weightKg: 10 }).weight_kg, 20);
    assert.equal(sent({ weightKg: 400.5 }).weight_kg, 400);
    assert.notEqual(sent({ weightKg: 10 }).weight_kg, 10);
    assert.notEqual(sent({ weightKg: 400.5 }).weight_kg, 400.5);
    const absent = sent({ weightKg: null, heightCm: null, profileEditedAt: "2026-10-24T16:00:00.000Z" });
    assert.equal(Object.hasOwn(absent, "weight_kg"), false);
    assert.equal(Object.hasOwn(absent, "height_cm"), false);
    assert.equal(Object.hasOwn(absent, "profile_updated_at"), false);
    const edited = sent({
      weightKg: 70,
      heightCm: 168,
      profileEditedAt: "2026-10-24T16:00:00.000Z",
    });
    assert.equal(edited.weight_kg, 70);
    assert.equal(edited.height_cm, 168);
    assert.equal(edited.profile_updated_at, "2026-10-24T16:00:00.000Z");
    const clipped = sent({
      proteinTargetG: 900.6,
      kcalTarget: 25000.4,
      weightKg: 60.4,
      proteinTargetUpdatedAt: "2026-10-24T16:00:00.000Z",
      kcalTargetUpdatedAt: "2026-10-24T16:00:00.000Z",
    });
    assert.equal(clipped.protein_target_g, 500);
    assert.equal(clipped.kcal_target, 10000);
    assert.equal(clipped.weight_kg, 60.4);
  });

  test("an out-of-range height is omitted from sync instead of aborting the batch", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    const sent = (patch) =>
      toSyncPayload(gym({ users: [{ ...cristian, id, ...patch }] }), []).users[0];
    for (const heightCm of [0, 49.9, 272.1, 300, Number.NaN]) {
      assert.equal(Object.hasOwn(sent({ heightCm }), "height_cm"), false);
    }
    assert.equal(sent({ heightCm: 175.55 }).height_cm, 175.6);
    assert.equal(sent({ heightCm: 50 }).height_cm, 50);
    assert.equal(sent({ heightCm: 272 }).height_cm, 272);
  });
});

describe("duplicate food days", () => {
  test("keeps non-empty slots and lets the newer item win", () => {
    const older = {
      id: "food-old",
      userId: "user-cristian",
      date: "2026-10-20",
      meals: {
        desayuno: {
          time: "08:00",
          note: "casero",
          items: [
            { id: "huevo", name: "Huevo", grams: 50, proteinG: 6, carbsG: 0, fatG: 5 },
            { id: "avena", name: "Avena", grams: 40, proteinG: 5, carbsG: 27, fatG: 3 },
          ],
        },
        cena: { time: "20:00", note: "", items: [{ id: "atun", name: "Atún", grams: 80, proteinG: 20, carbsG: 0, fatG: 1 }] },
      },
      comment: "mañana",
      rawInput: null,
      updatedAt: "2026-10-20T10:00:00.000Z",
    };
    const newer = {
      id: "food-new",
      userId: "user-cristian",
      date: "2026-10-20",
      meals: {
        desayuno: {
          time: "08:30",
          note: "",
          items: [{ id: "huevo", name: "Huevo revuelto", grams: 60, proteinG: 8, carbsG: 1, fatG: 6 }],
        },
        almuerzo: {
          time: "13:00",
          note: "",
          items: [{ id: "pollo", name: "Pollo", grams: 150, proteinG: 40, carbsG: 0, fatG: 5 }],
        },
      },
      comment: "",
      rawInput: null,
      updatedAt: "2026-10-20T18:00:00.000Z",
    };
    const [day] = collapseFoodDays([newer, older]);
    assert.equal(day.id, "food-new");
    assert.deepEqual(
      day.meals.desayuno.items.map((item) => item.name),
      ["Huevo revuelto", "Avena"],
    );
    assert.equal(day.meals.desayuno.time, "08:30");
    assert.equal(day.meals.desayuno.note, "casero");
    assert.equal(day.meals.almuerzo.items[0].name, "Pollo");
    assert.equal(day.meals.cena.items[0].name, "Atún");
    assert.equal(day.comment, "mañana");
  });
});

describe("soft-migrate legacy text", () => {
  test("string slots become notes and stay editable beside new items", () => {
    const legacy = {
      desayuno: "avena y huevos",
      mediaManana: "",
      almuerzo: "arroz con pollo",
      mediaTarde: "   ",
      cena: "",
    };
    const migrated = normalizeMealLog(legacy);
    assert.equal(migrated.desayuno.note, "avena y huevos");
    assert.equal(migrated.desayuno.time, null);
    assert.deepEqual(migrated.desayuno.items, []);
    assert.equal(migrated.almuerzo.note, "arroz con pollo");
    assert.equal(migrated.mediaManana.note, "");

    const first = upsertFoodDay({
      foodDays: [],
      user: cristian,
      userId: cristian.id,
      date: "2026-10-22",
      meals: legacy,
      now: "2026-10-22T12:00:00.000Z",
      createId: () => "food-legacy",
    });
    assert.equal(first.saved.meals.desayuno.note, "avena y huevos");

    const withItems = upsertFoodDay({
      foodDays: first.foodDays,
      user: cristian,
      userId: cristian.id,
      date: "2026-10-22",
      meals: {
        desayuno: {
          ...first.saved.meals.desayuno,
          time: "08:15",
          items: [huevo],
        },
      },
      now: "2026-10-22T13:00:00.000Z",
    });
    assert.equal(withItems.saved.id, "food-legacy");
    assert.equal(withItems.saved.meals.desayuno.note, "avena y huevos");
    assert.equal(withItems.saved.meals.desayuno.time, "08:15");
    assert.equal(withItems.saved.meals.desayuno.items[0].name, "Huevo");
    assert.equal(withItems.saved.meals.almuerzo.note, "arroz con pollo");
    assert.equal(dayTotals(withItems.saved.meals).proteinG, 13);
  });

  test("a pasted paragraph fills notes without wiping items or time", () => {
    const base = emptyMeals();
    base.desayuno = { time: "08:00", note: "", items: [huevo] };
    const next = parseMealDump("Desayuno: café con pan. Cena: sopa.", base);
    assert.equal(next.desayuno.time, "08:00");
    assert.equal(next.desayuno.items[0].id, "huevo");
    assert.equal(next.desayuno.note, "café con pan.");
    assert.equal(next.cena.note, "sopa.");
  });

  test("canonicalize is idempotent so a legacy day does not sync forever", () => {
    const once = canonicalize(
      gym({
        foodDays: [
          {
            id: "food-legacy",
            userId: "user-cristian",
            date: "2026-10-22",
            meals: { desayuno: "avena y huevos", mediaManana: "", almuerzo: "", mediaTarde: "", cena: "" },
            comment: "",
            rawInput: "avena y huevos",
            updatedAt: "2026-10-22T12:00:00.000Z",
          },
        ],
      }),
    );
    const twice = canonicalize(once);
    assert.equal(stableStringify(once.foodDays), stableStringify(twice.foodDays));
    assert.equal(once.foodDays[0].meals.desayuno.note, "avena y huevos");
    assert.deepEqual(once.foodDays[0].meals.desayuno.items, []);
  });
});

describe("time and items persistence", () => {
  test("keeps time and items on the day, and a later day does not replace it", () => {
    const saved = upsertFoodDay({
      foodDays: [],
      user: cristian,
      userId: cristian.id,
      date: "2026-10-22",
      meals: breakfastLog(),
      now: "2026-10-22T12:00:00.000Z",
      createId: () => "food-22",
    });
    assert.equal(saved.saved.meals.desayuno.time, "08:30");
    assert.equal(saved.saved.meals.desayuno.items.length, 3);

    const cleared = upsertFoodDay({
      foodDays: saved.foodDays,
      user: cristian,
      userId: cristian.id,
      date: "2026-10-22",
      meals: {
        desayuno: { ...saved.saved.meals.desayuno, time: null },
      },
      now: "2026-10-22T12:05:00.000Z",
    });
    assert.equal(cleared.saved.meals.desayuno.time, null);
    assert.equal(cleared.saved.meals.desayuno.items.length, 3);

    const restored = upsertFoodDay({
      foodDays: cleared.foodDays,
      user: cristian,
      userId: cristian.id,
      date: "2026-10-22",
      meals: {
        desayuno: { ...cleared.saved.meals.desayuno, time: "8:05" },
      },
      now: "2026-10-22T12:06:00.000Z",
    });
    assert.equal(restored.saved.meals.desayuno.time, "08:05");
    assert.equal(normalizeMealEntry({ time: "25:99", items: [], note: "" }).time, null);

    const nextDay = upsertFoodDay({
      foodDays: restored.foodDays,
      user: cristian,
      userId: cristian.id,
      date: "2026-10-23",
      meals: {
        almuerzo: {
          time: "13:10",
          note: "",
          items: [{ id: "pollo", name: "Pollo", grams: 150, proteinG: 40, carbsG: 0, fatG: 5 }],
        },
      },
      now: "2026-10-23T18:00:00.000Z",
      createId: () => "food-23",
    });
    assert.equal(nextDay.foodDays.length, 2);
    const yesterday = nextDay.foodDays.find((day) => day.date === "2026-10-22");
    assert.equal(yesterday.meals.desayuno.time, "08:05");
    assert.equal(yesterday.meals.desayuno.items.length, 3);
    assert.equal(nextDay.saved.meals.almuerzo.items[0].proteinG, 40);
  });

  test("drops a blank item and syncs the structured meal both ways", () => {
    const meals = breakfastLog();
    meals.desayuno.items = [...meals.desayuno.items, { id: "blank", name: "  ", grams: null, proteinG: null, carbsG: null, fatG: null }];
    const saved = upsertFoodDay({
      foodDays: [],
      user: cristian,
      userId: cristian.id,
      date: "2026-10-23",
      meals,
      now: "2026-10-23T12:00:00.000Z",
      createId: () => "food-23",
    });
    assert.deepEqual(
      saved.saved.meals.desayuno.items.map((item) => item.id),
      ["huevo", "avena", "leche"],
    );

    const payload = toSyncPayload(gym({ foodDays: [saved.saved] }), []);
    assert.equal(payload.food_days[0].date, "2026-10-23");
    assert.equal(payload.food_days[0].meals.desayuno.time, "08:30");
    assert.equal(payload.food_days[0].meals.desayuno.items[1].name, "Avena");
    assert.equal(payload.food_days[0].meals.desayuno.items[1].carbsG, 40);

    const remoteTables = {
      duo: { id: "duo-1", name: "Duo Lift", invite_code: "GYM2", created_at: "2026-01-01T00:00:00.000Z" },
      users: [],
      members: [],
      exercises: [],
      workouts: [],
      blocks: [],
      stations: [],
      sets: [],
      reactions: [],
      loads: [],
      reminders: null,
      foodDays: [
        {
          id: "food-23",
          user_id: "user-cristian",
          date: "2026-10-23",
          meals: payload.food_days[0].meals,
          comment: saved.saved.comment,
          raw_input: null,
          updated_at: "2026-10-23T12:00:00.000Z",
        },
        {
          id: "food-old",
          user_id: "user-cristian",
          date: "2026-10-21",
          meals: { desayuno: "avena y huevos", mediaManana: "", almuerzo: "", mediaTarde: "", cena: "" },
          comment: "",
          raw_input: null,
          updated_at: "2026-10-21T12:00:00.000Z",
        },
      ],
    };
    const { data } = gymFromRows(remoteTables);
    const fresh = data.foodDays.find((day) => day.id === "food-23");
    const old = data.foodDays.find((day) => day.id === "food-old");
    assert.equal(fresh.meals.desayuno.time, "08:30");
    assert.equal(fresh.meals.desayuno.items[2].fatG, 6);
    assert.equal(dayTotals(fresh.meals).kcal, 505);
    assert.equal(old.meals.desayuno.note, "avena y huevos");
    assert.equal(old.meals.desayuno.items.length, 0);
  });

  test("a newer structured day wins over the same legacy row", () => {
    const legacy = gym({
      foodDays: [
        {
          id: "food-22",
          userId: "user-cristian",
          date: "2026-10-22",
          meals: { desayuno: "avena y huevos", mediaManana: "", almuerzo: "", mediaTarde: "", cena: "" },
          comment: "",
          rawInput: null,
          updatedAt: "2026-10-22T12:00:00.000Z",
        },
      ],
    });
    const remote = gym({
      foodDays: [
        {
          id: "food-22",
          userId: "user-cristian",
          date: "2026-10-22",
          meals: breakfastLog(),
          comment: "",
          rawInput: null,
          updatedAt: "2026-10-22T18:00:00.000Z",
        },
      ],
    });
    const merged = mergeRemoteSnapshot(legacy, remote, [], { seed: gym(), remindersFromServer: true });
    assert.equal(merged.foodDays[0].meals.desayuno.items.length, 3);
    assert.equal(merged.foodDays[0].meals.desayuno.time, "08:30");
    assert.equal(dayTotals(merged.foodDays[0].meals).proteinG, 28);
  });

  test("legacy free text still counts as logged for reminders", () => {
    const due = dueReminders({
      reminders: { ...DEFAULT_REMINDERS, enabled: true },
      userId: cristian.id,
      foodDays: [
        {
          id: "food-23",
          userId: cristian.id,
          date: "2026-10-23",
          meals: { desayuno: "huevos", mediaManana: "", almuerzo: "", mediaTarde: "", cena: "" },
          comment: "",
          rawInput: null,
          updatedAt: "2026-10-23T08:30:00.000Z",
        },
      ],
      workouts: [],
      now: new Date(2026, 9, 23, 9, 0, 0),
    });
    assert.equal(due.some((row) => row.key.endsWith(":desayuno")), false);
  });

  test("clearing every item of a meal stays empty after reload and on another device", () => {
    const saved = upsertFoodDay({
      foodDays: [],
      user: cristian,
      userId: cristian.id,
      date: "2026-10-22",
      meals: breakfastLog(),
      now: "2026-10-22T12:00:00.000Z",
      createId: () => "food-22",
    });
    const cleared = upsertFoodDay({
      foodDays: saved.foodDays,
      user: cristian,
      userId: cristian.id,
      date: "2026-10-22",
      meals: { desayuno: { time: "08:30", note: "", items: [] } },
      editedSlot: "desayuno",
      now: "2026-10-22T12:10:00.000Z",
    });
    assert.equal(cleared.saved.meals.desayuno.items.length, 0);
    assert.equal(cleared.saved.meals.desayuno.cleared, true);

    const stones = collectTombstones(
      gym({ foodDays: saved.foodDays }),
      gym({ foodDays: cleared.foodDays }),
    );
    assert.deepEqual(
      stones.filter((row) => row.entity === "mealItems").map((row) => row.id).sort(),
      ["avena", "huevo", "leche"],
    );
    assert.equal(stones.some((row) => row.entity === "foodDays"), false);

    const oneByOne = upsertFoodDay({
      foodDays: saved.foodDays,
      user: cristian,
      userId: cristian.id,
      date: "2026-10-22",
      meals: { desayuno: { time: "08:30", note: "", items: [huevo, avena] } },
      editedSlot: "desayuno",
      now: "2026-10-22T12:08:00.000Z",
    });
    assert.equal(oneByOne.saved.meals.desayuno.cleared, undefined);
    assert.deepEqual(
      oneByOne.saved.meals.desayuno.items.map((item) => item.id),
      ["huevo", "avena"],
    );
    assert.deepEqual(
      collectTombstones(gym({ foodDays: saved.foodDays }), gym({ foodDays: oneByOne.foodDays })),
      [{ entity: "mealItems", id: "leche" }],
    );

    const remote = gym({ foodDays: [saved.saved] });
    const local = gym({
      foodDays: [{ ...cleared.saved, id: "food-phone", updatedAt: "2026-10-22T18:00:00.000Z" }],
    });
    const prepared = prepareSyncSnapshot(local, remote, stones, { remindersFromServer: true });
    assert.equal(prepared.snapshot.foodDays.length, 1);
    assert.equal(prepared.snapshot.foodDays[0].meals.desayuno.items.length, 0);
    assert.equal(prepared.snapshot.foodDays[0].meals.desayuno.cleared, true);
    const payload = toSyncPayload(prepared.snapshot, prepared.tombstones);
    assert.deepEqual(payload.food_days[0].meals.desayuno.items, []);
    assert.equal(payload.food_days[0].meals.desayuno.cleared, true);
    assert.deepEqual(
      payload.tombstones.filter((row) => row.entity === "mealItems").map((row) => row.id).sort(),
      ["avena", "huevo", "leche"],
    );

    const withoutStones = prepareSyncSnapshot(local, remote, [], { remindersFromServer: true });
    assert.equal(withoutStones.snapshot.foodDays[0].meals.desayuno.items.length, 0);
    assert.equal(withoutStones.snapshot.foodDays[0].meals.desayuno.cleared, true);

    const reloaded = mergeRemoteSnapshot(
      gym({ foodDays: cleared.foodDays }),
      remote,
      stones,
      { seed: gym(), remindersFromServer: true },
    );
    assert.equal(reloaded.foodDays[0].meals.desayuno.items.length, 0);
    assert.equal(dayTotals(reloaded.foodDays[0].meals).proteinG, 0);
  });
});

describe("repeat the previous day", () => {
  const pollo = { id: "pollo", name: "Pollo", grams: 150, proteinG: 40, carbsG: 0, fatG: 5 };

  function dayRow(date, meals, userId = cristian.id) {
    return {
      id: `food-${userId}-${date}`,
      userId,
      date,
      meals,
      comment: "",
      rawInput: null,
      updatedAt: `${date}T20:00:00.000Z`,
    };
  }

  test("finds the nearest earlier day with anything logged", () => {
    const snack = emptyMeals();
    snack.cena = { time: "20:30", note: "", items: [pollo] };
    const data = {
      foodDays: [
        dayRow("2026-10-20", breakfastLog()),
        dayRow("2026-10-21", emptyMeals()),
        dayRow("2026-10-22", snack),
        dayRow("2026-10-23", breakfastLog(), "user-otra"),
      ],
    };
    // The 21st has nothing logged, so the source for the 22nd is the 20th.
    assert.equal(previousLoggedFoodDay(data, cristian.id, "2026-10-22")?.date, "2026-10-20");
    assert.equal(previousLoggedFoodDay(data, cristian.id, "2026-10-23")?.date, "2026-10-22");
    // The other person's 23rd never becomes Cristian's source.
    assert.equal(previousLoggedFoodDay(data, cristian.id, "2026-10-24")?.date, "2026-10-22");
    assert.equal(previousLoggedFoodDay(data, cristian.id, "2026-10-20"), null);
    assert.equal(previousLoggedFoodDay({ foodDays: [] }, cristian.id, "2026-10-24"), null);
  });

  test("copies a slot with fresh ids and leaves the original untouched", () => {
    const source = { time: "08:30", note: "con café", items: [huevo, avena] };
    let n = 0;
    const copy = copyMealEntry(source, () => `nuevo-${++n}`);
    assert.equal(copy.time, "08:30");
    assert.equal(copy.note, "con café");
    assert.deepEqual(
      copy.items.map((item) => item.id),
      ["nuevo-1", "nuevo-2"],
    );
    assert.deepEqual(
      copy.items.map((item) => item.name),
      ["Huevo", "Avena"],
    );
    copy.items[0].name = "Tortilla";
    copy.note = "otra nota";
    assert.equal(source.items[0].name, "Huevo");
    assert.equal(source.note, "con café");
    // An empty or legacy slot copies without error.
    assert.deepEqual(copyMealEntry(undefined), { time: null, note: "", items: [] });
    assert.deepEqual(copyMealEntry("nota suelta"), { time: null, note: "nota suelta", items: [] });
  });

  test("a full-day copy fills the slots and marks the replaced ones as cleared", () => {
    const source = breakfastLog();
    source.cena = { time: "20:30", note: "", items: [pollo] };
    const current = emptyMeals();
    current.desayuno = {
      time: "07:00",
      note: "",
      items: [{ id: "pan", name: "Pan", grams: 40, proteinG: 4, carbsG: 20, fatG: 1 }],
    };
    current.almuerzo = { time: "13:00", note: "", items: [pollo] };
    let n = 0;
    const copied = copiedDayMeals({ source, current, createId: () => `copia-${++n}` });
    assert.deepEqual(
      copied.desayuno.items.map((item) => item.name),
      ["Huevo", "Avena", "Leche"],
    );
    assert.ok(copied.desayuno.items.every((item) => item.id.startsWith("copia-")));
    assert.equal(copied.desayuno.cleared, undefined);
    assert.equal(copied.cena.items[0].name, "Pollo");
    // Almuerzo was empty on the source day: it stays empty and is marked
    // cleared, so a merge cannot refill it from the pre-copy day.
    assert.deepEqual(copied.almuerzo.items, []);
    assert.equal(copied.almuerzo.cleared, true);
    // Media mañana was empty on both days: empty, no flag needed.
    assert.deepEqual(copied.mediaManana, { time: null, note: "", items: [] });
  });

  test("saving a repeated day replaces the target and the cleared slot survives a merge", () => {
    const first = upsertFoodDay({
      foodDays: [],
      user: cristian,
      userId: cristian.id,
      date: "2026-10-22",
      meals: breakfastLog(),
      now: "2026-10-22T12:00:00.000Z",
      createId: () => "food-22",
    });
    const withToday = upsertFoodDay({
      foodDays: first.foodDays,
      user: cristian,
      userId: cristian.id,
      date: "2026-10-23",
      meals: { almuerzo: { time: "13:00", note: "", items: [pollo] } },
      now: "2026-10-23T09:00:00.000Z",
      createId: () => "food-23",
    });
    const previous = previousLoggedFoodDay({ foodDays: withToday.foodDays }, cristian.id, "2026-10-23");
    assert.equal(previous?.date, "2026-10-22");
    let n = 0;
    const copied = copiedDayMeals({
      source: previous.meals,
      current: withToday.saved.meals,
      createId: () => `copia-${++n}`,
    });
    const result = upsertFoodDay({
      foodDays: withToday.foodDays,
      user: cristian,
      userId: cristian.id,
      date: "2026-10-23",
      meals: copied,
      now: "2026-10-23T09:30:00.000Z",
    });
    assert.deepEqual(
      result.saved.meals.desayuno.items.map((item) => item.name),
      ["Huevo", "Avena", "Leche"],
    );
    assert.deepEqual(result.saved.meals.almuerzo.items, []);
    assert.equal(result.saved.meals.almuerzo.cleared, true);

    const merged = mergeFoodDayPair(withToday.saved, result.saved);
    assert.deepEqual(merged.meals.almuerzo.items, []);
    assert.deepEqual(
      merged.meals.desayuno.items.map((item) => item.name),
      ["Huevo", "Avena", "Leche"],
    );
  });
});
