"use client";

import { Check, Minus, Plus, Trash2 } from "lucide-react";
import { LoggedSetEditor } from "@/components/logged-set-editor";
import { SET_DELETE_ENABLED } from "@/lib/sets/edit";
import type { BlockNode, StationNode } from "@/lib/workout-tree";
import { formatSet } from "@/lib/workout-tree";
import { formatLoad } from "@/lib/copy";
import { getWorkingLoad } from "@/lib/loads";
import { lastLoggedSet } from "@/lib/metrics";
import { omitSeedHistory } from "@/lib/seed";
import { useGymStore } from "@/lib/store";
import { Button, NumberField } from "./ui";

function firstOpenSet(block: BlockNode) {
  for (let round = 1; round <= block.targetRounds; round++) {
    for (const station of block.stations) {
      const set = station.sets.find((s) => s.roundIndex === round);
      if (set && !set.completed) return { round, station, set };
    }
  }
  return null;
}

export function CircuitBlock({
  block,
  onLogged,
}: {
  block: BlockNode;
  onLogged?: () => void;
}) {
  const data = omitSeedHistory(useGymStore());
  const updateSet = useGymStore((s) => s.updateSet);
  const toggleSetComplete = useGymStore((s) => s.toggleSetComplete);
  const bumpStationWeight = useGymStore((s) => s.bumpStationWeight);
  const removeBlock = useGymStore((s) => s.removeBlock);
  const removeSet = useGymStore((s) => s.removeSet);
  const logged = block.stations.flatMap((station) =>
    station.sets.filter((set) => set.completed).map((set) => ({ station, set })),
  );
  const current = firstOpenSet(block);
  const workout = data.workouts.find((w) => w.id === block.workoutId);
  const currentLoad =
    current && workout
      ? getWorkingLoad(data, workout.userId, current.station.exerciseId)
      : null;
  const last = current && workout
    ? lastLoggedSet(data, workout.userId, current.station.exerciseId, workout.startedAt)
    : null;
  const nextStation: StationNode | undefined = current
    ? block.stations.find((s) => s.position === current.station.position + 1) ??
      (current.round < block.targetRounds ? block.stations[0] : undefined)
    : undefined;

  return (
    <section className="min-w-0 rounded-2xl border border-accent/30 bg-surface p-4">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.06em] text-accent">Circuito</p>
          <h3 className="text-section font-medium">{block.name}</h3>
          <p className="text-sm text-muted">
            {current ? `Ronda ${current.round} de ${block.targetRounds}` : `${block.targetRounds} rondas completas`}
          </p>
        </div>
        <button
          type="button"
          onClick={() => removeBlock(block.id)}
          className="grid h-12 w-12 shrink-0 place-items-center rounded-xl text-muted transition active:scale-[0.97] active:bg-surface-2 active:text-danger"
          aria-label="Quitar circuito"
        >
          <Trash2 size={20} />
        </button>
      </div>

      <p className="mb-4 text-sm text-muted">
        {block.stations.map((s) => s.exercise.name).join(" → ")}
      </p>

      {current ? (
        <div className="rounded-xl border border-line bg-surface-2 p-3">
          <p className="text-xs font-medium uppercase tracking-[0.06em] text-accent">Ahora</p>
          <p className="mb-2 text-title font-medium">{current.station.exercise.name}</p>
          {last ? (
            <p className="mb-3 text-meta text-muted">La vez pasada: {formatLoad(last.weightKg, last.reps)}</p>
          ) : null}
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-medium uppercase tracking-[0.06em] text-muted">Peso que llevas</p>
              <p className="font-mono text-display font-medium tabular-nums">
                {currentLoad
                  ? `${currentLoad.weightKg}`
                  : current.station.exercise.equipment === "bodyweight"
                    ? "cuerpo"
                    : "sin peso"}
              </p>
            </div>
            <div className="flex gap-2">
              <Button
                className="h-14 w-14 px-0"
                onClick={() => bumpStationWeight(current.station.id, -2.5)}
              >
                <Minus size={22} />
              </Button>
              <Button
                variant="primary"
                className="h-14 w-14 px-0"
                onClick={() => bumpStationWeight(current.station.id, 2.5)}
              >
                <Plus size={22} />
              </Button>
            </div>
          </div>
          <div className={`grid gap-2 ${current.station.exercise.isUnilateral ? "grid-cols-3" : "grid-cols-2"}`}>
            <NumberField
              label="kg"
              inputClassName="h-14 text-xl"
              value={current.set.weightKg}
              onChange={(v) => updateSet(current.set.id, { weightKg: v })}
            />
            <NumberField
              label={current.station.exercise.isUnilateral ? "reps L" : "reps"}
              inputClassName="h-14 text-xl"
              value={current.set.reps}
              onChange={(v) => updateSet(current.set.id, { reps: v })}
            />
            {current.station.exercise.isUnilateral ? (
              <NumberField
                label="reps R"
                inputClassName="h-14 text-xl"
                value={current.set.repsRight}
                onChange={(v) => updateSet(current.set.id, { repsRight: v })}
              />
            ) : null}
          </div>
          <Button
            variant="primary"
            className="mt-3 h-14 w-full text-base"
            onClick={() => {
              toggleSetComplete(current.set.id);
              onLogged?.();
            }}
          >
            <Check size={22} strokeWidth={2.6} /> Registrar y seguir
          </Button>
          {nextStation ? (
            <p className="mt-2 text-center text-meta text-muted">Siguiente: {nextStation.exercise.name}</p>
          ) : (
            <p className="mt-2 text-center text-meta text-muted">Última estación de esta ronda</p>
          )}
        </div>
      ) : (
        <p className="rounded-xl border border-success/50 bg-success/10 px-4 py-3 text-base text-success">
          Circuito cerrado. Las {block.targetRounds} rondas están registradas.
        </p>
      )}

      <div className="mt-4 space-y-2">
        {Array.from({ length: block.targetRounds }, (_, i) => i + 1).map((round) => (
          <div key={round} className="rounded-xl border border-line px-3 py-2">
            <p className="font-mono text-xs font-medium uppercase tracking-[0.06em] text-muted">
              Ronda {round}
            </p>
            <ul className="mt-1 space-y-1">
              {block.stations.map((station) => {
                const set = station.sets.find((s) => s.roundIndex === round);
                const isCurrent = current?.set.id === set?.id;
                return (
                  <li key={station.id} className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 truncate text-sm">{station.exercise.name}</span>
                    <span
                      className={`shrink-0 font-mono text-sm tabular-nums ${
                        isCurrent ? "font-medium text-accent" : set?.completed ? "text-success" : "text-muted"
                      }`}
                    >
                      {set?.completed || (set && (set.weightKg != null || set.reps != null))
                        ? formatSet(set)
                        : "—"}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>

      {logged.length > 0 ? (
        <div className="mt-4 space-y-3">
          <p className="text-xs font-medium uppercase tracking-[0.06em] text-muted">Series registradas</p>
          {logged.map(({ station, set }) => (
            <div key={set.id} className="space-y-2">
              <p className="text-sm">
                {station.exercise.name} · ronda {set.roundIndex}
              </p>
              <LoggedSetEditor
                set={set}
                label={`Ronda ${set.roundIndex}`}
                unilateral={station.exercise.isUnilateral}
                onChange={(patch) => updateSet(set.id, patch)}
                onDelete={() => {
                  if (!SET_DELETE_ENABLED) return false;
                  return removeSet(set.id);
                }}
              />
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}
