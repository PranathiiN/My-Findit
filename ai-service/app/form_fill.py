"""
Report-form pre-fill helpers: item name and colour (CLIP zero-shot), brand and visible text (Florence-2 OCR).

Pure functions here (label tables, brand matching, text clean-up) are model-free so they can be unit tested
without weights; `main.py` wires them to the loaded models.
"""
from __future__ import annotations

import re
from typing import Any

# ------------------------------------------------------------------ item types
# Display name -> prompt variants. Probabilities of all variants are summed per item, so near-synonyms
# ("flask", "thermos") reinforce one answer instead of splitting the vote.
ITEM_TYPES: dict[str, list[str]] = {
    "Water bottle": ["water bottle", "steel bottle", "flask", "thermos", "sipper bottle"],
    "Coffee mug": ["coffee mug", "cup", "travel mug"],
    "Lunch box": ["lunch box", "tiffin box", "food container"],
    "Laptop": ["laptop", "notebook computer", "macbook"],
    "Laptop charger": ["laptop charger", "power adapter brick"],
    "Phone charger": ["phone charger", "charging cable", "usb cable"],
    "Power bank": ["power bank", "portable battery pack"],
    "Mobile phone": ["mobile phone", "smartphone", "iphone"],
    "Tablet": ["tablet", "ipad", "e-reader"],
    "Smartwatch": ["smartwatch", "fitness band"],
    "Wristwatch": ["wristwatch", "analog watch"],
    "Headphones": ["headphones", "over-ear headphones", "headset"],
    "Earbuds": ["wireless earbuds", "earbuds case", "airpods"],
    "Computer mouse": ["computer mouse", "wireless mouse"],
    "Keyboard": ["computer keyboard"],
    "USB drive": ["usb flash drive", "pen drive"],
    "Backpack": ["backpack", "rucksack"],
    "Laptop bag": ["laptop bag", "messenger bag", "briefcase"],
    "Handbag": ["handbag", "purse bag", "sling bag"],
    "Tote bag": ["tote bag", "cloth shopping bag"],
    "Wallet": ["wallet", "leather wallet", "card holder"],
    "ID card": ["id card", "access card", "employee badge", "id card on a lanyard"],
    "Keys": ["keys", "bunch of keys", "keychain"],
    "Car key": ["car key", "car key fob", "remote key"],
    "Umbrella": ["umbrella", "folded umbrella"],
    "Jacket": ["jacket", "coat", "blazer"],
    "Hoodie": ["hoodie", "sweatshirt", "sweater"],
    "Scarf": ["scarf", "stole", "shawl"],
    "Cap": ["cap", "baseball cap", "hat"],
    "Glasses": ["eyeglasses", "spectacles"],
    "Sunglasses": ["sunglasses"],
    "Glasses case": ["glasses case", "spectacle case"],
    "Notebook": ["notebook", "diary", "planner"],
    "Book": ["book", "paperback book"],
    "Pen": ["pen", "fountain pen"],
    "Pencil case": ["pencil case", "pouch"],
    "File folder": ["file folder", "document folder", "papers"],
    "Ring": ["ring", "finger ring"],
    "Bracelet": ["bracelet", "bangle"],
    "Necklace": ["necklace", "chain pendant"],
    "Earrings": ["earrings"],
    "Shoes": ["shoes", "sneakers", "formal shoes"],
    "Sandals": ["sandals", "slippers", "flip flops"],
    "Gloves": ["gloves"],
    "Calculator": ["calculator"],
    "Camera": ["camera", "digital camera"],
    "Remote control": ["remote control"],
    "Toy": ["toy", "soft toy"],
    "Medicine": ["medicine strip", "pill bottle"],
    "Cosmetics pouch": ["makeup pouch", "cosmetics bag"],
}

# ------------------------------------------------------------------ colours
COLORS: list[str] = [
    "Black", "White", "Grey", "Silver", "Blue", "Navy blue", "Red", "Maroon",
    "Green", "Yellow", "Orange", "Pink", "Purple", "Brown", "Beige", "Gold",
]


def color_prompts(item: str | None) -> list[str]:
    """'a photo of a navy blue water bottle' – naming the object keeps CLIP on the item, not the background."""
    noun = (item or "object").lower()
    return [f"a photo of a {c.lower()} {noun}" for c in COLORS]


def item_prompts() -> tuple[list[str], list[str]]:
    prompts, owners = [], []
    for name, variants in ITEM_TYPES.items():
        for v in variants:
            prompts.append(f"a photo of a {v}")
            owners.append(name)
    return prompts, owners


def top_label(probs: list[float], owners: list[str]) -> dict[str, Any] | None:
    """Sum probabilities per owner label and return the best one: {'label', 'score', 'runnerUp'}."""
    if not probs or len(probs) != len(owners):
        return None
    totals: dict[str, float] = {}
    for p, owner in zip(probs, owners):
        totals[owner] = totals.get(owner, 0.0) + float(p)
    ranked = sorted(totals.items(), key=lambda kv: -kv[1])
    best = ranked[0]
    return {"label": best[0], "score": round(best[1], 4), "runnerUp": round(ranked[1][1], 4) if len(ranked) > 1 else 0.0}


