import unittest
import routing

from routing import ToolTextFilter, armed_note, as_text_turns, clean_options, retell_note, route, scrub, tapped_passage_note, tapped_passage_number, redirect_to_tapped, valid_calls, drop_read_after_question, language_hint, listener_language, one_call_per_tool, is_question, forced_search, limit_searches, forced_read

TOOLS = ["search_book", "read_passage", "offer_choices", "set_reading_position"]


def run(chunks):
    f = ToolTextFilter(TOOLS)
    speech = "".join(f.feed(c) for c in chunks)
    tail, calls = f.finish()
    return scrub(speech + tail, False), [(c["function"]["name"], c["function"]["arguments"]) for c in calls]


class LoopGuardTest(unittest.TestCase):
    def test_repeated_sentences_are_skipped_then_stopped(self):
        g = routing.LoopGuard()
        self.assertEqual(g.check("ఆమ్లం, క్షారం కలిస్తే మధ్యలో ఉంటాయి."), "speak")
        self.assertEqual(g.check("Next idea."), "speak")
        self.assertEqual(g.check("ఆమ్లం క్షారం కలిస్తే మధ్యలో ఉంటాయి"), "skip")
        self.assertEqual(g.check("ఆమ్లం, క్షారం కలిస్తే మధ్యలో ఉంటాయి."), "stop")

    def test_telugu_words_that_differ_only_in_vowel_signs_are_not_repeats(self):
        g = routing.LoopGuard()
        self.assertEqual(g.check("కాలం మారింది."), "speak")
        self.assertEqual(g.check("కలం మారింది."), "speak")


class MathMarkupTest(unittest.TestCase):
    def test_latex_wrapped_terms_are_spoken_as_plain_words(self):
        self.assertEqual(scrub("నీరు యొక్క $\\text{pH}$ విలువ ఎంత?", True, "te"), "నీరు యొక్క పీహెచ్ విలువ ఎంత?")
        self.assertEqual(scrub("The $pH$ of water is $7$.", False, "en"), "The pH of water is 7.")
        self.assertEqual(scrub("pH 2 ज़्यादा तेज़ है", True, "hi"), "पीएच 2 ज़्यादा तेज़ है")


class ArmedNoteTest(unittest.TestCase):
    def test_conditional_note_fires_only_on_a_match_and_is_used_once(self):
        notes = [{"text": "start quiz", "when": r"\bquiz me\b|క్విజ్"}, {"text": "start revision", "when": "revis"}]
        self.assertEqual(armed_note(notes, "what is pH?"), (None, notes))
        note, rest = armed_note(notes, "నాకు క్విజ్ పెట్టు")
        self.assertEqual(note["text"], "start quiz")
        self.assertEqual(rest, [notes[1]])

    def test_unconditional_note_applies_to_the_next_turn_and_drops_the_rest(self):
        notes = [{"text": "answer to question 1"}, {"text": "start quiz", "when": "quiz"}]
        self.assertEqual(armed_note(notes, "seven"), (notes[0], [notes[1]]))

    def test_grade_reply_maps_to_progress_results(self):
        self.assertEqual(routing.parse_grade("Right."), "understood")
        self.assertEqual(routing.parse_grade("partly"), "partly")
        self.assertEqual(routing.parse_grade("Wrong"), "revise")
        self.assertIsNone(routing.parse_grade("I am not sure"))

    def test_verdict_note_leads_with_the_result(self):
        self.assertIn("saying it is right, then give the reason in one sentence: 7", routing.verdict_note("understood", "7"))
        self.assertIn("say the correct answer and the reason: pH 2", routing.verdict_note("revise", "pH 2"))
        self.assertIn("The correct answer and reason: 7", routing.verdict_note(None, "7"))
        self.assertIn("explain the right answer", routing.verdict_note("revise", ""))
        self.assertNotIn("A correct answer", routing.grade_prompt("What is neutralisation?", "", "acid and base cancel"))

    def test_a_question_during_a_quiz_is_not_taken_as_the_answer(self):
        step = {"text": "answer to question 2", "check": {"id": "q2"}, "unless": r"\?\s*$|^(what|why)\b", "otherwise": "answer it, then repeat question 2"}
        note, rest = armed_note([step], "What does translucent mean?")
        self.assertEqual(note, {"text": "answer it, then repeat question 2"})
        self.assertEqual(rest, [step])
        note, rest = armed_note(rest, "Because light bends")
        self.assertEqual(note, step)
        self.assertEqual(rest, [])

    def test_bad_pattern_is_ignored(self):
        self.assertEqual(armed_note([{"text": "x", "when": "("}], "("), (None, [{"text": "x", "when": "("}]))


