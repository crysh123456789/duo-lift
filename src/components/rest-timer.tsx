"use client";

import { useEffect, useState } from "react";

export function RestTimer({ seconds = 90 }: { seconds?: number }) {
  const [left, setLeft] = useState(seconds);
  const [running, setRunning] = useState(true);

  useEffect(() => {
    if (!running || left <= 0) return;
    const id = window.setInterval(() => setLeft((n) => n - 1), 1000);
    return () => window.clearInterval(id);
  }, [running, left]);

  const m = Math.floor(left / 60);
  const s = left % 60;

  return (
    <div className="sticky top-[4.5rem] z-20 flex h-16 items-center justify-between gap-3 rounded-2xl border border-accent/40 bg-surface-2 px-4 shadow-lg shadow-black/40">
      <div className="flex items-baseline gap-3">
        <p className="text-xs font-medium uppercase tracking-[0.06em] text-muted">Descanso</p>
        <p
          className={`font-mono text-display font-medium tabular-nums ${left <= 0 ? "text-success" : ""}`}
          aria-live="polite"
        >
          {m}:{String(s).padStart(2, "0")}
        </p>
      </div>
      <button
        type="button"
        onClick={() => {
          if (left <= 0) {
            setLeft(seconds);
            setRunning(true);
          } else setRunning((v) => !v);
        }}
        className="flex h-12 min-h-12 min-w-12 items-center justify-center rounded-xl border border-line bg-surface px-4 text-sm font-medium transition active:scale-[0.97] active:bg-surface-3"
      >
        {left <= 0 ? "Otra vez" : running ? "Pausa" : "Seguir"}
      </button>
    </div>
  );
}
