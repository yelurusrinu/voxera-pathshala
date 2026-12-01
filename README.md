# Voxera Pathshala

**Study any textbook by talking to it, in your own language.**

A voice-first tutor for India, built for the *Inclusive education* theme of the Scaler × Wispr hackathon *India Runs on Voice*. A student opens a textbook and talks: Voxera reads the lesson aloud, answers doubts in simple words with everyday Indian examples, explains in Telugu, Hindi or nine other languages, and checks understanding by asking the student to explain the idea back.

Everything runs **on your own computer**. There are **no API keys and no cloud calls**: Whisper hears, a local model thinks, an Indic voice speaks.

## The problem

Today, a student stuck on a textbook line types a question into a search box or a chatbot, usually in English, and gets an answer in English, often at the wrong level. Children in Telugu-, Hindi- or Kannada-medium schools, first-generation learners and exam aspirants studying alone are the ones left behind. Voxera turns that typing into speaking: *"idi ante enti?"* ("what does this mean?").

## The core flow (works end to end)

1. Open a textbook from the shelf and tap the orb (or press Space).
2. Voxera asks **which class or exam** you are studying for. Say "Class 10", "పదో తరగతి", "कक्षा 8" or "UPSC". The app recognises it and pitches every explanation to that level.
3. It **teaches the whole lesson in one go**: it reads each passage, highlighting every word, explains it in two or three simple sentences with an everyday example, and moves straight on. It never stops to ask questions. It only stops when you say "stop".
4. **Interrupt any time with a doubt.** You get the direct answer first, in everyday words, then one real-life example. Say "still not clear" and it explains differently. Every doubt is saved in the Notebook's **Doubts** tab under its lesson.
5. **At the end of each lesson a quiz starts by itself.** It is spoken and also appears on screen as multiple choice: tap an option or say the answer. Each answer is checked *before* Voxera replies, so "that's right" or "almost there" is always accurate, and you always get **the correct answer with the reason**. Then the next lesson starts automatically.
6. **More practice, by voice or from the Notebook:**
   - "quiz me" runs a **lesson quiz**.
   - "test me on the whole book" runs a **whole-book test**: up to 10 questions from every lesson, with a score and a review of every answer and reason.
   - "flashcards" drills the **key words**.
   - "revise my weak topics" re-teaches what you missed.
7. **Spaced revision.** A missed idea comes back after 1, 3 and 7 days until you get it right.
8. **Study notes for every lesson:** key points (with Listen), key words, a **mind map** and practice questions with answers and reasons. One tap shows the notes **in your language** (Telugu, Hindi, Tamil and others, translated on your computer).
9. **My study** on the home screen shows each unit's progress, your score, streak, ideas to revise today and your doubts. **Share with parent or teacher** sends a progress report (or opens WhatsApp). Several children can use one phone: each profile keeps its own class, progress and streak.

Say "stop", "ఆపు" or "रुको" to pause. It always resumes from the exact sentence where you stopped.

## Run it

Needs macOS or Linux with about 16 GB RAM and about 10 GB free disk. Tested on an Apple M2 with 16 GB.

```bash
brew install whisper-cpp ollama uv     # or the Linux equivalents
pnpm install
cp .env.example .env.local             # local URLs only; no keys
./local-voice/start.sh                 # first run downloads Whisper large-v3-turbo (~0.6 GB) and gemma4:e2b (~7.5 GB)
pnpm dev                               # in another terminal: http://localhost:3211
```

Open **http://localhost:3211**, pick **Biology**, open *Photosynthesis* (or the Telugu *కిరణజన్య సంయోగక్రియ*), allow the microphone and tap the orb. Headphones stop the app hearing itself.

### Run with Docker

```bash
docker compose up
```

