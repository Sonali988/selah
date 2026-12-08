#!/usr/bin/env python3
"""
Stream microphone audio through faster-whisper.
Emits newline-delimited JSON: { "type": "partial"|"final", "text": "...", "timestamp": "..." }

Each line is a multi-second window (default 10s), not a 1–2s shard. A short
overlap is kept so words on the boundary are not cut off, then stripped if the
next window repeats them.
"""
from __future__ import annotations

import av_compat  # noqa: F401  # before faster_whisper (PyAV 19+)

import argparse
import json
import queue
import re
import sys
import threading
import time
from datetime import datetime, timezone

SAMPLE_RATE = 16000

# Biases the decoder toward sermon vocabulary without locking it to one message.
INITIAL_PROMPT = (
    "Spoken English sermon. Heavenly Father, Jesus Christ, Holy Spirit, "
    "Scripture, victory, transformation, heart, Amen."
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


def emit(event_type: str, text: str) -> None:
    payload = {
        "type": event_type,
        "text": text.strip(),
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
    print(json.dumps(payload), flush=True)


def normalize_words(text: str) -> list[str]:
    return re.findall(r"[a-z0-9']+", text.lower())


def is_junk(text: str) -> bool:
    t = text.strip()
    if len(t) < 2:
        return True
    if re.search(r"(.)\1{5,}", t):
        return True
    words = re.findall(r"[A-Za-z']+", t)
    if len(words) >= 5 and all(len(w) == 1 for w in words):
        return True
    letters = re.sub(r"[^A-Za-z]", "", t)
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


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", default="base.en")
    parser.add_argument("--device-index", type=int, default=-1)
    parser.add_argument("--window-seconds", type=float, default=10.0)
    parser.add_argument("--overlap-seconds", type=float, default=2.0)
    args = parser.parse_args()

    window_seconds = min(30.0, max(6.0, args.window_seconds))
    overlap_seconds = min(window_seconds / 2, max(0.0, args.overlap_seconds))

    try:
        import numpy as np
        import sounddevice as sd
        from faster_whisper import WhisperModel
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

    model = WhisperModel(args.model, device="cpu", compute_type="int8")
    audio_q: queue.Queue = queue.Queue()
    device = args.device_index if args.device_index >= 0 else None
    window_samples = int(SAMPLE_RATE * window_seconds)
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
    stop = threading.Event()

    def transcribe_window(audio: np.ndarray) -> str:
        prompt = INITIAL_PROMPT
        if previous_text:
            prompt = f"{INITIAL_PROMPT} {previous_text[-180:]}"
        segments, _info = model.transcribe(
            audio,
            language="en",
            task="transcribe",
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
        if previous_text:
            text = strip_repeated_prefix(previous_text, text)
        if not text or is_junk(text):
            return ""
        return text

    def worker():
        nonlocal previous_text
        while not stop.is_set():
            try:
                block = audio_q.get(timeout=0.5)
                buffer.append(block)
                total = sum(len(b) for b in buffer)
                if total < window_samples:
                    continue
                audio = np.concatenate(buffer, axis=0).flatten()
                if overlap_samples > 0 and len(audio) > overlap_samples:
                    tail = audio[-overlap_samples:].reshape(-1, 1)
                    buffer.clear()
                    buffer.append(tail)
                else:
                    buffer.clear()
                text = transcribe_window(audio)
                if text:
                    emit("final", text)
                    previous_text = text
            except queue.Empty:
                continue
            except Exception as ex:
                sys.stderr.write(f"transcribe error: {ex}\n")

    t = threading.Thread(target=worker, daemon=True)
    stream.start()
    t.start()
    sys.stderr.write(
        f"server mic window={window_seconds:.0f}s overlap={overlap_seconds:.0f}s model={args.model}\n"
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
