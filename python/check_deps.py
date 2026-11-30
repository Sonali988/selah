#!/usr/bin/env python3
"""Verify transcription dependencies; prints JSON to stdout."""
from __future__ import annotations

import json
import platform
import sys


def try_import(name: str, import_stmt: str) -> dict:
    try:
        exec(import_stmt, {})
        return {"name": name, "ok": True}
    except Exception as e:  # noqa: BLE001
        msg = str(e)
        hint = None
        lower = msg.lower()
        if "application control" in lower or "dll load failed" in lower:
            hint = (
                "Windows blocked a native DLL (Smart App Control / WDAC). "
                "Turn off Smart App Control in Windows Security, allow Python in App Control, "
                "use python.org (not Store), or set TRANSCRIPTION_MODE=wsl in .env."
            )
        return {"name": name, "ok": False, "error": msg, "hint": hint}


def check_pyav_faster_whisper() -> dict:
    """faster-whisper decodes via PyAV (patched in av_compat for PyAV 19+)."""
    try:
        import av_compat  # noqa: F401
        import av

        try:
            av.open("__sermon_assistant_pyav_probe__.mp3", mode="r")
        except OSError:
            pass
        except av.AVError:
            pass
        return {"name": "pyav_decode", "ok": True}
    except Exception as e:  # noqa: BLE001
        return {"name": "pyav_decode", "ok": False, "error": str(e)}


def main() -> None:
    checks = [
        try_import("numpy", "import numpy"),
        try_import("ctranslate2", "import ctranslate2"),
        try_import("faster_whisper", "from faster_whisper import WhisperModel"),
        try_import("sounddevice", "import sounddevice"),
        check_pyav_faster_whisper(),
        try_import("sentence_transformers", "from sentence_transformers import SentenceTransformer"),
    ]
    required = {"numpy", "ctranslate2", "faster_whisper", "sounddevice", "pyav_decode"}
    ok = all(c["ok"] for c in checks if c["name"] in required)
    payload = {
        "ok": ok,
        "platform": platform.platform(),
        "python": sys.version,
        "checks": checks,
    }
    print(json.dumps(payload))


if __name__ == "__main__":
    main()