One command starts the web app, the voice server (whisper.cpp + TTS), Ollama, and a one-shot job that pulls `gemma4:e2b`. The first run builds the images (Python deps incl. CPU torch) and downloads about 0.6 GB of Whisper, about 7.5 GB of model and the TTS voice weights; named volumes keep them for later runs. Give Docker about 12 GB RAM (gemma4:e2b alone loads at ~7.5 GB). Open http://localhost:3211 once the voice log says `local voice ready`. On a Mac, Docker runs the model on CPU, slower than native, so the native setup above is faster there.

## Try saying

| Say | What happens |
|---|---|
| "Class 7" / "పదో తరగతి" / "कक्षा 8" / "UPSC" | Sets your level; explanations match it |
| "What is chlorophyll?" | Direct answer in simple words, plus one everyday example |
| "Still not clear" / "simpler" | A different explanation with a new example |
| "idi ante enti?" / "ఇది అర్థం కాలేదు" | Same help, in Telugu, even with English words mixed in |
| "Explain in Hindi" | Switches language and keeps teaching in Hindi |
| "Stop" / "ఆపు" / "रुको", then "continue" | Pauses, then resumes from the exact sentence |
| (at the end of a lesson) explain the idea back | Graded as understood / partly / to revise in the Progress tab |
| "Quiz me" / "క్విజ్ పెట్టు" / "mujhe quiz do" | A lesson quiz, spoken and on screen; correct answer and reason after each |
| "Test me on the whole book" | Whole-book test with a score and a review of every answer |
| "Flashcards" / "ఫ్లాష్ కార్డ్స్" | Key-word drill: say what each word means |
| "Revise my weak topics" | Re-teaches what you missed, then checks it again |

## How it works

```
Browser (Next.js)                         local-voice/ (Python, ws://127.0.0.1:8775)
 mic ── 16 kHz PCM ──────────────────────▶ Silero VAD ─▶ whisper.cpp (large-v3-turbo)
 reading place, level, progress            │
 book tools: read_passage, search_book ◀── gemma4:e2b via Ollama (tool calls)
 /api/check: grades explain-back answers    │  quiz answers are graded here, before the reply
 armed notes: next quiz step ─────────────▶ attached to the learner's next turn
 speaker ◀──────────── audio + text ────── Indic Parler TTS, or MMS-TTS
```

- The **app keeps the reading place**, not the model, so "continue" is always exact.
- Answers are grounded in the book. The model searches the text, the passages it used are highlighted, and it is told to say when the book doesn't cover something.
- The small local model is not trusted with bookkeeping. The **app** detects the learner's class, decides when a lesson has ended, and asks a separate local call to grade the explain-back answer.
- The **app drives quizzes**, not the model. Before each answer it hands the voice server a note for the learner's next turn: which question was asked, its correct answer, and the exact next question. The server grades the answer with a one-word local check (about 0.3 s), tells the tutor the verdict, and sends the same verdict to Progress. Left to itself, the 2B model asked "shall I start?", answered its own questions and called wrong answers right.
- Study notes, mind maps and quiz questions (with four options each) for the built-in units were written by hand, alongside the lessons. For uploaded books the local model writes them on demand. Notes in another language are translated line by line by the local model.
- The voice server stops a reply that starts repeating itself (the 2B model sometimes loops in Telugu).

## Languages, including Tenglish and Hinglish

English, Telugu, Hindi, Tamil, Kannada, Malayalam, Marathi, Bengali, Gujarati, Punjabi and Urdu, plus **Tenglish** and **Hinglish**, the way students actually talk:

> *"Chlorophyll అంటే, plants లో ఉండే green substance. ఇది sunlight energy ని traps చేస్తుంది."*
> *"Chlorophyll woh green substance hai jo leaves mein hota hai. Yeh sunlight ki energy ko trap karta hai."*

Voxera switches to Tenglish or Hinglish when you speak or type that way ("photosynthesis ante enti?", "Article 21 kya hai? samjhao"), or when you ask ("Tenglish lo cheppu", "Hinglish mein samjhao"), or from the language menu. It answers in whatever language you use and keeps the conversation going even when you mix in English words.

## Known limits

