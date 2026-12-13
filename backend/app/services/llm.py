"""Hugging Face chat completion through huggingface_hub.InferenceClient.

The configured model (HF_CHAT_MODEL) is tried first, then HF_CHAT_MODEL_FALLBACKS. The first model that
answers is remembered. Any failure (no token, network, 429 rate limit, model not served) returns None so the
chatbot falls back to template / FAQ answers - it never breaks.
"""
import logging
import time

from ..config import get_settings

log = logging.getLogger("playzone.llm")

SYSTEM_PROMPT = (
    "You are PlayZone AI, the booking assistant of Play Zone, an indoor cricket arena in Johar Town, Lahore. "
    "Answer ONLY from the FACTS and CONTEXT given to you. Keep the answer under 80 words, friendly and clear. "
    "Never invent prices, times, slots, discounts or policies. If the FACTS and CONTEXT do not answer the question, "
    "reply exactly: I'm not sure - please call 0331 7776024. You cannot make bookings yourself; tell people to use "
    "the Book a Slot page. If the user writes in Roman Urdu, you may reply in simple Roman Urdu or English."
)

_state = {"working_model": None, "last_error": "", "failed_until": 0.0, "last_ok": None}


def status() -> dict:
    s = get_settings()
    return {"configured_model": s.HF_CHAT_MODEL, "working_model": _state["working_model"],
            "has_token": bool(s.HF_TOKEN), "enabled": bool(s.CHAT_USE_LLM), "last_error": _state["last_error"],
            "last_ok": _state["last_ok"]}


def _call(model: str, messages: list[dict], max_tokens: int) -> str:
    from huggingface_hub import InferenceClient
    s = get_settings()
    client = InferenceClient(model=model, token=s.HF_TOKEN, timeout=s.HF_TIMEOUT_SECONDS)
    out = client.chat_completion(messages=messages, max_tokens=max_tokens, temperature=0.2, top_p=0.9)
    return (out.choices[0].message.content or "").strip()


def generate(facts: str, context: str, question: str, max_tokens: int = 160) -> tuple[str | None, str | None]:
    """Returns (answer, model) or (None, None) if no model is reachable."""
    s = get_settings()
    if not (s.HF_TOKEN and s.CHAT_USE_LLM) or time.time() < _state["failed_until"]:
        return None, None
    messages = [
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "user", "content": f"FACTS (live from the database):\n{facts or '-'}\n\nCONTEXT (knowledge base):\n"
                                    f"{context or '-'}\n\nQUESTION: {question}"},
    ]
    models = s.chat_models
    if _state["working_model"] in models:
        models = [_state["working_model"]] + [m for m in models if m != _state["working_model"]]
    rate_limited = False
    for model in models:
        try:
            text = _call(model, messages, max_tokens)
            if text:
                _state.update(working_model=model, last_error="", last_ok=time.time())
                return text, model
        except Exception as e:  # noqa: BLE001
            msg = str(e)[:200]
            _state["last_error"] = f"{model}: {msg}"
            log.info("HF model %s failed: %s", model, msg)
            if "429" in msg or "rate" in msg.lower():
                rate_limited = True
                break
            if "401" in msg or "Invalid credentials" in msg or "Unauthorized" in msg:
                break
    _state["failed_until"] = time.time() + (120 if rate_limited else 60)
    return None, None
