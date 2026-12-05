import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 60;

const DEFAULT_MODEL = process.env.GEMINI_MODEL?.trim() || "gemini-3.8-flash";
const FALLBACK_MODELS = ["gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-2.5-flash"];
const MODELS = Array.from(new Set([DEFAULT_MODEL, ...FALLBACK_MODELS]));

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const MAX_TEXT_CHARS = 2000;

const PROMPT = `You are a careful multimodal misinformation analyst. You receive one social media claim/caption and the image that was posted with it. Judge only what is visible in the text and the image; do not rely on outside fact-checks.

Analyse three things:

1) TEXT — look for sensational or all-caps wording, emotional manipulation, manufactured urgency ("share before it is deleted"), absolute or unverifiable claims, missing sources, conspiracy framing, and vague unattributed attribution ("sources say").

2) IMAGE — look for manipulation and out-of-context signs: warped or cloned regions, inconsistent lighting/shadow/perspective, floating or cut-out edges, unnatural blur, AI-generation artefacts, watermarks or crop marks from stock/agency images, and text overlays that carry the claim. Also judge whether the photo is specific and checkable or a generic scene that could be from anywhere.

3) CROSS-MODAL CONSISTENCY — does the image actually show the specific event, place, object or scale the text describes? A dramatic but generic or unrelated photo is strong evidence of misleading framing.

Score each axis from 0-100 where HIGHER means MORE CREDIBLE / MORE SUPPORTING:
- text_score: how trustworthy and verifiable the language is (0 = pure sensationalism, 100 = measured and checkable).
- image_score: how authentic and specific the image appears (0 = clear manipulation or generic filler, 100 = consistent, detailed, unmanipulated).
- consistency_score: how well the image supports the claim (0 = contradicts or is unrelated, 100 = clearly shows what is described).

verdict: "Misleading" if the language or the image-text pairing contains clear misleading signals; otherwise "Credible". If evidence is thin, prefer "Credible" only when nothing is deceptive, and keep confidence modest.
confidence: 0-100, your certainty in the verdict.

reasons: 3-5 short, specific bullets, each under 120 characters, citing concrete evidence from the text or the image (quote wording, name the visual mismatch). No generic advice.

Return ONLY a JSON object with exactly these keys:
{"verdict":"Credible"|"Misleading","confidence":number,"text_score":number,"image_score":number,"consistency_score":number,"reasons":["...","..."]}`;

type ParsedImage = { mimeType: string; base64: string };

function parseDataUrl(image: unknown): ParsedImage | null {
  if (typeof image !== "string") return null;
  const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/.exec(image);
  if (!match) return null;
  const mimeType = match[1] === "image/jpg" ? "image/jpeg" : match[1];
  return { mimeType, base64: match[2].replace(/\s/g, "") };
}

function clampScore(value: unknown, fallback = 0): number {
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.min(100, Math.round(num)));
}

function extractJson(raw: string): unknown {
  const cleaned = raw.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start === -1 || end <= start) return null;
    try {
      return JSON.parse(cleaned.slice(start, end + 1));
    } catch {
      return null;
    }
  }
}

function normalize(payload: unknown) {
  if (!payload || typeof payload !== "object") return null;
  const data = payload as Record<string, unknown>;
  const verdictRaw = String(data.verdict ?? "").toLowerCase();
  const reasons = Array.isArray(data.reasons)
    ? data.reasons
        .filter((r): r is string => typeof r === "string" && r.trim().length > 0)
        .map((r) => r.trim())
        .slice(0, 5)
    : [];
  if (!verdictRaw || reasons.length === 0) return null;

  return {
    verdict: verdictRaw.includes("mislead") ? "Misleading" : "Credible",
    confidence: clampScore(data.confidence, 60),
    text_score: clampScore(data.text_score, 50),
    image_score: clampScore(data.image_score, 50),
    consistency_score: clampScore(data.consistency_score, 50),
    reasons,
  };
}

type ModelReply =
  | { ok: true; body: unknown }
  | { ok: false; status: number; message: string; retryable: boolean };

