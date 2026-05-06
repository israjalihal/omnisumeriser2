import { createServerFn } from "@tanstack/react-start";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const GATEWAY_URL = "https://ai.gateway.lovable.dev/v1/chat/completions";

type ProcessInput = {
  noteId: string;
  audioPath: string;
  language?: string; // 'auto' | 'en' | 'hi' | 'kn'
  category?: string;
};

const SYSTEM_PROMPT = `You are an expert note-taking assistant. You receive an audio recording (lecture, meeting, interview, or class).
You MUST call the function "save_note" exactly once with the structured analysis.
- transcript: a faithful, full transcription of the audio in the original spoken language. Include speaker labels like "Speaker 1:" only if multiple distinct speakers are clearly audible.
- detected_language: ISO code of the dominant spoken language (e.g. "en", "hi", "kn").
- title: a concise 4-8 word title.
- category: one of "lecture", "meeting", "interview", "class", "general".
- summary_short: a one-sentence TL;DR (max 30 words).
- summary_medium: a 2-4 sentence paragraph summary.
- summary_long: a structured detailed summary in markdown with section headings (## Overview, ## Key Discussion, ## Conclusions / Action items).
- key_points: 4-8 concise bullet points capturing the most important takeaways.
- keywords: 5-12 important keywords or topics (single words or short phrases, lowercase).
Always respond by calling the tool. Never reply with plain text.`;

export const processNote = createServerFn({ method: "POST" })
  .inputValidator((data: ProcessInput) => data)
  .handler(async ({ data }) => {
    const LOVABLE_API_KEY = process.env.LOVABLE_API_KEY;
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY not configured");

    // Download audio from storage
    const { data: file, error: dlErr } = await supabaseAdmin.storage
      .from("voice-notes")
      .download(data.audioPath);
    if (dlErr || !file) throw new Error(`Failed to download audio: ${dlErr?.message}`);

    const arrayBuffer = await file.arrayBuffer();
    const base64 = Buffer.from(arrayBuffer).toString("base64");
    const mimeType = file.type || "audio/mpeg";

    const langHint =
      data.language && data.language !== "auto"
        ? `\nThe expected spoken language is "${data.language}". Transcribe in that language.`
        : "";

    const body = {
      model: "google/gemini-2.5-flash",
      messages: [
        { role: "system", content: SYSTEM_PROMPT + langHint },
        {
          role: "user",
          content: [
            {
              type: "text",
              text: "Analyze this audio recording and call the save_note tool with the result.",
            },
            {
              type: "input_audio",
              input_audio: { data: base64, format: mimeType.includes("wav") ? "wav" : "mp3" },
            },
          ],
        },
      ],
      tools: [
        {
          type: "function",
          function: {
            name: "save_note",
            description: "Save the structured analysis of the voice note.",
            parameters: {
              type: "object",
              properties: {
                title: { type: "string" },
                category: {
                  type: "string",
                  enum: ["lecture", "meeting", "interview", "class", "general"],
                },
                detected_language: { type: "string" },
                transcript: { type: "string" },
                summary_short: { type: "string" },
                summary_medium: { type: "string" },
                summary_long: { type: "string" },
                key_points: { type: "array", items: { type: "string" } },
                keywords: { type: "array", items: { type: "string" } },
              },
              required: [
                "title",
                "category",
                "detected_language",
                "transcript",
                "summary_short",
                "summary_medium",
                "summary_long",
                "key_points",
                "keywords",
              ],
              additionalProperties: false,
            },
          },
        },
      ],
      tool_choice: { type: "function", function: { name: "save_note" } },
    };

    const res = await fetch(GATEWAY_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const text = await res.text();
      console.error("AI gateway error", res.status, text);
      await supabaseAdmin
        .from("notes")
        .update({
          status: "failed",
          error:
            res.status === 429
              ? "Rate limit exceeded. Please try again in a moment."
              : res.status === 402
                ? "AI credits exhausted. Add credits in Settings → Workspace → Usage."
                : `AI error (${res.status})`,
        })
        .eq("id", data.noteId);
      throw new Error(`AI gateway error ${res.status}`);
    }

    const json = await res.json();
    const toolCall = json.choices?.[0]?.message?.tool_calls?.[0];
    if (!toolCall) throw new Error("No tool call returned by model");

    let parsed: any;
    try {
      parsed = JSON.parse(toolCall.function.arguments);
    } catch {
      throw new Error("Invalid tool arguments JSON");
    }

    const { error: upErr } = await supabaseAdmin
      .from("notes")
      .update({
        title: parsed.title,
        category: data.category || parsed.category || "general",
        language: parsed.detected_language,
        transcript: parsed.transcript,
        summary_short: parsed.summary_short,
        summary_medium: parsed.summary_medium,
        summary_long: parsed.summary_long,
        key_points: parsed.key_points,
        keywords: parsed.keywords,
        status: "ready",
        error: null,
      })
      .eq("id", data.noteId);

    if (upErr) throw new Error(`DB update failed: ${upErr.message}`);

    return { ok: true };
  });

type VideoLinkInput = {
  noteId: string;
  url: string;
  language?: string;
  category?: string;
};

function extractYouTubeId(url: string): string | null {
  const patterns = [
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)([\w-]{11})/,
  ];
  for (const p of patterns) {
    const m = url.match(p);
    if (m) return m[1];
  }
  return null;
}

