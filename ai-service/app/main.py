"""
FindIt – optional local AI image-similarity service (PRD §6.6).

* Runs entirely on this machine. Images are sent from the FindIt backend over localhost and
  are never forwarded to any external service. Model weights are loaded from the local cache
  (FINDIT_AI_MODEL_DIR); downloading weights is an explicit, one-time setup step.
* Produces L2-normalised CLIP-compatible image embeddings. The FindIt backend compares them with
  cosine similarity as ONE ranking signal – similarity never proves ownership.
* If torch / open_clip or the weights are unavailable, the service still starts and reports
  `embeddings: false`; the backend then falls back to perceptual hashing + rule-based matching.

Run:  uvicorn app.main:app --host 127.0.0.1 --port 8001
"""
from __future__ import annotations

import base64
import binascii
import io
import logging
import os
import re
import threading
from typing import Any

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from .form_fill import COLORS, color_prompts, find_brand, item_prompts, top_label, visible_text_marks

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("findit-ai")

MODEL_NAME = os.getenv("FINDIT_AI_MODEL", "ViT-B-32")
PRETRAINED = os.getenv("FINDIT_AI_PRETRAINED", "openai")
MODEL_DIR = os.getenv("FINDIT_AI_MODEL_DIR", os.path.join(os.path.dirname(__file__), "..", "models"))
ALLOW_DOWNLOAD = os.getenv("FINDIT_AI_ALLOW_DOWNLOAD", "false").lower() == "true"
MAX_IMAGE_BYTES = int(os.getenv("FINDIT_AI_MAX_IMAGE_BYTES", str(8 * 1024 * 1024)))

if not ALLOW_DOWNLOAD:
    # No network at runtime: weights load from MODEL_DIR only. Must be set before huggingface_hub is
    # imported (by open_clip / transformers), which reads these flags once at import time.
    os.environ["HF_HUB_OFFLINE"] = "1"
    os.environ["TRANSFORMERS_OFFLINE"] = "1"
    os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"

# Optional photo-to-text model used to pre-fill the Description on the report forms (MIT licence).
CAPTION_MODEL = os.getenv("FINDIT_AI_CAPTION_MODEL", "florence-community/Florence-2-base")
CAPTION_ENABLED = os.getenv("FINDIT_AI_CAPTION_ENABLED", "true").lower() == "true"
# Read printed text (brand names, initials, serial numbers) with the same Florence-2 model. Adds ~2–4 s on CPU.
OCR_ENABLED = os.getenv("FINDIT_AI_OCR_ENABLED", "true").lower() == "true"

_state: dict[str, Any] = {"model": None, "preprocess": None, "torch": None, "error": None}
_caption: dict[str, Any] = {"model": None, "processor": None, "error": None if CAPTION_ENABLED else "disabled"}
_lock = threading.Lock()
_caption_lock = threading.Lock()


def _load_model() -> None:
    """Load the embedding model once. Failures are recorded, never raised."""
    with _lock:
        if _state["model"] is not None or _state["error"] is not None:
            return
        try:
            import open_clip  # type: ignore
            import torch  # type: ignore

            model, _, preprocess = open_clip.create_model_and_transforms(MODEL_NAME, pretrained=PRETRAINED, cache_dir=MODEL_DIR)
            model.eval()
            tokenizer = open_clip.get_tokenizer(MODEL_NAME)
            _state.update(model=model, preprocess=preprocess, torch=torch, tokenizer=tokenizer)
            log.info("Loaded embedding model %s/%s", MODEL_NAME, PRETRAINED)
        except Exception as exc:  # noqa: BLE001 – optional capability
            _state["error"] = f"{type(exc).__name__}: {exc}"
            log.warning("Embeddings unavailable (%s). Running in no-model mode.", _state["error"])


def _load_caption_model() -> None:
    """Load Florence-2 once (natively supported by transformers – no remote code). Failures are recorded, never raised."""
    if not CAPTION_ENABLED:
        return
    with _caption_lock:
        if _caption["model"] is not None or _caption["error"] is not None:
            return
        try:
            import torch  # type: ignore
            from transformers import AutoProcessor, Florence2ForConditionalGeneration  # type: ignore

            model = Florence2ForConditionalGeneration.from_pretrained(CAPTION_MODEL, cache_dir=MODEL_DIR, dtype=torch.float32).eval()
            processor = AutoProcessor.from_pretrained(CAPTION_MODEL, cache_dir=MODEL_DIR)
            _caption.update(model=model, processor=processor)
            log.info("Loaded caption model %s", CAPTION_MODEL)
        except Exception as exc:  # noqa: BLE001 – optional capability
            _caption["error"] = f"{type(exc).__name__}: {exc}"
            log.warning("Photo descriptions unavailable (%s).", _caption["error"])


