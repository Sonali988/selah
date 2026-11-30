#!/usr/bin/env python3
"""Embed text with sentence-transformers; prints JSON to stdout."""
from __future__ import annotations

import argparse
import json
import sys


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", default="all-MiniLM-L6-v2")
    parser.add_argument("texts", nargs="*", help="Texts to embed")
    args = parser.parse_args()

    try:
        from sentence_transformers import SentenceTransformer
    except ImportError:
        print(json.dumps({"error": "sentence-transformers not installed", "embeddings": []}))
        sys.exit(1)

    if not args.texts:
        args.texts = [line.strip() for line in sys.stdin if line.strip()]

    model = SentenceTransformer(args.model)
    embeddings = model.encode(args.texts, normalize_embeddings=True)
    payload = {"embeddings": [e.tolist() for e in embeddings]}
    print(json.dumps(payload))


if __name__ == "__main__":
    main()