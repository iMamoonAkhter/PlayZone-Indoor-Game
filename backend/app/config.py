"""Application settings, loaded from environment variables / backend/.env."""
from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent.parent  # backend/


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=BASE_DIR / ".env", env_file_encoding="utf-8", extra="ignore")

    # Database: SQLite for local development, PostgreSQL in production, e.g.
    # postgresql+psycopg://user:pass@host:5432/playzone
    DATABASE_URL: str = f"sqlite:///{(BASE_DIR / 'data' / 'playzone.db').as_posix()}"

    # Auth
    JWT_SECRET: str = "change-me-in-env"
    JWT_EXPIRE_MINUTES: int = 480          # normal login: 8 hours
    JWT_REMEMBER_DAYS: int = 30            # "remember me" login
    OWNER_EMAIL: str = "owner@playzone.local"
    OWNER_PASSWORD: str = "ChangeMe123!"
    OWNER_NAME: str = "Play Zone Owner"
    LOGIN_RATE_LIMIT: str = "5/minute"

    # CORS (comma separated)
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    # Hugging Face (token lives ONLY here, never in the frontend)
    HF_TOKEN: str = ""
    HF_CHAT_MODEL: str = "meta-llama/Llama-3.2-3B-Instruct"
    # Tried in order if HF_CHAT_MODEL fails (comma separated)
    HF_CHAT_MODEL_FALLBACKS: str = (
        "Qwen/Qwen2.5-0.5B-Instruct,HuggingFaceTB/SmolLM2-360M-Instruct,"
        "HuggingFaceTB/SmolLM2-1.7B-Instruct,Qwen/Qwen2.5-1.5B-Instruct"
    )
    HF_EMBED_MODEL: str = "sentence-transformers/all-MiniLM-L6-v2"
    HF_TIMEOUT_SECONDS: float = 20.0
    # Set to 0 to skip the LLM entirely (template answers only) - useful offline and in tests
    CHAT_USE_LLM: int = 1
    # Set to 0 to skip remote embeddings (local sentence-transformers / keyword fallback only)
    EMBED_USE_REMOTE: int = 1
    CHAT_RATE_LIMIT: str = "20/minute"

    # Business
    TIMEZONE: str = "Asia/Karachi"
    BUSINESS_PHONE: str = "0331 7776024"

    # Storage
    DATA_DIR: Path = BASE_DIR / "data"

    @property
    def upload_dir(self) -> Path:
        return self.DATA_DIR / "uploads"

    @property
    def kb_docs_dir(self) -> Path:
        return self.DATA_DIR / "kb_docs"

    @property
    def index_dir(self) -> Path:
        return self.DATA_DIR / "index"

    @property
    def cors_list(self) -> list[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def chat_models(self) -> list[str]:
        models = [self.HF_CHAT_MODEL] + [m.strip() for m in self.HF_CHAT_MODEL_FALLBACKS.split(",")]
        seen, out = set(), []
        for m in models:
            if m and m not in seen:
                seen.add(m)
                out.append(m)
        return out


@lru_cache
def get_settings() -> Settings:
    s = Settings()
    if s.DATABASE_URL.startswith("sqlite:///./"):  # make relative SQLite paths relative to backend/
        s.DATABASE_URL = "sqlite:///" + (BASE_DIR / s.DATABASE_URL[len("sqlite:///./"):]).as_posix()
    for d in (s.DATA_DIR, s.upload_dir, s.upload_dir / "public", s.upload_dir / "payments", s.kb_docs_dir, s.index_dir):
        d.mkdir(parents=True, exist_ok=True)
    return s
