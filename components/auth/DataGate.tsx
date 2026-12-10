"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Spinner } from "@/components/auth/fields";
import { loadPortal } from "@/lib/loaders";
import { homeOf, loadSession, type Role } from "@/lib/session";

// Loads the signed-in user's school data from Supabase before the portal renders, so pages can
// read it synchronously. Someone signed in to a different portal is sent to their own.
export default function DataGate({ role, children }: { role: Role; children: ReactNode }) {
  const router = useRouter();
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const actual = await loadSession();
        if (!live) return;
        if (!actual) return router.replace("/login");
        if (actual !== role) return router.replace(homeOf(actual));
        await loadPortal(role);
        if (live) setState("ready");
      } catch (e) {
        console.error(e);
        if (live) setState("error");
      }
    })();
    return () => {
      live = false;
    };
  }, [role, router]);

  if (state === "error") {
    return (
      <div className="grid min-h-dvh place-items-center bg-surface p-6 text-center" role="alert">
        <div className="grid justify-items-center gap-3">
          <p className="font-bold text-ink">Could not load your school data.</p>
          <button type="button" onClick={() => location.reload()} className="cursor-pointer rounded-xl bg-primary px-4 py-2 font-bold text-surface">
            Try again
          </button>
        </div>
      </div>
    );
  }
  if (state === "loading") {
    return (
      <div className="grid min-h-dvh place-items-center bg-surface text-primary" role="status" aria-label="Loading your school data">
        <Spinner />
      </div>
    );
  }
  return <>{children}</>;
}
