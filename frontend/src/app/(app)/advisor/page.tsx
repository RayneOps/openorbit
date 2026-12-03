"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";

import { AnalysisView } from "@/components/AnalysisView";
import { EligibilityBadge, MatchBadge } from "@/components/badges";
import { ConfigNotice, Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { ADVISOR_MODES, type AdvisorMode } from "@/lib/constants";
import { cn, deadlineLabel, timeAgo } from "@/lib/format";
import { getSupabase } from "@/lib/supabase/client";
import type { AdvisorAnalysis, AdvisorCard, AdvisorMessage, Project } from "@/lib/types";

interface Conversation { id: string; title: string | null; mode: string; updated_at: string }

const STARTERS: Record<AdvisorMode, string[]> = {
  find: ["Find opportunities for me.", "What should I apply to this month?"],
  idea: ["I'm building an AI platform for detecting fraudulent transactions."],
  project: ["Which competitions suit this project?"],
  competition: ["Explain this opportunity to me."],
  winners: ["How does my project compare with past winners?"],
  prepare: ["Help me prepare my application."],
};

function ResultCard({ c }: { c: AdvisorCard }) {
  const d = deadlineLabel(c.deadline);
  return (
    <Link href={`/opportunities/${c.slug}`} className="card-interactive block p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="eyebrow">{c.type}{c.is_demo ? " · Demo" : ""}</p>
          <p className="mt-1 font-medium leading-snug">{c.title}</p>
          <p className={cn("mt-1 text-xs", d.tone === "urgent" ? "text-alert" : "text-muted")}>{d.text}{c.prize ? ` · ${c.prize}` : ""}</p>
        </div>
        <MatchBadge match={c.match} />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <EligibilityBadge value={c.match.eligibility} />
      </div>
      {c.match.reasons.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-xs">
          {c.match.reasons.slice(0, 3).map((r) => <li key={r}><span className="text-signal">✓</span> {r}</li>)}
          {c.match.missing_information.slice(0, 1).map((m) => <li key={m} className="text-muted">? {m}</li>)}
        </ul>
      )}
    </Link>
  );
}

