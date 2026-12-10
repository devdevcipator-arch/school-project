"use client";

import { useMemo, useSyncExternalStore } from "react";
import { session } from "@/lib/session";
import { supabase } from "@/lib/supabase";

// The emergency banner and its quick-select presets live on the school row (users.emergency_message,
// users.emergency_presets). Every portal reads them when it loads; the principal sets them.
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function useEmergency() {
  return useSyncExternalStore(subscribe, () => session.school?.emergency_message ?? null, () => null);
}

async function saveSchool(patch: { emergency_message?: string | null; emergency_presets?: string[] }) {
  if (!session.school) return;
  const before = { emergency_message: session.school.emergency_message, emergency_presets: session.school.emergency_presets };
  Object.assign(session.school, patch);
  emit();
  const { error } = await supabase.from("users").update(patch).eq("id", session.school.id);
  if (error) {
    console.error(error);
    Object.assign(session.school, before);
    emit();
  }
}

export function setEmergency(message: string | null) {
  void saveSchool({ emergency_message: message || null });
}

// Quick-select messages for the broadcast form: `defaults` until the principal saves their own list.
export function usePresets(defaults: string[]) {
  const saved = useSyncExternalStore(subscribe, () => session.school?.emergency_presets ?? null, () => null);
  return useMemo(() => (saved && saved.length ? saved : defaults), [saved, defaults]);
}

export function savePresets(list: string[]) {
  void saveSchool({ emergency_presets: list });
}

/** Persistent red banner at the top of every portal page while an emergency is live. */
export function EmergencyBanner() {
  const message = useEmergency();
  if (!message) return null;
  return (
    <div role="alert" className="sticky top-16 z-20 bg-danger text-white shadow-[0_8px_24px_rgba(192,57,43,.35)] lg:top-0">
      <div className="mx-auto flex max-w-[1500px] items-center gap-3 px-[clamp(16px,3vw,36px)] py-3">
        <span className="relative grid size-7 shrink-0 place-items-center rounded-full bg-white/20">
          <span aria-hidden className="absolute inset-0 animate-ping rounded-full bg-white/30" />
          <svg viewBox="0 0 24 24" aria-hidden className="relative size-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
            <path d="M12 7v6 M12 17h.01" />
          </svg>
        </span>
        <p className="min-w-0 flex-1 text-[.92rem] font-semibold">
          <span className="mr-2 rounded-full bg-white/20 px-2 py-0.5 text-[.7rem] font-extrabold uppercase tracking-[.12em]">Emergency</span>
          {message}
        </p>
      </div>
    </div>
  );
}
