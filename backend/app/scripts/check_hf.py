"""Check which chat model works with YOUR Hugging Face token, and optionally save it to .env.

    python -m app.scripts.check_hf           # test the candidates, print the results
    python -m app.scripts.check_hf --write   # also set HF_CHAT_MODEL in backend/.env to the first that works

The token is read from backend/.env (HF_TOKEN) and is never printed.
"""
import re
import sys

from ..config import BASE_DIR, get_settings

CANDIDATES = [
    # the tiny models requested first...
    "Qwen/Qwen2.5-0.5B-Instruct",
    "HuggingFaceTB/SmolLM2-360M-Instruct",
    "HuggingFaceTB/SmolLM2-1.7B-Instruct",
    "Qwen/Qwen2.5-1.5B-Instruct",
    # ...then the smallest instruct models that HF Inference Providers actually serve
    "meta-llama/Llama-3.2-3B-Instruct",
    "meta-llama/Llama-3.1-8B-Instruct",
]


def main():
    s = get_settings()
    if not s.HF_TOKEN:
        print("HF_TOKEN is empty in backend/.env - paste your token there first.")
        return 1
    from huggingface_hub import InferenceClient
    working = None
    for m in CANDIDATES:
        try:
            out = InferenceClient(model=m, token=s.HF_TOKEN, timeout=30).chat_completion(
                messages=[{"role": "user", "content": "Reply with the single word: ready"}], max_tokens=5, temperature=0.2)
            print(f"OK    {m}  ->  {out.choices[0].message.content.strip()[:30]!r}")
            working = working or m
        except Exception as e:  # noqa: BLE001
            print(f"FAIL  {m}  ->  {str(e).splitlines()[0][:110]}")
    try:
        from huggingface_hub import InferenceClient as IC
        vec = IC(token=s.HF_TOKEN, timeout=30).feature_extraction("hello", model=s.HF_EMBED_MODEL)
        print(f"OK    embeddings {s.HF_EMBED_MODEL} (dim {len(vec[-1]) if hasattr(vec[0], '__len__') else len(vec)})")
    except Exception as e:  # noqa: BLE001
        print(f"FAIL  embeddings {s.HF_EMBED_MODEL} -> {str(e).splitlines()[0][:110]} (local/offline fallback will be used)")
    if not working:
        print("\nNo chat model answered. The chatbot still works with template + FAQ answers.")
        return 1
    print(f"\nFirst working model: {working}")
    if "--write" in sys.argv:
        env = BASE_DIR / ".env"
        text = env.read_text("utf-8") if env.exists() else ""
        if re.search(r"^HF_CHAT_MODEL=.*$", text, flags=re.M):
            text = re.sub(r"^HF_CHAT_MODEL=.*$", f"HF_CHAT_MODEL={working}", text, flags=re.M)
        else:
            text += f"\nHF_CHAT_MODEL={working}\n"
        env.write_text(text, "utf-8")
        print("Saved HF_CHAT_MODEL to backend/.env - restart the backend.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
