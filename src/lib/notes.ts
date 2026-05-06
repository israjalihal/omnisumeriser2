import { supabase } from "@/integrations/supabase/client";

export type Note = {
  id: string;
  title: string;
  category: string;
  language: string | null;
  audio_path: string | null;
  duration_seconds: number | null;
  transcript: string | null;
  summary_short: string | null;
  summary_medium: string | null;
  summary_long: string | null;
  key_points: string[];
  keywords: string[];
  is_favorite: boolean;
  status: "processing" | "ready" | "failed";
  error: string | null;
  created_at: string;
  updated_at: string;
};

export const CATEGORIES = [
  { id: "all", label: "All notes" },
  { id: "lecture", label: "Lectures" },
  { id: "meeting", label: "Meetings" },
  { id: "interview", label: "Interviews" },
  { id: "class", label: "Classes" },
  { id: "general", label: "General" },
];

export const LANGUAGES = [
  { id: "auto", label: "Auto detect" },
  { id: "en", label: "English" },
  { id: "hi", label: "Hindi" },
  { id: "kn", label: "Kannada" },
];

export function publicAudioUrl(path: string | null): string | null {
  if (!path) return null;
  const { data } = supabase.storage.from("voice-notes").getPublicUrl(path);
  return data.publicUrl;
}

export function formatDuration(s: number | null | undefined): string {
  if (!s || !Number.isFinite(s)) return "—";
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${sec.toString().padStart(2, "0")}`;
}
