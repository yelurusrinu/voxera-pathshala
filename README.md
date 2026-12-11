# Voxera Pathshala

**Study any textbook by talking to it, in your own language.**

A voice-first tutor for India, built for the *Inclusive education* theme of the Scaler × Wispr hackathon *India Runs on Voice*. A student opens a textbook and talks: Voxera reads the lesson aloud, answers doubts in simple words with everyday Indian examples, explains in Telugu, Hindi or nine other languages, and checks understanding by asking the student to explain the idea back.

The voice and model can run **on your own computer** with **no API keys**: Whisper hears, a local model thinks, an Indic voice speaks. Students sign in with an email and password, so their class, progress and notes follow them to any device.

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
9. **My study** on the home screen shows each unit's progress, your score, streak, ideas to revise today and your doubts. **Share with parent or teacher** sends a progress report (or opens WhatsApp). Each student has their own account, so brothers and sisters sharing a phone each keep their own class, progress and streak.

Say "stop", "ఆపు" or "रुको" to pause. It always resumes from the exact sentence where you stopped.

## Run it

Needs macOS or Linux with about 16 GB RAM and about 10 GB free disk. Tested on an Apple M2 with 16 GB.

```bash
brew install whisper-cpp ollama uv postgresql@17   # or the Linux equivalents
pnpm install
cp .env.example .env.local             # then set BETTER_AUTH_SECRET (openssl rand -base64 32)
createdb pathshala                     # matches DATABASE_URL in .env.local
pnpm db:migrate                        # applies every db/*.sql (app.sql first); safe to run again
pnpm db:seed                           # optional: demo school, see Demo below
./local-voice/start.sh                 # first run downloads Whisper large-v3-turbo (~0.6 GB) and gemma4:e2b (~7.5 GB)
pnpm dev                               # in another terminal: http://localhost:3211
```

Open **http://localhost:3211**, tap **Start learning** to create an account, pick **Biology**, open *Photosynthesis* (or the Telugu *కిరణజన్య సంయోగక్రియ*), allow the microphone and tap the orb. Headphones stop the app hearing itself.

### Run with Docker

```bash
echo "BETTER_AUTH_SECRET=$(openssl rand -base64 32)" > .env
echo "POSTGRES_PASSWORD=$(openssl rand -hex 16)" >> .env
docker compose up
```

`docker compose up` starts Postgres, the web app (it runs `pnpm db:migrate` before starting), the voice server (whisper.cpp + TTS), Ollama, and a one-shot job that pulls `gemma4:e2b`. The first run builds the images (Python deps incl. CPU torch) and downloads about 0.6 GB of Whisper, about 7.5 GB of model and the TTS voice weights; named volumes keep them for later runs. Give Docker about 12 GB RAM (gemma4:e2b alone loads at ~7.5 GB). Open http://localhost:3211 once the voice log says `local voice ready`. On a Mac, Docker runs the model on CPU, slower than native, so the native setup above is faster there.

## Accounts