def _load_all() -> None:
    _load_model()
    _load_caption_model()


app = FastAPI(title="FindIt local AI service", version="1.2.0", docs_url="/docs")


@app.on_event("startup")
def startup() -> None:
    threading.Thread(target=_load_all, daemon=True).start()


class EmbedRequest(BaseModel):
    image_base64: str = Field(..., description="Base64-encoded JPEG/PNG/WEBP image")


class EmbedTextRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=500, description="Short item description, e.g. 'a photo of a blue steel bottle'")


@app.get("/health")
def health() -> dict[str, Any]:
    ready = _state["model"] is not None
    return {
        "status": "ok", "embeddings": ready, "text": ready, "model": f"{MODEL_NAME}/{PRETRAINED}" if ready else None, "error": _state["error"],
        "caption": _caption["model"] is not None, "captionModel": CAPTION_MODEL if _caption["model"] is not None else None, "captionError": _caption["error"],
        "ocr": OCR_ENABLED and _caption["model"] is not None,
    }


@app.post("/embed-text")
def embed_text(req: EmbedTextRequest) -> dict[str, Any]:
    """CLIP text embedding in the same space as image embeddings, so a photo-less lost report
    can be compared with a found item's photo (text-to-image similarity)."""
    if _state["model"] is None:
        raise HTTPException(status_code=503, detail="Embedding model not available")
    torch = _state["torch"]
    with torch.no_grad():
        tokens = _state["tokenizer"]([req.text.strip()])
        features = _state["model"].encode_text(tokens)
        features = features / features.norm(dim=-1, keepdim=True)
    return {"model": f"{MODEL_NAME}/{PRETRAINED}", "vector": [round(float(v), 6) for v in features[0].tolist()]}