export const processVideoLink = createServerFn({ method: "POST" })
  .inputValidator((data: VideoLinkInput) => data)
  .handler(async ({ data }) => {
    const LOVABLE_API_KEY = process.env.LOVABLE_API_KEY;
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY not configured");

    const failNote = async (msg: string) => {
      await supabaseAdmin
        .from("notes")
        .update({ status: "failed", error: msg })
        .eq("id", data.noteId);
    };

    // Fetch transcript via YouTube
    const videoId = extractYouTubeId(data.url);
    let transcript = "";
    let videoTitle = "Video note";

    try {
      if (videoId) {
        const { YoutubeTranscript } = await import("youtube-transcript");
        const lang = data.language && data.language !== "auto" ? data.language : undefined;
        const items = await YoutubeTranscript.fetchTranscript(videoId, lang ? { lang } : undefined);
        transcript = items.map((i: any) => i.text).join(" ").replace(/\s+/g, " ").trim();
        try {
          const oembed = await fetch(
            `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`,
          );
          if (oembed.ok) {
            const j = await oembed.json();
            videoTitle = j.title || videoTitle;
          }
        } catch {
          /* noop */
        }
      } else {
        await failNote("Only YouTube links are supported right now.");
        throw new Error("Unsupported video URL");
      }
    } catch (e: any) {
      await failNote(
        "Could not fetch captions for this video. The video may not have captions available.",
      );
      throw e;
    }

    if (!transcript) {
      await failNote("No transcript/captions found on this video.");
      throw new Error("Empty transcript");
    }

    // Summarize using Lovable AI
    const sysPrompt = `You are an expert note-taking assistant. Given a transcript of a video, produce a structured note. Call the function "save_note" exactly once.
Fields:
- title: concise 4-8 word title.
- category: lecture | meeting | interview | class | general.
- detected_language: ISO code.
- summary_short: one-sentence TL;DR (<=30 words).
- summary_medium: 2-4 sentence paragraph.
- summary_long: markdown with ## Overview, ## Key Discussion, ## Conclusions / Action items.
- key_points: 4-8 bullet strings.
- keywords: 5-12 lowercase keywords.`;

    const res = await fetch(GATEWAY_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages: [
          { role: "system", content: sysPrompt },
          {
            role: "user",
            content: `Video title: ${videoTitle}\n\nTranscript:\n${transcript.slice(0, 60000)}`,
          },
        ],
        tools: [
          {
            type: "function",
            function: {
              name: "save_note",
              parameters: {
                type: "object",
                properties: {
                  title: { type: "string" },
                  category: {
                    type: "string",
                    enum: ["lecture", "meeting", "interview", "class", "general"],
                  },
                  detected_language: { type: "string" },
                  summary_short: { type: "string" },
                  summary_medium: { type: "string" },
                  summary_long: { type: "string" },
                  key_points: { type: "array", items: { type: "string" } },
                  keywords: { type: "array", items: { type: "string" } },
                },
                required: [
                  "title",
                  "category",
                  "detected_language",
                  "summary_short",
                  "summary_medium",
                  "summary_long",
                  "key_points",
                  "keywords",
                ],
                additionalProperties: false,
              },
            },
          },
        ],
        tool_choice: { type: "function", function: { name: "save_note" } },
      }),
    });

    if (!res.ok) {
      const t = await res.text();
      console.error("AI gateway error", res.status, t);
      await failNote(
        res.status === 429
          ? "Rate limit exceeded. Try again shortly."
          : res.status === 402
            ? "AI credits exhausted."
            : `AI error (${res.status})`,
      );
      throw new Error(`AI gateway error ${res.status}`);
    }

    const json = await res.json();
    const toolCall = json.choices?.[0]?.message?.tool_calls?.[0];
    if (!toolCall) {
      await failNote("AI did not return structured output.");
      throw new Error("No tool call");
    }
    const parsed = JSON.parse(toolCall.function.arguments);

    const { error: upErr } = await supabaseAdmin
      .from("notes")
      .update({
        title: parsed.title || videoTitle,
        category: data.category || parsed.category || "general",
        language: parsed.detected_language,
        transcript,
        summary_short: parsed.summary_short,
        summary_medium: parsed.summary_medium,
        summary_long: parsed.summary_long,
        key_points: parsed.key_points,
        keywords: parsed.keywords,
        status: "ready",
        error: null,
      })
      .eq("id", data.noteId);
    if (upErr) throw new Error(`DB update failed: ${upErr.message}`);

    return { ok: true };
  });

type TranslateInput = { text: string; targetLanguage: string };

export const translateText = createServerFn({ method: "POST" })
  .inputValidator((data: TranslateInput) => data)
  .handler(async ({ data }) => {
    const LOVABLE_API_KEY = process.env.LOVABLE_API_KEY;
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY not configured");

    const res = await fetch(GATEWAY_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages: [
          {
            role: "system",
            content: `Translate the user's text into ${data.targetLanguage}. Preserve markdown formatting. Reply with only the translated text.`,
          },
          { role: "user", content: data.text },
        ],
      }),
    });

    if (!res.ok) throw new Error(`Translate failed (${res.status})`);
    const json = await res.json();
    return { text: json.choices?.[0]?.message?.content ?? "" };
  });
