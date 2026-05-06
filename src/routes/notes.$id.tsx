import { useEffect, useState } from "react";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { type Note, publicAudioUrl, formatDuration } from "@/lib/notes";
import { translateText } from "@/server/ai.functions";
import { Button } from "@/components/ui/button";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ArrowLeft,
  Download,
  Languages,
  Loader2,
  Share2,
  Star,
  Trash2,
  AlertTriangle,
} from "lucide-react";
import { exportDocx, exportPdf, exportTxt, shareNote } from "@/lib/exporters";
import { toast } from "sonner";

export const Route = createFileRoute("/notes/$id")({
  component: NoteDetail,
  head: () => ({
    meta: [{ title: "Note — Echo" }],
  }),
});

function NoteDetail() {
  const { id } = Route.useParams();
  const router = useRouter();
  const [note, setNote] = useState<Note | null>(null);
  const [loading, setLoading] = useState(true);
  const [translating, setTranslating] = useState(false);
  const [translated, setTranslated] = useState<string | null>(null);
  const [translatedLang, setTranslatedLang] = useState("English");

  async function load() {
    const { data } = await supabase.from("notes").select("*").eq("id", id).single();
    setNote(data as unknown as Note);
    setLoading(false);
  }

  useEffect(() => {
    load();
    const ch = supabase
      .channel(`note-${id}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "notes", filter: `id=eq.${id}` },
        () => load()
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [id]);

  async function toggleFav() {
    if (!note) return;
    await supabase.from("notes").update({ is_favorite: !note.is_favorite }).eq("id", note.id);
    load();
  }

  async function remove() {
    if (!note) return;
    if (!confirm("Delete this note?")) return;
    if (note.audio_path) await supabase.storage.from("voice-notes").remove([note.audio_path]);
    await supabase.from("notes").delete().eq("id", note.id);
    router.navigate({ to: "/" });
  }

  async function doTranslate(target: string) {
    if (!note?.summary_medium) return;
    setTranslating(true);
    setTranslatedLang(target);
    try {
      const res = await translateText({
        data: { text: note.summary_medium, targetLanguage: target },
      });
      setTranslated(res.text);
    } catch (e) {
      toast.error("Translation failed");
    } finally {
      setTranslating(false);
    }
  }

  async function doShare() {
    if (!note) return;
    await shareNote(note);
    toast.success("Note copied to clipboard");
  }

  if (loading) {
    return (
      <div className="grid min-h-screen place-items-center">
        <Loader2 className="h-6 w-6 animate-spin text-primary-glow" />
      </div>
    );
  }
  if (!note) {
    return (
      <div className="mx-auto max-w-2xl p-10 text-center">
        <p className="font-serif text-3xl">Note not found</p>
        <Link to="/" className="mt-4 inline-block text-primary-glow underline">
          Back to dashboard
        </Link>
      </div>
    );
  }

  const audioUrl = publicAudioUrl(note.audio_path);

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
      <Link
        to="/"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> All notes
      </Link>

      <div className="mt-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-medium uppercase tracking-wider text-primary-glow">
            {note.category}
          </span>
          <h1 className="mt-3 font-serif text-4xl leading-tight sm:text-5xl">{note.title}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {new Date(note.created_at).toLocaleString()}
            {note.language && <> · {note.language.toUpperCase()}</>}
            {note.duration_seconds && <> · {formatDuration(note.duration_seconds)}</>}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={toggleFav}>
            <Star
              className={`h-4 w-4 ${note.is_favorite ? "fill-primary-glow text-primary-glow" : ""}`}
            />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm">
                <Download className="mr-1.5 h-4 w-4" /> Export
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem onClick={() => exportPdf(note)}>PDF</DropdownMenuItem>
              <DropdownMenuItem onClick={() => exportDocx(note)}>DOCX</DropdownMenuItem>
              <DropdownMenuItem onClick={() => exportTxt(note)}>TXT</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button variant="outline" size="sm" onClick={doShare}>
            <Share2 className="mr-1.5 h-4 w-4" /> Share
          </Button>
          <Button variant="outline" size="sm" onClick={remove}>
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {audioUrl && (
        <div className="mt-6 rounded-2xl border border-border/60 bg-surface/60 p-4">
          <audio controls src={audioUrl} className="w-full" />
        </div>
      )}

      {note.status === "processing" && (
        <div className="mt-6 flex items-center gap-3 rounded-2xl border border-border/60 bg-surface/40 p-5">
          <Loader2 className="h-5 w-5 animate-spin text-primary-glow" />
          <div>
            <p className="font-medium">Analyzing your audio…</p>
            <p className="text-sm text-muted-foreground">
              Transcribing, summarizing and extracting key points.
            </p>
          </div>
        </div>
      )}

      {note.status === "failed" && (
        <div className="mt-6 flex items-start gap-3 rounded-2xl border border-destructive/40 bg-destructive/10 p-5 text-sm">
          <AlertTriangle className="mt-0.5 h-5 w-5 text-destructive" />
          <div>
            <p className="font-medium">Processing failed</p>
            <p className="text-muted-foreground">{note.error || "Please try again."}</p>
          </div>
        </div>
      )}

      {note.status === "ready" && (
        <>
          {note.summary_short && (
            <section className="mt-8 rounded-2xl border border-primary/30 bg-gradient-card p-6 shadow-glow">
              <p className="text-xs uppercase tracking-widest text-primary-glow">TL;DR</p>
              <p className="mt-2 font-serif text-2xl leading-snug">{note.summary_short}</p>
            </section>
          )}

          {note.keywords?.length > 0 && (
            <section className="mt-8">
              <h2 className="mb-3 font-serif text-xl text-muted-foreground">Keywords</h2>
              <div className="flex flex-wrap gap-2">
                {note.keywords.map((k) => (
                  <span
                    key={k}
                    className="rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-sm text-primary-glow"
                  >
                    {k}
                  </span>
                ))}
              </div>
            </section>
          )}

          <section className="mt-8 flex flex-wrap items-center gap-3">
            <Languages className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm text-muted-foreground">Translate summary to:</span>
            <Select onValueChange={doTranslate} value={translatedLang}>
              <SelectTrigger className="w-[180px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {["English", "Hindi", "Kannada", "Spanish", "French", "German", "Japanese"].map(
                  (l) => (
                    <SelectItem key={l} value={l}>
                      {l}
                    </SelectItem>
                  )
                )}
              </SelectContent>
            </Select>
            {translating && <Loader2 className="h-4 w-4 animate-spin text-primary-glow" />}
          </section>
          {translated && (
            <div className="mt-3 rounded-xl border border-border/60 bg-surface/60 p-4 text-sm">
              <p className="mb-1 text-xs uppercase tracking-widest text-muted-foreground">
                Translated to {translatedLang}
              </p>
              <p>{translated}</p>
            </div>
          )}

          <Tabs defaultValue="summary" className="mt-10">
            <TabsList className="bg-surface/60">
              <TabsTrigger value="summary">Summary</TabsTrigger>
              <TabsTrigger value="key">Key points</TabsTrigger>
              <TabsTrigger value="detailed">Detailed</TabsTrigger>
              <TabsTrigger value="transcript">Transcript</TabsTrigger>
            </TabsList>
            <TabsContent value="summary" className="mt-5">
              <p className="whitespace-pre-wrap leading-relaxed text-foreground/90">
                {note.summary_medium}
              </p>
            </TabsContent>
            <TabsContent value="key" className="mt-5">
              <ul className="space-y-2">
                {(note.key_points || []).map((p, i) => (
                  <li key={i} className="flex gap-3 leading-relaxed">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-primary-glow" />
                    <span>{p}</span>
                  </li>
                ))}
              </ul>
            </TabsContent>
            <TabsContent value="detailed" className="mt-5">
              <div className="prose-invert whitespace-pre-wrap leading-relaxed text-foreground/90">
                {note.summary_long}
              </div>
            </TabsContent>
            <TabsContent value="transcript" className="mt-5">
              <Highlighted text={note.transcript || ""} terms={note.keywords || []} />
            </TabsContent>
          </Tabs>
        </>
      )}
    </div>
  );
}

function Highlighted({ text, terms }: { text: string; terms: string[] }) {
  if (!terms.length) return <p className="whitespace-pre-wrap leading-relaxed">{text}</p>;
  const escaped = terms
    .filter((t) => t && t.length > 1)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!escaped.length) return <p className="whitespace-pre-wrap leading-relaxed">{text}</p>;
  const re = new RegExp(`(${escaped.join("|")})`, "gi");
  const parts = text.split(re);
  return (
    <p className="whitespace-pre-wrap leading-relaxed">
      {parts.map((p, i) =>
        re.test(p) ? (
          <mark
            key={i}
            className="rounded bg-primary/25 px-0.5 text-primary-glow"
          >
            {p}
          </mark>
        ) : (
          <span key={i}>{p}</span>
        )
      )}
    </p>
  );
}
