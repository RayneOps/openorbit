import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center px-6">
      <p className="eyebrow mb-3">404</p>
      <h1 className="display text-5xl leading-none">This page doesn&apos;t exist.</h1>
      <Link href="/" className="btn-primary mt-8 self-start">Go home</Link>
    </main>
  );
}
