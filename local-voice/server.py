import asyncio
import base64
import io
import json
import os
import re
import time
import uuid
import wave

import httpx
import numpy as np
import websockets

import routing
from tts import Synthesizer
from vad import SpeechDetector, SpeechStream

PORT = int(os.environ.get("LOCAL_VOICE_PORT", "8775"))
HOST = os.environ.get("LOCAL_VOICE_HOST", "127.0.0.1")
WHISPER_URL = os.environ.get("WHISPER_URL", "http://127.0.0.1:8766")
# Measured: ggml-small transcribes English in ~0.6 s vs ~2.1 s for large-v3-turbo, but writes Telugu as Devanagari or noise.
WHISPER_FAST_URL = os.environ.get("WHISPER_FAST_URL", "")
OLLAMA_URL = os.environ.get("OLLAMA_URL", "http://127.0.0.1:11434")
# Measured on this M2 16 GB: gemma4:12b swapped (168 s to first token); qwen3:8b answers in 0.8 s once warm.
NUM_CTX = int(os.environ.get("LOCAL_LLM_CTX", "8192"))

RATE = 16000
SPEECH_PROB = 0.5
KEEP_SPEECH_PROB = 0.35
START_CHUNKS = 3
END_SILENCE_S = 0.6
# A sentence with a pause arrived as "Can you start the…" then "story."; each piece cancelled the pending reply.
REPLY_DELAY_S = 0.7
MIN_SPEECH_S = 0.5
# Measured with whisper large-v3-turbo: real speech scored -0.03 to -0.19, noise and cut-off words -1.7 to -4.1.
MIN_AVG_LOGPROB = -0.8
APP_NOTE = "[Note from the app, not spoken by the listener. Do not reply to this note.]"

# Whisper has no Odia; forcing an unsupported code fails the request, so those fall back to auto.
WHISPER_LANGS = {"en", "te", "hi", "ta", "kn", "ml", "mr", "bn", "gu", "pa", "ur", "as", "ne", "sa", "sd",
                  "es", "fr", "de", "pt", "ar", "ja", "zh", "ko"}
WHISPER_NAMES = {"english": "en", "telugu": "te", "hindi": "hi", "tamil": "ta", "kannada": "kn", "malayalam": "ml",
                 "marathi": "mr", "bengali": "bn", "gujarati": "gu", "punjabi": "pa", "urdu": "ur", "assamese": "as",
                 "nepali": "ne", "sanskrit": "sa", "sindhi": "sd"}
HALLUCINATIONS = {"", "thank you.", "thanks for watching!", "you", "[blank_audio]", "(silence)"}
# Whisper describes background sounds, e.g. "(keyboard clicking)", "[music]", "*sigh*".
SOUND_DESCRIPTION = re.compile(r"^\W*[\(\[\*♪][^\)\]\*]*[\)\]\*♪]?\W*$")

SENTENCE_END = re.compile(r"(?<=[.!?।॥])\s+|\n+")
CLAUSE_END = re.compile(r"(?<=[,;:—])\s+")
CLAUSE_CHARS = 110
# Measured live: 938 ms to synthesize a long first piece vs ~180 ms for short ones.
FIRST_CHARS = 40


def speakable_pieces(text: str) -> list[str]:
    pieces: list[str] = []
    for sentence in SENTENCE_END.split(text):
        sentence = clean(sentence)
        if not sentence:
            continue
        if len(sentence) <= CLAUSE_CHARS:
            pieces.append(sentence)
            continue
        current = ""
        for clause in CLAUSE_END.split(sentence):
            if current and len(current) + len(clause) > CLAUSE_CHARS:
                pieces.append(current)
                current = clause
            else:
                current = f"{current} {clause}".strip()
        if current:
            pieces.append(current)
    if pieces and len(pieces[0]) > FIRST_CHARS:
        head, *tail = CLAUSE_END.split(pieces[0], maxsplit=1)
        if tail and len(head) >= 15:
            pieces[:1] = [head, tail[0]]
    return pieces
synth = Synthesizer()
vad = SpeechDetector()
LOG = open(os.environ.get("LOCAL_VOICE_LOG", "/tmp/voxera-server.log"), "a", encoding="utf-8")