function Advisor() {
  const params = useSearchParams();
  const [mode, setMode] = useState<AdvisorMode>((params.get("mode") as AdvisorMode) || "find");
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectId, setProjectId] = useState<string>(params.get("project") ?? "");
  const [opportunityId, setOpportunityId] = useState<string>(params.get("opportunity") ?? "");
  const [opportunityOptions, setOpportunityOptions] = useState<{ id: string; title: string }[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AdvisorMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const sb = getSupabase();
    sb.from("projects").select("*").order("updated_at", { ascending: false }).then(({ data }) => setProjects((data as Project[]) ?? []));
    Promise.all([
      sb.from("saved_opportunities").select("opportunity:opportunities(id,title)"),
      sb.from("applications").select("opportunity:opportunities(id,title)"),
    ]).then(([s, a]) => {
      const all = [...(s.data ?? []), ...(a.data ?? [])].map((r) => r.opportunity as unknown as { id: string; title: string }).filter(Boolean);
      setOpportunityOptions(Array.from(new Map(all.map((o) => [o.id, o])).values()));
    });
    api<{ conversations: Conversation[] }>("/advisor/conversations").then((r) => setConversations(r.conversations)).catch(() => {});
  }, []);

  useEffect(() => { bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [messages, sending]);

  const needsOpportunity = mode === "competition" || mode === "winners" || mode === "prepare";
  const needsProject = mode === "project" || mode === "winners";

  const openConversation = async (id: string) => {
    setSidebarOpen(false);
    const r = await api<{ conversation: { id: string; mode: AdvisorMode; project_id: string | null; opportunity_id: string | null }; messages: AdvisorMessage[] }>(`/advisor/conversations/${id}`);
    setConversationId(id);
    setMode(r.conversation.mode);
    setProjectId(r.conversation.project_id ?? "");
    setOpportunityId(r.conversation.opportunity_id ?? "");
    setMessages(r.messages);
  };

  const newChat = () => { setConversationId(null); setMessages([]); setError(null); setSidebarOpen(false); };

  const send = async (text: string) => {
    const message = text.trim();
    if (!message || sending) return;
    if (needsOpportunity && !opportunityId) { setError(new ApiError("Choose an opportunity for this mode first.", 400)); return; }
    if (needsProject && !projectId) { setError(new ApiError("Choose a project for this mode first.", 400)); return; }
    setDraft("");
    setError(null);
    setMessages((m) => [...m, { role: "user", content: message }]);
    setSending(true);
    try {
      const r = await api<{ conversation_id: string; reply: string; results: AdvisorCard[]; analysis: AdvisorAnalysis | null }>(
        "/advisor/chat",
        { method: "POST", body: JSON.stringify({ message, conversation_id: conversationId, mode, project_id: projectId || null, opportunity_id: opportunityId || null }) },
      );
      if (!conversationId) {
        setConversations((c) => [{ id: r.conversation_id, title: message.slice(0, 80), mode, updated_at: new Date().toISOString() }, ...c]);
      }
      setConversationId(r.conversation_id);
      setMessages((m) => [...m, { role: "assistant", content: r.reply, metadata: { results: r.results, analysis: r.analysis } }]);
    } catch (e) {
      setError(e as ApiError);
      setMessages((m) => m.slice(0, -1));
      setDraft(message);
    } finally {
      setSending(false);
    }
  };

  const currentMode = ADVISOR_MODES.find((m) => m.id === mode)!;

  return (
    <div className="relative grid h-[calc(100dvh-3.5rem-4rem)] md:h-dvh md:grid-cols-[260px_1fr]">
      {/* Conversation list */}
      <aside className={cn("absolute inset-0 z-30 flex-col border-r border-hair bg-paper p-4 md:static md:flex", sidebarOpen ? "flex animate-fade-in" : "hidden")}>
        <div className="mb-4 flex items-center justify-between">
          <p className="eyebrow text-ink">Conversations</p>
          <button className="text-xs md:hidden" onClick={() => setSidebarOpen(false)}>Close</button>
        </div>
        <button className="btn-primary btn-sm mb-4" onClick={newChat}>New conversation</button>
        <ul className="flex-1 space-y-1 overflow-y-auto">
          {conversations.map((c) => (
            <li key={c.id}>
              <button onClick={() => openConversation(c.id)}
                className={cn("w-full px-2 py-2 text-left text-sm transition-colors hover:bg-wash", c.id === conversationId && "bg-wash")}>
                <span className="block truncate">{c.title || "Untitled"}</span>
                <span className="text-[11px] text-faint">{ADVISOR_MODES.find((m) => m.id === c.mode)?.label} · {timeAgo(c.updated_at)}</span>
              </button>
            </li>
          ))}
          {conversations.length === 0 && <li className="px-2 text-xs text-faint">No conversations yet.</li>}
        </ul>
      </aside>

      <section className="flex min-h-0 flex-col">
        <header className="border-b border-ink px-4 py-3 sm:px-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-baseline gap-3">
              <button className="text-xs underline md:hidden" onClick={() => setSidebarOpen(true)}>History</button>
              <h1 className="display text-2xl leading-none">OpenOrbit Advisor</h1>
            </div>
          </div>
          <div className="mt-3 flex gap-1 overflow-x-auto pb-1" role="tablist">
            {ADVISOR_MODES.map((m) => (
              <button key={m.id} role="tab" aria-selected={m.id === mode}
                onClick={() => { if (m.id !== mode) { setMode(m.id); newChat(); } }}
                className={cn("h-7 shrink-0 border px-2.5 text-xs transition-colors",
                  m.id === mode ? "border-ink bg-ink text-paper" : "border-hair text-muted hover:border-ink hover:text-ink")}>
                {m.label}
              </button>
            ))}
          </div>
          {(needsProject || needsOpportunity || mode === "idea" || mode === "find") && (
            <div className="mt-2 flex flex-wrap gap-2">
              {(needsProject || mode === "competition" || mode === "prepare") && (
                <select className="h-8 border border-hair bg-paper px-2 text-xs" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                  <option value="">{needsProject ? "Choose a project…" : "No project"}</option>
                  {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              )}
              {needsOpportunity && (
                <select className="h-8 max-w-xs border border-hair bg-paper px-2 text-xs" value={opportunityId} onChange={(e) => setOpportunityId(e.target.value)}>
                  <option value="">Choose a saved/tracked opportunity…</option>
                  {opportunityOptions.map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}
                </select>
              )}
            </div>
          )}
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-6">
          <div className="mx-auto max-w-3xl space-y-6">
            {messages.length === 0 && (
              <div className="py-10 animate-fade-up">
                <p className="display text-4xl leading-tight">{currentMode.hint}</p>
                <p className="mt-3 text-sm text-muted">
                  I ask follow-up questions only when they change what fits. Results come from the OpenOrbit database; match scores reflect alignment, never your odds of winning.
                </p>
                <div className="mt-6 flex flex-wrap gap-2">
                  {STARTERS[mode].map((s) => <button key={s} className="chip hover:border-ink hover:text-ink" onClick={() => send(s)}>{s}</button>)}
                </div>
              </div>
            )}
            {messages.map((m, i) => (
              <div key={m.id ?? i} className={cn("animate-fade-up", m.role === "user" && "flex justify-end")}>
                {m.role === "user" ? (
                  <p className="max-w-[85%] bg-ink px-4 py-2.5 text-sm text-paper whitespace-pre-line">{m.content}</p>
                ) : (
                  <div className="space-y-4">
                    <p className="whitespace-pre-line text-[15px] leading-relaxed">{m.content}</p>
                    {m.metadata?.results && m.metadata.results.length > 0 && (
                      <div className="grid gap-3 sm:grid-cols-2">{m.metadata.results.map((c) => <ResultCard key={c.id} c={c} />)}</div>
                    )}
                    {m.metadata?.analysis && <AnalysisView summary="" analysis={m.metadata.analysis} />}
                  </div>
                )}
              </div>
            ))}
            {sending && (
              <div className="flex items-center gap-2 text-sm text-muted animate-fade-in"><Spinner /> Thinking…</div>
            )}
            {error && (error.notConfigured || error.unreachable
              ? <ConfigNotice service="AI Advisor" detail="The advisor runs on the OpenOrbit backend with Gemini. It is not reachable or GEMINI_API_KEY is not set." />
              : <p className="text-sm text-alert" role="alert">{error.message}</p>)}
            <div ref={bottom} />
          </div>
        </div>

        <form className="border-t border-ink p-3 sm:p-4" onSubmit={(e) => { e.preventDefault(); send(draft); }}>
          <div className="mx-auto flex max-w-3xl gap-2">
            <textarea
              className="field-area max-h-40 min-h-11 flex-1 resize-none"
              rows={1}
              placeholder="Message OpenOrbit Advisor…"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(draft); } }}
            />
            <button className="btn-primary h-11" disabled={sending || !draft.trim()}>Send</button>
          </div>
        </form>
      </section>
    </div>
  );
}

export default function AdvisorPage() {
  return <Suspense><Advisor /></Suspense>;
}
