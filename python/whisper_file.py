#!/usr/bin/env python3
"""Transcribe an audio file with faster-whisper; NDJSON lines to stdout."""
from __future__ import annotations

import av_compat  # noqa: F401  # before faster_whisper (PyAV 19+)

import argparse
import json
import sys
from datetime import datetime, timezone


def emit(text: str) -> None:
    payload = {
        "type": "final",
        "text": text.strip(),
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
    print(json.dumps(payload), flush=True)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", default="base.en")
    parser.add_argument("audio_path")
    args = parser.parse_args()

    try:
        from faster_whisper import WhisperModel
    except ImportError as e:
        sys.stderr.write(f"Missing dependency: {e}\n")
        sys.exit(1)

    model = WhisperModel(args.model, device="cpu", compute_type="int8")
    segments, _info = model.transcribe(args.audio_path, vad_filter=True)

    for segment in segments:
        if segment.text.strip():
            emit(segment.text)


if __name__ == "__main__":
    main()