def log(message: str):
    line = f"{time.strftime('%H:%M:%S')} {message}"
    print(line, flush=True)
    LOG.write(line + "\n")
    LOG.flush()


def to_wav(pcm: np.ndarray) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(pcm.astype(np.int16).tobytes())
    return buf.getvalue()


def clean(text: str) -> str:
    return re.sub(r"[*_#`>]+", "", text).strip()


# A growing history overflowed num_ctx; Ollama then dropped the system prompt and re-read everything.
# Trimming one message per turn also shifted the cached prefix, so the history is cut in one step to half.
HISTORY_CHARS = 10000
HISTORY_MESSAGES = 40


def compact_tool(content: str) -> str:
    try:
        data = json.loads(content)
    except (TypeError, ValueError):
        return content[:300]
    if isinstance(data, dict):
        if isinstance(data.get("text"), str):
            data["text"] = data["text"][:80] + "…"
        if isinstance(data.get("passages"), list):
            data["passages"] = [{**p, "text": str(p.get("text", ""))[:80] + "…"} if isinstance(p, dict) else p for p in data["passages"]]
    return json.dumps(data, ensure_ascii=False)[:600]


def history_chars(messages: list[dict]) -> int:
    return sum(len(m.get("content") or "") for m in messages)


def ollama_tools(tools: list[dict]) -> list[dict]:
    return [
        {"type": "function", "function": {"name": t["name"], "description": t["description"], "parameters": t["parameters"]}}
        for t in tools
    ]


