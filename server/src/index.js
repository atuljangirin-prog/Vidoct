import cors from "cors";
import dotenv from "dotenv";
import express from "express";
import Groq from "groq-sdk";
import { fetchTranscript } from "youtube-transcript/dist/youtube-transcript.esm.js";

dotenv.config();

const app = express();
const port = Number(process.env.PORT || 4000);
const model = "llama-3.1-8b-instant";
const allowedModes = new Set(["summary", "deep", "action", "exam"]);
const languageLabels = {
  english: "English",
  hindi: "Hindi",
};
const defaultTranscriptCharacterBudget = Number(process.env.TRANSCRIPT_CHAR_LIMIT || 10000);
const transcriptCharacterBudgetByMode = {
  summary: Math.min(defaultTranscriptCharacterBudget, 9000),
  deep: Math.min(defaultTranscriptCharacterBudget, 11000),
  action: Math.min(defaultTranscriptCharacterBudget, 9000),
  exam: Math.min(defaultTranscriptCharacterBudget, 9500),
};
const completionTokenBudgetByMode = {
  summary: 650,
  deep: 850,
  action: 750,
  exam: 800,
};

const groq = process.env.GROQ_API_KEY
  ? new Groq({ apiKey: process.env.GROQ_API_KEY })
  : null;

app.use(express.json({ limit: "1mb" }));
app.use(
  cors({
    origin: process.env.CLIENT_ORIGIN
      ? process.env.CLIENT_ORIGIN.split(",").map((origin) => origin.trim())
      : true,
  }),
);

app.get("/health", (_req, res) => {
  res.json({ ok: true, service: "youtube-ai-learning-server" });
});

app.post("/analyze", async (req, res) => {
  try {
    const { url, mode, language } = req.body || {};

    if (!url || typeof url !== "string") {
      return res.status(400).json({ error: "Paste a valid YouTube URL." });
    }

    if (!allowedModes.has(mode)) {
      return res.status(400).json({ error: "Choose a valid learning mode." });
    }

    const outputLanguage = normalizeLanguage(language);

    if (!groq) {
      return res.status(500).json({
        error: "Groq API key is missing. Add GROQ_API_KEY to server/.env.",
      });
    }

    const videoId = extractVideoId(url);

    if (!videoId) {
      return res.status(400).json({ error: "That does not look like a YouTube video URL." });
    }

    const transcript = await getCleanTranscript(videoId, mode);
    const analysis = await analyzeTranscript({
      transcript,
      mode,
      videoId,
      language: outputLanguage,
    });

    res.json(analysis);
  } catch (error) {
    console.error(error);
    const publicError = toPublicError(error);
    res.status(publicError.status).json({ error: publicError.message });
  }
});

app.listen(port, () => {
  console.log(`YouTube AI Learning server running on http://localhost:${port}`);
});

function extractVideoId(input) {
  const value = input.trim();

  if (/^[a-zA-Z0-9_-]{11}$/.test(value)) {
    return value;
  }

  try {
    const parsed = new URL(value);
    const host = parsed.hostname.replace(/^www\./, "");

    if (host === "youtu.be") {
      return parsed.pathname.split("/").filter(Boolean)[0] || null;
    }

    if (!host.endsWith("youtube.com") && !host.endsWith("youtube-nocookie.com")) {
      return null;
    }

    const watchId = parsed.searchParams.get("v");
    if (watchId && /^[a-zA-Z0-9_-]{11}$/.test(watchId)) {
      return watchId;
    }

    const pathParts = parsed.pathname.split("/").filter(Boolean);
    const supportedPath = ["embed", "shorts", "live"].includes(pathParts[0]);

    if (supportedPath && /^[a-zA-Z0-9_-]{11}$/.test(pathParts[1])) {
      return pathParts[1];
    }

    return null;
  } catch {
    const match = value.match(
      /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/,
    );

    return match?.[1] || null;
  }
}

