#!/usr/bin/env python3
"""Transcribe an audio file with faster-whisper; NDJSON lines to stdout."""
from __future__ import annotations

import av_compat  # noqa: F401  # before faster_whisper (PyAV 19+)

import argparse
import json
import sys
from datetime import datetime, timezone


def emit(text: str, language: str) -> None:
    payload = {
        "type": "final",
        "text": text.strip(),
        "language": language,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
    print(json.dumps(payload), flush=True)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", default="base.en")
    parser.add_argument("--language", default="auto", help="auto | en | hi")
    parser.add_argument("audio_path")
    args = parser.parse_args()
    language = "en" if args.model.endswith(".en") else args.language.lower()

    try:
        from faster_whisper import WhisperModel
    except ImportError as e:
        sys.stderr.write(f"Missing dependency: {e}\n")
        sys.exit(1)

    model = WhisperModel(args.model, device="cpu", compute_type="int8")
    segments, info = model.transcribe(
        args.audio_path,
        vad_filter=True,
        language=None if language not in ("en", "hi") else language,
    )
    detected = str(getattr(info, "language", "") or language)

    for segment in segments:
        if segment.text.strip():
            emit(segment.text, detected)


if __name__ == "__main__":
    main()