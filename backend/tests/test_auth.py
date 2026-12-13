from datetime import datetime, timedelta, timezone

from jose import jwt

from app.limiter import limiter


def test_login_success_and_me(client, owner_headers):
    r = client.get("/api/admin/auth/me", headers=owner_headers)
    assert r.status_code == 200 and r.json()["role"] == "owner"


def test_wrong_password(client):
    r = client.post("/api/admin/auth/login", json={"email": "owner@test.local", "password": "nope"})
    assert r.status_code == 401


def test_admin_routes_need_token(client):
    assert client.get("/api/admin/bookings").status_code == 401
    assert client.get("/api/admin/dashboard", headers={"Authorization": "Bearer garbage"}).status_code == 401


def test_expired_token_is_rejected(client):
    tok = jwt.encode({"sub": "1", "role": "owner", "exp": datetime.now(timezone.utc) - timedelta(minutes=1)},
                     "test-secret", algorithm="HS256")
    assert client.get("/api/admin/auth/me", headers={"Authorization": f"Bearer {tok}"}).status_code == 401


def test_staff_cannot_open_owner_pages(client, owner_headers):
    r = client.post("/api/admin/users", json={"email": "staff@test.local", "name": "Staff", "password": "StaffPass123",
                                              "role": "staff"}, headers=owner_headers)
    assert r.status_code == 200, r.text
    tok = client.post("/api/admin/auth/login", json={"email": "staff@test.local", "password": "StaffPass123"}).json()["token"]
    h = {"Authorization": f"Bearer {tok}"}
    assert client.get("/api/admin/bookings", headers=h).status_code == 200
    dash = client.get("/api/admin/dashboard", headers=h).json()
    assert "revenue" not in dash  # revenue is owner-only
    for url in ("/api/admin/settings", "/api/admin/kb/faqs", "/api/admin/users", "/api/admin/chat/logs"):
        assert client.get(url, headers=h).status_code == 403, url
    assert client.post("/api/admin/bands", json={"name": "x", "start_hour": 1, "end_hour": 2, "price_per_hour": 1},
                       headers=h).status_code == 403


def test_login_is_rate_limited(client):
    limiter.enabled = True
    try:
        codes = [client.post("/api/admin/auth/login", json={"email": "x@y.z", "password": "bad"}).status_code for _ in range(7)]
    finally:
        limiter.enabled = False
        limiter.reset()
    assert 429 in codes
