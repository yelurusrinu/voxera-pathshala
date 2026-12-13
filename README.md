# Voxera Pathshala

**Ask your textbook a doubt out loud, in your own language, and get it explained on the page.**

A voice-first tutor for Indian school students, built for the Education track of the Scaler × Wispr Flow hackathon *India Runs on Voice*. A student opens the real NCERT textbook (all 157 books, Classes 6–12, English and Hindi medium) and talks to it: the tutor teaches the lesson, stops the moment the student speaks, explains the exact line they heard in Telugu, Hindi, Hinglish or Tenglish, works it out on a board beside the page, and quizzes them by voice. Teachers see homework, scores and the doubts their class asked.

The AI explains; **our code decides what is true**. Maths answers, chemical equations and quiz scores are checked by code, and when the AI is unavailable the app still answers from code and from the book itself.

## The problem

Today, a student stuck on a textbook line types a question into a search box or a chatbot, usually in English, and gets an answer in English, often at the wrong level. Children in Telugu-, Hindi- or Kannada-medium schools, first-generation learners and exam aspirants studying alone are the ones left behind. Voxera turns that typing into speaking: *"idi ante enti?"* ("what does this mean?").

## The core flow (works end to end)

1. **Open** a chapter of any NCERT book. The original pages and a plain-text view sit side by side with the tutor.
2. **Listen.** Say "start lesson" (or tap **Start lesson**). The tutor teaches each passage instead of reading it aloud, highlighting every word, with an everyday Indian example. The book view scrolls to the part being taught.
3. **Ask, any time, by voice.** Interrupt with "explain it", "idi ante enti?" or "फिर से समझाओ". The tutor stops, explains **the exact line you heard**, asks whether to go on, and waits. Say "go on" (or "ముందుకు", "आगे पढ़ो") and it resumes from the same sentence. "Stop", "ఆపు" or "रुको" pauses. The tutor keeps teaching until the student really interrupts: room noise and misheard foreign words are ignored, and a spoken command is done first.
4. **See.** Explanations with formulas or reactions appear on a **chalkboard beside the book**, one step at a time as the tutor speaks. Chemistry is balanced as the equation changing one fix at a time, with an atom table, following the NCERT book's own Step I/II/III. Maths is taught as idea, why, a worked example one step per line, then a summary. Code checks every equation (atom counts, arithmetic) before the board shows ✓. Say "check equation 1.5" or ask for a question in the book: the tutor finds the book's in-text Questions, Examples and Exercises (including NCERT's letter-spaced "Q U E S T I O N S") and solves them on the board.
5. **Teach me.** Say "teach me" (or tap it) for step-by-step worked examples from the chapter. "You try" steps ask the student to work out a line; code checks the answer and gives a hint, never the answer straight away. All 27 Class 10 Science and Maths lessons are built in advance.
6. **Prove it.** "Quiz me" starts a spoken quiz (answer by voice or tap), scored on the server, with the correct answer and the reason. Tests can cover **This lesson**, **What I have learned so far** or the **Whole book**: 10 fresh multiple-choice questions written live each time by Gemini on Vertex, avoiding the last 40 asked, with a shuffle of the saved lesson questions as fallback. Missed ideas come back after 1, 3 and 7 days. "Revise my weak topics" re-teaches them.
7. **Voice controls the whole reader.** One validated `app_action` tool lets the student open notes, doubts, progress, tests and saved, go to a lesson or page, turn captions on, search, change the speaking speed and more, all by voice. See Try saying.
8. **Notes and progress.** Notes by type (important, formula, doubt, exam point), a printable revision sheet, and a progress page the student can share with a parent on WhatsApp.

Typing works everywhere too ("Say or type a doubt…"), so a noisy room or a missing microphone never blocks the student.

## Run it

Needs Node 20+, pnpm and Postgres 17. Put a Gemini API key in `.env.local` for voice (`GEMINI_API_KEY`); the local voice engine below is optional.

```bash
brew install postgresql@17             # or the Linux equivalent
pnpm install
cp .env.example .env.local             # then set BETTER_AUTH_SECRET (openssl rand -base64 32)
createdb pathshala                     # matches DATABASE_URL in .env.local
pnpm db:migrate                        # applies every db/*.sql (app.sql first); safe to run again
pnpm db:seed                           # optional: demo school, see Demo below
pnpm build && pnpm start               # http://localhost:3211 (or pnpm dev while developing)
```

Open **http://localhost:3211**, log in (see Demo below) or create an account, open Class 10 Science, Chapter 1, allow the microphone and say "start lesson". Headphones stop the app hearing itself.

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
| "Explain it" (while it reads) | Stops, explains the exact line you heard, then asks whether to go on |
| "Go on" / "ముందుకు" / "आगे पढ़ो" | Resumes reading from the same sentence |
| "Teach me" / "सिखाओ" / "నేర్పించు" | Opens step-by-step worked examples for the chapter |
| "Show the book" / "show the text" / "full screen" | Switches between the original pages and the plain text, or full screen |
| "Go to lesson 3" / "next lesson" | Opens that lesson |
| "Go to page 6" | The book PDF scrolls to page 6 |
| "Add this to my notes" | Saves a note under the current lesson |
| "Open my doubts" / "notes" / "progress" / "tests" / "saved", then "close it" | Opens and closes those panels |
| "Captions on" / "search for photosynthesis" | Turns captions on; searches the book |
| "Speak slower" / "speak faster" / "repeat" | Changes the voice speed; says the last part again |
| "Stop teaching" | Ends the voice lesson |
| "Check equation 1.5" | Finds equation 1.5 in the book and checks it on the board |
| "Still not clear" / "simpler" | A different explanation with a new example |
| "idi ante enti?" / "ఇది అర్థం కాలేదు" | Same help, in Telugu, even with English words mixed in |
| "Explain in Hindi" | Switches language and keeps teaching in Hindi |
| "Stop" / "ఆపు" / "रुको", then "continue" | Pauses, then resumes from the exact sentence |
| (at the end of a lesson) explain the idea back | Graded as understood / partly / to revise in the Progress tab |
| "Quiz me" / "క్విజ్ పెట్టు" / "mujhe quiz do" | A lesson quiz, spoken and on screen; correct answer and reason after each |
| "Test me on what I've learned" / "test me on the whole book" | 10 fresh questions for the lesson, what you have learned so far, or the whole book; score and a review of every answer |
| "Flashcards" / "ఫ్లాష్ కార్డ్స్" | Key-word drill: say what each word means |
| "Revise my weak topics" | Re-teaches what you missed, then checks it again |

## How it works

```
Browser (Next.js 16, React 19)
 ├─ Voice: Gemini Live over a WebSocket (short-lived token from /api/realtime/session), Achird voice
 │    one validated `app_action` tool runs every reader command; one voice lesson at a time across tabs
 │    the app keeps the reading place; on barge-in it tells the model the exact line heard
 │    and holds the next passage until the student says "go on"
 ├─ Typed doubts, Teach me plans, answer checks: /api/teach/*, /api/check
 │    Gemini via Vertex AI (VERTEX_PROJECT) or the Gemini API key
 │    └─ fallback: backup model → code (maths solved step by step, atoms counted,
 │       or the matching lines from the chapter)
 └─ Postgres: accounts, classes, books and chapters, progress, tests, doubts, notes
```

What we built beyond the APIs:

- **Correctness by code.** `src/lib/teach/check.ts` is an expression checker for maths answers (2x = 2·x, ½ = 0.5, units must match); `src/lib/teach/chem.ts` parses and balances chemical equations. The model never decides right or wrong.
- **Board steps checked by code.** Chemistry steps are verified by atom counts and maths steps by arithmetic before the ✓ is drawn.
- **Fallbacks.** `src/lib/teach/explain.ts` tries Gemini, then a backup model, then code: `src/lib/teach/fallback.ts` solves linear and quadratic equations with every root checked, and otherwise returns the chapter's own lines; `offlineChemBoard` counts atoms.
- **Voice control the model can't break.** `src/hooks/useVoxera.ts` keeps the reading place, sends the heard line on interruption, and gates `read_passage` until the student says go on (`isGoOn` in `src/lib/context/commands.ts`).
- **Clean NCERT data.** 1,110 chapters in Postgres; `scripts/legacy-hindi.mjs` converted 413 chapters of 55 Hindi books from Kruti Dev / Chanakya font encoding to Unicode Devanagari.
- **Privacy.** The student's voice is streamed to be understood, never stored. Teachers see only their class's books, only after the student joined, never personal notes.

## Languages, including Tenglish and Hinglish

English, Telugu, Hindi, Tamil, Kannada, Malayalam, Marathi, Bengali, Gujarati, Punjabi and Urdu, plus **Tenglish** and **Hinglish**, the way students actually talk:

> *"Chlorophyll అంటే, plants లో ఉండే green substance. ఇది sunlight energy ని traps చేస్తుంది."*
> *"Chlorophyll woh green substance hai jo leaves mein hota hai. Yeh sunlight ki energy ko trap karta hai."*

Voxera switches to Tenglish or Hinglish when you speak or type that way ("photosynthesis ante enti?", "Article 21 kya hai? samjhao"), or when you ask ("Tenglish lo cheppu", "Hinglish mein samjhao"), or from the language menu. It answers in whatever language you use and keeps the conversation going even when you mix in English words.

## Known limits

- Live voice needs an internet connection; without it, typed doubts and Teach me still work.
- The Hindi conversion is automatic; a few rare letter combinations may still look wrong.
- Per-doubt cost is an estimate until the pilot measures it.

## Voice and AI engines

- **Gemini Live** (default when `GEMINI_API_KEY` is set) hears, answers and speaks in one realtime voice. The key stays on the server; the browser gets a short-lived token.
- **Text calls through Vertex AI** (optional): set `VERTEX_PROJECT`, `VERTEX_LOCATION` (default `asia-south1`) and `GOOGLE_APPLICATION_CREDENTIALS` to bill doubts, Teach me plans and checks to Google Cloud.
- **On this computer** (optional, no keys): `local-voice/` runs Whisper, a local model through Ollama and an Indic voice. Start it with `./local-voice/start.sh`. Switch engines in **Reading settings → Voice engine**; `VOXERA_ENGINE=local` forces it.

## Voice

The preferred voice is `ai4bharat/indic-parler-tts`. It is gated on Hugging Face: accept its terms and run `huggingface-cli login` to use it. Without that, the server falls back to Meta's MMS-TTS voices for each language.

## Planned next

- Pilot with one school's Class 10 Science and Maths before board exams.
- Weekly progress report for parents on WhatsApp.
- State-board books in Telugu and Hindi; low-data offline mode for shared family phones.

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
pnpm test                                                        # 675 tests
cd local-voice && .venv/bin/python -m unittest test_routing test_prosody   # 68 tests
```

## Licence

MIT. See [LICENSE](LICENSE).
