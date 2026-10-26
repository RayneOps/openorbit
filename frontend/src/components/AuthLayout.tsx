import Link from "next/link";

export function AuthLayout({ title, subtitle, children, footer }: {
  title: string; subtitle?: string; children: React.ReactNode; footer?: React.ReactNode;
}) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      <aside className="hidden flex-col justify-between border-r border-ink p-10 lg:flex">
        <Link href="/" className="flex items-baseline gap-1.5">
          <span className="display text-2xl leading-none">RayneOps</span>
          <span className="text-[11px] font-medium uppercase tracking-[0.18em]">Hub</span>
        </Link>
        <p className="display max-w-md text-5xl leading-[1.02]">
          Crawlers discover. Gemini understands. You decide what deserves attention.
        </p>
        <p className="text-xs text-muted">Opportunity intelligence for builders, students and founders.</p>
      </aside>
      <main className="flex flex-col justify-center px-6 py-12 sm:px-12">
        <div className="mx-auto w-full max-w-sm animate-fade-up">
          <Link href="/" className="mb-10 flex items-baseline gap-1.5 lg:hidden">
            <span className="display text-2xl leading-none">RayneOps</span>
            <span className="text-[11px] font-medium uppercase tracking-[0.18em]">Hub</span>
          </Link>
          <h1 className="display text-4xl leading-none">{title}</h1>
          {subtitle && <p className="mt-3 text-sm text-muted">{subtitle}</p>}
          <div className="mt-8">{children}</div>
          {footer && <div className="mt-6 text-sm text-muted">{footer}</div>}
        </div>
      </main>
    </div>
  );
}