async function askModel(
  model: string,
  apiKey: string,
  text: string,
  image: ParsedImage,
): Promise<ModelReply> {
  const generationConfig: Record<string, unknown> = {
    temperature: 0.2,
    maxOutputTokens: 2048,
    responseMimeType: "application/json",
  };
  // Gemini 3 Flash models reason by default; "low" keeps the demo fast.
  if (model.startsWith("gemini-3")) {
    generationConfig.thinkingConfig = { thinkingLevel: "low" };
  }

  let res: Response;
  try {
    res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                { text: PROMPT },
                { text: `CLAIM / CAPTION:\n"""\n${text}\n"""` },
                { inline_data: { mime_type: image.mimeType, data: image.base64 } },
              ],
            },
          ],
          generationConfig,
        }),
        signal: AbortSignal.timeout(45_000),
      },
    );
  } catch {
    return {
      ok: false,
      status: 504,
      message: "The AI service did not respond in time. Please try again.",
      retryable: false,
    };
  }

  if (!res.ok) {
    let detail = "";
    try {
      const err = (await res.json()) as { error?: { message?: string } };
      detail = err?.error?.message ?? "";
    } catch {
      /* ignore body parse failures */
    }

    if (res.status === 404 || /not found|not supported/i.test(detail)) {
      return { ok: false, status: 404, message: detail, retryable: true };
    }
    if (res.status === 429) {
      return {
        ok: false,
        status: 429,
        message: "The free-tier limit for this API key was reached. Wait a minute and try again.",
        retryable: true,
      };
    }
    if (res.status === 400 && /api key/i.test(detail)) {
      return {
        ok: false,
        status: 401,
        message: "The Gemini API key was rejected. Check GEMINI_API_KEY and try again.",
        retryable: false,
      };
    }
    if (res.status === 403) {
      return {
        ok: false,
        status: 403,
        message: "This API key is not allowed to use the model. Check the key's project in AI Studio.",
        retryable: false,
      };
    }
    return {
      ok: false,
      status: 502,
      message: "The AI service returned an error. Please try again in a moment.",
      retryable: res.status >= 500,
    };
  }

  return { ok: true, body: await res.json() };
}

export async function POST(request: Request) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      { error: "The detector is not configured: GEMINI_API_KEY is missing on the server." },
      { status: 500 },
    );
  }

  let body: { text?: unknown; image?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Could not read the request. Please try again." }, { status: 400 });
  }

  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (!text) {
    return NextResponse.json({ error: "Add the claim or caption you want to check." }, { status: 400 });
  }
  if (text.length > MAX_TEXT_CHARS) {
    return NextResponse.json(
      { error: `That claim is too long. Keep it under ${MAX_TEXT_CHARS} characters.` },
      { status: 400 },
    );
  }

  const image = parseDataUrl(body.image);
  if (!image) {
    return NextResponse.json(
      { error: "Upload the image that was posted with the claim (JPG, PNG or WebP)." },
      { status: 400 },
    );
  }
  if (Buffer.from(image.base64, "base64").length > MAX_IMAGE_BYTES) {
    return NextResponse.json({ error: "That image is too large. Please use one under 4 MB." }, { status: 413 });
  }

  let lastError = { status: 502, message: "The analysis failed. Please try again." };

  for (const model of MODELS) {
    const reply = await askModel(model, apiKey, text, image);

    if (!reply.ok) {
      lastError = { status: reply.status, message: reply.message };
      if (reply.retryable) continue;
      return NextResponse.json({ error: reply.message }, { status: reply.status });
    }

    const json = reply.body as {
      candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
      promptFeedback?: { blockReason?: string };
    };

    if (json?.promptFeedback?.blockReason) {
      return NextResponse.json(
        { error: "That content was blocked by the safety filter. Try a different claim or image." },
        { status: 422 },
      );
    }

    const candidate = json?.candidates?.[0];
    const raw = (candidate?.content?.parts ?? [])
      .map((part) => part?.text ?? "")
      .join("")
      .trim();

    const normalized = normalize(extractJson(raw));
    if (normalized) {
      return NextResponse.json({ ...normalized, model });
    }

    if (candidate?.finishReason === "MAX_TOKENS") {
      lastError = { status: 502, message: "The analysis was cut off. Try a shorter claim." };
      continue;
    }

    lastError = { status: 502, message: "The AI returned an unexpected result. Please try again." };
  }

  return NextResponse.json({ error: lastError.message }, { status: lastError.status });
}
