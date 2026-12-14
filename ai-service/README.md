# FindIt – optional local AI image-similarity service

This service is **optional**. FindIt works fully without it (rule-based matching + built-in
perceptual hashing). Enable it only after the hardware and licence checks below.

## What it does
- `GET /health` → `{ status, embeddings: bool, text: bool, model, error }`
- `POST /embed` `{ image_base64 }` → `{ model, vector: number[] }` (L2-normalised CLIP image embedding)
- `POST /embed-text` `{ text }` → `{ model, vector: number[] }` (CLIP text embedding, same vector space)
- `POST /analyze` `{ image_base64, categories: [{ id, terms[] }], describe }` → `{ categories: [{ id, score }], description }`

The FindIt backend calls it over `localhost` when `AI_ENABLED=true` and fills the **Image similarity**
signal (weight 15) in one of two ways:

| Situation | Method | Scoring (calibrated on real photos, ViT-B-32/openai) |
|---|---|---|
| Both reports have photos | photo ↔ photo cosine | ≤ 0.72 → 0, ≥ 0.90 → full. Different objects of the same *type* scored 0.40–0.76, so only near-identical objects earn credit. |
| Only one report has a photo | description ↔ photo (e.g. "a photo of a Navy blue Milton Blue Water Bottle") | Margin of the description's similarity over the best of ~20 generic "other item" prompts: ≤ −0.01 → 0, ≥ +0.04 → full. |
| Neither has a photo | – | signal omitted (rules only) |

### Report-form pre-fill (`POST /analyze`)
When a user adds a photo on **Report Lost / Report Found**, the backend (`POST /api/ai/photo-suggestions`) sends a
downscaled copy here (in memory only – never stored) and gets back:
- **Category** – CLIP scores the photo against each category's name *and the example items in its description*
  ("Electronics: Phones, laptops, headphones…"). Pre-selected only at ≥ 50% confidence; "Other" is never suggested.
  Calibration: 11/14 correct on sample photos, 1 left empty, 2 wrong (e.g. a car key fob → Electronics).
  **Tip:** listing typical items in each category's description makes suggestions better.
- **Description** – Microsoft **Florence-2-base** (MIT, ~0.5 GB, 231 M params) writes a detailed caption, trimmed to
  two sentences. ~4.5–5 s per photo on a laptop CPU. It can mention brands it recognises (e.g. "Bose", "BMW") and
  sometimes describes the background, so users are asked to check it.

- **Item name / Color** (`fields: true`) – CLIP zero-shot over ~50 office item types and 16 colours
  (`app/form_fill.py`); suggested only when the top answer is ≥ 40% / 35% likely *and* 10 points ahead of the runner-up.
- **Brand / visible text** (`fields: true`) – Florence-2 `<OCR>` reads printed text; known brands are matched from it
  (or, failing that, from the description), and any other text becomes an Identifying-marks suggestion.
  Set `FINDIT_AI_OCR_ENABLED=false` to skip OCR (saves ~2–4 s).
- Tests: `python -m unittest discover -s tests` (model-free; the `/analyze` wiring test runs when FastAPI is installed).

Suggestions only fill **empty** fields, are tagged "AI suggested", and can be undone or edited. If the photo is removed
or replaced, suggestions the user has not changed are withdrawn (a replacement photo is analysed afresh).
Set `FINDIT_AI_CAPTION_ENABLED=false` to turn the description model off (category suggestions keep working).

Image vectors are stored per image (`ImageEmbedding`, keyed by SHA-256 – unchanged images are never re-embedded);
text vectors are cached in memory. **Similarity never proves ownership and never approves a claim.**

## Privacy & licensing (PRD FR-AI-02, FR-AI-05)
- No paid APIs; no external calls at runtime. Weights load from `models/` (local cache).
  Set `FINDIT_AI_ALLOW_DOWNLOAD=true` **once** to download weights, then set it back to `false`.
- Libraries: FastAPI (MIT), Pillow (MIT-CMU), NumPy (BSD), PyTorch (BSD-3), open_clip (MIT), transformers (Apache-2.0).
- Default weights `ViT-B-32/openai` and `florence-community/Florence-2-base` (Microsoft Florence-2) are released under MIT. Florence-2 runs through transformers' built-in support – no downloaded model code is executed. With downloads off, the service sets `HF_HUB_OFFLINE` so it makes no network calls at all. If you choose LAION or other weights,
  verify their licence for organisational use before enabling.

## Setup
```bash
cd ai-service
python -m venv .venv
.venv\Scripts\activate          # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt                    # service only (no-model mode)
pip install --index-url https://download.pytorch.org/whl/cpu torch   # CPU-only build (much smaller)
pip install -r requirements-embeddings.txt         # + open_clip
set FINDIT_AI_ALLOW_DOWNLOAD=true                  # first run only, to fetch weights (CLIP ~580 MB + Florence-2 ~0.5 GB) into ./models
uvicorn app.main:app --host 127.0.0.1 --port 8001
```
Afterwards, from the repo root: **`npm run ai`** starts the service (weights load in ~10–40 s; `/health`
reports `embeddings: true` when ready). Verified on Python 3.14 with torch 2.15 (CPU) and open_clip 4.2.
Then in `backend/.env`: `AI_ENABLED=true` and `AI_SERVICE_URL=http://127.0.0.1:8001`, restart the API,
and use **Admin → Matches → Re-run all matching** to embed existing images.

## Hardware
ViT-B-32 runs on CPU (~150–400 ms per image on a modern laptop, ~1 GB RAM). Benchmark on the
target machine before enabling (PRD §6.6). If embedding is slow or fails, FindIt logs the failure and
continues with perceptual hashing + rules (FR-AI-04).
