"use client";

import Link from "next/link";
import { useState } from "react";

import { AuthLayout } from "@/components/AuthLayout";
import { Field, Spinner } from "@/components/ui";
import { getSupabase } from "@/lib/supabase/client";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const site = process.env.NEXT_PUBLIC_SITE_URL ?? window.location.origin;
    const { error } = await getSupabase().auth.resetPasswordForEmail(email, {
      redirectTo: `${site}/auth/callback?next=/update-password`,
    });
    setBusy(false);
    if (error) setError(error.message);
    else setSent(true);
  };

  return (
    <AuthLayout title="Reset password" subtitle={sent ? "If an account exists for that email, a reset link is on its way." : "We'll email you a secure reset link."}
      footer={<Link href="/login" className="text-ink underline underline-offset-4">Back to sign in</Link>}>
      {!sent && (
        <form onSubmit={submit} className="space-y-4">
          <Field label="Email">
            <input className="field" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          {error && <p className="text-sm text-alert">{error}</p>}
          <button className="btn-primary w-full" disabled={busy}>{busy ? <Spinner /> : "Send reset link"}</button>
        </form>
      )}
    </AuthLayout>
  );
}
