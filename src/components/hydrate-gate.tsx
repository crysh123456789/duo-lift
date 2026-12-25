"use client";

import { usePathname } from "next/navigation";
import { useSyncExternalStore, type ReactNode } from "react";
import { isAuthScreen } from "@/lib/auth/paths";
import { useGymStore } from "@/lib/store";

function subscribeHydration(onChange: () => void) {
  return useGymStore.persist.onFinishHydration(onChange);
}

export function HydrateGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const ready = useSyncExternalStore(
    subscribeHydration,
    () => useGymStore.persist.hasHydrated(),
    () => false,
  );

  if (isAuthScreen(pathname)) return children;

  if (!ready) {
    return (
      <div className="grid min-h-dvh place-items-center bg-background text-foreground">
        <div className="text-center">
          <p className="font-mono text-xs font-medium tracking-[0.22em] text-accent uppercase">Duo Lift</p>
          <p className="mt-3 animate-pulse text-sm text-muted">Cargando el gym…</p>
        </div>
      </div>
    );
  }

  return children;
}
