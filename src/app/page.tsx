"use client";

import { useRef, useState } from "react";

type Verdict = "Credible" | "Misleading";

type Analysis = {
  verdict: Verdict;
  confidence: number;
  text_score: number;
  image_score: number;
  consistency_score: number;
  reasons: string[];
  model?: string;
};

type Sample = {
  id: string;
  label: string;
  claim: string;
  image: string;
};

const SAMPLES: Sample[] = [
  {
    id: "flood",
    label: "Monsoon flooding",
    claim:
      "Heavy monsoon rains flooded Chennai's Velachery main road on Tuesday, stranding commuters and forcing police to close the underpass for several hours.",
    image: "/samples/monsoon-flood.jpg",
  },
  {
    id: "reactor",
    label: "“Nuclear meltdown”",
    claim:
      "BREAKING: Leaked photos confirm the reactor core at the Kalpakkam nuclear plant is melting down RIGHT NOW. Mainstream media is SILENT. Share this before it gets deleted!!",
    image: "/samples/cooling-tower.jpg",
  },
];

const STEPS = [
  {
    title: "Text encoder",
    body: "Reads the claim for sensational wording, fake urgency and unverifiable certainty.",
  },
  {
    title: "Image encoder",
    body: "Inspects the photo for edit artifacts, AI tells and generic, untraceable framing.",
  },
  {
    title: "Multimodal fusion",
    body: "Checks whether the image actually shows what the caption says happened.",
  },
  {
    title: "Verdict",
    body: "Combines the three scores into one Credible or Misleading call.",
  },
];

function tone(score: number) {
  if (score >= 70) return { text: "text-emerald-300", bar: "bg-emerald-400" };
  if (score >= 40) return { text: "text-amber-300", bar: "bg-amber-400" };
  return { text: "text-rose-300", bar: "bg-rose-400" };
}

async function toJpegDataUrl(blob: Blob): Promise<string> {
  const bitmap = await createImageBitmap(blob);
  const max = 1024;
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    throw new Error("Could not process that image in this browser.");
  }
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.85);
}

function ScoreCard({ label, score }: { label: string; score: number }) {
  const t = tone(score);
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
      <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">{label}</p>
      <p className={`mt-1 text-xl font-semibold tabular-nums ${t.text}`}>
        {score}
        <span className="text-xs font-normal text-slate-500">/100</span>
      </p>
      <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-white/10">
        <div className={`h-full rounded-full ${t.bar}`} style={{ width: `${score}%` }} />
      </div>
    </div>
  );
}

