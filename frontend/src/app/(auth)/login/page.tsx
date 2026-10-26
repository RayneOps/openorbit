"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";

import { AuthLayout } from "@/components/AuthLayout";
import { Field, Spinner } from "@/components/ui";
import { getSupabase } from "@/lib/supabase/client";

function safeNext(next: string | null) {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/overview";
}

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [resendState, setResendState] = useState<"idle" | "sending" | "sent" | string>("idle");
  const linkError = params.get("error") === "link";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setUnconfirmed(false);
    const { error } = await getSupabase().auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) {
      setUnconfirmed(error.code === "email_not_confirmed" || /email not confirmed/i.test(error.message));
      return setError(error.message);
    }
    router.replace(safeNext(params.get("next")));
    router.refresh();
  };

  // Re-sends Supabase's own confirmation email. Confirmation is still required.
  const resend = async () => {
    setResendState("sending");
    const site = process.env.NEXT_PUBLIC_SITE_URL ?? window.location.origin;
    const { error } = await getSupabase().auth.resend({
      type: "signup", email, options: { emailRedirectTo: `${site}/auth/callback?next=/profile` },
    });
    setResendState(error ? error.message : "sent");
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Email">
        <input className="field" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      <Field label="Password">
        <input className="field" type="password" autoComplete="current-password" required value={password}
          onChange={(e) => setPassword(e.target.value)} />
      </Field>
      {linkError && !error && (
        <p className="text-sm text-muted" role="status">
          That email link couldn&apos;t complete sign-in (it may have expired, or been opened in a different browser).
          If it was a confirmation link, your email may already be confirmed. Try signing in.
        </p>
      )}
      {error && <p className="text-sm text-alert" role="alert">{error}</p>}
      {unconfirmed && (
        <div className="border border-hair p-3 text-sm">
          <p className="text-muted">Open the confirmation link we emailed you, then sign in. Didn&apos;t get it? Check spam, or:</p>
          <button type="button" className="btn-secondary btn-sm mt-2" onClick={resend} disabled={!email || resendState === "sending" || resendState === "sent"}>
            {resendState === "sending" ? <Spinner /> : resendState === "sent" ? "Confirmation email sent" : "Resend confirmation email"}
          </button>
          {!["idle", "sending", "sent"].includes(resendState) && <p className="mt-2 text-xs text-alert">{resendState}</p>}
        </div>
      )}
      <button className="btn-primary w-full" disabled={busy}>{busy ? <Spinner /> : "Sign in"}</button>
      <Link href="/forgot-password" className="block text-center text-xs text-muted hover:text-ink">Forgot your password?</Link>
    </form>
  );
}

export default function LoginPage() {
  return (
    <AuthLayout title="Sign in" subtitle="Welcome back." footer={<>No account? <Link className="text-ink underline underline-offset-4" href="/signup">Create one</Link></>}>
      <Suspense><LoginForm /></Suspense>
    </AuthLayout>
  );
}
