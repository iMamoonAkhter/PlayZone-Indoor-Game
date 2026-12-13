"""Sentence embeddings with three backends, tried in order:

1. "hf"     - Hugging Face Inference API feature-extraction (HF_EMBED_MODEL, needs HF_TOKEN)
2. "local"  - sentence-transformers running on this machine (optional install)
3. "hash"   - a dependency-free hashed bag-of-words/char-n-gram vectoriser, so the bot always works offline

All vectors are L2-normalised so inner product == cosine similarity.
"""
import hashlib
import logging
import re
import threading

import numpy as np

from ..config import get_settings

log = logging.getLogger("playzone.embeddings")
HASH_DIM = 1024
_local_model = None
_lock = threading.Lock()
_remote_failed_until = 0.0
_local_failed = False

# light normalisation so Roman Urdu spellings and English synonyms land near each other
SYNONYMS = {
    "khaali": "khali", "khali": "available free", "kitna": "price", "kitne": "price", "rate": "price",
    "charges": "price", "fee": "price", "cost": "price", "ghanta": "hour", "ghante": "hour", "baje": "time",
    "kal": "tomorrow", "aaj": "today", "kahan": "where location", "kidhar": "where location",
    "wapis": "refund", "wapas": "refund", "timing": "hours open", "timings": "hours open",
    "kaise": "how", "kese": "how", "booking": "book", "reserve": "book", "address": "location",
}


def _norm(v: np.ndarray) -> np.ndarray:
    v = np.asarray(v, dtype="float32")
    if v.ndim == 1:
        v = v[None, :]
    n = np.linalg.norm(v, axis=1, keepdims=True)
    n[n == 0] = 1
    return v / n


def expand(text: str) -> str:
    words = re.findall(r"[a-z0-9]+", text.lower())
    out = []
    for w in words:
        out.append(w)
        if w in SYNONYMS:
            out.append(SYNONYMS[w])
    return " ".join(out)


def hash_embed(texts: list[str]) -> np.ndarray:
    mat = np.zeros((len(texts), HASH_DIM), dtype="float32")
    for i, t in enumerate(texts):
        words = expand(t).split()
        feats = words + [f"{a}_{b}" for a, b in zip(words, words[1:])]
        for w in words:
            padded = f"#{w}#"
            feats += [padded[j:j + 3] for j in range(len(padded) - 2)] if len(w) > 3 else []
        for f in feats:
            h = int(hashlib.md5(f.encode()).hexdigest()[:8], 16)
            weight = 1.0 if "_" not in f and len(f) != 3 else 0.5
            mat[i, h % HASH_DIM] += weight
    return _norm(mat)


def _remote_embed(texts: list[str]) -> np.ndarray:
    from huggingface_hub import InferenceClient
    s = get_settings()
    client = InferenceClient(token=s.HF_TOKEN, timeout=s.HF_TIMEOUT_SECONDS)
    vecs = []
    for t in texts:
        out = np.asarray(client.feature_extraction(t[:2000], model=s.HF_EMBED_MODEL), dtype="float32")
        if out.ndim == 2:  # token embeddings -> mean pool
            out = out.mean(axis=0)
        elif out.ndim == 3:
            out = out[0].mean(axis=0)
        vecs.append(out)
    return _norm(np.vstack(vecs))


def _local_embed(texts: list[str]) -> np.ndarray:
    global _local_model, _local_failed
    if _local_failed:
        raise RuntimeError("local sentence-transformers not installed")
    with _lock:
        if _local_model is None:
            try:
                from sentence_transformers import SentenceTransformer  # optional dependency
            except ImportError:
                _local_failed = True
                raise
            _local_model = SentenceTransformer(get_settings().HF_EMBED_MODEL)
    return _norm(_local_model.encode(texts, normalize_embeddings=True))


def embed(texts: list[str], prefer: str | None = None) -> tuple[np.ndarray, str]:
    """Embed texts. If `prefer` is given, only that backend is used (so query and index match)."""
    global _remote_failed_until
    import time
    s = get_settings()
    order = [prefer] if prefer else ["hf", "local", "hash"]
    for backend in order:
        try:
            if backend == "hf":
                if not (s.HF_TOKEN and s.EMBED_USE_REMOTE) or time.time() < _remote_failed_until:
                    continue
                return _remote_embed(texts), "hf"
            if backend == "local":
                return _local_embed(texts), "local"
            if backend == "hash":
                return hash_embed(texts), "hash"
        except Exception as e:  # noqa: BLE001 - any failure -> next backend
            if backend == "hf":
                _remote_failed_until = time.time() + 120  # back off for 2 minutes
            log.info("embedding backend %s unavailable: %s", backend, str(e)[:160])
    if prefer and prefer != "hash":
        raise RuntimeError(f"embedding backend {prefer} unavailable")
    return hash_embed(texts), "hash"
