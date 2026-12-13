"""Test setup: a throw-away SQLite database and data folder, no Hugging Face calls, no rate limits."""
import os
import tempfile
from pathlib import Path

_tmp = Path(tempfile.mkdtemp(prefix="playzone-test-"))
os.environ.update({
    "DATABASE_URL": f"sqlite:///{(_tmp / 'test.db').as_posix()}",
    "DATA_DIR": str(_tmp / "data"),
    "HF_TOKEN": "",
    "CHAT_USE_LLM": "0",
    "EMBED_USE_REMOTE": "0",
    "RATE_LIMIT_ENABLED": "0",
    "OWNER_EMAIL": "owner@test.local",
    "OWNER_PASSWORD": "OwnerPass123!",
    "JWT_SECRET": "test-secret",
})

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.db import Base, SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.scripts import seed  # noqa: E402

Base.metadata.create_all(engine)
seed.run(demo=False)


@pytest.fixture(scope="session")
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture()
def db():
    s = SessionLocal()
    yield s
    s.close()


@pytest.fixture(scope="session")
def owner_headers(client):
    r = client.post("/api/admin/auth/login", json={"email": "owner@test.local", "password": "OwnerPass123!"})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


@pytest.fixture(scope="session")
def cricket(client):
    return next(s for s in client.get("/api/site").json()["sports"] if s["slug"] == "cricket")
