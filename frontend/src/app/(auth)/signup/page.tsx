"use client";

import Link from "next/link";
import { useState } from "react";

import { AuthLayout } from "@/components/AuthLayout";
import { Field, Spinner } from "@/components/ui";
import { getSupabase } from "@/lib/supabase/client";

export default function SignupPage() {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8) return setError("Use at least 8 characters.");
    setBusy(true);
    setError(null);
    const site = process.env.NEXT_PUBLIC_SITE_URL ?? window.location.origin;
    const { data, error } = await getSupabase().auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName }, emailRedirectTo: `${site}/auth/callback?next=/profile` },
    });
    setBusy(false);
    if (error) return setError(error.message);
    if (data.session) window.location.assign("/profile");
    else setSent(true);
  };

  if (sent) {
    return (
      <AuthLayout title="Check your email" subtitle={`We sent a confirmation link to ${email}. Open it to activate your account.`}>
        <Link href="/login" className="btn-secondary w-full">Back to sign in</Link>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Create account" subtitle="Your profile powers matching. It stays private to you."
      footer={<>Already have an account? <Link className="text-ink underline underline-offset-4" href="/login">Sign in</Link></>}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Full name">
          <input className="field" autoComplete="name" required value={fullName} onChange={(e) => setFullName(e.target.value)} />
        </Field>
        <Field label="Email">
          <input className="field" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Password" hint="At least 8 characters.">
          <input className="field" type="password" autoComplete="new-password" required value={password}
            onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {error && <p className="text-sm text-alert" role="alert">{error}</p>}
        <button className="btn-primary w-full" disabled={busy}>{busy ? <Spinner /> : "Create account"}</button>
      </form>
    </AuthLayout>
  );
}
