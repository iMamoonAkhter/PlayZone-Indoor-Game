"""Knowledge base: chunks FAQs, policy, page content and uploaded documents, embeds them and stores
the vectors in a FAISS index persisted to backend/data/index/. Prices and live availability are
deliberately NOT indexed - those always come from the database at question time."""
import json
import logging
import re
import threading
import time
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from sqlalchemy import select

from ..config import get_settings
from ..db import SessionLocal
from ..models import FAQ, KBDocument
from . import embeddings, site

log = logging.getLogger("playzone.kb")

try:
    import faiss  # type: ignore
except Exception:  # noqa: BLE001
    faiss = None


@dataclass
class Chunk:
    id: int
    source: str      # faq | policy | content | doc
    title: str
    text: str
    answer: str = ""  # for FAQ chunks: the answer on its own (used for direct fallback replies)


class KnowledgeIndex:
    def __init__(self):
        self.lock = threading.RLock()
        self.chunks: list[Chunk] = []
        self.backend = "hash"
        self.index = None
        self.vectors: np.ndarray | None = None
        self.dirty = True
        self.built_at: float | None = None
        self._rebuild_thread: threading.Thread | None = None

    # ------------------------------------------------------------ building
    @staticmethod
    def collect_chunks(db) -> list[Chunk]:
        chunks: list[Chunk] = []

        def add(source, title, text, answer=""):
            text = re.sub(r"\s+", " ", text).strip()
            if text:
                chunks.append(Chunk(len(chunks), source, title, text, answer))

        for f in db.scalars(select(FAQ).where(FAQ.is_active.is_(True))):
            add("faq", f.question, f"Q: {f.question}\nA: {f.answer}", f.answer)
        pol = site.get_group(db, "policy")
        for key, title in (("advance", "Advance payment policy"), ("cancellation", "Cancellation policy"),
                           ("refund", "Refund policy"), ("rules", "Arena rules")):
            if pol.get(key):
                add("policy", title, f"{title}: {pol[key]}", pol[key])
        c = site.get_group(db, "content")
        add("content", "About Play Zone", c.get("about", ""), c.get("about", ""))
        add("content", "Facilities", f"Facilities: {c.get('facilities', '')}", c.get("facilities", ""))
        add("content", "What to bring", f"What to bring: {c.get('what_to_bring', '')}", c.get("what_to_bring", ""))
        for o in c.get("offers", []):
            add("content", o.get("title", ""), f"{o.get('title')}: {o.get('text')}", o.get("text", ""))
        for o in c.get("why", []):
            add("content", o.get("title", ""), f"Why Play Zone - {o.get('title')}: {o.get('text')}", o.get("text", ""))
        for p in c.get("corporate_packages", []):
            add("content", p.get("name", ""), f"Corporate package {p.get('name')}: {p.get('text')}", p.get("text", ""))
        docs_dir = get_settings().kb_docs_dir
        for d in db.scalars(select(KBDocument)):
            path = docs_dir / d.filename
            txt = read_document(path)
            for i, piece in enumerate(split_text(txt)):
                add("doc", f"{d.original_name} (part {i + 1})", piece, piece)
        return chunks

    def rebuild(self) -> dict:
        with SessionLocal() as db:
            chunks = self.collect_chunks(db)
        texts = [c.text for c in chunks] or ["Play Zone"]
        vecs, backend = embeddings.embed(texts)
        with self.lock:
            self.chunks, self.backend, self.vectors = chunks, backend, vecs
            self.index = None
            if faiss is not None:
                idx = faiss.IndexFlatIP(vecs.shape[1])
                idx.add(vecs)
                self.index = idx
            self.dirty = False
            self.built_at = time.time()
            self._persist()
        log.info("knowledge index rebuilt: %d chunks, backend=%s", len(chunks), backend)
        return self.status()

    def _persist(self):
        d = get_settings().index_dir
        d.mkdir(parents=True, exist_ok=True)
        (d / "chunks.json").write_text(json.dumps([c.__dict__ for c in self.chunks], ensure_ascii=False), "utf-8")
        (d / "meta.json").write_text(json.dumps({"backend": self.backend, "built_at": self.built_at,
                                                 "engine": "faiss" if self.index is not None else "numpy"}), "utf-8")
        if self.index is not None:
            faiss.write_index(self.index, str(d / "index.faiss"))
        np.save(d / "vectors.npy", self.vectors)

    def load(self) -> bool:
        d = get_settings().index_dir
        try:
            meta = json.loads((d / "meta.json").read_text("utf-8"))
            self.chunks = [Chunk(**c) for c in json.loads((d / "chunks.json").read_text("utf-8"))]
            self.vectors = np.load(d / "vectors.npy")
            self.backend = meta["backend"]
            self.built_at = meta.get("built_at")
            self.index = faiss.read_index(str(d / "index.faiss")) if faiss is not None and (d / "index.faiss").exists() else None
            self.dirty = False
            return True
        except Exception:  # noqa: BLE001
            return False

    def mark_dirty(self, background: bool = True):
        """Called whenever the admin changes FAQs, documents, policy or content."""
        self.dirty = True
        if background:
            if self._rebuild_thread and self._rebuild_thread.is_alive():
                return
            self._rebuild_thread = threading.Thread(target=self._safe_rebuild, daemon=True)
            self._rebuild_thread.start()

    def _safe_rebuild(self):
        try:
            self.rebuild()
        except Exception as e:  # noqa: BLE001
            log.warning("index rebuild failed: %s", e)

    def ensure_ready(self):
        if self.dirty or not self.chunks:
            if not self.chunks and self.load() and not self.dirty:
                return
            self.rebuild()

    # ------------------------------------------------------------ search
    def search(self, query: str, k: int = 4) -> list[tuple[Chunk, float]]:
        self.ensure_ready()
        with self.lock:
            if not self.chunks:
                return []
            try:
                qv, _ = embeddings.embed([query], prefer=self.backend)
            except RuntimeError:
                # index backend unavailable right now (e.g. HF down): score with the offline vectoriser
                qv = embeddings.hash_embed([query])
                cv = embeddings.hash_embed([c.text for c in self.chunks])
                scores = (cv @ qv[0])
                order = np.argsort(-scores)[:k]
                return [(self.chunks[i], float(scores[i])) for i in order]
            if self.index is not None:
                scores, ids = self.index.search(qv, min(k, len(self.chunks)))
                return [(self.chunks[i], float(s)) for s, i in zip(scores[0], ids[0]) if i >= 0]
            scores = self.vectors @ qv[0]
            order = np.argsort(-scores)[:k]
            return [(self.chunks[i], float(scores[i])) for i in order]

    def status(self) -> dict:
        return {"chunks": len(self.chunks), "backend": self.backend, "dirty": self.dirty,
                "engine": "faiss" if self.index is not None else "numpy", "built_at": self.built_at,
                "sources": {s: sum(1 for c in self.chunks if c.source == s) for s in ("faq", "policy", "content", "doc")}}


def read_document(path: Path) -> str:
    if not path.exists():
        return ""
    if path.suffix.lower() == ".pdf":
        try:
            from pypdf import PdfReader
            return "\n".join((p.extract_text() or "") for p in PdfReader(str(path)).pages)
        except Exception:  # noqa: BLE001
            return ""
    return path.read_text("utf-8", errors="ignore")


def split_text(text: str, size: int = 700, overlap: int = 120) -> list[str]:
    text = re.sub(r"[ \t]+", " ", text).strip()
    if not text:
        return []
    paras = [p.strip() for p in re.split(r"\n\s*\n", text) if p.strip()]
    out, cur = [], ""
    for p in paras:
        if len(cur) + len(p) + 1 <= size:
            cur = f"{cur}\n{p}".strip()
            continue
        if cur:
            out.append(cur)
        while len(p) > size:
            out.append(p[:size])
            p = p[size - overlap:]
        cur = p
    if cur:
        out.append(cur)
    return out


kb_index = KnowledgeIndex()
