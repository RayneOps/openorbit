"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/format";

export function PageHeader({ eyebrow, title, description, actions }: {
  eyebrow?: string; title: string; description?: React.ReactNode; actions?: React.ReactNode;
}) {
  return (
    <header className="mb-8 flex flex-col gap-4 border-b border-ink pb-6 sm:flex-row sm:items-end sm:justify-between animate-fade-up">
      <div className="min-w-0">
        {eyebrow && <p className="eyebrow mb-2">{eyebrow}</p>}
        <h1 className="display text-4xl leading-none sm:text-5xl">{title}</h1>
        {description && <p className="mt-3 max-w-2xl text-sm text-muted">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export function Section({ title, action, children, className }: {
  title: string; action?: React.ReactNode; children: React.ReactNode; className?: string;
}) {
  return (
    <section className={cn("animate-fade-up", className)}>
      <div className="mb-3 flex items-baseline justify-between gap-4">
        <h2 className="eyebrow text-ink">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton", className)} aria-hidden />;
}

export function CardSkeleton({ count = 3 }: { count?: number }) {
  return (
    <>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="card p-5" aria-busy>
          <Skeleton className="mb-3 h-3 w-24" />
          <Skeleton className="mb-2 h-5 w-4/5" />
          <Skeleton className="mb-5 h-4 w-1/2" />
          <div className="grid grid-cols-2 gap-3">
            <Skeleton className="h-8" />
            <Skeleton className="h-8" />
          </div>
        </div>
      ))}
    </>
  );
}

export function EmptyState({ title, body, action }: { title: string; body?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="border border-dashed border-neutral-300 px-6 py-12 text-center animate-fade-in">
      <p className="display text-2xl">{title}</p>
      {body && <p className="mx-auto mt-2 max-w-md text-sm text-muted">{body}</p>}
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}

/** Shown when a server-side service has no credentials. Never pretends the feature works. */
export function ConfigNotice({ service, detail }: { service: string; detail?: string }) {
  return (
    <div className="border border-ink bg-wash p-4 text-sm animate-fade-in" role="status">
      <p className="font-medium">{service} is not configured</p>
      <p className="mt-1 text-muted">
        {detail ?? "This feature needs server-side configuration before it can run. An admin can finish setup in the deployment environment."}
      </p>
    </div>
  );
}

export function ErrorNotice({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex items-center justify-between gap-4 border border-alert bg-alert-wash p-4 text-sm text-alert" role="alert">
      <span>{message}</span>
      {onRetry && <button className="btn-secondary btn-sm" onClick={onRetry}>Retry</button>}
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <span className={cn("inline-block h-4 w-4 animate-spin border-2 border-current border-r-transparent rounded-full", className)} aria-hidden />
  );
}

/** Subtle number counter animation. */
export function Counter({ value, duration = 700 }: { value: number | null | undefined; duration?: number }) {
  const [display, setDisplay] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    if (value == null) return;
    const start = performance.now();
    const initial = from.current;
    let frame: number;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplay(Math.round(initial + (value - initial) * eased));
      if (p < 1) frame = requestAnimationFrame(tick);
      else from.current = value;
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, duration]);
  if (value == null) return <span className="text-faint">—</span>;
  return <span className="tabular-nums">{display.toLocaleString()}</span>;
}

export function Stat({ label, value, href }: { label: string; value: number | null | undefined; href?: string }) {
  const inner = (
    <div className="flex h-full flex-col justify-between gap-6 p-4">
      <p className="eyebrow">{label}</p>
      <p className="display text-4xl leading-none"><Counter value={value} /></p>
    </div>
  );
  return href ? (
    <Link href={href} className="card-interactive block">{inner}</Link>
  ) : (
    <div className="card">{inner}</div>
  );
}

export function Field({ label, children, hint, className }: {
  label: string; children: React.ReactNode; hint?: string; className?: string;
}) {
  return (
    <label className={cn("block", className)}>
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-faint">{hint}</span>}
    </label>
  );
}

export function TagInput({ value, onChange, placeholder }: {
  value: string[]; onChange: (v: string[]) => void; placeholder?: string;
}) {
  const [draft, setDraft] = useState("");
  const add = () => {
    const parts = draft.split(",").map((s) => s.trim()).filter(Boolean);
    if (parts.length) onChange(Array.from(new Set([...value, ...parts])));
    setDraft("");
  };
  return (
    <div className="flex min-h-10 flex-wrap items-center gap-1.5 border border-hair px-2 py-1.5 focus-within:border-ink">
      {value.map((tag) => (
        <span key={tag} className="chip-ink animate-fade-in">
          {tag}
          <button type="button" aria-label={`Remove ${tag}`} className="ml-0.5 text-muted hover:text-ink"
            onClick={() => onChange(value.filter((t) => t !== tag))}>×</button>
        </span>
      ))}
      <input
        className="min-w-24 flex-1 bg-transparent px-1 text-sm outline-none placeholder:text-faint"
        value={draft}
        placeholder={value.length ? "" : placeholder}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === ",") { e.preventDefault(); add(); }
          if (e.key === "Backspace" && !draft && value.length) onChange(value.slice(0, -1));
        }}
        onBlur={add}
      />
    </div>
  );
}

export function Toast({ message, onDone }: { message: string | null; onDone: () => void }) {
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(onDone, 2600);
    return () => clearTimeout(t);
  }, [message, onDone]);
  if (!message) return null;
  return (
    <div className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 bg-ink px-4 py-2.5 text-sm text-paper animate-fade-up md:bottom-6" role="status">
      {message}
    </div>
  );
}
