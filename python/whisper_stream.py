#!/usr/bin/env python3
"""
Stream microphone audio to Sarvam (cloud) or faster-whisper (local).
Emits newline-delimited JSON:
  { "type": "final", "text": "...", "language": "en"|"hi", "translation": "...",
    "provider": "sarvam"|"whisper", "timestamp": "..." }
translation is set only for local Whisper on Hindi windows (Sarvam codemix output
is searched as-is).

Each line is a multi-second window (default 10s), not a 1–2s shard.
Sarvam: the window is cut at the quietest moment near its end and silence is
trimmed before upload (billing is per second of audio).
Whisper: a short overlap is kept so boundary words survive, then de-duplicated.
If Sarvam fails (no internet, quota), that window falls back to local Whisper.
"""
from __future__ import annotations

import av_compat  # noqa: F401  # before faster_whisper (PyAV 19+)

import argparse
import io
import json
import os
import queue
import re
import sys
import threading
import time
import urllib.error
import urllib.request
import uuid
import wave
from datetime import datetime, timezone

SARVAM_STT_URL = "https://api.sarvam.ai/speech-to-text"

SAMPLE_RATE = 16000

# Biases the decoder toward sermon vocabulary without locking it to one message.
INITIAL_PROMPT = (
    "Spoken English sermon. Heavenly Father, Jesus Christ, Holy Spirit, "
    "Scripture, victory, transformation, heart, Amen."
)
BILINGUAL_PROMPT = (
    "Sermon in English and Hindi. Jesus Christ, यीशु मसीह, परमेश्वर, पवित्र आत्मा, "
    "Holy Spirit, बाइबल, वचन, Scripture, Amen, आमीन."
)

# Common Whisper silence hallucinations. Real sermon phrases are not in this list.
HALLUCINATION_PHRASES = (
    "thanks for watching",
    "thank you for watching",
    "please subscribe",
    "subtitles by",
    "amara.org",
    "transcribed by",
)


