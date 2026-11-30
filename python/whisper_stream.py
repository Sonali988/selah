#!/usr/bin/env python3
"""
Stream microphone audio through faster-whisper.
Emits newline-delimited JSON: { "type": "partial"|"final", "text": "...", "timestamp": "..." }
"""
from __future__ import annotations

import av_compat  # noqa: F401  # before faster_whisper (PyAV 19+)

import argparse
import json
import queue
import sys
import threading
import time
from datetime import datetime, timezone

SAMPLE_RATE = 16000
BLOCK_SECONDS = 1.5


def emit(event_type: str, text: str) -> None:
    payload = {
        "type": event_type,
        "text": text.strip(),
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
    print(json.dumps(payload), flush=True)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", default="base.en")
    parser.add_argument("--device-index", type=int, default=-1)
    args = parser.parse_args()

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
    stop = threading.Event()

    def worker():
        while not stop.is_set():
            try:
                block = audio_q.get(timeout=0.5)
                buffer.append(block)
                total = sum(len(b) for b in buffer)
                if total < SAMPLE_RATE * BLOCK_SECONDS:
                    continue
                audio = np.concatenate(buffer, axis=0).flatten()
                buffer.clear()
                segments, _info = model.transcribe(audio, vad_filter=True)
                text = " ".join(s.text for s in segments).strip()
                if text:
                    emit("final", text)
            except queue.Empty:
                continue
            except Exception as ex:
                sys.stderr.write(f"transcribe error: {ex}\n")

    t = threading.Thread(target=worker, daemon=True)
    stream.start()
    t.start()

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