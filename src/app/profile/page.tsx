"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ReminderSettings } from "@/components/reminder-settings";
import { PageTitle } from "@/components/page-title";
import { BodyWeightField } from "@/components/body-weight-field";
import { Button, Field, NumberField, Panel } from "@/components/ui";
import { bumpAuthEpoch, setAuthPhase } from "@/lib/auth/phase";
import { bestWeight, exerciseByName } from "@/lib/metrics";
import { syncHeightCm } from "@/lib/nutrition";
import { WeightProteinControl } from "@/components/weight-protein-control";
import { personName } from "@/lib/people";
import { setDuoUnlocked } from "@/lib/session-flag";
import { useGymStore } from "@/lib/store";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { setSyncUserId } from "@/lib/sync/session-user";
import { getSyncPhase } from "@/lib/sync/status";

/**
 * Height is committed on blur and only when sync can accept it
 * (50..272 cm, one decimal); an invalid value reverts instead of
 * poisoning the store and aborting every sync batch.
 */
function HeightField({
  heightCm,
  onHeightCm,
}: {
  heightCm: number | null;
  onHeightCm: (heightCm: number | null) => void;
}) {
  const [text, setText] = useState(heightCm == null ? "" : String(heightCm));
  const [error, setError] = useState("");
  const focused = useRef(false);

  useEffect(() => {
    if (!focused.current) {
      setText(heightCm == null ? "" : String(heightCm));
      setError("");
    }
  }, [heightCm]);

  function commit() {
    focused.current = false;
    const trimmed = text.trim().replace(",", ".");
    if (!trimmed) {
      setError("");
      onHeightCm(null);
      return;
    }
    const value = /^\d+(\.\d)?$/.test(trimmed) ? syncHeightCm(Number(trimmed)) : null;
    if (value == null) {
      setError("Usa un número entre 50 y 272, con máximo un decimal.");
      setText(heightCm == null ? "" : String(heightCm));
      return;
    }
    setError("");
    setText(String(value));
    onHeightCm(value);
  }

  return (
    <Field label="Estatura (cm)">
      <input
        inputMode="decimal"
        value={text}
        onFocus={() => {
          focused.current = true;
        }}
        onChange={(e) => {
          setText(e.target.value);
          setError("");
        }}
        onBlur={commit}
        className="h-11 w-full rounded-xl border border-line bg-surface-2 px-3 font-mono outline-none focus:border-accent"
      />
      {error ? <p className="mt-1 text-xs text-danger">{error}</p> : null}
    </Field>
  );
}

export default function ProfilePage() {
  const router = useRouter();
  const data = useGymStore();
  const updateUser = useGymStore((s) => s.updateUser);
  const me = data.users.find((u) => u.id === data.activeUserId);
  const name = personName(me);

  if (!me) return null;

  const zancadas = exerciseByName(data, "Zancadas dobles");
  const hatch = exerciseByName(data, "Cuclillas Hack");
  const banca = exerciseByName(data, "Press banca");

  return (
    <div className="mx-auto max-w-lg space-y-5">
      <PageTitle title={name ? `Perfil · ${name}` : "Perfil"} />
      <div>
        <p className="font-mono text-xs tracking-[0.25em] text-accent uppercase">Perfil</p>
        <h1 className="text-3xl font-medium tracking-tight">{name || "Tu perfil"}</h1>
        <p className="text-sm text-muted">Cuerpo y alertas. El diario de comida está en Diario.</p>
      </div>

      <Panel className="grid grid-cols-3 gap-3 p-4">
        <div>
          <p className="font-mono text-2xl tabular-nums">
            {zancadas ? (bestWeight(data, me.id, zancadas.id) ?? "—") : "—"}
          </p>
          <p className="text-xs text-muted">kg zancadas</p>
        </div>
        <div>
          <p className="font-mono text-2xl tabular-nums">
            {hatch ? (bestWeight(data, me.id, hatch.id) ?? "—") : "—"}
          </p>
          <p className="text-xs text-muted">kg hack</p>
        </div>
        <div>
          <p className="font-mono text-2xl tabular-nums">
            {banca ? (bestWeight(data, me.id, banca.id) ?? "—") : "—"}
          </p>
          <p className="text-xs text-muted">kg banca</p>
        </div>
      </Panel>

      <Panel className="space-y-3 p-4">
        <p className="text-xs uppercase tracking-wider text-muted">Nombre</p>
        <p className="text-sm text-muted">Así apareces en tu bitácora.</p>
        <Field label="Nombre">
          <input
            value={me.displayName}
            placeholder="Nombre"
            onChange={(e) => updateUser(me.id, { displayName: e.target.value })}
            className="h-11 w-full rounded-xl border border-line bg-surface-2 px-3 outline-none focus:border-accent"
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <HeightField
            key={me.id}
            heightCm={me.heightCm}
            onHeightCm={(heightCm) => updateUser(me.id, { heightCm })}
          />
          <BodyWeightField
            weightKg={me.weightKg}
            onWeightKg={(weightKg) => updateUser(me.id, { weightKg })}
          />
        </div>
        <WeightProteinControl
          weightKg={me.weightKg}
          proteinTargetG={me.proteinTargetG}
          onApply={(proteinTargetG) => updateUser(me.id, { proteinTargetG })}
        />
        <p className="text-xs uppercase tracking-wider text-muted">Metas del diario</p>
        <p className="text-sm text-muted">
          El peso no cambia la proteína guardada. El botón calcula 1,8 g por kilo y la guarda solo si confirmas. Las calorías siguen a mano. Sin meta guardada, el diario muestra la sugerencia y este campo sigue vacío.
        </p>
        <div className="grid grid-cols-2 gap-3">
          <NumberField
            label="Proteína (g/día)"
            value={me.proteinTargetG ?? null}
            onChange={(proteinTargetG) => updateUser(me.id, { proteinTargetG })}
          />
          <NumberField
            label="Calorías (kcal/día)"
            value={me.kcalTarget ?? null}
            onChange={(kcalTarget) => updateUser(me.id, { kcalTarget })}
          />
        </div>
      </Panel>

      <ReminderSettings />

      <Button
        className="w-full"
        onClick={async () => {
          const phase = getSyncPhase();
          if (
            (phase === "syncing" || phase === "error") &&
            !window.confirm(
              "Hay cambios que todavía no están en la nube. Si sales, siguen en este teléfono. ¿Cerrar sesión?",
            )
          ) {
            return;
          }
          const supabase = createBrowserSupabaseClient();
          if (supabase) await supabase.auth.signOut();
          await fetch("/api/session", { method: "DELETE" });
          bumpAuthEpoch();
          setSyncUserId(null);
          setDuoUnlocked(false);
          setAuthPhase("anon");
          router.replace("/login");
          router.refresh();
        }}
      >
        Cerrar sesión
      </Button>
    </div>
  );
}