def emit(event_type: str, text: str, language: str = "", translation: str = "", provider: str = "") -> None:
    payload = {
        "type": event_type,
        "text": text.strip(),
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
    if language:
        payload["language"] = language
    if translation:
        payload["translation"] = translation.strip()
    if provider:
        payload["provider"] = provider
    # ASCII escapes: a Windows pipe defaults to cp1252 and would choke on Devanagari.
    print(json.dumps(payload), flush=True)


def normalize_words(text: str) -> list[str]:
    return re.findall(r"\w+", text.lower())


def is_junk(text: str) -> bool:
    t = text.strip()
    if len(t) < 2:
        return True
    if re.search(r"(.)\1{5,}", t):
        return True
    words = re.findall(r"[A-Za-z']+", t)
    if len(words) >= 5 and all(len(w) == 1 for w in words):
        return True
    letters = [ch for ch in t if ch.isalpha()]
    if len(letters) < 2:
        return True
    low = t.lower()
    return any(phrase in low for phrase in HALLUCINATION_PHRASES)


def segment_usable(segment: object) -> bool:
    text = str(getattr(segment, "text", "") or "").strip()
    if is_junk(text):
        return False
    no_speech = float(getattr(segment, "no_speech_prob", 0.0) or 0.0)
    avg_logprob = float(getattr(segment, "avg_logprob", 0.0) or 0.0)
    compression = float(getattr(segment, "compression_ratio", 0.0) or 0.0)
    if no_speech > 0.6 and avg_logprob < -0.8:
        return False
    if avg_logprob < -1.1:
        return False
    if compression > 2.4:
        return False
    return True


def strip_repeated_prefix(previous: str, current: str) -> str:
    """Drop a word-for-word repeat of the end of the previous window."""
    prev = normalize_words(previous)
    tokens = current.split()
    if not prev or not tokens:
        return current.strip()

    curr: list[str] = []
    token_word_counts: list[int] = []
    for tok in tokens:
        words = normalize_words(tok)
        token_word_counts.append(len(words))
        curr.extend(words)

    max_k = min(len(prev), len(curr), 24)
    cut = 0
    for k in range(max_k, 2, -1):
        if prev[-k:] == curr[:k]:
            cut = k
            break
    if cut == 0:
        return current.strip()

    consumed = 0
    idx = 0
    for idx, count in enumerate(token_word_counts):
        consumed += count
        if consumed >= cut:
            idx += 1
            break
    return " ".join(tokens[idx:]).strip()


def wav_bytes(audio) -> bytes:
    import numpy as np

    pcm = (np.clip(audio, -1.0, 1.0) * 32767).astype("<i2").tobytes()
    out = io.BytesIO()
    with wave.open(out, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SAMPLE_RATE)
        w.writeframes(pcm)
    return out.getvalue()


def sarvam_transcribe(audio, api_key: str, model: str, mode: str, language_code: str, keyterms: list[str]) -> tuple[str, str]:
    boundary = uuid.uuid4().hex
    fields = {"model": model, "mode": mode, "language_code": language_code}
    if keyterms:
        fields["keyterms"] = json.dumps(keyterms, ensure_ascii=False)

    body = io.BytesIO()
    for name, value in fields.items():
        body.write(f"--{boundary}\r\nContent-Disposition: form-data; name=\"{name}\"\r\n\r\n".encode())
        body.write(value.encode("utf-8"))
        body.write(b"\r\n")
    body.write(
        f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"window.wav\"\r\n"
        "Content-Type: audio/wav\r\n\r\n".encode()
    )
    body.write(wav_bytes(audio))
    body.write(f"\r\n--{boundary}--\r\n".encode())

    req = urllib.request.Request(
        SARVAM_STT_URL,
        data=body.getvalue(),
        method="POST",
        headers={
            "api-subscription-key": api_key,
            "Content-Type": f"multipart/form-data; boundary={boundary}",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=25) as res:
            payload = json.loads(res.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        detail = e.read().decode("utf-8", "replace")[:300]
        raise RuntimeError(f"Sarvam HTTP {e.code}: {detail}") from e
    text = re.sub(r"\s+", " ", str(payload.get("transcript") or "")).strip()
    code = str(payload.get("language_code") or "")
    return text, code.split("-")[0].lower() if code else ""


def speech_only(audio, vad_fn):
    """Concatenate the voiced parts of a window; None when there is (almost) no speech."""
    import numpy as np

    if vad_fn is None:
        rms = float(np.sqrt(np.mean(np.square(audio)))) if len(audio) else 0.0
        return audio if rms >= 0.003 else None
    spans = vad_fn(audio)
    voiced = sum(s["end"] - s["start"] for s in spans)
    if voiced < SAMPLE_RATE * 0.8:
        return None
    pad = int(SAMPLE_RATE * 0.15)
    parts = [audio[max(0, s["start"] - pad) : min(len(audio), s["end"] + pad)] for s in spans]
    return np.concatenate(parts)


def pause_cut(audio, min_samples: int, pause_seconds: float = 0.35):
    """Middle of the first pause after min_samples, or None while the speaker is still mid-sentence."""
    import numpy as np

    frame = int(SAMPLE_RATE * 0.1)
    n = len(audio) // frame
    if n < 5:
        return None
    rms = np.sqrt(np.mean(np.square(audio[: n * frame].reshape(n, frame)), axis=1))
    noise, speech = float(np.percentile(rms, 20)), float(np.percentile(rms, 90))
    if speech < 0.004:
        return None  # all silence; the caller drops it once the window is full
    threshold = max(0.003, noise + 0.3 * (speech - noise))
    need = max(2, int(pause_seconds / 0.1))
    start = min_samples // frame
    run = 0
    for i in range(start, n):
        run = run + 1 if rms[i] < threshold else 0
        if run >= need:
            return (i - run // 2) * frame
    return None


def quietest_cut(audio, search_seconds: float = 3.0) -> int:
    """Index of the quietest 250 ms in the last few seconds, so words are not split."""
    import numpy as np

    frame = int(SAMPLE_RATE * 0.25)
    hop = int(SAMPLE_RATE * 0.05)
    start = max(0, len(audio) - int(SAMPLE_RATE * search_seconds))
    best_i, best_e = len(audio), float("inf")
    for i in range(start, len(audio) - frame, hop):
        e = float(np.mean(np.square(audio[i : i + frame])))
        if e < best_e:
            best_i, best_e = i + frame // 2, e
    return best_i


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", default="base.en")
    parser.add_argument("--device-index", type=int, default=-1)
    parser.add_argument("--window-seconds", type=float, default=10.0)
    parser.add_argument("--overlap-seconds", type=float, default=2.0)
    parser.add_argument("--min-seconds", type=float, default=4.0, help="Sarvam: earliest a clip is sent at a pause")
    parser.add_argument("--language", default="auto", help="auto | en | hi")
    parser.add_argument("--no-translate", action="store_true", help="skip the English pass for Hindi")
    parser.add_argument("--provider", default="whisper", help="sarvam | whisper")
    parser.add_argument("--sarvam-model", default="saaras:v4")
    parser.add_argument("--sarvam-mode", default="codemix")
    parser.add_argument("--sarvam-language", default="unknown")
    parser.add_argument("--keyterms", default="[]", help="JSON list of words to bias Sarvam toward")
    args = parser.parse_args()

    sarvam_key = os.environ.get("SARVAM_API_KEY", "").strip()
    use_sarvam = args.provider.lower() == "sarvam" and bool(sarvam_key)
    if args.provider.lower() == "sarvam" and not sarvam_key:
        sys.stderr.write("SARVAM_API_KEY not visible to Python; using local Whisper.\n")
    try:
        keyterms = [str(k) for k in json.loads(args.keyterms)][:50]
    except ValueError:
        keyterms = []

    # English-only checkpoints cannot hear Hindi.
    language = "en" if args.model.endswith(".en") else args.language.lower()
    if language not in ("auto", "en", "hi"):
        language = "auto"

    window_seconds = min(30.0, max(3.0, args.window_seconds))
    min_seconds = min(window_seconds, max(2.0, args.min_seconds))
    # Sarvam cuts at a pause instead, so no audio is billed twice.
    overlap_seconds = 0.0 if use_sarvam else min(window_seconds / 2, max(0.0, args.overlap_seconds))

    try:
        import numpy as np
        import sounddevice as sd
    except ImportError as e:
        sys.stderr.write(f"Missing dependency: {e}\nRun: pip install -r python/requirements.txt\n")
        sys.exit(1)

    vad_fn = None
    try:
        from faster_whisper.vad import VadOptions, get_speech_timestamps

        vad_options = VadOptions(min_silence_duration_ms=400, speech_pad_ms=100)
        vad_fn = lambda a: get_speech_timestamps(a, vad_options)  # noqa: E731
    except Exception as ex:  # older faster-whisper or blocked onnxruntime
        sys.stderr.write(f"VAD unavailable ({ex}); using a loudness check for silence.\n")

    whisper_model = None

    def get_whisper():
        nonlocal whisper_model
        if whisper_model is None:
            from faster_whisper import WhisperModel

            whisper_model = WhisperModel(args.model, device="cpu", compute_type="int8")
        return whisper_model

    try:
        if not use_sarvam:
            get_whisper()
    except ImportError as e:
        err = str(e)
        sys.stderr.write(f"Missing dependency: {err}\n")
        if "application control" in err.lower() or "dll load failed" in err.lower():
            sys.stderr.write(
                "Windows App Control blocked a native module (common with faster-whisper).\n"
                "Fix: Windows Security → Smart App Control → Off (one-way), or use WSL:\n"
                "  wsl --install && in WSL: pip install -r python/requirements.txt\n"
                "  Set TRANSCRIPTION_MODE=wsl in .env and restart the API.\n"
            )
        else:
            sys.stderr.write("Run: pip install -r python/requirements.txt\n")
        sys.exit(1)

    audio_q: queue.Queue = queue.Queue()
    device = args.device_index if args.device_index >= 0 else None
    window_samples = int(SAMPLE_RATE * window_seconds)
    min_samples = int(SAMPLE_RATE * min_seconds)
    overlap_samples = int(SAMPLE_RATE * overlap_seconds)

    def callback(indata, _frames, _time_info, status):
        if status:
            sys.stderr.write(str(status) + "\n")
        audio_q.put(indata.copy())

    stream = sd.InputStream(
        samplerate=SAMPLE_RATE,
        channels=1,
        dtype="float32",
        blocksize=int(SAMPLE_RATE * 0.5),
        device=device,
        callback=callback,
    )

    buffer: list = []
    previous_text = ""
    previous_translation = ""
    stop = threading.Event()

    def decode(audio: np.ndarray, task: str, lang: str | None, prompt: str) -> tuple[str, str]:
        segments, info = get_whisper().transcribe(
            audio,
            language=lang,
            task=task,
            vad_filter=True,
            beam_size=5,
            temperature=0.0,
            condition_on_previous_text=False,
            initial_prompt=prompt,
        )
        parts = []
        for segment in segments:
            if not segment_usable(segment):
                continue
            piece = str(segment.text).strip()
            if piece:
                parts.append(piece)
        text = re.sub(r"\s+", " ", " ".join(parts)).strip()
        return text, str(getattr(info, "language", "") or lang or "")

    def transcribe_window(audio: np.ndarray) -> tuple[str, str, str]:
        base = INITIAL_PROMPT if language == "en" else BILINGUAL_PROMPT
        prompt = f"{base} {previous_text[-180:]}" if previous_text else base
        text, detected = decode(audio, "transcribe", None if language == "auto" else language, prompt)
        if previous_text:
            text = strip_repeated_prefix(previous_text, text)
        if not text or is_junk(text):
            return "", "", ""

        translation = ""
        if detected == "hi" and not args.no_translate:
            translation, _ = decode(audio, "translate", "hi", INITIAL_PROMPT)
            if previous_translation:
                translation = strip_repeated_prefix(previous_translation, translation)
            if is_junk(translation):
                translation = ""
        return text, detected, translation

    sarvam_failures = 0

    def transcribe_sarvam(audio: np.ndarray) -> tuple[str, str]:
        text, detected = sarvam_transcribe(
            audio, sarvam_key, args.sarvam_model, args.sarvam_mode, args.sarvam_language, keyterms
        )
        if previous_text:
            text = strip_repeated_prefix(previous_text, text)
        return ("", "") if not text or is_junk(text) else (text, detected)

    def worker():
        nonlocal previous_text, previous_translation, sarvam_failures
        while not stop.is_set():
            try:
                block = audio_q.get(timeout=0.5)
                buffer.append(block)
                total = sum(len(b) for b in buffer)
                if use_sarvam:
                    # Send at the first pause after a few seconds, so lines appear while the pastor speaks.
                    if total < min_samples:
                        continue
                    audio = np.concatenate(buffer, axis=0).flatten()
                    cut = pause_cut(audio, min_samples)
                    if cut is None:
                        if total < window_samples:
                            continue
                        cut = quietest_cut(audio)
                    buffer.clear()
                    if cut < len(audio):
                        buffer.append(audio[cut:].reshape(-1, 1))
                    audio = audio[:cut]
                elif total < window_samples:
                    continue
                else:
                    audio = np.concatenate(buffer, axis=0).flatten()
                    buffer.clear()
                if not use_sarvam and overlap_samples > 0 and len(audio) > overlap_samples:
                    buffer.append(audio[-overlap_samples:].reshape(-1, 1))

                voiced = speech_only(audio, vad_fn)
                if voiced is None:
                    continue

                text, detected, translation, provider = "", "", "", "whisper"
                if use_sarvam:
                    try:
                        text, detected = transcribe_sarvam(voiced)
                        provider = "sarvam"
                        if sarvam_failures:
                            sys.stderr.write("Sarvam reachable again.\n")
                        sarvam_failures = 0
                    except Exception as ex:
                        sarvam_failures += 1
                        sys.stderr.write(f"Sarvam failed ({ex}); local Whisper for this window.\n")
                        text, detected, translation = transcribe_window(voiced)
                else:
                    text, detected, translation = transcribe_window(audio)
                if text:
                    emit("final", text, detected, translation, provider)
                    previous_text = text
                    previous_translation = translation
            except queue.Empty:
                continue
            except Exception as ex:
                sys.stderr.write(f"transcribe error: {ex}\n")

    t = threading.Thread(target=worker, daemon=True)
    stream.start()
    t.start()
    engine = f"sarvam {args.sarvam_model}/{args.sarvam_mode}" if use_sarvam else f"whisper {args.model}"
    sys.stderr.write(
        f"server mic clip={min_seconds:.0f}-{window_seconds:.0f}s overlap={overlap_seconds:.0f}s engine={engine}"
        f" language={language}\n"
    )

    try:
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        pass
    finally:
        stop.set()
        stream.stop()
        stream.close()


if __name__ == "__main__":
    main()
