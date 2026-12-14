"""Unit tests for the model-free parts of form auto-fill.  Run:  python -m unittest discover -s tests"""
import unittest

from app.form_fill import COLORS, ITEM_TYPES, clean_ocr, color_prompts, find_brand, item_prompts, top_label, visible_text_marks


class TopLabel(unittest.TestCase):
    def test_sums_prompt_variants_per_label(self):
        self.assertEqual(top_label([0.3, 0.2, 0.5], ["Flask", "Bag", "Flask"]), {"label": "Flask", "score": 0.8, "runnerUp": 0.2})

    def test_handles_empty_or_mismatched_input(self):
        self.assertIsNone(top_label([], []))
        self.assertIsNone(top_label([0.5], ["a", "b"]))


class Prompts(unittest.TestCase):
    def test_every_item_variant_becomes_a_prompt(self):
        prompts, owners = item_prompts()
        self.assertEqual(len(prompts), sum(len(v) for v in ITEM_TYPES.values()))
        self.assertEqual(set(owners), set(ITEM_TYPES))
        self.assertTrue(all(p.startswith("a photo of a ") for p in prompts))

    def test_colour_prompts_name_the_item(self):
        self.assertEqual(color_prompts("Water bottle")[0], "a photo of a black water bottle")
        self.assertEqual(color_prompts(None)[0], "a photo of a black object")
        self.assertEqual(len(color_prompts("Bag")), len(COLORS))


class Brands(unittest.TestCase):
    def test_printed_brand_wins_and_is_case_insensitive_for_long_names(self):
        self.assertEqual(find_brand("MILTON thermosteel", "A blue Cello bottle"), {"name": "Milton", "source": "text"})

    def test_product_names_imply_the_brand(self):
        self.assertEqual(find_brand(None, "A black iPhone with a cracked screen."), {"name": "Apple", "source": "caption"})
        self.assertEqual(find_brand("ThinkPad", None), {"name": "Lenovo", "source": "text"})

    def test_short_brands_must_match_as_printed(self):
        self.assertEqual(find_brand("HP 15s", None), {"name": "HP", "source": "text"})
        self.assertIsNone(find_brand("hp", None))

    def test_ordinary_words_are_not_brands_in_captions(self):
        self.assertIsNone(find_brand(None, "A pair of noise-cancelling headphones."))
        self.assertIsNone(find_brand(None, "A khaki safari hat."))
        self.assertEqual(find_brand("NOISE", None), {"name": "Noise", "source": "text"})

    def test_multi_word_brands(self):
        self.assertEqual(find_brand(None, "A blue backpack from American Tourister."), {"name": "American Tourister", "source": "caption"})

    def test_nothing_recognisable(self):
        self.assertIsNone(find_brand("x7 ab", "A plain grey mug."))


class VisibleText(unittest.TestCase):
    def test_brand_is_removed_from_visible_text(self):
        self.assertEqual(visible_text_marks("MILTON  AK-2024", "Milton"), 'Visible text: "AK-2024"')

    def test_noise_and_brand_only_text_give_nothing(self):
        self.assertIsNone(visible_text_marks("MILTON", "Milton"))
        self.assertIsNone(visible_text_marks("..|", None))
        self.assertIsNone(visible_text_marks(None, None))

    def test_clean_ocr_collapses_whitespace_and_caps_length(self):
        self.assertEqual(clean_ocr("  R.K.\n\n 2024  "), "R.K. 2024")
        self.assertEqual(len(clean_ocr("A" * 500)), 160)


if __name__ == "__main__":
    unittest.main()
