"""PyAV 19+ removed metadata_errors=; faster-whisper still passes it. Patch before decode."""
from __future__ import annotations

import av

_original_open = av.open


def _open_compat(*args, **kwargs):
    kwargs.pop("metadata_errors", None)
    return _original_open(*args, **kwargs)


av.open = _open_compat  # type: ignore[method-assign, assignment]