class ActionWordTest(unittest.TestCase):
    def test_words_ending_in_action_are_spoken_not_cut(self):
        for chunks in (["It is because of refraction: light bends."], ["It is because of refr", "action: light bends."],
                       ["A chemical reaction", ": acid plus base."]):
            speech, calls = run(chunks)
            self.assertIn("light bends" if "refr" in chunks[0] else "acid plus base", speech)
            self.assertEqual(calls, [])

    def test_mangled_action_marker_is_still_caught(self):
        speech, calls = run(["SAY: సరే. అCTION: read_passage{from:next}"])
        self.assertNotIn("CTION", speech)
        self.assertEqual(calls[0][0], "read_passage")


class RouteTest(unittest.TestCase):
    def test_tenglish_and_hinglish_allow_english_words_in_native_script(self):
        te = routing.route("te", mixed=True)
        self.assertIn("Tenglish", te.language_note)
        self.assertIn("Telugu script", te.language_note)
        self.assertNotIn("Use no English", te.language_note)
        self.assertIn("Hinglish", routing.route("hi", mixed=True).language_note)
        self.assertIn("Use no English", routing.route("te").language_note)
        self.assertEqual(routing.route("ta", mixed=True).language_note, routing.route("ta").language_note)

    def test_indian_languages_use_the_indic_model_and_a_language_note(self):
        r = route("te")
        self.assertEqual((r.llm, r.fast_stt, r.text_tools), ("gemma4:e2b", False, True))
        self.assertIn("Telugu", r.language_note)

    def test_english_uses_fast_whisper_and_no_language_note(self):
        r = route("en")
        self.assertEqual((r.llm, r.fast_stt, r.language_note), ("gemma4:e2b", True, ""))

    def test_one_model_for_every_language_so_switching_never_swaps(self):
        self.assertEqual({route(code).llm for code in (None, "en", "te", "hi", "ta")}, {"gemma4:e2b"})


class ToolTextTest(unittest.TestCase):
    def test_brace_call_with_gemma_string_tokens(self):
        speech, calls = run(["ఆలిస్ ఎక్కడ కలిసింది అని అడుగుతున్నారా?\n\nread_pas", "sage{from:next}\n",
                             'offer_choices{options:[<|"|>ఎక్కడికి వెళ్దాం?<|"|>,<|"|>మరిచిపోదాం?<|"|>]}'])
        self.assertEqual(speech.strip(), "ఆలిస్ ఎక్కడ కలిసింది అని అడుగుతున్నారా?")
        self.assertEqual(calls, [("read_passage", {"from": "next"}),
                                 ("offer_choices", {"options": ["ఎక్కడికి వెళ్దాం?", "మరిచిపోదాం?"]})])

    def test_tool_name_case_does_not_matter(self):
        _, calls = run(["Search_book{query:Dodo}"])
        self.assertEqual(calls, [("search_book", {"query": "Dodo"})])

    def test_with_form(self):
        speech, calls = run(["సరే, నేను చదించడం మొదలుపెడతాను. ", "read_passage with from=next"])
        self.assertEqual(speech.strip(), "సరే, నేను చదించడం మొదలుపెడతాను.")
        self.assertEqual(calls, [("read_passage", {"from": "next"})])

    def test_quoted_and_numeric_arguments(self):
        _, calls = run(['search_book{query:<|"|>white rabbit late<|"|>,limit:3}'])
        self.assertEqual(calls, [("search_book", {"query": "white rabbit late", "limit": 3})])

    def test_plain_speech_passes_through(self):
        self.assertEqual(run(["Hello there, ", "shall I start reading?"]), ("Hello there, shall I start reading?", []))


