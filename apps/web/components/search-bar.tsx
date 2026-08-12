"use client";

import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { cn } from "@/lib/utils";

export function SearchBar({
  initialValue = "",
  size = "md",
  className,
}: {
  initialValue?: string;
  size?: "md" | "lg";
  className?: string;
}) {
  const router = useRouter();
  const [value, setValue] = useState(initialValue);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const params = new URLSearchParams();
    if (value.trim()) params.set("q", value.trim());
    router.push(`/opportunities${params.toString() ? `?${params}` : ""}`);
  }

  return (
    <form
      onSubmit={handleSubmit}
      role="search"
      className={cn(
        "flex items-center gap-3 rounded-2xl border border-border bg-surface/80 px-4 backdrop-blur-sm focus-within:border-primary/50",
        size === "lg" ? "h-14" : "h-11",
        className,
      )}
    >
      <Search size={size === "lg" ? 20 : 16} className="flex-shrink-0 text-text-muted" />
      <input
        type="search"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Search opportunities... e.g. fully funded AI hackathons in Europe"
        aria-label="Search opportunities"
        className={cn(
          "w-full bg-transparent text-text-primary placeholder:text-text-muted focus:outline-none",
          size === "lg" ? "text-base" : "text-sm",
        )}
      />
      <button
        type="submit"
        className="hidden flex-shrink-0 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-primary-hover sm:block"
      >
        Search
      </button>
    </form>
  );
}