# ------------------------------------------------------------------ brands
# Canonical brand -> extra spellings / product names that imply it. Weighted towards items common in
# Indian offices. Edit freely: matching is word-boundary based, so add the exact printed form.
BRANDS: dict[str, list[str]] = {
    "Apple": ["iphone", "ipad", "macbook", "airpods", "apple watch"], "Samsung": ["galaxy"], "OnePlus": ["one plus"],
    "Xiaomi": ["redmi", "poco"], "Realme": [], "Oppo": [], "Vivo": [], "Motorola": ["moto"], "Nokia": [], "Google": ["pixel"],
    "Dell": ["latitude", "inspiron", "xps"], "HP": ["hewlett packard", "elitebook", "pavilion"], "Lenovo": ["thinkpad", "ideapad"],
    "Asus": ["zenbook", "vivobook"], "Acer": [], "Microsoft": ["surface"], "Logitech": [], "Razer": [], "Anker": [],
    "Sony": [], "Bose": [], "JBL": [], "Sennheiser": [], "boAt": ["boat"], "Skullcandy": [], "Beats": [], "Jabra": [], "Noise": [],
    "Amazon": ["kindle", "echo"], "Fitbit": [], "Garmin": [], "Amazfit": [], "Titan": [], "Fastrack": [], "Casio": [], "Fossil": [],
    "Timex": [], "Ray-Ban": ["rayban", "ray ban"], "Lenskart": [], "Vincent Chase": [],
    "Milton": [], "Cello": [], "Borosil": [], "Tupperware": [], "Hydro Flask": ["hydroflask"], "Stanley": [], "Nalgene": [],
    "Contigo": [], "Thermos": [], "Signoraware": [], "Decathlon": ["quechua", "kipsta"],
    "Wildcraft": [], "American Tourister": [], "Skybags": [], "Samsonite": [], "VIP": [], "Safari": [], "Mokobara": [],
    "Nike": [], "Adidas": [], "Puma": [], "Reebok": [], "Asics": [], "Skechers": [], "New Balance": [], "Crocs": [], "Bata": [],
    "Woodland": [], "Red Tape": [], "Levi's": ["levis"], "Tommy Hilfiger": [], "Allen Solly": [], "Peter England": [], "Zara": [],
    "H&M": [], "Uniqlo": [], "Parker": [], "Reynolds": [], "Classmate": [], "Moleskine": [], "Pilot": [], "Faber-Castell": ["faber castell"],
}
# Brands that are also ordinary English words: only accepted when printed text (OCR) shows them, and with
# a capital letter, never from a caption ("a noise-cancelling…", "safari hat").
_COMMON_WORDS = {"Noise", "Safari", "Titan", "Stanley", "Echo", "Surface", "Beats", "Pilot", "Thermos", "Classmate", "Moto", "Pixel", "Galaxy"}


def _spellings() -> list[tuple[str, str]]:
    out = []
    for brand, extra in BRANDS.items():
        for s in [brand, *extra]:
            out.append((s, brand))
    return sorted(out, key=lambda x: -len(x[0]))  # longest first: "American Tourister" before "American"


def find_brand(ocr_text: str | None, caption: str | None) -> dict[str, str] | None:
    """Brand printed on the item (OCR) wins; otherwise one named in the caption. None if nothing reliable.

    Short names (HP, JBL, VIP) and brands that are ordinary words (Noise, Safari) must match exactly as printed
    or in capitals, and ordinary-word brands are never taken from a caption, to avoid false positives.
    """
    for source, text in (("text", ocr_text), ("caption", caption)):
        if not text:
            continue
        for spelling, brand in _spellings():
            strict = brand in _COMMON_WORDS or spelling.title() in _COMMON_WORDS or len(spelling) <= 3
            if strict and (brand in _COMMON_WORDS or spelling.title() in _COMMON_WORDS) and source == "caption":
                continue
            forms = {spelling, spelling.upper()} if strict else {spelling}
            flags = 0 if strict else re.I
            if any(re.search(rf"(?<![\w]){re.escape(f)}(?![\w])", text, flags) for f in forms):
                return {"name": brand, "source": source}
    return None


# ------------------------------------------------------------------ visible text
_WS = re.compile(r"\s+")


def clean_ocr(text: str | None, max_len: int = 160) -> str | None:
    """Collapse whitespace and drop OCR noise. Returns None unless at least 3 letters/digits remain."""
    if not text:
        return None
    t = _WS.sub(" ", text.replace("</s>", " ").replace("<s>", " ")).strip(" .,-_|")
    if len(re.findall(r"[A-Za-z0-9]", t)) < 3:
        return None
    return t[:max_len].strip()


def visible_text_marks(ocr_text: str | None, brand: str | None) -> str | None:
    """Printed text other than the brand (names, initials, serial numbers) -> an identifying-marks suggestion."""
    t = clean_ocr(ocr_text)
    if not t:
        return None
    if brand:
        for spelling, b in _spellings():
            if b == brand:
                t = re.sub(rf"(?<![\w]){re.escape(spelling)}(?![\w])", " ", t, flags=re.I)
        t = clean_ocr(t)
    if not t:
        return None
    return f'Visible text: "{t}"'
