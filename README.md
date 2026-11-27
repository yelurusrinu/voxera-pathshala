# Voxera Pathshala

**Study any textbook by talking to it, in your own language.**

A voice-first tutor for India, built for the *Inclusive education* theme of the Scaler × Wispr hackathon *India Runs on Voice*. A student opens a textbook and talks: Voxera reads the lesson aloud, answers doubts in simple words with everyday Indian examples, explains in Telugu, Hindi or nine other languages, and checks understanding by asking the student to explain the idea back.

Everything runs **on your own computer**. There are **no API keys and no cloud calls**: Whisper hears, a local model thinks, an Indic voice speaks.

## The problem

Today, a student stuck on a textbook line types a question into a search box or a chatbot, usually in English, and gets an answer in English, often at the wrong level. Children in Telugu-, Hindi- or Kannada-medium schools, first-generation learners and exam aspirants studying alone are the ones left behind. Voxera turns that typing into speaking: *"idi ante enti?"* ("what does this mean?").

## The core flow (works end to end)

1. Open a textbook from the shelf and tap the orb (or press Space).
2. Voxera asks **which class or exam** you are studying for. Say "Class 10", "పదో తరగతి", "कक्षा 8" or "UPSC". The app recognises it and pitches every explanation to that level.
3. It **reads the lesson aloud**, highlighting each word, and checks in: *"Shall I go on, or explain this?"*
4. **Interrupt any time with a doubt.** You get the direct answer first, in everyday words, then one real-life example ("current is like water flowing in a pipe"). Say "still not clear" and it explains differently.
5. When a lesson ends, it asks you to **explain the idea in your own words**. Your answer is graded by meaning (understood / partly / to revise) against the lesson text, in any language.
6. The Notebook's **Progress** tab shows each idea and its result. Ideas to revise come back in the next session's recap.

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

Open **http://localhost:3211**, pick **Science**, open *Photosynthesis* (or the Telugu *కిరణజన్య సంయోగక్రియ*), allow the microphone and tap the orb. Headphones stop the app hearing itself.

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

## How it works

```
Browser (Next.js)                         local-voice/ (Python, ws://127.0.0.1:8775)
 mic ── 16 kHz PCM ──────────────────────▶ Silero VAD ─▶ whisper.cpp (large-v3-turbo)
 reading place, level, progress            │
 book tools: read_passage, search_book ◀── gemma4:e2b via Ollama (tool calls)
 /api/check: grades explain-back answers    │
 speaker ◀──────────── audio + text ────── Indic Parler TTS, or MMS-TTS
```

- The **app keeps the reading place**, not the model, so "continue" is always exact.
- Answers are grounded in the book. The model searches the text, the passages it used are highlighted, and it is told to say when the book doesn't cover something.
- The small local model is not trusted with bookkeeping. The **app** detects the learner's class, decides when a lesson has ended, and asks a separate local call to grade the explain-back answer.

## Languages

English, Telugu, Hindi, Tamil, Kannada, Malayalam, Marathi, Bengali, Gujarati, Punjabi and Urdu. Voxera answers in whatever language you speak, and keeps the conversation in Telugu even when you mix in English words ("photosynthesis ante enti?").

Known limit: with the small 2B local model, Telugu and Hindi explanations are weaker than English ones.

## Voice

The preferred voice is `ai4bharat/indic-parler-tts`. It is gated on Hugging Face: accept its terms and run `huggingface-cli login` to use it. Without that, the server falls back to Meta's MMS-TTS voices for each language.

## The shelf

Every book is a study unit, labelled by subject and class, and is legally shareable. NCERT and state-board textbooks are copyrighted, so the units are written for this project or taken from public-domain government text.

| Subject | Unit | Class | Language | Source |
|---|---|---|---|---|
| Science | Photosynthesis: How Plants Make Food | 7 | English | Written for this project (MIT) |
| Science | కిరణజన్య సంయోగక్రియ (Photosynthesis) | 7 | Telugu | Written for this project (MIT) |
| Science | Electricity: Current, Resistance and Safety | 10 | English | Written for this project (MIT) |
| Maths | Percentages, Profit and Simple Interest | 7–8 | English | Written for this project (MIT) |
| Social studies | Our Constitution: Preamble, Rights (Art. 14–21A) and Duties (Art. 51A) | 8–10, exams | English | Constitution of India, text as on 9 Sep 2020, via Wikisource (public domain) |
| Telugu reading | భారత నీతికథలు, ఆర్యకథానిధి | 4 and up | Telugu | Telugu Wikisource (public domain); Voxera retells the old literary Telugu in everyday Telugu |

Teachers and students can add their own notes or books (.txt or .epub) from the shelf.

## Tests

```bash
pnpm test                                                        # 222 tests
cd local-voice && .venv/bin/python -m unittest test_routing test_prosody   # 54 tests
```

## Licence

MIT. See [LICENSE](LICENSE).
