import { Link } from "@tanstack/react-router";
import { Star, Loader2, AlertCircle } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import type { Note } from "@/lib/notes";
import { StaticWaveform } from "./Waveform";
import { supabase } from "@/integrations/supabase/client";

export function NoteCard({ note, onChange }: { note: Note; onChange: () => void }) {
  async function toggleFav(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    await supabase.from("notes").update({ is_favorite: !note.is_favorite }).eq("id", note.id);
    onChange();
  }

  return (
    <Link
      to="/notes/$id"
      params={{ id: note.id }}
      className="group relative block overflow-hidden rounded-2xl border border-border/60 bg-gradient-card p-5 transition hover:-translate-y-1 hover:border-primary/50 hover:shadow-glow"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-medium uppercase tracking-wider text-primary-glow">
              {note.category}
            </span>
            {note.status === "processing" && (
              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                <Loader2 className="h-3 w-3 animate-spin" /> analyzing
              </span>
            )}
            {note.status === "failed" && (
              <span className="flex items-center gap-1 text-xs text-destructive">
                <AlertCircle className="h-3 w-3" /> failed
              </span>
            )}
          </div>
          <h3 className="mt-2 truncate font-serif text-2xl leading-tight">{note.title}</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            {formatDistanceToNow(new Date(note.created_at), { addSuffix: true })}
            {note.language && <> · {note.language.toUpperCase()}</>}
          </p>
        </div>
        <button
          onClick={toggleFav}
          className="rounded-full p-1.5 text-muted-foreground transition hover:bg-secondary hover:text-primary-glow"
          aria-label="Favorite"
        >
          <Star
            className={`h-4 w-4 ${note.is_favorite ? "fill-primary-glow text-primary-glow" : ""}`}
          />
        </button>
      </div>

      <p className="mt-3 line-clamp-3 text-sm text-muted-foreground">
        {note.summary_short || note.summary_medium || "Processing your audio…"}
      </p>

      <div className="mt-4">
        <StaticWaveform seed={note.id.charCodeAt(0)} />
      </div>

      {note.keywords && note.keywords.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-1.5">
          {note.keywords.slice(0, 4).map((k) => (
            <span
              key={k}
              className="rounded-md bg-secondary/60 px-2 py-0.5 text-[11px] text-muted-foreground"
            >
              #{k}
            </span>
          ))}
        </div>
      )}
    </Link>
  );
}
