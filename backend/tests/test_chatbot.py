"""Chatbot accuracy tests. The LLM is switched off (CHAT_USE_LLM=0), so these test the router, the live
database tools, RAG retrieval, the fallback answers and the guardrails - the parts that must never be wrong."""
from datetime import timedelta

import pytest

from app.services.chatbot import guard
from app.services.slots import fmt_pkr, now_local


def ask(client, q, sid="pytest"):
    r = client.post("/api/chat", json={"message": q, "session_id": sid})
    assert r.status_code == 200, r.text
    return r.json()


def tomorrow():
    return (now_local().date() + timedelta(days=1)).isoformat()


def slot_status(client, date, start_min):
    slots = client.get("/api/availability", params={"sport": "cricket", "date": date}).json()["slots"]
    return next(s for s in slots if s["start_min"] == start_min)


QUESTIONS = [
    # (question, expected intent, text that must appear in the answer (case-insensitive) or None)
    ("Is 9pm free tomorrow?", "availability", "9:00 PM"),
    ("kal raat 10 baje slot available hai?", "availability", "10:00 PM"),
    ("What is the price per hour?", "price", "PKR 2,000"),
    ("1 ghante ka rate kya hai", "price", "PKR 2,500"),
    ("How do I book?", "booking_steps", "Book a Slot"),
    ("Where are you located?", "location", "257 L Block Rd"),
    ("Can I get a refund?", "policy", "6 hours"),
    ("Do you have football?", "sports", "0331 7776024"),
    ("What is the capital of France?", "offtopic", "only help with Play Zone"),
    ("What are your timings?", "timings", "24 hours"),
    ("aaj shaam koi slot khali hai?", "availability", None),
    ("How can I contact you?", "contact", "0331 7776024"),
    ("How do I pay?", "payment", "JazzCash"),
    ("What should I bring?", "facilities", "shoes"),
    ("Do you do corporate events?", "corporate", "Corporate"),
    ("How many players per team?", "facilities", "8 players per side"),
    ("Is my booking confirmed?", "booking_lookup", "My Booking"),
    ("Assalam o alaikum", "greeting", "PlayZone AI"),
    ("Is parking available?", "facilities", "not sure"),
    ("paise wapis milenge agar cancel karun?", "policy", "refund"),
]


@pytest.mark.parametrize("q,intent,must", QUESTIONS)
def test_sample_questions(client, q, intent, must):
    r = ask(client, q)
    assert r["intent"] == intent, (q, r)
    if must:
        assert must.lower() in r["answer"].lower(), (q, r["answer"])
    assert len(r["answer"].split()) <= 110


def test_availability_matches_database_and_updates_after_booking(client, cricket, owner_headers):
    d = tomorrow()
    assert slot_status(client, d, 21 * 60)["status"] == "available"
    r = ask(client, "Is 9pm free tomorrow?", sid="avail")
    assert r["answer"].startswith("Yes")
    chip = r["chips"][0]
    assert chip["date"] == d and chip["start_min"] == 21 * 60 and chip["url"].startswith("/book?sport=cricket")
    assert chip["price"] == slot_status(client, d, 21 * 60)["price"]

    # customer books it online, admin confirms it
    b = client.post("/api/bookings", data={"sport_id": cricket["id"], "date": d, "start_min": 21 * 60, "count": 1,
                                           "customer_name": "Chat Test", "phone": "03001234567"}).json()
    bid = client.get("/api/admin/bookings", params={"q": b["reference"]}, headers=owner_headers).json()["items"][0]["id"]
    client.patch(f"/api/admin/bookings/{bid}", json={"status": "confirmed"}, headers=owner_headers)

    r = ask(client, "Is 9pm free tomorrow?", sid="avail2")
    assert "already booked" in r["answer"]
    assert all(c["start_min"] != 21 * 60 for c in r["chips"])
    for c in r["chips"]:  # every suggested slot really is free
        assert slot_status(client, c["date"], c["start_min"])["status"] == "available"


def test_listed_free_slots_are_really_free(client):
    r = ask(client, "parson ke free slots?", sid="list")
    assert r["intent"] == "availability" and r["chips"]
    for c in r["chips"]:
        assert slot_status(client, c["date"], c["start_min"])["status"] == "available"


def test_price_answer_follows_admin_changes(client, owner_headers):
    bands = client.get("/api/admin/bands", headers=owner_headers).json()
    peak = next(b for b in bands if b["is_peak"])
    for b in bands:
        assert fmt_pkr(b["price_per_hour"]) in ask(client, "price per hour?")["answer"]
    body = {k: peak[k] for k in ("name", "sport_id", "start_hour", "end_hour", "days", "is_peak")} | {"price_per_hour": 2750}
    client.put(f"/api/admin/bands/{peak['id']}", json=body, headers=owner_headers)
    try:
        assert "PKR 2,750" in ask(client, "1 ghante ka rate kya hai")["answer"]
        r = ask(client, "is 9pm free tomorrow?", sid="p2")
        if r["chips"]:
            assert r["chips"][0]["price"] in (2750, None) or r["chips"][0]["start_min"] < 17 * 60
    finally:
        body["price_per_hour"] = peak["price_per_hour"]
        client.put(f"/api/admin/bands/{peak['id']}", json=body, headers=owner_headers)


def test_new_faq_is_used_after_rebuild(client, owner_headers):
    q = "Do you have a canteen or snacks?"
    assert ask(client, q)["answered"] is False
    client.post("/api/admin/kb/faqs", json={"question": "Is there a canteen or snacks?",
                                            "answer": "Yes, drinks and snacks are available at the counter."},
                headers=owner_headers)
    client.post("/api/admin/kb/rebuild", headers=owner_headers)
    r = ask(client, q)
    assert r["answered"] is True and "snacks" in r["answer"]


def test_unanswered_questions_are_logged_for_admin(client, owner_headers):
    ask(client, "Do you have a washroom with showers?", sid="log")
    logs = client.get("/api/admin/chat/logs", params={"unanswered": True}, headers=owner_headers).json()
    assert any("showers" in l["question"] for l in logs)


def test_guardrail_rejects_invented_numbers():
    facts = "Peak (5 PM - 12 AM): PKR 2,500/hour. Phone 0331 7776024."
    assert guard("Peak slots cost PKR 2,500 per hour.", facts)
    assert not guard("Peak slots cost PKR 1,800 per hour.", facts)
    assert not guard("I have booked 9 PM for you!", facts)
    assert not guard("We open at 6 AM.", facts)


def test_bot_never_creates_bookings(client, owner_headers):
    before = client.get("/api/admin/bookings", headers=owner_headers).json()["total"]
    ask(client, "book 8pm tomorrow for me please", sid="nobook")
    assert client.get("/api/admin/bookings", headers=owner_headers).json()["total"] == before