Sign-up and login use [Better Auth](https://www.better-auth.com) with a password (8+ characters) against Postgres. Students and teachers have separate doors:

- **Students** use `/login` and `/signup`, with an email (school or personal) or a username (3–20 letters, numbers or `_`). Email students confirm their email by link before they can log in. Username students have no email; if they forget their password, their teacher gives them a new one from the class page. Each student sets a class (6–12) and a medium (English or Hindi). "Continue with Google" is for students only.
- **Teachers** use `/teacher/login` and `/teacher/signup` ("Pathshala for Teachers") with an organization email (Gmail, Yahoo, Outlook, iCloud, Proton, Zoho and other personal providers are refused), school and subjects, and must confirm their email.
- Logging in at the wrong door gives a message with a link to the right one and does not sign you in. Teachers who open `/library` go to `/teacher`; students who open `/teacher` see a page pointing back to their library.
- `/admin` is for the emails in `ADMIN_EMAILS` (confirmed email needed); anyone else gets a 404. Admins can pause and unpause teacher accounts. Pausing signs the teacher out everywhere.
 Progress, notes and settings saved in the browser are copied to the account, so they follow the student to another device. Books a student uploads are private to them; NCERT books are shared by everyone. Daily limits stop one account from using up the voice and model budget.

| Variable | Needed | What it does |
|---|---|---|
| `DATABASE_URL` | yes | Postgres connection, e.g. `postgres://localhost:5432/pathshala` |
| `BETTER_AUTH_SECRET` | yes | Signs sessions; 32+ random characters |
| `BETTER_AUTH_URL` | yes | The address students open, e.g. `http://localhost:3211` |
| `DATABASE_SSL` | no | `true` for hosted Postgres that needs SSL |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | no | Shows "Continue with Google" when both are set. Google signs in to an existing password account only if its email is confirmed |
| `RESEND_API_KEY`, `EMAIL_FROM` | no | Sends email confirmation and password reset emails; without a key the link is printed in the server log |
| `REQUIRE_EMAIL_VERIFICATION` | no | Default `true`: email accounts must confirm their email before logging in. `false` is for local development only |
| `ADMIN_EMAILS` | no | Comma-separated emails that may open `/admin` |
| `TEACHER_EMAIL_BLOCKLIST` | no | More personal email providers to refuse for teachers, e.g. `fastmail,tutanota.com` (a name blocks every domain with that label) |
| `TEACHER_EMAIL_DOMAINS` | no | If set, only these domains (and their subdomains) can make teacher accounts, e.g. `kvs.gov.in,dps.edu` |
| `IMPORT_TOKEN` | no | Lets `node scripts/import-ncert.mjs` download NCERT books without a login |
| `TRUST_PROXY` | no | `true` behind a reverse proxy that sets `X-Forwarded-For`; adds a per-IP limit (30 wrong class codes per 10 minutes) on top of the per-student (10) and site-wide (500) limits |
| `SEED_DEMO` | no | `1` lets `pnpm db:seed` run when `NODE_ENV=production` (it refuses otherwise) |
| `DEMO_*` | no | Written by `pnpm db:seed` on first run: demo logins and the class code. Reused on later runs |
| `LIMIT_<KIND>_PER_DAY` | no | Daily limit per student for `VOICE` (60), `TEACH` (200), `INSIGHT` (100), `UPLOAD` (10), `IMPORT` (20), `TOOL` (1500); `0` turns it off |

Run `pnpm db:migrate` after pulling changes; it only adds what is missing.

## Demo

`pnpm db:seed` makes a ready-to-show school. Run it after `pnpm db:migrate`; running it again resets the demo records and keeps the same logins.

- Teacher: Meera Iyer, Demo Public School (confirmed, active), log in at `/teacher/login`.
- Class "10-A Science" with Class 10 Science and Class 10 Mathematics, join code `DEM234` (another code if that one is taken). Homework: read Science ch. 1, worked examples in Maths ch. 1, quiz on Science ch. 2; one class note and one announcement.
- Students (log in at `/login`): Asha (email; finished ch. 1, did the examples, took the quiz, asked a doubt), Kabir (email; part-way through ch. 1) and Ravi (username only, no email).
- Admin: a confirmed account for `/admin`; add its email (`DEMO_ADMIN_EMAIL`) to `ADMIN_EMAILS`.

Passwords: see `.env.local` (the `DEMO_*` lines). They are made once and never printed.

## Teachers and classes

Teachers sign up at `/teacher/signup`; student and teacher accounts are separate and cannot be switched. Teachers land on `/teacher`, make a class for a grade and subject with 1 to 3 NCERT books, and share a 6-letter join code (copy it or send it on WhatsApp). Students type the code in their library to join. A teacher can set homework (read a chapter, work through the examples on the teaching board, or take a quiz) from the class's books, post announcements, write class notes that show up in the reader for that chapter, and see a progress table: who has done each piece, best quiz scores and attempts, when each student was last active, and the doubts students asked, with their names.

Learning records are database tables (`progress`, `test_attempts`, `doubts`, `teach_done`). Teachers see them only for students in their own classes, only for the class's books (`class_books`), and only rows made after the student joined and the book was added to the class: never earlier self-study, never other books, never a student's own notes (table `notes`). Quiz and test scores are worked out on the server from the answers. Password resets by teachers and admin pauses are written to `audit_log`. All tables come from `pnpm db:migrate`. Limits: 50 active classes per teacher, 200 students per class, 500 pieces of homework per class, notes up to 4000 characters, and 10 join attempts per minute per student.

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

Teachers and students can add their own notes or books (.txt, .epub or .pdf) from the shelf. An uploaded book is visible only to the account that added it.

### NCERT textbooks

**NCERT textbooks** on the shelf lists the official books for Classes 6–12, in English and Hindi medium. Pick a class and tap **Add to shelf**: Voxera downloads the book from ncert.nic.in one chapter at a time (one request every 1.5 s), cleans up the PDF layout and teaches it like any other textbook. The PDFs are cached in `data/ncert/` and the text in `data/uploads/`. Neither is committed, because NCERT holds the copyright. If ncert.nic.in stops sending PDFs partway through, the chapters already downloaded are kept and the book is marked *more to download*.

## Tests

```bash
pnpm test                                                        # 287 tests
cd local-voice && .venv/bin/python -m unittest test_routing test_prosody   # 68 tests
```

## Licence

MIT. See [LICENSE](LICENSE).
