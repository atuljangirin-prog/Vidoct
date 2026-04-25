import { FormEvent, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  BookOpen,
  BrainCircuit,
  Check,
  Clipboard,
  FileDown,
  Loader2,
  Sparkles,
  Target,
  Zap,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

type ModeId = "summary" | "deep" | "action" | "exam";

type Mode = {
  id: ModeId;
  title: string;
  description: string;
  icon: LucideIcon;
  accent: string;
};

type AnalysisResult = {
  title: string;
  content: string;
  extra: string;
};

const apiBase = import.meta.env.VITE_API_URL || "http://localhost:4000";

const modes: Mode[] = [
  {
    id: "summary",
    title: "Summary Mode",
    description: "Short takeaways, key points, and useful timestamps.",
    icon: Zap,
    accent: "var(--accent-gold)",
  },
  {
    id: "deep",
    title: "Deep Learning",
    description: "Concepts, examples, mental models, and clear explanations.",
    icon: BrainCircuit,
    accent: "var(--accent-teal)",
  },
  {
    id: "action",
    title: "Action Mode",
    description: "Steps, strategies, checklists, and implementation guidance.",
    icon: Target,
    accent: "var(--accent-rose)",
  },
  {
    id: "exam",
    title: "Exam Mode",
    description: "Questions, answers, revision notes, and high-yield facts.",
    icon: BookOpen,
    accent: "var(--accent-violet)",
  },
];

function App() {
  const [url, setUrl] = useState("");
  const [mode, setMode] = useState<ModeId>("summary");
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [copied, setCopied] = useState(false);

  const selectedMode = useMemo(() => modes.find((item) => item.id === mode)!, [mode]);
  const hasResult = Boolean(result);
  const currentYear = new Date().getFullYear();

  async function handleAnalyze(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!url.trim()) {
      setError("Paste a YouTube URL to start.");
      return;
    }

    setError("");
    setResult(null);
    setCopied(false);
    setIsLoading(true);

    try {
      const response = await fetch(`${apiBase}/analyze`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ url: url.trim(), mode, language: "english" }),
      });

      const payload = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(payload.error || "Could not analyze this video.");
      }

      setResult({
        title: String(payload.title || "Structured Learning Notes"),
        content: String(payload.content || ""),
        extra: String(payload.extra || ""),
      });
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Something went wrong. Please try another video.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  async function copyResult() {
    if (!result) {
      return;
    }

    await navigator.clipboard.writeText(formatResult(result));
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  async function exportPdf() {
    if (!result) {
      return;
    }

    try {
      setIsExporting(true);
      const { default: jsPDF } = await import("jspdf");
      const doc = new jsPDF({ unit: "pt", format: "a4" });
      const margin = 48;
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      let cursor = margin;

      const addBlock = (text: string, size: number, style: "normal" | "bold") => {
        if (!text.trim()) {
          return;
        }

        doc.setFont("helvetica", style);
        doc.setFontSize(size);

        const lines = doc.splitTextToSize(text, pageWidth - margin * 2);
        const lineHeight = size * 1.45;

        lines.forEach((line: string) => {
          if (cursor > pageHeight - margin) {
            doc.addPage();
            cursor = margin;
          }

          doc.text(line, margin, cursor);
          cursor += lineHeight;
        });

        cursor += 12;
      };

      addBlock(result.title, 20, "bold");
      addBlock(`Mode: ${selectedMode.title}`, 11, "normal");
      addBlock(result.content, 11, "normal");
      addBlock(result.extra, 11, "normal");

      doc.save(`vidoct-learning-notes-${new Date().toISOString().slice(0, 10)}.pdf`);
    } finally {
      setIsExporting(false);
    }
  }

  return (
    <main className="app-shell">
      <motion.header
        className="brand-header"
        initial={{ opacity: 0, y: -12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: "easeOut" }}
      >
        <div className="brand-lockup" aria-label="Vidoct">
          <img className="brand-mark" src="/vidoct-logo.png" alt="" aria-hidden="true" />
          <span className="brand-copy">
            <strong>Vidoct</strong>
            <small>Video-to-docs AI</small>
          </span>
        </div>
      </motion.header>

      <motion.section
        className="hero-section"
        initial={{ opacity: 0, y: 22 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.65, ease: "easeOut" }}
      >
        <div className="hero-copy">
          <div className="eyebrow">
            <Sparkles size={16} />
            AI learning workspace
          </div>
          <h1>Turn YouTube into Structured Knowledge</h1>
          <p>
            Paste a video link, choose how you want to learn, and convert the
            transcript into polished notes.
          </p>
        </div>

        <motion.form
          className="url-panel"
          onSubmit={handleAnalyze}
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.65, delay: 0.1, ease: "easeOut" }}
        >
          <label htmlFor="youtube-url">YouTube URL</label>
          <div className="input-row">
            <input
              id="youtube-url"
              type="url"
              inputMode="url"
              placeholder="https://www.youtube.com/watch?v=..."
              value={url}
              onChange={(event) => setUrl(event.target.value)}
            />
            <motion.button
              type="submit"
              className="analyze-button"
              disabled={isLoading}
              whileHover={{ scale: isLoading ? 1 : 1.02 }}
              whileTap={{ scale: isLoading ? 1 : 0.98 }}
            >
              {isLoading ? <Loader2 className="spin" size={18} /> : <Sparkles size={18} />}
              Analyze
              <ArrowRight size={18} />
            </motion.button>
          </div>
        </motion.form>
      </motion.section>

      <section className="mode-section" aria-label="Learning modes">
        <div className="section-heading">
          <span>Learning Mode</span>
        </div>

        <div className="mode-grid">
          {modes.map((item, index) => {
            const Icon = item.icon;
            const isSelected = item.id === mode;

            return (
              <motion.button
                type="button"
                key={item.id}
                className={`mode-card${isSelected ? " selected" : ""}`}
                style={{ "--mode-accent": item.accent } as React.CSSProperties}
                onClick={() => setMode(item.id)}
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, delay: 0.12 + index * 0.06 }}
                whileHover={{ y: -4 }}
                aria-pressed={isSelected}
              >
                <span className="mode-icon">
                  <Icon size={22} />
                </span>
                <span className="mode-text">
                  <strong>{item.title}</strong>
                  <small>{item.description}</small>
                </span>
              </motion.button>
            );
          })}
        </div>
      </section>

      <AnimatePresence mode="wait">
        {error && (
          <motion.div
            key="error"
            className="error-card"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
          >
            {error}
          </motion.div>
        )}

        {isLoading && (
          <motion.section
            key="loading"
            className="loading-card"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
          >
            <div className="loading-header">
              <span className="pulse-dot" />
              Building your learning pack
            </div>
            <div className="shimmer line wide" />
            <div className="shimmer line medium" />
            <div className="shimmer line full" />
            <div className="shimmer block" />
          </motion.section>
        )}

        {hasResult && result && !isLoading && (
          <motion.section
            key="result"
            className="result-card"
            initial={{ opacity: 0, y: 20, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.45, ease: "easeOut" }}
          >
            <div className="result-topline">
              <span>{selectedMode.title}</span>
              <div className="action-row">
                <button type="button" className="ghost-button" onClick={copyResult}>
                  {copied ? <Check size={17} /> : <Clipboard size={17} />}
                  {copied ? "Copied" : "Copy"}
                </button>
                <button
                  type="button"
                  className="ghost-button"
                  onClick={() => void exportPdf()}
                  disabled={isExporting}
                >
                  {isExporting ? <Loader2 className="spin" size={17} /> : <FileDown size={17} />}
                  {isExporting ? "Exporting" : "PDF"}
                </button>
              </div>
            </div>

            <h2>{result.title}</h2>
            <ResultText text={result.content} />
            {result.extra && (
              <div className="extra-block">
                <span>Extra</span>
                <ResultText text={result.extra} />
              </div>
            )}
          </motion.section>
        )}
      </AnimatePresence>

      <footer className="site-footer">&copy; {currentYear} Vidoct. All rights reserved.</footer>
    </main>
  );
}

function ResultText({ text }: { text: string }) {
  return (
    <div className="result-text">
      {text.split("\n").map((line, index) => {
        const timestamp = parseTimestampLine(line);

        if (timestamp) {
          return (
            <div className="timestamp-row" key={`${line}-${index}`}>
              <span className="timestamp-chip">{timestamp.time}</span>
              <p>{timestamp.note}</p>
            </div>
          );
        }

        return <p key={`${line}-${index}`}>{line || "\u00a0"}</p>;
      })}
    </div>
  );
}

function parseTimestampLine(line: string) {
  const match = line.match(
    /^\s*(?:(?:[-*]|\d+\.)\s*)?(?:\[((?:\d{1,2}:)?\d{1,2}:\d{2})\]|((?:\d{1,2}:)?\d{1,2}:\d{2}))(?:\s*[-:]\s*|\s+)(.+)$/,
  );

  if (!match) {
    return null;
  }

  return {
    time: match[1] || match[2],
    note: match[3].trim(),
  };
}

function formatResult(result: AnalysisResult) {
  return [result.title, result.content, result.extra].filter(Boolean).join("\n\n");
}

export default App;