def _decode_image(image_base64: str):
    try:
        raw = base64.b64decode(image_base64, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise HTTPException(status_code=400, detail="Invalid base64 image") from exc
    if len(raw) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Image too large")

    from PIL import Image, UnidentifiedImageError

    try:
        return Image.open(io.BytesIO(raw)).convert("RGB")
    except (UnidentifiedImageError, OSError) as exc:
        raise HTTPException(status_code=400, detail="Not a valid image") from exc


def _image_features(image):
    torch = _state["torch"]
    with torch.no_grad():
        features = _state["model"].encode_image(_state["preprocess"](image).unsqueeze(0))
        return features / features.norm(dim=-1, keepdim=True)


@app.post("/embed")
def embed(req: EmbedRequest) -> dict[str, Any]:
    if _state["model"] is None:
        raise HTTPException(status_code=503, detail="Embedding model not available")
    features = _image_features(_decode_image(req.image_base64))
    return {"model": f"{MODEL_NAME}/{PRETRAINED}", "vector": [round(float(v), 6) for v in features[0].tolist()]}


# ------------------------------------------------------------------ form pre-fill

class CategoryOption(BaseModel):
    id: str = Field(..., max_length=64)
    terms: list[str] = Field(..., min_length=1, max_length=30, description="Category name plus example items, e.g. ['Electronics', 'phones', 'laptops']")


class AnalyzeRequest(BaseModel):
    image_base64: str
    categories: list[CategoryOption] = Field(default_factory=list, max_length=100)
    describe: bool = True
    # Also suggest item name, colour, brand and visible text (form auto-fill). Off by default so older backends
    # that don't use these fields don't pay for the extra model passes.
    fields: bool = False


_FILLER = re.compile(r"^(the|this) (image|picture|photo)( is a [^.]*? of| shows| features| depicts| contains)\s+", re.I)


def _tidy_caption(text: str, max_sentences: int = 2) -> str:
    """'The image shows a black laptop … . It has … . The screen …' -> 'A black laptop … . It has … .'"""
    text = _FILLER.sub("", text.strip())
    sentences = [s for s in re.split(r"(?<=[.!?])\s+", text) if s]
    out = " ".join(sentences[:max_sentences]).strip()
    if out and out[-1] not in ".!?":
        out = out.rsplit(" ", 1)[0].rstrip(",;:") + "."  # cut-off sentence
    return out[:1].upper() + out[1:]


def _zero_shot(features, prompts: list[str]) -> list[float]:
    """Softmax over CLIP text prompts for one image's features."""
    torch = _state["torch"]
    with torch.no_grad():
        text = _state["model"].encode_text(_state["tokenizer"](prompts))
        text = text / text.norm(dim=-1, keepdim=True)
        return (100.0 * features @ text.T).softmax(dim=-1)[0].tolist()


def _classify(image, categories: list[CategoryOption], features=None) -> list[dict[str, Any]]:
    """Zero-shot CLIP: probability mass per category over all of its example-item prompts."""
    torch = _state["torch"]
    prompts, owners = [], []
    for c in categories:
        for term in c.terms:
            term = term.strip().lower()[:60]
            if term:
                prompts.append(f"a photo of {term}")
                owners.append(c.id)
    if not prompts:
        return []
    probs = _zero_shot(_image_features(image) if features is None else features, prompts)
    totals: dict[str, float] = {}
    for p, owner in zip(probs, owners):
        totals[owner] = totals.get(owner, 0.0) + p
    return sorted(({"id": k, "score": round(v, 4)} for k, v in totals.items()), key=lambda x: -x["score"])


def _florence(image, task: str, max_new_tokens: int) -> str | None:
    """Run one Florence-2 task ('<DETAILED_CAPTION>', '<OCR>', …) and return the decoded text."""
    if _caption["model"] is None:
        return None
    torch = _state["torch"] or __import__("torch")
    processor, model = _caption["processor"], _caption["model"]
    inputs = processor(text=task, images=image, return_tensors="pt")
    with torch.no_grad():
        ids = model.generate(input_ids=inputs["input_ids"], pixel_values=inputs["pixel_values"], max_new_tokens=max_new_tokens, num_beams=1, do_sample=False)
    return processor.batch_decode(ids, skip_special_tokens=True)[0]


def _describe(image) -> str | None:
    raw = _florence(image, "<DETAILED_CAPTION>", 60)
    caption = _tidy_caption(raw) if raw else ""
    return caption or None


def _read_text(image) -> str | None:
    """Printed text on the item (OCR). None when disabled or unavailable."""
    if not OCR_ENABLED:
        return None
    try:
        return _florence(image, "<OCR>", 40)
    except Exception as exc:  # noqa: BLE001 – OCR is a bonus; never fail the request for it
        log.warning("OCR failed: %s", exc)
        return None


def _form_fields(image, features, caption: str | None) -> dict[str, Any]:
    """Item name + colour (CLIP zero-shot), brand + visible text (Florence-2 OCR, caption as brand fallback)."""
    prompts, owners = item_prompts()
    item = top_label(_zero_shot(features, prompts), owners)
    noun = item["label"] if item and item["score"] >= 0.4 else None  # judge the colour of *the item* when we know it
    color = top_label(_zero_shot(features, color_prompts(noun)), COLORS)
    ocr = _read_text(image)
    brand = find_brand(ocr, caption)
    return {
        "item": item,
        "color": color,
        "brand": brand,
        "visibleText": visible_text_marks(ocr, brand["name"] if brand else None),
    }


@app.post("/analyze")
def analyze(req: AnalyzeRequest) -> dict[str, Any]:
    """Suggestions for the report form: category scores (CLIP) and a short description (Florence-2); with
    `fields`, also item name + colour (CLIP), brand + visible text (Florence-2 OCR, caption as brand fallback).
    The image is processed in memory only and never stored."""
    if _state["model"] is None:
        raise HTTPException(status_code=503, detail="Embedding model not available")
    image = _decode_image(req.image_base64)
    features = _image_features(image)
    # The caption doubles as a brand hint, so compute it whenever either is wanted.
    description = _describe(image) if (req.describe or req.fields) else None
    out: dict[str, Any] = {
        "model": f"{MODEL_NAME}/{PRETRAINED}",
        "captionModel": CAPTION_MODEL if _caption["model"] is not None else None,
        "categories": _classify(image, req.categories, features),
        "description": description if req.describe else None,
    }
    if req.fields:
        out.update(_form_fields(image, features, description))
    return out