export default function Home() {
  const fileInput = useRef<HTMLInputElement>(null);
  const [claim, setClaim] = useState("");
  const [image, setImage] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [dragging, setDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Analysis | null>(null);

  async function loadImage(blob: Blob, name: string) {
    if (!blob.type.startsWith("image/")) {
      setError("That file isn't an image. Please upload a JPG, PNG or WebP.");
      return;
    }
    try {
      const dataUrl = await toJpegDataUrl(blob);
      setImage(dataUrl);
      setFileName(name);
      setError(null);
    } catch {
      setError("Couldn't read that image. Try a JPG, PNG or WebP file.");
    }
  }

  async function pickSample(sample: Sample) {
    setClaim(sample.claim);
    setResult(null);
    setError(null);
    try {
      const res = await fetch(sample.image);
      if (!res.ok) throw new Error("fetch failed");
      await loadImage(await res.blob(), sample.label);
    } catch {
      setError("Couldn't load the sample image. Please upload an image instead.");
    }
  }

  function clearImage() {
    setImage(null);
    setFileName("");
    if (fileInput.current) fileInput.current.value = "";
  }

  async function analyze() {
    if (!claim.trim()) {
      setError("Add the claim or caption you want to check.");
      return;
    }
    if (!image) {
      setError("Upload the image that was posted with the claim.");
      return;
    }

    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: claim.trim(), image }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error ?? "The analysis failed. Please try again.");
      }
      setResult(data as Analysis);
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : "Could not reach the detector. Check your connection and try again.",
      );
    } finally {
      setLoading(false);
    }
  }

  const credible = result?.verdict === "Credible";

  return (
    <div className="relative min-h-screen overflow-hidden">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[520px] bg-[radial-gradient(60%_60%_at_50%_0%,rgba(99,102,241,0.22),transparent_70%)]"
      />

      <div className="relative mx-auto max-w-5xl px-4 pb-16 pt-8 sm:px-6 sm:pt-12">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-indigo-500/15 ring-1 ring-inset ring-indigo-400/30">
              <svg viewBox="0 0 24 24" className="h-5 w-5 text-indigo-300" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 3 4.5 6.5v5c0 4.3 3.1 7.6 7.5 9.5 4.4-1.9 7.5-5.2 7.5-9.5v-5L12 3Z" />
                <path d="m9.2 12.2 2 2 3.6-4" />
              </svg>
            </div>
            <div className="leading-tight">
              <p className="text-sm font-semibold text-white">Misinformation Detector</p>
              <p className="text-[11px] text-slate-400">text + image, analysed together</p>
            </div>
          </div>
          <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[11px] font-medium text-slate-300">
            Gemini 3.8 Flash · free tier
          </span>
        </header>

        <section className="mt-10 sm:mt-14">
          <h1 className="max-w-2xl text-3xl font-semibold tracking-tight text-white sm:text-5xl">
            Is this post real, or is it{" "}
            <span className="bg-gradient-to-r from-indigo-300 via-sky-300 to-emerald-300 bg-clip-text text-transparent">
              misleading?
            </span>
          </h1>
          <p className="mt-3 max-w-xl text-sm leading-relaxed text-slate-400 sm:text-base">
            Paste the claim and the image that came with it. The model reads both, checks whether
            they actually match, and returns a verdict with the evidence it used.
          </p>
        </section>

        <div className="mt-6 flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500">Try an example:</span>
          {SAMPLES.map((sample) => (
            <button
              key={sample.id}
              type="button"
              onClick={() => pickSample(sample)}
              disabled={loading}
              className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-indigo-400/40 hover:bg-indigo-500/10 disabled:opacity-50"
            >
              {sample.label}
            </button>
          ))}
        </div>

        <div className="mt-8 grid gap-5 lg:grid-cols-5">
          {/* Input card */}
          <div className="lg:col-span-3">
            <div className="rounded-3xl border border-white/10 bg-white/[0.04] p-5 shadow-[0_20px_60px_-30px_rgba(2,6,23,0.9)] sm:p-6">
              <div className="flex items-center justify-between">
                <label htmlFor="claim" className="text-sm font-medium text-white">
                  The claim or caption
                </label>
                <span className="text-[11px] tabular-nums text-slate-500">{claim.length}/1200</span>
              </div>
              <textarea
                id="claim"
                value={claim}
                onChange={(e) => setClaim(e.target.value.slice(0, 1200))}
                rows={5}
                placeholder="e.g. BREAKING: leaked photos show the reactor melting down — share before it's deleted!"
                className="mt-2 w-full resize-y rounded-2xl border border-white/10 bg-slate-950/60 px-4 py-3 text-sm leading-relaxed text-slate-100 placeholder:text-slate-600 focus:border-indigo-400/60 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />

              <div className="mt-5 flex items-center justify-between">
                <span className="text-sm font-medium text-white">The image</span>
                <span className="text-[11px] text-slate-500">JPG, PNG or WebP · max 4 MB</span>
              </div>

              {image ? (
                <div className="mt-2 overflow-hidden rounded-2xl border border-white/10 bg-slate-950/60">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={image} alt="Uploaded image preview" className="max-h-72 w-full object-contain" />
                  <div className="flex items-center justify-between gap-3 border-t border-white/10 px-3 py-2">
                    <p className="truncate text-xs text-slate-400">{fileName || "image"}</p>
                    <button
                      type="button"
                      onClick={clearImage}
                      className="shrink-0 rounded-lg px-2 py-1 text-xs font-medium text-slate-300 transition hover:bg-white/10 hover:text-white"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInput.current?.click()}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragging(false);
                    const file = e.dataTransfer.files?.[0];
                    if (file) loadImage(file, file.name);
                  }}
                  className={`mt-2 flex w-full flex-col items-center justify-center gap-2 rounded-2xl border border-dashed px-4 py-9 text-center transition ${
                    dragging
                      ? "border-indigo-400/70 bg-indigo-500/10"
                      : "border-white/15 bg-slate-950/40 hover:border-indigo-400/40 hover:bg-white/[0.03]"
                  }`}
                >
                  <svg viewBox="0 0 24 24" className="h-6 w-6 text-slate-400" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5" />
                    <path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
                  </svg>
                  <span className="text-sm font-medium text-slate-200">Upload the post&apos;s image</span>
                  <span className="text-xs text-slate-500">Click to browse or drag a file here</span>
                </button>
              )}

              <input
                ref={fileInput}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) loadImage(file, file.name);
                }}
              />

              <button
                type="button"
                onClick={analyze}
                disabled={loading}
                className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-indigo-500 px-4 py-3 text-sm font-semibold text-white transition hover:bg-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-400/50 disabled:cursor-not-allowed disabled:bg-indigo-500/50"
              >
                {loading ? (
                  <>
                    <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
                      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
                      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
                    </svg>
                    Reading text and image…
                  </>
                ) : (
                  <>
                    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M3 12h4l2.5-7 4 14L16 12h5" />
                    </svg>
                    Analyze post
                  </>
                )}
              </button>

              <p aria-live="polite" className={error ? "mt-3 rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200" : "sr-only"}>
                {error}
              </p>
            </div>
          </div>

          {/* Result card */}
          <div className="lg:col-span-2">
            <div className="lg:sticky lg:top-6">
              {!result ? (
                <div className="flex h-full min-h-[280px] flex-col items-center justify-center gap-3 rounded-3xl border border-dashed border-white/15 bg-white/[0.02] p-6 text-center">
                  <div className="grid h-11 w-11 place-items-center rounded-full bg-white/5 ring-1 ring-inset ring-white/10">
                    <svg viewBox="0 0 24 24" className="h-5 w-5 text-slate-500" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="11" cy="11" r="7" />
                      <path d="m20 20-3.5-3.5" />
                    </svg>
                  </div>
                  <p className="text-sm font-medium text-slate-300">
                    {loading ? "Analysing the post…" : "Your verdict appears here"}
                  </p>
                  <p className="max-w-[26ch] text-xs leading-relaxed text-slate-500">
                    {loading
                      ? "The model is reading the wording, inspecting the image and comparing the two."
                      : "Add a claim and an image, then hit Analyze to see the evidence."}
                  </p>
                </div>
              ) : (
                <div className="rounded-3xl border border-white/10 bg-white/[0.04] p-5 sm:p-6">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                      Verdict
                    </span>
                    <span className="text-[11px] tabular-nums text-slate-500">
                      {result.confidence}% confidence
                    </span>
                  </div>

                  <div
                    className={`mt-3 flex items-center gap-3 rounded-2xl px-4 py-4 ring-1 ring-inset ${
                      credible
                        ? "bg-emerald-500/10 ring-emerald-400/30"
                        : "bg-rose-500/10 ring-rose-400/30"
                    }`}
                  >
                    <div
                      className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${
                        credible ? "bg-emerald-400/15 text-emerald-300" : "bg-rose-400/15 text-rose-300"
                      }`}
                    >
                      {credible ? (
                        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="m5 13 4.5 4.5L19 7" />
                        </svg>
                      ) : (
                        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M12 8v5" />
                          <path d="M12 17h.01" />
                          <path d="M10.3 3.9 2.6 17a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
                        </svg>
                      )}
                    </div>
                    <div>
                      <p className={`text-lg font-semibold ${credible ? "text-emerald-200" : "text-rose-200"}`}>
                        {result.verdict}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {credible ? "No deceptive signals found" : "Deceptive signals detected"}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className={`h-full rounded-full transition-[width] duration-700 ease-out ${
                        credible ? "bg-emerald-400" : "bg-rose-400"
                      }`}
                      style={{ width: `${result.confidence}%` }}
                    />
                  </div>

                  <div className="mt-4 grid grid-cols-3 gap-2">
                    <ScoreCard label="Text" score={result.text_score} />
                    <ScoreCard label="Image" score={result.image_score} />
                    <ScoreCard label="Match" score={result.consistency_score} />
                  </div>

                  <div className="mt-5">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                      Why
                    </p>
                    <ul className="mt-2 space-y-2">
                      {result.reasons.map((reason, i) => (
                        <li key={i} className="flex gap-2 text-xs leading-relaxed text-slate-300">
                          <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-indigo-400" />
                          <span>{reason}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {result.model ? (
                    <p className="mt-5 border-t border-white/5 pt-3 text-[10px] text-slate-600">
                      Analysed with {result.model} · probabilistic, not a fact-check
                    </p>
                  ) : null}
                </div>
              )}
            </div>
          </div>
        </div>

        <section className="mt-14">
          <h2 className="text-sm font-semibold text-white">How it works</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step, i) => (
              <div key={step.title} className="relative rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                <span className="text-[11px] font-medium tabular-nums text-indigo-300">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <p className="mt-1 text-sm font-medium text-white">{step.title}</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">{step.body}</p>
              </div>
            ))}
          </div>
        </section>

        <footer className="mt-12 flex flex-col gap-1 border-t border-white/5 pt-5 text-[11px] text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <span>Signals are heuristic model output — verify important claims with primary sources.</span>
          <span>Next.js · Gemini · Vercel</span>
        </footer>
      </div>
    </div>
  );
}