class Session:
    def __init__(self, ws):
        self.ws = ws
        self.http = httpx.AsyncClient(timeout=httpx.Timeout(120.0, connect=5.0))
        self.instructions = ""
        self.armed: list[dict] = []
        self.latest_instructions = ""
        self.history_start = 0
        self.reply_timer: asyncio.TimerHandle | None = None
        self.replied = True
        self.speaking_until = 0.0
        self.tools: list[dict] = []
        self.language: str | None = None
        self.route = routing.route(None)
        self.tapped: int | None = None
        self.wait_after_question = False
        self.searches = 0
        self.answer_forced = False
        self.history: list[dict] = []
        self.turn = 0
        self.task: asyncio.Task | None = None
        self.pending_tools: dict[str, str] = {}
        self.speech: list[np.ndarray] = []
        self.voiced = 0
        self.silent_s = 0.0
        self.in_speech = False
        self.stream = SpeechStream()

    async def send(self, msg: dict):
        try:
            await self.ws.send(json.dumps(msg, ensure_ascii=False))
        except websockets.ConnectionClosed:
            pass

    @property
    def busy(self) -> bool:
        return self.task is not None and not self.task.done()

    def cancel(self):
        if self.busy:
            self.task.cancel()
        self.task = None
        self.pending_tools.clear()
        self.turn += 1

    def respond(self):
        if self.reply_timer:
            self.reply_timer.cancel()
            self.reply_timer = None
        self.cancel()
        self.replied = False
        self.task = asyncio.create_task(self.generate(self.turn))

    def respond_soon(self):
        if self.reply_timer:
            self.reply_timer.cancel()
        self.reply_timer = asyncio.get_running_loop().call_later(REPLY_DELAY_S, self.respond)

    def assistant_speaking(self) -> bool:
        return time.monotonic() < self.speaking_until

    async def on_audio(self, data: str):
        pcm = np.frombuffer(base64.b64decode(data), dtype=np.int16)
        probability = self.stream.probability(pcm)
        loud = probability >= (KEEP_SPEECH_PROB if self.in_speech else SPEECH_PROB)
        seconds = pcm.size / RATE

        if not self.in_speech:
            self.speech = (self.speech + [pcm])[-6:]
            self.voiced = self.voiced + 1 if loud else 0
            if self.voiced >= START_CHUNKS:
                self.in_speech = True
                self.silent_s = 0.0
                if self.reply_timer:
                    self.reply_timer.cancel()
                    self.reply_timer = None
                if self.assistant_speaking() and (self.busy or self.pending_tools):
                    log("listener spoke over the reply; stopped")
                    self.cancel()
                    self.speaking_until = 0.0
                    await self.send({"type": "interrupted"})
                await self.send({"type": "user_started"})
            return

        self.speech.append(pcm)
        self.silent_s = 0.0 if loud else self.silent_s + seconds
        if self.silent_s >= END_SILENCE_S:
            audio = np.concatenate(self.speech)
            self.speech, self.voiced, self.in_speech = [], 0, False
            self.stream.reset()
            await self.finish_utterance(audio)

    async def finish_utterance(self, audio: np.ndarray):
        text = ""
        speech = await asyncio.to_thread(vad.speech_only, audio)
        if speech.size / RATE >= MIN_SPEECH_S:
            text = await self.transcribe(speech)
        else:
            log(f"no speech in {audio.size / RATE:.1f}s of sound")
        if text.lower() in HALLUCINATIONS or SOUND_DESCRIPTION.match(text):
            if text:
                log(f"ignored transcript: {text!r}")
            await self.send({"type": "user_stopped"})
            if not self.busy and self.reply_timer is None and self.history and self.history[-1].get("role") == "user":
                self.respond_soon()
            return
        log(f"heard: {text!r}")
        await self.send({"type": "user_transcript", "text": text})
        self.drop_unanswered_greeting()
        self.wait_after_question = False
        self.searches = 0
        self.answer_forced = False
        last = self.history[-1] if self.history else None
        if last and last.get("role") == "user" and not self.replied and not str(last.get("content", "")).startswith(("[", APP_NOTE)):
            last["content"] = f"{last['content']} {text}".strip()
        else:
            self.history.append({"role": "user", "content": text})
        await self.attach_armed(text)
        self.respond_soon()

    async def attach_armed(self, text: str):
        found, self.armed = routing.armed_note(self.armed, text)
        if not found or not found.get("text"):
            return
        turn = self.history[-1]
        if found.get("check") and not self.previous_assistant_text():
            found = {k: v for k, v in found.items() if k != "check"}
        note = found["text"]
        if isinstance(check := found.get("check"), dict):
            check = {**check, "question": check.get("question") or self.previous_assistant_text()}
            result = await self.grade(check, text)
            await self.send({"type": "graded", "question": check.get("id") or check["question"], "result": result})
            note = f"{routing.verdict_note(result, str(check.get('answer', '')))} {note}"
        log(f"armed note attached: {note[:80]!r}")
        turn["content"] = f"{turn['content']}\n\n[App note: {note}]"

    # Measured 2026-11-27: gemma4:e2b's own verdict inside a quiz reply called "pH 5 is the stronger acid" right; a separate one-word check does not.
    async def grade(self, check: dict, answer: str) -> str | None:
        body = {"model": self.route.llm, "prompt": routing.grade_prompt(str(check.get("question", "")), str(check.get("answer", "")), answer),
                "stream": False, "think": False, "keep_alive": "30m", "options": {"num_ctx": NUM_CTX, "num_predict": 6, "temperature": 0}}
        started = time.perf_counter()
        try:
            reply = (await self.http.post(f"{OLLAMA_URL}/api/generate", json=body)).json().get("response", "")
        except Exception as err:
            log(f"grading failed: {err}")
            return None
        result = routing.parse_grade(reply)
        log(f"graded {answer[:40]!r} as {result} in {time.perf_counter() - started:.2f}s")
        return result

    def stt_language(self) -> str:
        if self.language in WHISPER_LANGS:
            return self.language
        for m in reversed(self.history):
            content = str(m.get("content") or "")
            if m.get("role") == "user" and not content.startswith(("[", APP_NOTE)):
                code = routing.listener_language(content)
                if code in WHISPER_LANGS:
                    return code
        return "auto"

    # whisper-server exited on a noise-only clip with -l auto and --vad ("unknown language id -2"); start.sh restarts it,
    # so a refused connection is retried once and then sent to the other Whisper instead of failing the session.
    # Measured on mic clips: turbo with language "auto" took 3.3 s vs 1.7 s with the language set; ggml-small detects
    # en/hi/te correctly (p 0.89-0.96) in 0.6 s and transcribes English in 0.45 s. Its Telugu text was garbage, so only English stays on it.
    async def detect_language(self, audio: np.ndarray) -> str | None:
        if not WHISPER_FAST_URL:
            return None
        try:
            res = await self.http.post(f"{WHISPER_FAST_URL}/inference", data={"language": "auto", "detect_language": "true", "response_format": "verbose_json"},
                                       files={"file": ("speech.wav", to_wav(audio), "audio/wav")})
            data = json.loads(res.text or "{}", strict=False)
        except Exception as err:
            log(f"language detection failed: {type(err).__name__} {err}")
            return None
        code = WHISPER_NAMES.get(str(data.get("detected_language", "")))
        probability = float(data.get("detected_language_probability") or 0)
        log(f"detected {data.get('detected_language')} ({probability:.2f})")
        return code if probability >= 0.5 else None

    async def transcribe(self, audio: np.ndarray) -> str:
        started = time.perf_counter()
        language = self.language if self.language in WHISPER_LANGS else (await self.detect_language(audio) or self.stt_language())
        form = {"response_format": "verbose_json", "temperature": "0", "language": language}
        fast = self.route.fast_stt or (self.language is None and language == "en")
        primary = WHISPER_FAST_URL if WHISPER_FAST_URL and fast else WHISPER_URL
        attempts = [primary, primary] + [u for u in (WHISPER_URL, WHISPER_FAST_URL) if u and u != primary]
        last_error: Exception | None = None
        for i, url in enumerate(attempts):
            if i == 1:
                await asyncio.sleep(1.5)
            try:
                res = await self.http.post(f"{url}/inference", data=form,
                                           files={"file": ("speech.wav", to_wav(audio), "audio/wav")})
                res.raise_for_status()
            except (httpx.ConnectError, httpx.ReadError, httpx.RemoteProtocolError) as err:
                last_error = err
                log(f"stt {url} unavailable ({type(err).__name__}), attempt {i + 1}/{len(attempts)}")
                continue
            except Exception as err:
                last_error = err
                log(f"stt {url} failed: {type(err).__name__} {err}")
                break
            # whisper-server can put raw control characters inside its JSON strings.
            data = json.loads(res.text or "{}", strict=False)
            scores = [s["avg_logprob"] for s in data.get("segments") or [] if s.get("avg_logprob") is not None]
            text = data.get("text", "").strip()
            log(f"timing stt {(time.perf_counter() - started) * 1000:.0f} ms ({'fast' if url == WHISPER_FAST_URL else 'turbo'}, {form['language']}) {audio.size / RATE:.1f}s audio")
            if (scores and sum(scores) / len(scores) < MIN_AVG_LOGPROB) or "\ufffd" in text:
                log(f"rejected transcript (avg logprob {sum(scores) / max(len(scores), 1):.2f}): {text!r}")
                return ""
            return text
        await self.send({"type": "error", "message": f"Speech recognition failed: {last_error or 'no Whisper server answered'}"})
        return ""

    async def generate(self, turn: int):
        listener = self.last_listener_message() if self.route.text_tools else None
        if listener and (calls := routing.direct_read(listener, self.previous_assistant_text())):
            if self.tapped:
                routing.redirect_to_tapped(calls, self.tapped)
                self.tapped = None
            log(f"direct read_passage for: {listener[:60]!r}")
            await self.call_tools(turn, "", calls)
            return
        sentences: asyncio.Queue[str | None] = asyncio.Queue()
        speaker = asyncio.create_task(self.speak(turn, sentences))
        text, calls = "", []
        started = time.perf_counter()
        first_token = None
        try:
            body = {
                "model": self.route.llm,
                "messages": [{"role": "system", "content": self.instructions}, *self.history_for_model()],
                "stream": True,
                "think": False,
                "options": {"num_ctx": NUM_CTX},
                "keep_alive": "30m",
            }
            if not self.route.text_tools:
                body["tools"] = ollama_tools(self.tools)
            buffer = ""
            last_sentence = ""
            guard = routing.LoopGuard()
            looping = False
            said: list[str] = []
            indic = self.route.language in routing.INDIC
            tool_text = routing.ToolTextFilter([t["name"] for t in self.tools]) if self.route.text_tools else None
            async with self.http.stream("POST", f"{OLLAMA_URL}/api/chat", json=body) as res:
                if res.status_code != 200:
                    detail = (await res.aread()).decode(errors="ignore")[:300]
                    raise RuntimeError(f"Ollama {res.status_code}: {detail}")
                async for line in res.aiter_lines():
                    if not line:
                        continue
                    chunk = json.loads(line)
                    if chunk.get("done"):
                        log(f"timing llm prompt {chunk.get('prompt_eval_count', 0)} tokens in {chunk.get('prompt_eval_duration', 0) / 1e6:.0f} ms, load {chunk.get('load_duration', 0) / 1e6:.0f} ms, output {chunk.get('eval_count', 0)} tokens in {chunk.get('eval_duration', 0) / 1e6:.0f} ms")
                    message = chunk.get("message", {})
                    calls.extend(message.get("tool_calls") or [])
                    piece = message.get("content") or ""
                    if first_token is None and (piece or message.get("tool_calls")):
                        first_token = time.perf_counter() - started
                        log(f"timing llm first token {first_token * 1000:.0f} ms")
                    if tool_text:
                        piece = tool_text.feed(piece)
                    text += piece
                    buffer += piece
                    parts = SENTENCE_END.split(buffer)
                    for done in parts[:-1]:
                        if spoken := routing.scrub(clean(done), indic, self.language, self.route.mixed):
                            verdict = guard.check(spoken)
                            if verdict == "stop":
                                looping = True
                                break
                            if verdict == "speak":
                                sentences.put_nowait(spoken)
                                last_sentence = spoken
                                said.append(done.strip())
                    buffer = parts[-1]
                    if looping:
                        log("stopped a repetition loop in the reply")
                        text = " ".join(said)
                        buffer = ""
                        break
            if tool_text:
                tail, written_calls = tool_text.finish()
                text += tail
                buffer += tail
                if written_calls and not calls:
                    for call in written_calls:
                        args = call["function"]["arguments"]
                        if isinstance(args.get("options"), list):
                            args["options"] = routing.clean_options(args["options"], indic, self.language)
                    calls = routing.valid_calls(written_calls, self.tools)
                    log(f"parsed {len(calls)} text tool call(s): {[c['function']['name'] for c in calls]}")
            if spoken := routing.scrub(clean(buffer), indic, self.language, self.route.mixed):
                sentences.put_nowait(spoken)
                last_sentence = spoken
            sentences.put_nowait(None)
            await speaker

            if len(calls) > 1:
                calls = routing.one_call_per_tool(calls)
            if not calls and self.route.text_tools and (question := self.pending_question()):
                if calls := routing.forced_search(text, question):
                    log(f"forced search_book for: {question[:60]!r}")
            if not calls and self.route.text_tools and (listener := self.last_listener_message()):
                if calls := routing.forced_read(listener, self.previous_assistant_text()):
                    log(f"forced read_passage after: {listener[:40]!r}")
            if self.wait_after_question and calls and len(kept := routing.drop_read_after_question(calls, last_sentence)) < len(calls):
                log(f"dropped read_passage after a question: {last_sentence[:60]!r}")
                calls = kept
            if self.tapped and calls:
                if routing.redirect_to_tapped(calls, self.tapped):
                    log(f"redirected read_passage to tapped passage {self.tapped}")
                self.tapped = None
            exhausted = False
            if calls and len(kept := routing.limit_searches(calls, self.searches)) < len(calls):
                log(f"dropped search_book after {self.searches} searches this turn")
                calls, exhausted = kept, not kept
            self.searches += sum(1 for c in calls if c.get("function", {}).get("name") == "search_book")
            if self.route.text_tools:
                text = routing.SAY.sub("", text)
            log(f"reply: {text.strip()!r} calls: {[(c['function']['name'], c['function'].get('arguments')) for c in calls]}")
            entry = {"role": "assistant", "content": text}
            if calls:
                entry["tool_calls"] = calls
            self.history.append(entry)
            if exhausted and not self.answer_forced:
                self.answer_forced = True
                self.history.append({"role": "user", "content": f"{APP_NOTE}\n{routing.searched_enough_note()}"})
                await self.generate(turn)
                return

            if calls:
                await self.call_tools(turn, text, calls, stored=True)
            else:
                await self.send({"type": "turn_complete", "turn": turn})
        except asyncio.CancelledError:
            speaker.cancel()
            self.history.append({"role": "assistant", "content": (text + " …").strip()})
            raise
        except Exception as err:
            speaker.cancel()
            log(f"llm failed: {type(err).__name__} {err}")
            await self.send({"type": "error", "message": f"Local model failed: {err or type(err).__name__}"})
            await self.send({"type": "turn_complete", "turn": turn})

    async def call_tools(self, turn: int, text: str, calls: list[dict], stored: bool = False):
        if not stored:
            self.history.append({"role": "assistant", "content": text, "tool_calls": calls})
        self.replied = True
        out = []
        for call in calls:
            fn = call.get("function", {})
            cid = f"local_{uuid.uuid4().hex[:12]}"
            self.pending_tools[cid] = fn.get("name", "")
            out.append({"id": cid, "name": fn.get("name", ""), "args": fn.get("arguments") or {}})
        await self.send({"type": "tool_calls", "turn": turn, "calls": out, "spoke": bool(text.strip())})

    async def speak(self, turn: int, sentences: asyncio.Queue):
        while (sentence := await sentences.get()) is not None:
            try:
                started = time.perf_counter()
                pcm, rate = await asyncio.to_thread(synth.synthesize, sentence, self.language)
                log(f"timing tts {(time.perf_counter() - started) * 1000:.0f} ms for {pcm.size / rate:.1f}s audio")
            except Exception as err:
                log(f"tts skipped a sentence: {err}")
                continue
            if turn != self.turn:
                return
            if pcm.size == 0:
                continue
            self.replied = True
            now = time.monotonic()
            self.speaking_until = max(self.speaking_until, now) + pcm.size / rate
            await self.send({
                "type": "assistant",
                "turn": turn,
                "text": sentence,
                "audio": base64.b64encode(pcm.tobytes()).decode(),
                "rate": rate,
            })

    # qwen3:8b paraphrased English passages and took ~15 s to re-type them, so English text is spoken straight from the book.
    def narrate(self, passage: str):
        self.cancel()
        self.task = asyncio.create_task(self._narrate(self.turn, passage))

    async def _narrate(self, turn: int, passage: str):
        sentences: asyncio.Queue[str | None] = asyncio.Queue()
        for piece in speakable_pieces(passage):
            sentences.put_nowait(piece)
        sentences.put_nowait(None)
        await self.speak(turn, sentences)
        if turn != self.turn:
            return
        # Removing this turn made gemma4:e2b recite the passage opening itself on "Continue" (3 of 4 live runs);
        # when it copies this line instead, routing.NARRATION_MARKER strips it and forced_read still reads on.
        self.history.append({"role": "assistant", "content": "(I read the passage above aloud, word for word.)"})
        self.history.append({"role": "user", "content": f"{APP_NOTE}\nThat passage was just read aloud to the listener word for word. Do not read it again. Now follow the interaction style in one or two short sentences."})
        await self.generate(turn)

    # Changing one line at the end of the system prompt made Ollama re-read ~2,300 tokens (7.3 s instead of 0.36 s),
    # so the system prompt stays fixed for the session and changes are appended as a note.
    # Tapping "Yes, start reading" before the greeting was spoken left the greeting instruction ("ask whether
    # to start, do not call any tool") just before the reply, and the model greeted again instead of reading.
    def drop_unanswered_greeting(self):
        for i in range(len(self.history) - 1, -1, -1):
            message = self.history[i]
            if message.get("role") in ("assistant", "tool"):
                return
            if str(message.get("content", "")).startswith("[Session start"):
                del self.history[i]
                return

    def model_history(self) -> list[dict]:
        messages = self.history[self.history_start:]
        if len(messages) > HISTORY_MESSAGES or history_chars(messages) > HISTORY_CHARS:
            keep = messages[len(messages) // 2:]
            while len(keep) > 1 and keep[0].get("role") != "user":
                keep.pop(0)
            self.history_start = len(self.history) - len(keep)
            last_user = max((i for i, m in enumerate(keep) if m.get("role") == "user"), default=-1)
            for i, m in enumerate(keep[:last_user]):
                if m.get("role") == "tool":
                    m["content"] = compact_tool(m.get("content", ""))
            messages = keep
        return [{k: v for k, v in m.items() if k != "hint"} for m in messages]

    def tail(self) -> dict | None:
        return next((m for m in reversed(self.history) if not m.get("hint")), None)

    def last_listener_message(self) -> str | None:
        last = self.tail()
        content = str(last.get("content") or "") if last else ""
        if last and last.get("role") == "user" and not content.startswith(("[", APP_NOTE)):
            return content
        return None

    def previous_assistant_text(self) -> str:
        for m in reversed(self.history[:-1]):
            if m.get("role") == "assistant":
                return str(m.get("content") or "")
        return ""

    def pending_question(self) -> str | None:
        last = self.tail()
        content = str(last.get("content") or "") if last else ""
        if last and last.get("role") == "user" and not content.startswith(("[", APP_NOTE)) and routing.is_question(content):
            return content
        return None

    # gemma4:e2b on Ollama's MLX runner reuses its cache only when a prompt extends the previous one exactly; a
    # hint added at the end of one turn and left out of the next re-read all ~2,400 tokens (2.3 s instead of 37 ms).
    # So hints, compaction and cancelled replies only ever append to history.
    def add_hints(self):
        if not self.history or self.history[-1].get("hint"):
            return
        hints = []
        if self.language is None and (self.last_listener_message() is not None or not any(m.get("hint") for m in self.history)):
            hints = routing.language_hint(self.history[self.history_start:], APP_NOTE)
        if self.route.text_tools and self.pending_question():
            hints.append({"role": "user", "content": f"{APP_NOTE}\n{routing.question_hint(self.language)}"})
        self.history.extend({**h, "hint": True} for h in hints)

    def history_for_model(self) -> list[dict]:
        self.add_hints()
        messages = self.model_history()
        return routing.as_text_turns(messages) if self.route.text_tools else messages

    def update_instructions(self, text: str):
        if not text:
            return
        known = set(self.latest_instructions.splitlines())
        changed = [line for line in text.splitlines() if line.strip() and line not in known]
        self.latest_instructions = text
        if changed:
            self.history.append({"role": "user", "content": f"{APP_NOTE}\nUpdated settings and position, replacing earlier ones:\n" + "\n".join(changed)})

    # gemma4:e2b (7.5 GB) and qwen3:8b (5.2 GB) loaded together pushed this 16 GB Mac into swap; gemma4:12b then took 168 s to first token.
    async def unload_other_models(self):
        try:
            loaded = (await self.http.get(f"{OLLAMA_URL}/api/ps")).json().get("models", [])
            for model in loaded:
                if model.get("name") != self.route.llm:
                    await self.http.post(f"{OLLAMA_URL}/api/generate", json={"model": model["name"], "keep_alive": 0})
                    log(f"unloaded {model['name']} for {self.route.llm}")
        except Exception as err:
            log(f"could not unload other models: {err}")

    async def warm_up(self):
        await self.unload_other_models()
        body = {"model": self.route.llm, "stream": False, "think": False, "keep_alive": "30m",
                "messages": [{"role": "system", "content": self.instructions}],
                "options": {"num_ctx": NUM_CTX, "num_predict": 1}}
        if not self.route.text_tools:
            body["tools"] = ollama_tools(self.tools)
        try:
            await self.http.post(f"{OLLAMA_URL}/api/chat", json=body)
        except Exception:
            pass

    async def on_tool_results(self, results: list[dict], respond: bool):
        live = [r for r in results if r.get("id") in self.pending_tools]
        if not live:
            return
        for r in live:
            log(f"tool result {r.get('name')}: {json.dumps(r.get('output', {}), ensure_ascii=False)[:160]}")
            self.pending_tools.pop(r["id"], None)
            self.history.append({"role": "tool", "tool_name": r.get("name", ""),
                                 "content": json.dumps(r.get("output", {}), ensure_ascii=False)})
        if self.pending_tools:
            return
        passage = next((r["output"]["text"] for r in reversed(live) if r.get("name") == "read_passage"
                        and isinstance(r.get("output"), dict) and r["output"].get("text")), None)
        if passage and self.language in (None, "en"):
            self.narrate(passage)
        elif respond:
            guided = "Interaction style: continuous" not in self.latest_instructions
            if passage and (note := routing.retell_note(self.language, guided)):
                self.history.append({"role": "user", "content": f"{APP_NOTE}\n{note}"})
            self.respond()
        else:
            await self.send({"type": "turn_complete", "turn": self.turn})

    async def handle(self, msg: dict):
        kind = msg.get("type")
        if kind == "setup":
            self.tools = msg.get("tools", [])
            self.language = msg.get("language")
            self.route = routing.route(self.language, bool(msg.get("mixed")))
            self.latest_instructions = msg.get("instructions", "")
            self.instructions = self.latest_instructions + self.route.language_note
            if self.route.text_tools:
                self.instructions += routing.action_prompt(self.tools, self.language)
            log(f"session language {self.language or 'any'}: llm {self.route.llm}, stt {'fast' if self.route.fast_stt else 'turbo'}")
            await self.send({"type": "ready", "model": self.route.llm, "tts": synth.name})
            asyncio.create_task(self.warm_up())
        elif kind == "audio":
            await self.on_audio(msg.get("data", ""))
        elif kind == "audio_end":
            self.speech, self.voiced, self.in_speech = [], 0, False
            self.stream.reset()
        elif kind == "greet":
            self.wait_after_question = True
            self.history.append({"role": "user", "content": f"[Session start, not spoken by the listener.]\n{msg.get('text', '')}"})
            self.respond()
        elif kind == "text":
            self.drop_unanswered_greeting()
            log(f"typed: {msg.get('text', '')[:120]!r}")
            self.history.append({"role": "user", "content": msg.get("text", "")})
            await self.attach_armed(msg.get("text", "").split("\n\n[App note:")[0])
            self.wait_after_question = routing.TAPPED_PASSAGE in msg.get("text", "")
            self.searches = 0
            self.answer_forced = False
            self.tapped = routing.tapped_passage_number(msg.get("text", "")) if self.language not in (None, "en") else None
            if note := routing.tapped_passage_note(msg.get("text", ""), self.language):
                self.history.append({"role": "user", "content": f"{APP_NOTE}\n{note}"})
            self.respond()
        elif kind == "armed_notes":
            self.armed = [n for n in msg.get("notes", []) if isinstance(n, dict) and isinstance(n.get("text"), str)][:4]
        elif kind == "note":
            self.history.append({"role": "user", "content": f"{APP_NOTE}\n{msg.get('text', '')}"})
        elif kind == "instructions":
            self.update_instructions(msg.get("text", ""))
        elif kind == "tool_results":
            await self.on_tool_results(msg.get("results", []), bool(msg.get("respond", True)))
        elif kind == "interrupt":
            log(f"interrupt from app (busy {self.busy}, pending tools {len(self.pending_tools)})")
            if self.busy or self.pending_tools:
                self.cancel()
                self.history.append({"role": "user", "content": f"{APP_NOTE}\nThe listener interrupted you. Stop where you are and wait for what they say next."})

    async def close(self):
        self.cancel()
        await self.http.aclose()


async def serve(ws):
    session = Session(ws)
    try:
        async for raw in ws:
            await session.handle(json.loads(raw))
    except websockets.ConnectionClosed:
        pass
    finally:
        await session.close()


# After idle minutes under memory pressure the first transcription took 18.6 s (model paged out) versus ~0.7 s warm.
# whisper-server's own --vad got slower every call (198 ms at call 100, 953 ms at call 226), so it is off and Silero runs here.
async def keep_whisper_warm():
    silence = to_wav(np.zeros(RATE // 2, dtype=np.int16))
    async with httpx.AsyncClient(timeout=30) as http:
        while True:
            for url in {WHISPER_URL, WHISPER_FAST_URL} - {""}:
                try:
                    await http.post(f"{url}/inference", data={"response_format": "json", "language": "en"},
                                    files={"file": ("warm.wav", silence, "audio/wav")})
                except Exception:
                    pass
            await asyncio.sleep(90)


async def main():
    await asyncio.to_thread(synth.load)
    await asyncio.to_thread(vad.load)
    asyncio.create_task(keep_whisper_warm())
    async with websockets.serve(serve, HOST, PORT, max_size=8 * 1024 * 1024):
        log(f"local voice ready on ws://{HOST}:{PORT} (llm {routing.GENERAL_LLM}, indic llm {routing.INDIC_LLM}, tts {synth.name})")
        await asyncio.Future()


if __name__ == "__main__":
    asyncio.run(main())
