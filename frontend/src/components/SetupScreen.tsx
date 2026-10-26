export function SetupScreen() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center px-6 py-16">
      <p className="eyebrow mb-3">Configuration required</p>
      <h1 className="display text-5xl leading-none">RayneOps Hub needs Supabase.</h1>
      <p className="mt-4 text-sm text-muted">
        Set these environment variables for the frontend, then restart:
      </p>
      <pre className="mt-4 border border-ink bg-wash p-4 font-mono text-xs leading-6">
{`NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
NEXT_PUBLIC_API_URL=`}
      </pre>
      <p className="mt-4 text-sm text-muted">
        Run the SQL in <code className="font-mono">supabase/migrations</code> against your project first. See the README
        for the full setup.
      </p>
    </main>
  );
}
