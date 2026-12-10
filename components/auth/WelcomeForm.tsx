"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { buttonClass } from "@/components/ui/Button";
import { Field, PasswordInput, Spinner } from "@/components/auth/fields";
import { homeOf, roleOf } from "@/lib/session";
import { supabase } from "@/lib/supabase";

type Errors = { password?: string; confirm?: string };

// Invite links from the principal land here: the teacher or student sets their own password.
export default function WelcomeForm() {
  const router = useRouter();
  const [ready, setReady] = useState<"checking" | "yes" | "no">("checking");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState("");
  const [sending, setSending] = useState(false);

  // The invite link signs the user in; wait for that session.
  useEffect(() => {
    const done = (signedIn: boolean, mail?: string) => {
      setEmail(mail ?? "");
      setReady(signedIn ? "yes" : "no");
    };
    supabase.auth.getSession().then(({ data }) => data.session && done(true, data.session.user.email));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => s && done(true, s.user.email));
    const t = setTimeout(() => setReady((r) => (r === "checking" ? "no" : r)), 4000);
    return () => {
      sub.subscription.unsubscribe();
      clearTimeout(t);
    };
  }, []);

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const found: Errors = {};
    if (password.length < 8) found.password = "Password must be at least 8 characters.";
    if (!confirm || confirm !== password) found.confirm = "Passwords do not match.";
    setErrors(found);
    if (Object.keys(found).length) return;
    setSending(true);
    setFormError("");
    const { data, error } = await supabase.auth.updateUser({ password });
    if (error || !data.user) {
      setFormError(error?.message ?? "Could not save your password. Please try again.");
      setSending(false);
      return;
    }
    const who = await roleOf(data.user.id);
    router.replace(who ? homeOf(who.role) : "/login");
  };

  if (ready === "checking") {
    return (
      <div className="grid place-items-center py-10 text-primary" role="status" aria-label="Checking your invite">
        <Spinner />
      </div>
    );
  }
  if (ready === "no") {
    return (
      <div className="grid gap-4 py-6 text-center" role="alert">
        <h2 className="text-[1.4rem] font-extrabold">This invite link has expired</h2>
        <p className="text-ink/70">Ask your principal to send a new invite, or log in if you already set a password.</p>
        <Link href="/login" className={buttonClass("primary", "md", "mx-auto mt-2")}>Go to login</Link>
      </div>
    );
  }

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-5">
      <div>
        <h2 className="text-[1.6rem] font-extrabold tracking-tight">Set your password</h2>
        <p className="mt-1 text-[.93rem] text-ink/60">
          You will sign in as <strong className="text-primary">{email}</strong>.
        </p>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="password" label="Password" error={errors.password}>
          <PasswordInput id="password" name="password" autoComplete="new-password" placeholder="Min. 8 characters" value={password} error={errors.password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Field id="confirm" label="Confirm Password" error={errors.confirm}>
          <PasswordInput id="confirm" name="confirm" autoComplete="new-password" placeholder="Re-enter password" value={confirm} error={errors.confirm} onChange={(e) => setConfirm(e.target.value)} />
        </Field>
      </div>
      {formError && <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-[.9rem] text-red-700">{formError}</p>}
      <button type="submit" disabled={sending} className={buttonClass("primary", "lg", "w-full cursor-pointer disabled:cursor-wait disabled:opacity-90")}>
        {sending ? (
          <>
            <Spinner />
            Saving...
          </>
        ) : (
          "Save & Continue"
        )}
      </button>
    </form>
  );
}