async function getCleanTranscript(videoId, mode) {
  let transcriptItems = [];

  try {
    transcriptItems = await fetchTranscript(videoId);
  } catch {
    const error = new Error("Transcript not available.");
    error.statusCode = 404;
    error.publicMessage =
      "Transcript is not available for this video. Try a video with captions enabled.";
    throw error;
  }

  if (!Array.isArray(transcriptItems) || transcriptItems.length === 0) {
    const error = new Error("Transcript not available.");
    error.statusCode = 404;
    error.publicMessage =
      "Transcript is not available for this video. Try a video with captions enabled.";
    throw error;
  }

  const transcriptLines = transcriptItems
    .map((item) => {
      const text = decodeEntities(String(item.text || ""))
        .replace(/\s+/g, " ")
        .trim();

      if (!text) {
        return "";
      }

      return `[${formatTimestamp(item.offset, item.duration)}] ${text}`;
    })
    .filter(Boolean);
  const joined = transcriptLines.join("\n");

  if (!joined) {
    const error = new Error("Transcript not available.");
    error.statusCode = 404;
    error.publicMessage =
      "Transcript is not available for this video. Try a video with captions enabled.";
    throw error;
  }

  const characterBudget = transcriptCharacterBudgetByMode[mode] || defaultTranscriptCharacterBudget;

  if (joined.length <= characterBudget) {
    return joined;
  }

  return compactTranscript(transcriptLines, characterBudget);
}

async function analyzeTranscript({ transcript, mode, videoId, language }) {
  try {
    const completion = await groq.chat.completions.create({
      model,
      temperature: 0.2,
      max_tokens: completionTokenBudgetByMode[mode] || 750,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content:
            'You are a precise YouTube learning assistant. Return only strict JSON with exactly these string fields: "title", "content", "extra". Do not include markdown fences or commentary outside JSON. JSON keys must stay in English. Field values must use the requested output language.',
        },
        {
          role: "user",
          content: buildPrompt({ transcript, mode, videoId, language }),
        },
      ],
    });

    const raw = completion.choices?.[0]?.message?.content || "";
    return parseAnalysisJson(raw);
  } catch (error) {
    const normalized = normalizeGroqError(error);
    if (normalized) {
      throw normalized;
    }

    throw error;
  }
}

function buildPrompt({ transcript, mode, videoId, language }) {
  const instructions = {
    summary:
      "Create a short structured summary, key points, and the most important timestamps.",
    deep:
      "Teach the video as a detailed lesson with concepts, mental models, definitions, examples, and connections.",
    action:
      "Convert the video into practical steps, strategies, checklists, and implementation guidance.",
    exam:
      "Create exam-style questions with answers, revision notes, and high-yield facts.",
  };
  const languageName = languageLabels[language] || languageLabels.english;

  return `
Video ID: ${videoId}
Mode: ${mode}
Output language: ${languageName}

Mode behavior:
${instructions[mode]}

Language rules:
- Write title, content, and extra in ${languageName}.
- Keep timestamps, JSON keys, and video-specific proper nouns unchanged.
- Keep the response concise so the JSON closes completely.
- Content should be 6-10 bullets or short paragraphs maximum.
- Extra should be 4-8 short lines maximum.

Timestamp rules:
- Put useful timestamps in the "extra" field under a "Key timestamps:" heading.
- Write each timestamp item on its own line using exactly this format: [m:ss] - concise learning note.
- Use only timestamps that appear in the transcript.

Output JSON schema:
{
  "title": "A concise learning title",
  "content": "The main response. Use clear headings and bullets inside this string.",
  "extra": "Useful add-ons for this mode. Include Key timestamps with lines like [0:42] - Main idea starts."
}

Transcript:
${transcript}
`.trim();
}

function normalizeLanguage(language) {
  if (typeof language !== "string") {
    return "english";
  }

  const normalized = language.trim().toLowerCase();

  return languageLabels[normalized] ? normalized : "english";
}

function parseAnalysisJson(raw) {
  const cleaned = raw.trim();
  const candidates = [
    cleaned,
    cleaned.replace(/^```json\s*/i, "").replace(/```$/i, "").trim(),
    cleaned.slice(cleaned.indexOf("{"), cleaned.lastIndexOf("}") + 1),
  ].filter((candidate) => candidate.startsWith("{") && candidate.endsWith("}"));

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);

      return {
        title: stringifyField(parsed.title, "Structured Learning Notes"),
        content: stringifyField(parsed.content, "No content was returned."),
        extra: stringifyField(parsed.extra, ""),
      };
    } catch {
      continue;
    }
  }

  const error = new Error("AI returned invalid JSON.");
  error.statusCode = 502;
  error.publicMessage =
    "The AI response could not be formatted. Please run the analysis again.";
  throw error;
}

