"use client";

import { Check, Minus, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { DeleteSetConfirm, DeleteSetError, DeleteSetPending, finishSetDelete } from "@/components/logged-set-editor";
import { SET_COPY, SET_DELETE_ENABLED } from "@/lib/sets/edit";
import type { BlockNode } from "@/lib/workout-tree";
import { formatLoad } from "@/lib/copy";
import { getWorkingLoad } from "@/lib/loads";
import { bestWeight, lastLoggedSet } from "@/lib/metrics";
import { omitSeedHistory } from "@/lib/seed";
import { useGymStore } from "@/lib/store";
import { Button, NumberField } from "./ui";

export function StraightBlock({
  block,
  onLogged,
}: {
  block: BlockNode;
  onLogged?: () => void;
}) {
  const data = omitSeedHistory(useGymStore());
  const station = block.stations[0];
  const updateSet = useGymStore((s) => s.updateSet);
  const toggleSetComplete = useGymStore((s) => s.toggleSetComplete);
  const bumpStationWeight = useGymStore((s) => s.bumpStationWeight);
  const addSet = useGymStore((s) => s.addSet);
  const removeSet = useGymStore((s) => s.removeSet);
  const removeBlock = useGymStore((s) => s.removeBlock);
  const [deletePhase, setDeletePhase] = useState<{ id: string; phase: "confirm" | "deleting" | "error" } | null>(
    null,
  );

  async function confirmDelete(setId: string) {
    setDeletePhase({ id: setId, phase: "deleting" });
    const outcome = await finishSetDelete(() => removeSet(setId));
    if (outcome === "error") setDeletePhase({ id: setId, phase: "error" });
  }

  if (!station) return null;
  const unilateral = station.exercise.isUnilateral;
  const workout = data.workouts.find((w) => w.id === block.workoutId);
  const load = workout
    ? getWorkingLoad(data, workout.userId, station.exerciseId)
    : null;
  const last = workout
    ? lastLoggedSet(data, workout.userId, station.exerciseId, workout.startedAt)
    : null;
  const lastBest = workout ? (bestWeight(data, workout.userId, station.exerciseId) ?? 0) : 0;

  return (
    <section className="rounded-2xl border border-line bg-surface p-4">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-[0.06em] text-muted">Ejercicio</p>
          <h3 className="text-section font-medium">{station.exercise.name}</h3>
          {last ? (
            <p className="mt-1 text-meta text-muted">
              La vez pasada: {formatLoad(last.weightKg, last.reps)}
            </p>
          ) : null}
        </div>
        <button
          type="button"
          onClick={() => removeBlock(block.id)}
          className="grid h-12 w-12 shrink-0 place-items-center rounded-xl text-muted transition active:scale-[0.97] active:bg-surface-2 active:text-danger"
          aria-label="Quitar ejercicio"
        >
          <Trash2 size={20} />
        </button>
      </div>

      <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface-2 px-4 py-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.06em] text-muted">Peso que llevas</p>
          <p className="font-mono text-display font-medium tabular-nums">
            {load ? (
              <>
                {load.weightKg}
                <span className="ml-1 text-section text-muted">kg</span>
              </>
            ) : station.exercise.equipment === "bodyweight" ? (
              "cuerpo"
            ) : (
              "sin peso"
            )}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <div className="flex gap-2">
            <Button
              className="h-14 w-14 px-0"
              onClick={() => bumpStationWeight(station.id, -2.5)}
              aria-label="Bajar 2,5 kg"
            >
              <Minus size={22} />
            </Button>
            <Button
              variant="primary"
              className="h-14 w-14 px-0"
              onClick={() => bumpStationWeight(station.id, 2.5)}
              aria-label="Subir 2,5 kg"
            >
              <Plus size={22} />
            </Button>
          </div>
          <p className="text-xs text-muted">±2,5 kg</p>
        </div>
      </div>

      <div className="space-y-3">
        {station.sets.map((set, i) => {
          const pr = set.completed && set.weightKg != null && set.weightKg > lastBest;
          return (
            <div
              key={set.id}
              className={`rounded-2xl border p-3 transition-colors ${
                set.completed ? "border-success/50 bg-success/10" : "border-line bg-surface-2/40"
              }`}
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="font-mono text-sm font-medium text-muted">
                  Serie {i + 1}
                  {set.completed ? <span className="ml-2 text-success">Hecha</span> : null}
                </p>
                {SET_DELETE_ENABLED && deletePhase?.id !== set.id ? (
                  <button
                    type="button"
                    onClick={() => setDeletePhase({ id: set.id, phase: "confirm" })}
                    className="grid h-12 w-12 shrink-0 place-items-center rounded-xl text-muted transition active:scale-[0.97] active:bg-surface-2 active:text-danger"
                    aria-label={SET_COPY.deleteSeries}
                  >
                    <Trash2 size={20} />
                  </button>
                ) : null}
              </div>
              <div className={`grid gap-2 ${unilateral ? "grid-cols-3" : "grid-cols-2"}`}>
                <NumberField
                  label="kg"
                  value={set.weightKg}
                  inputClassName="h-14 text-xl"
                  onChange={(v) => updateSet(set.id, { weightKg: v })}
                />
                <NumberField
                  label={unilateral ? "reps L" : "reps"}
                  value={set.reps}
                  inputClassName="h-14 text-xl"
                  onChange={(v) => updateSet(set.id, { reps: v })}
                />
                {unilateral ? (
                  <NumberField
                    label="reps R"
                    value={set.repsRight}
                    inputClassName="h-14 text-xl"
                    onChange={(v) => updateSet(set.id, { repsRight: v })}
                  />
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => {
                  const wasDone = set.completed;
                  toggleSetComplete(set.id);
                  if (!wasDone) onLogged?.();
                }}
                aria-pressed={set.completed}
                className={`mt-3 flex h-14 min-h-14 w-full items-center justify-center gap-2 rounded-xl text-base font-medium transition active:scale-[0.98] ${
                  set.completed
                    ? "bg-success text-accent-ink"
                    : "bg-accent text-accent-ink active:bg-accent/80"
                }`}
              >
                <Check size={22} strokeWidth={2.6} />
                {set.completed ? "Hecha" : "Marcar serie"}
              </button>
              {pr ? (
                <p className="mt-2 text-meta font-medium text-success">
                  PR · superaste la carga previa
                </p>
              ) : null}
              {SET_DELETE_ENABLED && deletePhase?.id === set.id && deletePhase.phase === "confirm" ? (
                <div className="mt-3">
                  <DeleteSetConfirm onCancel={() => setDeletePhase(null)} onConfirm={() => void confirmDelete(set.id)} />
                </div>
              ) : null}
              {SET_DELETE_ENABLED && deletePhase?.id === set.id && deletePhase.phase === "deleting" ? (
                <div className="mt-3">
                  <DeleteSetPending />
                </div>
              ) : null}
              {SET_DELETE_ENABLED && deletePhase?.id === set.id && deletePhase.phase === "error" ? (
                <div className="mt-3">
                  <DeleteSetError
                    onCancel={() => setDeletePhase(null)}
                    onRetry={() => void confirmDelete(set.id)}
                  />
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
      <Button className="mt-3 h-14 w-full text-base" onClick={() => addSet(station.id, 1)}>
        <Plus size={20} /> Serie
      </Button>
    </section>
  );
}
