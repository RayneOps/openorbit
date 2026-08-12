import Link from "next/link";
import { Compass } from "lucide-react";

export default function NotFound() {
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center px-4 py-24 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary-muted text-accent">
        <Compass size={26} />
      </span>
      <h1 className="mt-6 text-2xl font-bold text-text-primary">Page not found</h1>
      <p className="mt-2 text-text-muted">
        This opportunity or page doesn't exist — it may have been removed or the link is incorrect.
      </p>
      <Link
        href="/opportunities"
        className="mt-6 rounded-lg bg-gradient-primary px-4 py-2 text-sm font-medium text-white shadow-glow"
      >
        Browse opportunities
      </Link>
    </div>
  );
}
