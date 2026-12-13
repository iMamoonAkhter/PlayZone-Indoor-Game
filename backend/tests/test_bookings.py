from datetime import timedelta

import pytest
from sqlalchemy.exc import IntegrityError

from app.models import BookingSlot
from app.services.slots import now_local


def day(n):
    return (now_local().date() + timedelta(days=n)).isoformat()


def book(client, sport_id, date, start_min, count=1, **extra):
    data = {"sport_id": sport_id, "date": date, "start_min": start_min, "count": count, "customer_name": "Test Player",
            "phone": "0300 1234567", "team_name": "Testers", "players": 10, "payment_method": "venue"}
    data.update(extra)
    return client.post("/api/bookings", data=data)


def test_create_booking_returns_reference_and_pending(client, cricket):
    r = book(client, cricket["id"], day(3), 20 * 60, 2)
    assert r.status_code == 200, r.text
    b = r.json()
    assert b["reference"].startswith("PZ-") and len(b["reference"]) == 9
    assert b["status"] == "pending"
    assert b["amount"] == 2500 * 2  # two peak hours (sample rate)
    assert "phone" not in b  # public response hides private fields


def test_price_mixes_peak_and_offpeak(client, cricket):
    r = client.post("/api/quote", json={"sport_id": cricket["id"], "date": day(4), "start_min": 16 * 60, "count": 2})
    q = r.json()
    assert [line["price"] for line in q["lines"]] == [2000, 2500]
    assert q["total"] == 4500


def test_double_booking_is_rejected(client, cricket):
    assert book(client, cricket["id"], day(5), 21 * 60).status_code == 200
    r = book(client, cricket["id"], day(5), 21 * 60)
    assert r.status_code == 409
    # an overlapping multi-hour booking is rejected too
    r = book(client, cricket["id"], day(5), 20 * 60, 2)
    assert r.status_code == 409


def test_unique_constraint_blocks_duplicates_in_database(db, cricket):
    from datetime import date
    d = date.fromisoformat(day(6))
    from app.services.slots import create_booking
    b = create_booking(db, sport_id=cricket["id"], d=d, start_min=10 * 60, count=1, customer_name="A", phone="03001112222")
    db.add(BookingSlot(booking_id=b.id, sport_id=cricket["id"], date=d, slot_min=10 * 60))
    with pytest.raises(IntegrityError):
        db.commit()
    db.rollback()


def test_cancelling_frees_the_slot(client, cricket, owner_headers):
    r = book(client, cricket["id"], day(7), 19 * 60)
    bid = client.get("/api/admin/bookings", params={"q": r.json()["reference"]}, headers=owner_headers).json()["items"][0]["id"]
    assert client.patch(f"/api/admin/bookings/{bid}", json={"status": "cancelled"}, headers=owner_headers).status_code == 200
    assert book(client, cricket["id"], day(7), 19 * 60).status_code == 200


def test_blocked_slot_cannot_be_booked(client, cricket, owner_headers):
    r = client.post("/api/admin/blocks", json={"sport_id": cricket["id"], "date": day(8), "slot_mins": [15 * 60],
                                               "reason": "Maintenance"}, headers=owner_headers)
    assert r.json()["added"] == 1
    assert book(client, cricket["id"], day(8), 15 * 60).status_code == 409
    slots = client.get("/api/availability", params={"sport": "cricket", "date": day(8)}).json()["slots"]
    assert next(s for s in slots if s["start_min"] == 15 * 60)["status"] == "blocked"


def test_past_slot_and_too_many_slots_rejected(client, cricket):
    assert book(client, cricket["id"], day(-1), 20 * 60).status_code == 400
    assert book(client, cricket["id"], day(9), 10 * 60, 5).status_code == 400


def test_advance_payment_needs_screenshot(client, cricket):
    r = book(client, cricket["id"], day(9), 12 * 60, payment_method="advance")
    assert r.status_code == 400
    png = b"\x89PNG\r\n\x1a\n" + b"0" * 100
    r = client.post("/api/bookings", data={"sport_id": cricket["id"], "date": day(9), "start_min": 12 * 60, "count": 1,
                                           "customer_name": "Adv", "phone": "03001234567", "payment_method": "advance"},
                    files={"screenshot": ("pay.png", png, "image/png")})
    assert r.status_code == 200, r.text


def test_lookup_needs_matching_phone(client, cricket):
    ref = book(client, cricket["id"], day(10), 22 * 60).json()["reference"]
    assert client.post("/api/bookings/lookup", json={"reference": ref, "phone": "+92 300 1234567"}).status_code == 200
    assert client.post("/api/bookings/lookup", json={"reference": ref, "phone": "03009999999"}).status_code == 404


def test_manual_booking_by_admin(client, cricket, owner_headers):
    r = client.post("/api/admin/bookings", json={"sport_id": cricket["id"], "date": day(11), "start_min": 18 * 60, "count": 1,
                                                 "customer_name": "Walk In", "phone": "03211234567", "source": "walkin"},
                    headers=owner_headers)
    assert r.status_code == 200 and r.json()["status"] == "confirmed" and r.json()["source"] == "walkin"
