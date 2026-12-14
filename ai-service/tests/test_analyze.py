"""
/analyze wiring with the models replaced by fakes (no weights needed). Skipped when FastAPI isn't installed.
Run:  python -m unittest discover -s tests
"""
import base64
import io
import unittest

try:
    from fastapi.testclient import TestClient
    from PIL import Image

    from app import main
except ImportError:  # pragma: no cover – the service's own dependencies aren't installed
    main = None


def png() -> str:
    buf = io.BytesIO()
    Image.new("RGB", (32, 32), (20, 60, 200)).save(buf, format="PNG")
    return base64.b64encode(buf.getvalue()).decode()


@unittest.skipIf(main is None, "fastapi/pillow not installed")
class Analyze(unittest.TestCase):
    def setUp(self):
        self.saved = (main._state.copy(), main._caption.copy(), main._zero_shot, main._image_features, main._florence, main.OCR_ENABLED)
        main._state.update(model=object(), error=None)  # "model loaded"
        main._caption.update(model=object(), processor=object(), error=None)
        main._image_features = lambda image: "features"
        self.ocr_text = "MILTON  AK-2024"

        def zero_shot(features, prompts):
            # Colour prompts first ("a photo of a black water bottle", …): favour plain blue.
            if prompts and prompts[0].startswith("a photo of a black "):
                return [1.0 if p.startswith("a photo of a blue ") else 0.0 for p in prompts]
            # Item prompts: favour "water bottle". Anything else (categories): uniform.
            if any("water bottle" in p for p in prompts):
                return [1.0 if p == "a photo of a water bottle" else 0.0 for p in prompts]
            return [1.0 / len(prompts)] * len(prompts)

        def florence(image, task, max_new_tokens):
            if task == "<OCR>":
                if self.ocr_text is None:
                    raise RuntimeError("ocr broke")
                return self.ocr_text
            return "The image shows a blue Cello bottle with a bamboo lid. It is on a desk."

        main._zero_shot = zero_shot
        main._florence = florence
        main.OCR_ENABLED = True
        self.client = TestClient(main.app)

    def tearDown(self):
        state, caption, main._zero_shot, main._image_features, main._florence, main.OCR_ENABLED = self.saved
        main._state.clear(); main._state.update(state)
        main._caption.clear(); main._caption.update(caption)

    def post(self, **extra):
        body = {"image_base64": png(), "categories": [{"id": "c1", "terms": ["Bottles", "flask"]}], **extra}
        r = self.client.post("/analyze", json=body)
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()

    def test_without_fields_the_response_is_unchanged(self):
        out = self.post()
        self.assertEqual(set(out), {"model", "captionModel", "categories", "description"})
        self.assertEqual(out["description"], "A blue Cello bottle with a bamboo lid. It is on a desk.")

    def test_fields_add_item_colour_brand_and_visible_text(self):
        out = self.post(fields=True)
        self.assertEqual(out["item"]["label"], "Water bottle")
        self.assertEqual(out["color"]["label"], "Blue")
        self.assertEqual(out["brand"], {"name": "Milton", "source": "text"})  # printed text beats the caption's "Cello"
        self.assertEqual(out["visibleText"], 'Visible text: "AK-2024"')

    def test_brand_falls_back_to_the_caption_when_ocr_fails(self):
        self.ocr_text = None
        out = self.post(fields=True)
        self.assertEqual(out["brand"], {"name": "Cello", "source": "caption"})
        self.assertIsNone(out["visibleText"])

    def test_caption_is_used_for_the_brand_even_when_no_description_is_wanted(self):
        self.ocr_text = ""
        out = self.post(fields=True, describe=False)
        self.assertIsNone(out["description"])
        self.assertEqual(out["brand"], {"name": "Cello", "source": "caption"})

    def test_ocr_can_be_switched_off(self):
        main.OCR_ENABLED = False
        out = self.post(fields=True)
        self.assertEqual(out["brand"]["source"], "caption")
        self.assertIsNone(out["visibleText"])


if __name__ == "__main__":
    unittest.main()
