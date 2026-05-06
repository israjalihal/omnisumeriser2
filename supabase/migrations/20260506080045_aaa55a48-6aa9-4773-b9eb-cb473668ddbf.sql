
-- Notes table for AI Voice Notes Summarizer (public MVP, no auth)
CREATE TABLE public.notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL DEFAULT 'Untitled note',
  category TEXT NOT NULL DEFAULT 'general',
  language TEXT,
  audio_path TEXT,
  duration_seconds NUMERIC,
  transcript TEXT,
  summary_short TEXT,
  summary_medium TEXT,
  summary_long TEXT,
  key_points JSONB DEFAULT '[]'::jsonb,
  keywords JSONB DEFAULT '[]'::jsonb,
  is_favorite BOOLEAN NOT NULL DEFAULT false,
  status TEXT NOT NULL DEFAULT 'processing',
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.notes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public read notes" ON public.notes FOR SELECT USING (true);
CREATE POLICY "Public insert notes" ON public.notes FOR INSERT WITH CHECK (true);
CREATE POLICY "Public update notes" ON public.notes FOR UPDATE USING (true);
CREATE POLICY "Public delete notes" ON public.notes FOR DELETE USING (true);

CREATE INDEX notes_created_at_idx ON public.notes (created_at DESC);
CREATE INDEX notes_category_idx ON public.notes (category);

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;

CREATE TRIGGER notes_set_updated_at
BEFORE UPDATE ON public.notes
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Storage bucket for audio files
INSERT INTO storage.buckets (id, name, public) VALUES ('voice-notes', 'voice-notes', true)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Public read voice-notes"
ON storage.objects FOR SELECT USING (bucket_id = 'voice-notes');
CREATE POLICY "Public upload voice-notes"
ON storage.objects FOR INSERT WITH CHECK (bucket_id = 'voice-notes');
CREATE POLICY "Public update voice-notes"
ON storage.objects FOR UPDATE USING (bucket_id = 'voice-notes');
CREATE POLICY "Public delete voice-notes"
ON storage.objects FOR DELETE USING (bucket_id = 'voice-notes');