class ActionFormatTest(unittest.TestCase):
    def test_say_and_action_lines(self):
        speech, calls = run(["SAY: ఠీక్ హై, మొదలుపెడదాం.", "\nACTION: read_passage{from:next}"])
        self.assertEqual(speech.strip(), "ఠీక్ హై, మొదలుపెడదాం.")
        self.assertEqual(calls, [("read_passage", {"from": "next"})])

    def test_marker_with_a_first_letter_in_another_script_is_removed(self):
        speech, calls = run(["సAY: ఆ డోడో అంటే, అది ఒక పక్షి.\nఅCTION: none"])
        self.assertEqual((speech.strip(), calls), ("ఆ డోడో అంటే, అది ఒక పక్షి.", []))

    def test_marker_split_at_the_hold_back_boundary_is_removed_whole(self):
        text = "Alice was tired of sitting by her sister. SAY: What do you think she was tired of?"
        for cut in range(1, len(text)):
            speech, _ = run([text[:cut], text[cut:]])
            self.assertNotIn("SWhat", speech)
            self.assertNotIn("AY:", speech)

    def test_marker_remnant_and_language_label_are_removed(self):
        self.assertEqual(scrub("SIn English This part shows the birds.", False), "This part shows the birds.")
        self.assertEqual(scrub("SAY (In English): This part shows the birds.", False), "This part shows the birds.")
        self.assertEqual(scrub("In Telugu: ఈ భాగం.", True, "te"), "ఈ భాగం.")
        self.assertEqual(scrub("In the garden she sat.", False), "In the garden she sat.")
        self.assertEqual(scrub("She sat in English fashion.", False), "She sat in English fashion.")

    def test_everyday_words_ending_in_ay_are_kept(self):
        self.assertEqual(scrub("On Monday: she said okay.", False), "On Monday: she said okay.")

    def test_action_none_makes_no_call(self):
        speech, calls = run(["SAY: यह किताब ऐलिस के बारे में है।\nACTION: none"])
        self.assertEqual((speech.strip(), calls), ("यह किताब ऐलिस के बारे में है।", []))

    def test_history_is_rewritten_in_the_same_format(self):
        turns = as_text_turns([
            {"role": "assistant", "content": "సరే.", "tool_calls": [{"function": {"name": "read_passage", "arguments": {"from": "next"}}}]},
            {"role": "tool", "tool_name": "read_passage", "content": "{}"},
        ])
        self.assertEqual(turns[0]["content"], "SAY: సరే.\nACTION: read_passage{from:next}")
        self.assertEqual(turns[1]["role"], "user")


class ValidCallsTest(unittest.TestCase):
    def test_drops_calls_missing_required_arguments(self):
        tools = [{"name": "offer_choices", "parameters": {"required": ["options"]}},
                 {"name": "read_passage", "parameters": {"required": ["from"]}}]
        calls = [{"function": {"name": "offer_choices", "arguments": {}}},
                 {"function": {"name": "read_passage", "arguments": {"from": "next"}}},
                 {"function": {"name": "no_such_tool", "arguments": {}}}]
        self.assertEqual([c["function"]["name"] for c in valid_calls(calls, tools)], ["read_passage"])


    def test_fills_a_missing_enum_argument_with_its_first_value(self):
        tools = [{"name": "search_book", "parameters": {"required": ["query", "scope"],
                  "properties": {"scope": {"enum": ["read_so_far", "whole_book"]}}}}]
        (call,) = valid_calls([{"function": {"name": "search_book", "arguments": {"query": "queen"}}}], tools)
        self.assertEqual(call["function"]["arguments"], {"query": "queen", "scope": "read_so_far"})


