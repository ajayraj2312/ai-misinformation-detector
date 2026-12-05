# AI Misinformation Detector (Multimodal)

**Live demo:** https://ai-misinformation-detector-nine.vercel.app

A small demo that reads a social media claim **and** its image together, then says whether the
post looks **Credible** or **Misleading** — with per-axis scores and the evidence it used.

## How it works

1. **Text encoder** — flags sensational wording, manufactured urgency and unverifiable claims.
2. **Image encoder** — looks for manipulation artifacts, AI-generation tells and generic,
   out-of-context framing.
3. **Multimodal fusion** — checks whether the image actually shows what the caption describes.
4. **Verdict** — one Gemini Flash call returns strict JSON:

```json
{
  "verdict": "Credible | Misleading",
  "confidence": 0,
  "text_score": 0,
  "image_score": 0,
  "consistency_score": 0,
  "reasons": ["..."]
}
```

Scores are 0–100 on one scale: higher means more credible / more supporting.

## Stack

- Next.js 16 (App Router) + TypeScript
- Tailwind CSS v4
- Gemini Flash vision model via `POST /api/analyze` (server-side only, key never reaches the browser)
- Deployed on Vercel

## Run locally

```bash
npm install
cp .env.example .env.local     # then paste your key
npm run dev                    # http://localhost:3000
```

Get a free key at [aistudio.google.com/apikey](https://aistudio.google.com/apikey) and set:

```bash
GEMINI_API_KEY=your_key_here
# optional
GEMINI_MODEL=gemini-3.8-flash
```

## API

`POST /api/analyze`

```json
{ "text": "claim text", "image": "data:image/jpeg;base64,..." }
```

Errors come back as `{ "error": "friendly message" }` with a 4xx/5xx status. Images are resized
in the browser to 1024px JPEG before upload, and the route rejects anything over 4 MB.

## Deployment

Deployed on Vercel as project `ai-misinformation-detector`. To finish configuring it:

1. Open **Project → Settings → Environment Variables** and add `GEMINI_API_KEY`
   (Production + Preview).
2. Redeploy so the new variable is picked up.
3. Optional: connect the GitHub repo in **Settings → Git** for auto-deploys on push
   (needs a GitHub login connection on the Vercel account first).

From the CLI, with the project linked:

```bash
printf 'YOUR_KEY' | npx vercel env add GEMINI_API_KEY production
npx vercel deploy --prod
```

## Notes

The output is probabilistic model judgement, not fact-checking. Always verify important claims
against primary sources.
