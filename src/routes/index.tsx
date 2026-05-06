import { useEffect, useState, useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import { CATEGORIES, type Note } from "@/lib/notes";
import { NoteCard } from "@/components/NoteCard";
import { RecorderUploader } from "@/components/RecorderUploader";
import { Input } from "@/components/ui/input";
import { Search, Sparkles, Star } from "lucide-react";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  component: Dashboard,
  head: () => ({
    meta: [
      { title: "Echo — AI Voice Notes Summarizer" },
      {
        name: "description",
        content:
          "Record or upload audio. Get instant transcripts, AI summaries, key points and searchable notes.",
      },
    ],
  }),
});

function Dashboard() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [favOnly, setFavOnly] = useState(false);

  async function load() {
    const { data, error } = await supabase
      .from("notes")
      .select("*")
      .order("created_at", { ascending: false });
    if (!error && data) setNotes(data as unknown as Note[]);
    setLoading(false);
  }

  useEffect(() => {
    load();
    const channel = supabase
      .channel("notes-feed")
      .on("postgres_changes", { event: "*", schema: "public", table: "notes" }, () => load())
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return notes.filter((n) => {
      if (favOnly && !n.is_favorite) return false;
      if (category !== "all" && n.category !== category) return false;
      if (!q) return true;
      const hay = [
        n.title,
        n.transcript ?? "",
        n.summary_short ?? "",
        n.summary_medium ?? "",
        n.summary_long ?? "",
        ...(n.keywords ?? []),
        ...(n.key_points ?? []),
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [notes, query, category, favOnly]);

  return (
    <div className="mx-auto max-w-6xl px-4 pb-20 pt-10 sm:px-6 lg:px-8">
      <header className="mb-10 flex flex-col gap-3">
        <div className="inline-flex w-fit items-center gap-2 rounded-full border border-border/60 bg-surface/60 px-3 py-1 text-xs text-muted-foreground backdrop-blur">
          <Sparkles className="h-3.5 w-3.5 text-primary-glow" /> AI-powered voice notes
        </div>
        <h1 className="font-serif text-5xl leading-[1.05] tracking-tight sm:text-6xl">
          <span className="text-gradient">Echo.</span>
          <br />
          <span className="text-foreground/90">Speak it. Read it. Find it.</span>
        </h1>
        <p className="max-w-xl text-muted-foreground">
          Turn lectures, meetings and interviews into structured, searchable notes — with
          transcripts, summaries and key takeaways extracted automatically.
        </p>
      </header>

      <RecorderUploader onCreated={load} />

      <section className="mt-12">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search transcripts, summaries, keywords…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="pl-9"
            />
          </div>
          <button
            onClick={() => setFavOnly((v) => !v)}
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm transition ${
              favOnly
                ? "border-primary/60 bg-primary/15 text-primary-glow"
                : "border-border/60 text-muted-foreground hover:text-foreground"
            }`}
          >
            <Star className={`h-4 w-4 ${favOnly ? "fill-current" : ""}`} /> Favorites
          </button>
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          {CATEGORIES.map((c) => {
            const active = category === c.id;
            return (
              <button
                key={c.id}
                onClick={() => setCategory(c.id)}
                className={`rounded-full px-3.5 py-1.5 text-sm transition ${
                  active
                    ? "bg-gradient-primary text-primary-foreground shadow-glow"
                    : "border border-border/60 text-muted-foreground hover:text-foreground"
                }`}
              >
                {c.label}
              </button>
            );
          })}
        </div>

        <div className="mt-8">
          {loading ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <div
                  key={i}
                  className="h-56 animate-pulse rounded-2xl border border-border/60 bg-surface/40"
                />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border/60 bg-surface/30 py-16 text-center">
              <p className="font-serif text-2xl">No notes yet</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Record or upload an audio file to get started.
              </p>
            </div>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {filtered.map((n) => (
                <NoteCard key={n.id} note={n} onChange={load} />
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