class OptionsTest(unittest.TestCase):
    def test_drops_python_ellipsis_from_a_copied_example(self):
        self.assertEqual(clean_options(["Ellipsis", "Yes"], False), ["Yes"])

    def test_tapped_passage_note_only_for_indian_languages(self):
        text = "[The listener tapped passage 36 (Chapter III) on the page.]\nExplain this passage."
        self.assertIn("Telugu", tapped_passage_note(text, "te"))
        self.assertIsNone(tapped_passage_note(text, "en"))
        self.assertIsNone(tapped_passage_note("Who is the Mouse?", "te"))

    def test_read_next_after_a_tap_is_redirected_to_the_tapped_passage(self):
        self.assertEqual(tapped_passage_number("[The listener tapped passage 36 (Chapter III) on the page."), 36)
        calls = [{"function": {"name": "read_passage", "arguments": {"from": "next"}}}]
        self.assertTrue(redirect_to_tapped(calls, 36))
        self.assertEqual(calls[0]["function"]["arguments"], {"from": "passage", "passage": 36})
        self.assertFalse(redirect_to_tapped([{"function": {"name": "search_book", "arguments": {}}}], 36))

    def test_read_after_a_closing_question_waits_for_the_answer(self):
        read = {"function": {"name": "read_passage", "arguments": {"from": "next"}}}
        choices = {"function": {"name": "offer_choices", "arguments": {"options": ["Yes", "No"]}}}
        self.assertEqual(drop_read_after_question([read, choices], "Do you want to continue reading from here?"), [choices])
        self.assertEqual(drop_read_after_question([read], "Ready? Let's begin."), [read])
        self.assertEqual(drop_read_after_question([read], "ఇక చదువాలా?"), [])

    def test_listener_language_from_script(self):
        self.assertEqual(listener_language("Yes, start reading"), "en")
        self.assertEqual(listener_language("తరువాత చదువు"), "te")
        self.assertEqual(listener_language("आगे पढ़ो"), "hi")
        self.assertIsNone(listener_language("ok"[:1]))

    def test_language_hint_uses_the_last_listener_message_not_app_notes(self):
        note = "[Note from the app]"
        messages = [{"role": "user", "content": "Continue reading please"},
                    {"role": "user", "content": f"{note}\nUpdated settings"},
                    {"role": "tool", "content": "{}"}]
        (hint,) = language_hint(messages, note)
        self.assertIn("English", hint["content"])
        (default,) = language_hint([{"role": "user", "content": "[Session start, not spoken by the listener.]"}], note)
        self.assertIn("has not spoken yet", default["content"])
        self.assertIn("English", default["content"])

    def test_keeps_only_the_first_call_of_each_tool(self):
        read = lambda n: {"function": {"name": "read_passage", "arguments": {"from": "next", "n": n}}}
        kept = one_call_per_tool([read(1), read(2)])
        self.assertEqual([c["function"]["arguments"]["n"] for c in kept], [1])

    def test_questions_are_recognised(self):
        self.assertTrue(is_question("Who is the Dodo in this part of the story?"))
        self.assertTrue(is_question("ఆలిస్ రాణిని ఎక్కడ కలిసింది?"))
        self.assertFalse(is_question("Continue reading please"))
        self.assertFalse(is_question("Can you read a little slower?"))
        self.assertFalse(is_question("Please go back?"))

    def test_search_limit_per_listener_turn(self):
        search = {"function": {"name": "search_book", "arguments": {"query": "Dodo"}}}
        self.assertEqual(limit_searches([search], 1), [search])
        self.assertEqual(limit_searches([search], 2), [])

    def test_copied_note_join_is_split_into_sentences(self):
        self.assertEqual(scrub("I will check the book, then The Dodo is one of the creatures.", False),
                         "I will check the book. The Dodo is one of the creatures.")
        self.assertEqual(scrub("She ran home, then she slept.", False), "She ran home, then she slept.")

    def test_copied_narration_marker_is_not_spoken(self):
        self.assertEqual(scrub("I read the passage above aloud, word for word.", False), "")
        self.assertEqual(scrub("I read the passage aloud, word for word.", False), "")
        self.assertEqual(scrub("(read aloud word for word)", False), "")
        self.assertEqual(scrub("I read it aloud to my sister.", False), "I read it aloud to my sister.")

    def test_promised_check_without_a_search_becomes_a_search(self):
        (call,) = forced_search("I will check the book. The Dodo is one of the animals.", "Who is the Dodo?")
        self.assertEqual(call["function"]["arguments"], {"query": "Who is the Dodo?", "scope": "read_so_far"})
        self.assertEqual(forced_search("The Dodo is a bird.", "Who is the Dodo?"), [])

    def test_yes_to_an_offer_to_read_starts_reading(self):
        (call,) = forced_read("అవును, చదువు", "నేను చదవడం మొదలుపెట్టాలా?")
        self.assertEqual(call["function"], {"name": "read_passage", "arguments": {"from": "next"}})
        self.assertEqual(len(forced_read("हाँ", "क्या मैं पढ़ना शुरू करूँ?")), 1)
        self.assertEqual(forced_read("Who is the Dodo?", "Shall I read on?"), [])
        self.assertEqual(forced_read("Yes", "Alice met the Queen in the garden."), [])
        self.assertEqual(len(forced_read("Continue reading please", "let's begin")), 1)
        self.assertEqual(len(forced_read("ఇంకా చదువు", "అలిస్ అలసిపోయింది.")), 1)

    def test_drops_copied_placeholders_and_duplicates(self):
        self.assertEqual(clean_options(["తరువాత చదువు", "<reply>", "...", "తరువాత చదువు", "కాదు"], True),
                         ["తరువాత చదువు", "కాదు"])


