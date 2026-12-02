"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Field, fieldAria, fieldClass } from "@/components/auth/fields";
import ChangePasswordForm from "@/components/shared/ChangePasswordForm";
import { SaveButton, Saved, accountPanel as panel, type SaveStatus as Status } from "@/components/shared/accountParts";
import { initialsOf, saveName, usePrincipalAccount } from "@/lib/principalAccount";

// Principal > My Profile: name (editable), sign-in email (read only) and password change.
// Values come from Supabase: users.principal_name, users.name (school) and the auth email.

export default function AccountProfile() {
  const { name, email, school, loaded } = usePrincipalAccount();
  const [draft, setDraft] = useState(name);
  const [nameError, setNameError] = useState<string>();
  const [saveError, setSaveError] = useState<string>();
  const [nameStatus, setNameStatus] = useState<Status>("idle");

  // Pick up the saved name once it is read from Supabase.
  // eslint-disable-next-line react-hooks/set-state-in-effect -- sync draft with stored name
  useEffect(() => setDraft(name), [name]);

  const saveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!loaded) return;
    const clean = draft.trim().replace(/\s+/g, " ");
    if (clean.length < 3) {
      setNameError("Enter your full name.");
      document.getElementById("acc-name")?.focus();
      return;
    }
    setNameError(undefined);
    setSaveError(undefined);
    setNameStatus("saving");
    const failed = await saveName(clean);
    if (failed) {
      setSaveError(failed);
      setNameStatus("idle");
      return;
    }
    setNameStatus("saved");
  };

  const nameDirty = loaded && draft.trim().replace(/\s+/g, " ") !== name;

  return (
    <div className="mx-auto max-w-[1500px] px-[clamp(16px,3vw,36px)] pb-16 pt-6">
      <div className="grid max-w-[860px] gap-6">
        <form onSubmit={saveProfile} noValidate className={panel}>
          <div className="mb-6 flex items-center gap-4">
            <span className="grid size-16 shrink-0 place-items-center rounded-full bg-linear-135 from-primary to-accent text-[1.2rem] font-bold text-surface">
              {loaded ? initialsOf(draft || name) : ""}
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-[1.2rem] font-extrabold tracking-tight">{loaded ? name || "Principal" : "Loading..."}</h2>
              <p className="truncate text-[.88rem] text-ink/55">{school ? `Principal, ${school}` : "Principal"}</p>
            </div>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <Field id="acc-name" label="Full name" error={nameError}>
              <input
                id="acc-name"
                autoComplete="name"
                value={draft}
                disabled={!loaded}
                onChange={(e) => {
                  setDraft(e.target.value);
                  setNameStatus("idle");
                  setSaveError(undefined);
                  if (nameError && e.target.value.trim().length >= 3) setNameError(undefined);
                }}
                className={fieldClass(nameError)}
                {...fieldAria("acc-name", nameError)}
              />
            </Field>
            <Field id="acc-email" label="Email" aside={<span className="text-[.75rem] text-ink/45">Used to sign in</span>}>
              <input id="acc-email" type="email" value={email} readOnly className={`${fieldClass()} cursor-default bg-ink/[.03] text-ink/70`} />
            </Field>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
            {saveError && <p role="alert" className="text-[.85rem] font-semibold text-danger">{saveError}</p>}
            <Saved show={nameStatus === "saved"} text="Name updated." />
            {nameDirty && (
              <button type="button" onClick={() => { setDraft(name); setNameError(undefined); setSaveError(undefined); }} className="cursor-pointer rounded-[10px] border border-ink/12 bg-white px-5 py-[11px] text-[.95rem] font-semibold transition-colors hover:border-accent hover:text-primary max-sm:w-full">
                Discard
              </button>
            )}
            <SaveButton status={nameStatus} label="Save name" />
          </div>
        </form>

        <ChangePasswordForm />
      </div>
    </div>
  );
}
