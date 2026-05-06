import { useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { processNote, processVideoLink } from "@/server/ai.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LiveWaveform } from "./Waveform";
import { Mic, Square, Upload, Loader2, Link as LinkIcon, Youtube, Sparkles } from "lucide-react";
import { toast } from "sonner";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { LANGUAGES } from "@/lib/notes";
import { denoiseAudioFile } from "@/lib/denoise";

export function RecorderUploader({ onCreated }: { onCreated: () => void }) {
  const [recording, setRecording] = useState(false);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [busy, setBusy] = useState(false);
  const [language, setLanguage] = useState("auto");
  const [elapsed, setElapsed] = useState(0);
  const [videoUrl, setVideoUrl] = useState("");
  const [videoBusy, setVideoBusy] = useState(false);
  const [denoise, setDenoise] = useState(true);
  const [denoiseStage, setDenoiseStage] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const timerRef = useRef<number | null>(null);

  async function startRecording() {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      setStream(s);
      const mr = new MediaRecorder(s);
      chunksRef.current = [];
      mr.ondataavailable = (e) => e.data.size > 0 && chunksRef.current.push(e.data);
      mr.onstop = async () => {
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        const file = new File([blob], `recording-${Date.now()}.webm`, { type: "audio/webm" });
        s.getTracks().forEach((t) => t.stop());
        setStream(null);
        await uploadAndProcess(file);
      };
      mr.start();
      recorderRef.current = mr;
      setRecording(true);
      setElapsed(0);
      timerRef.current = window.setInterval(() => setElapsed((e) => e + 1), 1000);
    } catch (err) {
      console.error(err);
      toast.error("Microphone access denied");
    }
  }

  function stopRecording() {
    recorderRef.current?.stop();
    if (timerRef.current) window.clearInterval(timerRef.current);
    setRecording(false);
  }

  async function uploadAndProcess(rawFile: File) {
    setBusy(true);
    try {
      let file = rawFile;
      if (denoise && rawFile.type.startsWith("audio/")) {
        setDenoiseStage("Preparing audio…");
        file = await denoiseAudioFile(rawFile, (s) => setDenoiseStage(s));
        setDenoiseStage(null);
      }
      const ext = file.name.split(".").pop() || "mp3";
      const path = `${crypto.randomUUID()}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from("voice-notes")
        .upload(path, file, { contentType: file.type, upsert: false });
      if (upErr) throw upErr;

      const { data: note, error: insErr } = await supabase
        .from("notes")
        .insert({
          title: file.name.replace(/\.[^.]+$/, ""),
          audio_path: path,
          status: "processing",
          language: language === "auto" ? null : language,
        })
        .select()
        .single();
      if (insErr) throw insErr;

      onCreated();
      toast.success("Audio uploaded — analyzing…");

      processNote({ data: { noteId: note.id, audioPath: path, language } })
        .then(() => {
          onCreated();
          toast.success(`"${note.title}" is ready`);
        })
        .catch((e) => {
          console.error(e);
          onCreated();
          toast.error("Processing failed");
        });
    } catch (e: any) {
      console.error(e);
      toast.error(e.message || "Upload failed");
    } finally {
      setBusy(false);
    }
  }

  async function submitVideo() {
    const url = videoUrl.trim();
    if (!url) return;
    if (!/youtu\.?be/i.test(url)) {
      toast.error("Please paste a YouTube link (youtube.com or youtu.be)");
      return;
    }
    setVideoBusy(true);
    try {
      const { data: note, error: insErr } = await supabase
        .from("notes")
        .insert({
          title: "Video note",
          status: "processing",
          language: language === "auto" ? null : language,
        })
        .select()
        .single();
      if (insErr) throw insErr;

      onCreated();
      toast.success("Fetching video transcript…");
      setVideoUrl("");

      processVideoLink({ data: { noteId: note.id, url, language } })
        .then(() => {
          onCreated();
          toast.success("Video note is ready");
        })
        .catch((e) => {
          console.error(e);
          onCreated();
          toast.error(e?.message || "Could not process video link");
        });
    } catch (e: any) {
      toast.error(e.message || "Failed to start video processing");
    } finally {
      setVideoBusy(false);
    }
  }

  return (
    <div className="rounded-2xl border border-border/60 bg-gradient-card p-6 shadow-elevated backdrop-blur">
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-serif text-2xl">Capture a new note</h2>
            <p className="text-sm text-muted-foreground">
              Record live or upload an audio file (mp3, wav, m4a, webm).
            </p>
          </div>
          <Select value={language} onValueChange={setLanguage}>
            <SelectTrigger className="w-[170px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {LANGUAGES.map((l) => (
                <SelectItem key={l.id} value={l.id}>
                  {l.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/40 bg-background/40 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" />
            <Label htmlFor="denoise-toggle" className="text-sm">
              AI audio cleanup
            </Label>
            <span className="text-xs text-muted-foreground">
              denoise · normalize · 16 kHz
            </span>
          </div>
          <Switch id="denoise-toggle" checked={denoise} onCheckedChange={setDenoise} />
        </div>

        {denoiseStage && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin text-primary" />
            {denoiseStage}
          </div>
        )}

        {recording ? (
          <div className="flex flex-col items-center gap-4 py-6">
            <button
              onClick={stopRecording}
              className="animate-pulse-ring grid h-20 w-20 place-items-center rounded-full bg-destructive text-destructive-foreground transition hover:scale-105"
            >
              <Square className="h-7 w-7 fill-current" />
            </button>
            <div className="font-serif text-3xl tabular-nums">
              {Math.floor(elapsed / 60)}:{(elapsed % 60).toString().padStart(2, "0")}
            </div>
            <div className="w-full max-w-xl">
              <LiveWaveform stream={stream} />
            </div>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <Button
              size="lg"
              onClick={startRecording}
              disabled={busy}
              className="bg-gradient-primary text-primary-foreground shadow-glow hover:opacity-90 h-14"
            >
              <Mic className="mr-2 h-5 w-5" /> Record audio
            </Button>
            <Button
              size="lg"
              variant="outline"
              onClick={() => fileInputRef.current?.click()}
              disabled={busy}
              className="h-14"
            >
              {busy ? (
                <Loader2 className="mr-2 h-5 w-5 animate-spin" />
              ) : (
                <Upload className="mr-2 h-5 w-5" />
              )}
              Upload file
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*,.mp3,.wav,.m4a,.webm,.ogg"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) uploadAndProcess(f);
                e.target.value = "";
              }}
            />
          </div>
        )}

        <div className="relative flex items-center gap-3 pt-1">
          <div className="h-px flex-1 bg-border/60" />
          <span className="text-xs uppercase tracking-wider text-muted-foreground">
            or from a video link
          </span>
          <div className="h-px flex-1 bg-border/60" />
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Youtube className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Paste a YouTube URL (youtube.com/watch?v=… or youtu.be/…)"
              value={videoUrl}
              onChange={(e) => setVideoUrl(e.target.value)}
              className="pl-9 h-12"
              onKeyDown={(e) => {
                if (e.key === "Enter") submitVideo();
              }}
            />
          </div>
          <Button
            size="lg"
            onClick={submitVideo}
            disabled={videoBusy || !videoUrl.trim()}
            className="h-12 bg-gradient-primary text-primary-foreground shadow-glow hover:opacity-90"
          >
            {videoBusy ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <LinkIcon className="mr-2 h-4 w-4" />
            )}
            Summarize video
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Works with any YouTube video that has captions (auto or manual). The transcript is fetched
          and summarized — no audio download needed.
        </p>
      </div>
    </div>
  );
}