class ScrubTest(unittest.TestCase):
    def test_keeps_english_words_in_tenglish(self):
        said = "chlorophyll అంటే ఆకులో ఉండే green pigment."
        self.assertEqual(routing.scrub(said, True, "te", mixed=True), said)
        self.assertEqual(routing.scrub(said, True, "te"), "అంటే ఆకులో ఉండే.")

    def test_drops_sinhala_from_telugu(self):
        said = "అది మనం ఇంట్లో ఎలా వస్తువులకి వస్తుంది කියලා చూద్దాం."
        self.assertEqual(routing.scrub(said, True, "te"), "అది మనం ఇంట్లో ఎలా వస్తువులకి వస్తుంది చూద్దాం.")

    def test_drops_control_tokens_and_emoji(self):
        self.assertEqual(scrub("क्या आपको यह समझ आया?\n<channel|", True), "क्या आपको यह समझ आया?")
        self.assertEqual(scrub("😊 I am Voxera.", False), "I am Voxera.")
        self.assertEqual(scrub("वह<unused2142िन<unused2147न", True), "वहिनन")

    def test_drops_letters_from_other_indian_scripts(self):
        self.assertEqual(scrub("చదిவிక్క", True, "te"), "చదిక్క")
        self.assertEqual(scrub("मराठी आणि हिंदी", True, "mr"), "मराठी आणि हिंदी")

    def test_control_characters_are_removed(self):
        self.assertEqual(scrub("తోట\x1cదారులు", True, "te"), "తోటదారులు")

    def test_indian_language_sessions_drop_latin_words(self):
        self.assertEqual(scrub("మీరు ఇక్కడి నుంచి కొనసాగించాలా, ఆ capítulo లో?", True, "te"),
                         "మీరు ఇక్కడి నుంచి కొనసాగించాలా, ఆ లో?")
        self.assertEqual(scrub('"Alice\'s Adventures in Wonderland" అనే పుస్తకం.', True, "te"), "అనే పుస్తకం.")
        self.assertEqual(scrub("అధ్యాయం 8 లో.", True, "te"), "అధ్యాయం 8 లో.")
        self.assertEqual(scrub("Alice met the Queen.", False, "en"), "Alice met the Queen.")

    def test_drops_parentheses_but_keeps_their_words(self):
        self.assertEqual(scrub("(In this part, Alice sees the Rabbit.)", False), "In this part, Alice sees the Rabbit.")

    def test_drops_cjk_only_on_indic_routes(self):
        self.assertEqual(scrub("ఏంకా分かり?", True), "ఏంకా?")
        self.assertEqual(scrub("分かり", False), "分かり")

    def test_retell_note_only_for_non_english(self):
        self.assertIsNone(retell_note("en"))
        self.assertIn("Hindi", retell_note("hi"))

    def test_guided_retell_stops_with_choices_and_continuous_reads_on(self):
        self.assertIn("offer_choices", retell_note("te", guided=True))
        self.assertIn("read_passage{from:next}", retell_note("te", guided=False))

    def test_single_quoted_options_parse_as_a_list(self):
        _, calls = run(["ACTION: offer_choices{options:['నీ అభిప్రాయం?', 'తరువాత']}"])
        self.assertEqual(calls, [("offer_choices", {"options": ["నీ అభిప్రాయం?", "తరువాత"]})])

    def test_quoted_options_parse(self):
        _, calls = run(['ACTION: offer_choices{options:["అవును","కాదు"]}'])
        self.assertEqual(calls, [("offer_choices", {"options": ["అవును", "కాదు"]})])


if __name__ == "__main__":
    unittest.main()


class DirectReadTest(unittest.TestCase):
    OFFER = "Hello. Should I start reading from the beginning?"

    def test_clear_requests_skip_the_model(self):
        for text in ("Continue reading please", "Yes, please start reading the story.", "తరువాత చదువు"):
            self.assertTrue(routing.direct_read(text, "What did you think?"), text)

    def test_yes_needs_a_reading_offer(self):
        self.assertTrue(routing.direct_read("Yes.", self.OFFER))
        self.assertFalse(routing.direct_read("Yes.", "Do you want me to explain that word?"))

    def test_negations_and_questions_go_to_the_model(self):
        for text in ("Don't continue yet", "Wait, start reading later", "Can you continue from chapter two?", "No"):
            self.assertFalse(routing.direct_read(text, self.OFFER), text)
