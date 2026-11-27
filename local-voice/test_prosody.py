import unittest

import numpy as np

import prosody
from prosody import Planner


def plan(*texts):
    planner = Planner()
    return [s for t in texts for s in planner.plan(t)]


class PlannerTest(unittest.TestCase):
    def test_script_runs_split_english_words_from_telugu(self):
        self.assertEqual(prosody.script_runs("chlorophyll అంటే ఆకులో ఉండే green pigment."),
                         ["chlorophyll", "అంటే ఆకులో ఉండే", "green pigment."])
        self.assertEqual(prosody.script_runs("అంతా తెలుగే."), ["అంతా తెలుగే."])

    def test_punctuation_sets_pauses(self):
        segs = plan("She paused, then spoke; it ended.")
        self.assertEqual([s.delivery.pause_ms for s in segs], [160, 260, 420])

    def test_yes_no_question_rises_more_than_wh_question(self):
        yes_no, wh = plan("Is it raining?", "Who are you?")
        self.assertEqual(yes_no.delivery.ending, "rise")
        self.assertGreater(yes_no.delivery.lift, wh.delivery.lift)

    def test_indic_question_word_mid_sentence(self):
        (seg,) = plan("అది ఎక్కడికి వెళ్తోంది?")
        (yes_no,) = plan("Is it raining?")
        self.assertEqual(seg.delivery.ending, "rise")
        self.assertLess(seg.delivery.lift, yes_no.delivery.lift)

    def test_speech_tag_shapes_dialogue_not_narration(self):
        quote, tag = plan("“Off with her head!” the Queen shouted at the top of her voice.")
        self.assertGreater(quote.delivery.energy, tag.delivery.energy)
        self.assertEqual(tag.delivery.pitch, prosody.NARRATOR.pitch)

    def test_speaker_voice_carries_through_the_quote(self):
        segs = plan("She heard the Rabbit say to itself, “Oh dear! Oh dear! I shall be late!”", "Then she ran.")
        rabbit = [s.delivery.pitch for s in segs if s.text in ("Oh dear!", "I shall be late!")]
        self.assertEqual(len(set(rabbit)), 1)
        self.assertEqual(segs[-1].delivery.pitch, prosody.NARRATOR.pitch)

    def test_sad_text_is_slower_and_lower(self):
        (seg,) = plan("Alice began to cry and wept alone.")
        self.assertLess(seg.delivery.rate, prosody.NARRATOR.rate)
        self.assertLess(seg.delivery.pitch, prosody.NARRATOR.pitch)

    def test_quote_marks_are_not_spoken(self):
        self.assertTrue(all("“" not in s.text and "”" not in s.text for s in plan("“Who are you?” said the Caterpillar.")))

    def test_plain_narration_is_not_pitch_processed(self):
        (seg,) = plan("Alice sat by her sister on the bank.")
        self.assertEqual((seg.delivery.pitch, seg.delivery.range), (0.0, 1.0))
        self.assertNotEqual(seg.delivery.ending, "rise")


class ShapeTest(unittest.TestCase):
    def test_appends_pause_and_keeps_level_safe(self):
        rate = 16000
        tone = 0.5 * np.sin(2 * np.pi * 180 * np.arange(rate) / rate)
        out = prosody.shape(tone, rate, prosody.Delivery(pause_ms=400, ending="none", pitch=0, range=1))
        self.assertEqual(len(out), rate + int(rate * 0.4))
        self.assertLessEqual(float(np.max(np.abs(out))), 0.95)


if __name__ == "__main__":
    unittest.main()