function normalizeGroqError(error) {
  const status = error?.status || error?.statusCode;
  const message = String(error?.message || "");
  const lowerMessage = message.toLowerCase();

  if (status === 401 || status === 403) {
    return publicError(
      401,
      "Groq rejected the API key. Check server/.env, make sure GROQ_API_KEY is correct, then restart the backend.",
    );
  }

  if (status === 429) {
    return publicError(
      429,
      "Groq rate limit or free quota was reached. Wait a bit, then try again. Shorter videos work best on the free tier.",
    );
  }

  if (status === 413 || lowerMessage.includes("request too large")) {
    return publicError(
      413,
      "This video transcript is too large for the current Groq free-tier limit. The app now trims long transcripts more aggressively, so restart the backend and try again.",
    );
  }

  if (status === 404 && lowerMessage.includes("model")) {
    return publicError(
      502,
      `Groq could not find the configured model (${model}). Check the model name in server/src/index.js.`,
    );
  }

  if (lowerMessage.includes("connection") || lowerMessage.includes("network")) {
    return publicError(
      502,
      "The backend could not connect to Groq. Check your internet/firewall, then restart the backend and try again.",
    );
  }

  if (status && status >= 400) {
    return publicError(status >= 500 ? 502 : status, `Groq API error: ${message}`);
  }

  return null;
}

function toPublicError(error) {
  if (error?.publicMessage) {
    return {
      status: error.statusCode || error.status || 500,
      message: error.publicMessage,
    };
  }

  const normalizedGroqError = normalizeGroqError(error);

  if (normalizedGroqError) {
    return {
      status: normalizedGroqError.statusCode,
      message: normalizedGroqError.publicMessage,
    };
  }

  return {
    status: 500,
    message: "Something went wrong while analyzing this video. Please try another video.",
  };
}

function publicError(statusCode, publicMessage) {
  const error = new Error(publicMessage);
  error.statusCode = statusCode;
  error.publicMessage = publicMessage;
  return error;
}

function stringifyField(value, fallback) {
  if (typeof value === "string") {
    return value.trim() || fallback;
  }

  if (value === undefined || value === null) {
    return fallback;
  }

  return JSON.stringify(value, null, 2);
}

function formatTimestamp(offset, duration) {
  const rawOffset = Number(offset || 0);
  const rawDuration = Number(duration || 0);
  const usesMilliseconds = rawOffset > 10000 || rawDuration > 1000;
  const seconds = Math.floor(usesMilliseconds ? rawOffset / 1000 : rawOffset);
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;

  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }

  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function compactTranscript(lines, characterBudget) {
  const notice =
    "[Transcript compressed for Groq free-tier token limits. Representative timestamped excerpts from the start, middle, and end are included.]";
  const remainingBudget = Math.max(characterBudget - notice.length - 40, 1000);
  const startBudget = Math.floor(remainingBudget * 0.42);
  const middleBudget = Math.floor(remainingBudget * 0.34);
  const endBudget = remainingBudget - startBudget - middleBudget;
  const startEnd = Math.max(1, Math.floor(lines.length * 0.36));
  const middleStart = Math.max(0, Math.floor(lines.length * 0.36));
  const middleEnd = Math.max(middleStart + 1, Math.floor(lines.length * 0.72));
  const endStart = Math.max(0, Math.floor(lines.length * 0.72));

  return [
    notice,
    "",
    "[Start excerpt]",
    ...takeLines(lines.slice(0, startEnd), startBudget, "start"),
    "",
    "[Middle excerpt]",
    ...takeLines(lines.slice(middleStart, middleEnd), middleBudget, "middle"),
    "",
    "[End excerpt]",
    ...takeLines(lines.slice(endStart), endBudget, "end"),
  ]
    .filter(Boolean)
    .join("\n");
}

function takeLines(lines, characterBudget, position) {
  if (lines.join("\n").length <= characterBudget) {
    return lines;
  }

  const selected = [];
  let usedCharacters = 0;
  let source = lines;

  if (position === "middle") {
    const estimatedLineCount = Math.max(
      1,
      Math.floor(characterBudget / Math.max(70, averageLineLength(lines))),
    );
    const center = Math.floor(lines.length / 2);
    const half = Math.floor(estimatedLineCount / 2);
    source = lines.slice(Math.max(0, center - half), Math.min(lines.length, center + half + 1));
  }

  if (position === "end") {
    source = [...lines].reverse();
  }

  for (const line of source) {
    const nextLength = line.length + 1;

    if (usedCharacters + nextLength > characterBudget) {
      break;
    }

    selected.push(line);
    usedCharacters += nextLength;
  }

  return position === "end" ? selected.reverse() : selected;
}

function averageLineLength(lines) {
  if (lines.length === 0) {
    return 80;
  }

  return lines.reduce((sum, line) => sum + line.length, 0) / lines.length;
}

function decodeEntities(text) {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ");
}
