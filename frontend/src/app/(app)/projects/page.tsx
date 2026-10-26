"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { CardSkeleton, EmptyState, PageHeader } from "@/components/ui";
import { timeAgo } from "@/lib/format";
import { getSupabase } from "@/lib/supabase/client";
import type { Project } from "@/lib/types";

export default function ProjectsPage() {
  const [projects, setProjects] = useState<Project[] | null>(null);

  useEffect(() => {
    getSupabase().from("projects").select("*").order("updated_at", { ascending: false })
      .then(({ data }) => setProjects((data as Project[]) ?? []));
  }, []);

  return (
    <>
      <PageHeader eyebrow="My Projects" title="Projects"
        description="Each project gets its own matches: competitions, accelerators and grants that fit its industry, stack and stage."
        actions={<Link href="/projects/new" className="btn-primary">New project</Link>} />
      {!projects ? (
        <div className="grid gap-4 md:grid-cols-2"><CardSkeleton count={2} /></div>
      ) : projects.length === 0 ? (
        <EmptyState title="No projects yet" body="Add something you're building — a startup, a research project, a hardware build — and find opportunities for it."
          action={<Link href="/projects/new" className="btn-primary btn-sm">Create your first project</Link>} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {projects.map((p, i) => (
            <Link key={p.id} href={`/projects/${p.id}`} className="card-interactive flex flex-col p-6 animate-fade-up" style={{ animationDelay: `${i * 40}ms` }}>
              <div className="flex items-start justify-between gap-4">
                <h2 className="display text-3xl leading-none">{p.name}</h2>
                {p.stage && <span className="chip-ink">{p.stage}</span>}
              </div>
              {p.description && <p className="mt-3 line-clamp-2 text-sm text-muted">{p.description}</p>}
              <div className="mt-4 flex flex-wrap gap-1.5">
                {[...p.industry, ...p.technologies].slice(0, 6).map((t) => <span key={t} className="chip">{t}</span>)}
              </div>
              <div className="mt-6 flex items-center justify-between border-t border-hair pt-3 text-xs">
                <span className="underline underline-offset-4">Find opportunities for this project →</span>
                <span className="text-faint">Updated {timeAgo(p.updated_at)}</span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