- The local model is small (2B parameters), so Telugu and Hindi explanations are weaker than English ones.
- For a question outside the textbook it sometimes says it will explain but stops short.
- Telugu revision is weaker than Telugu quizzes. When a topic name is English ("Neutralisation"), the 2B model can garble it. Quizzes work in English, Telugu and Hinglish.
- Notes generated for uploaded PDFs, and notes translated into other languages, are only as good as the 2B model (for example it can blur "transparent" and "translucent" in Telugu). The app labels them as machine-translated.
- With the fallback MMS voices, a Tenglish or Hinglish sentence switches between an English voice and a Telugu or Hindi voice mid-sentence. The Indic Parler voice (below) speaks mixed sentences in one voice.

## Two voice engines

- **On this computer** (default with no keys): Whisper hears, a local model answers, an Indic voice speaks. Works offline.
- **Gemini Live** (optional): add `GEMINI_API_KEY=...` to `.env.local` and restart `pnpm dev`. Gemini Live then hears, answers and speaks in one natural realtime voice, and Gemini also writes notes, translations and quiz grades. The key stays on the server: the browser only gets a short-lived session token.

Switch between them any time in **Reading settings → Voice engine**. `VOXERA_ENGINE=local` forces the local engine even when a key is present.

## Voice

The preferred voice is `ai4bharat/indic-parler-tts`. It is gated on Hugging Face: accept its terms and run `huggingface-cli login` to use it. Without that, the server falls back to Meta's MMS-TTS voices for each language.

## Planned next

- **Optional ElevenLabs voice.** If `ELEVENLABS_API_KEY` is set, use ElevenLabs for the tutor's spoken voice (multilingual voices for Indian languages); otherwise keep Indic Parler-TTS or MMS-TTS.
- Telugu versions of every science and social unit, checked by teachers; then Hindi and Kannada.
- A teacher view for a whole class: common doubts and weak topics.
- An Android app with a smaller on-device model, so a shared family phone works offline.

## The shelf

Every book is a study unit, labelled by subject and class, and is legally shareable. NCERT and state-board textbooks are copyrighted, so the units are written for this project or taken from public-domain government text.

| Subject | Unit | Class | Language | Source |
|---|---|---|---|---|
| Physics | Motion and Newton's Laws | 9 | English | Written for this project (MIT) |
| Physics | Light: Shadows, Mirrors and Colours | 7–8 | English | Written for this project (MIT) |
| Physics | Electricity: Current, Resistance and Safety | 10 | English | Written for this project (MIT) |
| Chemistry | Acids, Bases and Salts | 7–10 | English | Written for this project (MIT) |
| Biology | Photosynthesis: How Plants Make Food | 7 | English | Written for this project (MIT) |
| Biology | కిరణజన్య సంయోగక్రియ (Photosynthesis) | 7 | Telugu | Written for this project (MIT) |
| Biology | Digestion in Humans | 7 | English | Written for this project (MIT) |
| Health | Food, Nutrition and a Balanced Diet | 6 | English | Written for this project (MIT) |
| Maths | Percentages, Profit and Simple Interest | 7–8 | English | Written for this project (MIT) |
| History | India's Freedom Struggle, 1857–1947 | 8 | English | Written for this project (MIT) |
| Geography | The Indian Monsoon and Our Crops | 9 | English | Written for this project (MIT) |
| Civics | Our Constitution: Preamble, Rights (Art. 14–21A) and Duties (Art. 51A) | 8–10, exams | English | Constitution of India, text as on 9 Sep 2020, via Wikisource (public domain) |
| Telugu reading | భారత నీతికథలు, ఆర్యకథానిధి | 4 and up | Telugu | Telugu Wikisource (public domain); Voxera retells the old literary Telugu in everyday Telugu |

Teachers and students can add their own notes or books (.txt or .epub) from the shelf.

## Tests

```bash
pnpm test                                                        # 287 tests
cd local-voice && .venv/bin/python -m unittest test_routing test_prosody   # 68 tests
```

## Licence

MIT. See [LICENSE](LICENSE).
