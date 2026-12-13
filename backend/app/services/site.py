"""Site settings stored in the `settings` table as JSON groups.

Everything marked SAMPLE is a placeholder until Play Zone confirms it. The admin panel
edits these groups, and the chatbot reads them live from the database.
"""
import json
from copy import deepcopy

from sqlalchemy.orm import Session

from ..models import Setting

PHONE = "0331 7776024"
PHONE_TEL = "+923317776024"

DEFAULTS: dict[str, dict] = {
    "business": {
        "name": "Play Zone",
        "tagline": "Lahore's highest Indoor Playground Cricket",
        "address": "257 L Block Rd, Block L, Johar Town, Lahore, Pakistan",
        "area": "Johar Town, Lahore",
        "phone": PHONE,
        "phone_tel": PHONE_TEL,
        "email": "",
        "hours_text": "Open 24 hours, 7 days a week",
        "instagram": "https://www.instagram.com/playzonejt/",
        "facebook": "https://www.facebook.com/playzonejt/",
        "google_rating": 4.1,
        "google_reviews": 31,
        "map_embed_url": "https://www.google.com/maps?q=257+L+Block+Rd,+Block+L,+Johar+Town,+Lahore&output=embed",
        "map_link": "https://www.google.com/maps/search/?api=1&query=Play+Zone+257+L+Block+Rd+Johar+Town+Lahore",
    },
    "booking": {
        "slot_minutes": 60,
        "open_hour": 0,          # 0 and 24 = open 24 hours
        "close_hour": 24,
        "max_slots_per_booking": 4,
        "booking_window_days": 30,
        "advance_percent": 50,   # SAMPLE
        "allow_pay_at_venue": True,
        "allow_advance": True,
        "pricing_is_sample": True,
        "rules_are_sample": True,
    },
    "payment": {
        "instructions": "Send the advance to one of the accounts below, take a screenshot and upload it with your booking. "
                        "Your booking stays pending until Play Zone checks the payment.",
        "jazzcash_title": "Play Zone (SAMPLE - owner to update)",
        "jazzcash_number": "03XX-XXXXXXX",
        "easypaisa_title": "Play Zone (SAMPLE - owner to update)",
        "easypaisa_number": "03XX-XXXXXXX",
        "is_sample": True,
    },
    "content": {
        "hero_title": "Lahore's Highest Indoor Cricket Arena",
        "hero_subtitle": "Book your net in Johar Town in under a minute. Open 24 hours, 7 days a week - rain, heat or midnight.",
        "hero_image": "/images/hero.jpg",
        "about": "Play Zone is an indoor cricket arena in Block L, Johar Town, Lahore. Bring your team, pick a slot and play "
                 "under cover at any hour of the day or night.",
        "footer_about": "Welcome to PlayZone, a top choice for indoor cricket near me in Lahore! Located in Johar Town, our premium facility offers the best indoor cricket in Lahore with high-quality turf for cricket and football. Enjoy exciting matches, practice sessions, or tournaments at our indoor cricket Lahore Johar Town arena. We offer hourly bookings, bright floodlit conditions, and a spacious, well-maintained ground, perfect for weekend games, corporate events, or group bookings. Book now and enjoy indoor cricket in Lahore rain or shine.",
        "offers": [
            {"title": "Indoor Cricket", "text": "Full indoor playground cricket for team matches and practice."},
            {"title": "Team Matches", "text": "Book consecutive hours for friendly matches between squads."},
            {"title": "Corporate & Events", "text": "Office leagues, team-building nights and small tournaments."},
            {"title": "Late-Night Slots", "text": "Open 24/7, so night owls and shift workers can play too."},
        ],
        "why": [
            {"title": "Fully Indoor", "text": "No rain delays, no harsh sun - play in comfort all year."},
            {"title": "Open 24/7", "text": "Morning, evening or 3 AM - every hour is bookable."},
            {"title": "Quality Turf", "text": "A proper playing surface for fast, competitive cricket."},
            {"title": "Nets & Lights", "text": "Enclosed nets and bright lighting for safe night games."},
        ],
        "corporate_packages": [
            {"name": "Office Team Night", "text": "2-3 consecutive hours for office teams, with priority slot holding. Price on request.", "is_sample": True},
            {"name": "Weekend Tournament", "text": "Multi-team knockout over a day or night. Play Zone helps plan the schedule. Price on request.", "is_sample": True},
            {"name": "Monthly League", "text": "Fixed weekly slot for a company or club for a month. Price on request.", "is_sample": True},
        ],
        "facilities": "Indoor cricket playing area with nets and lighting. Please call Play Zone to confirm what equipment is available on site.",
        "what_to_bring": "Comfortable sportswear, non-marking or turf shoes, your own bat if you prefer, and water. "
                         "Please call to confirm whether balls and bats are provided.",
    },
    "policy": {
        "advance": "SAMPLE: For online bookings you can pay at the venue or send an advance (50% of the total) by JazzCash or "
                   "EasyPaisa and upload the screenshot. Bookings stay pending until Play Zone confirms them.",
        "cancellation": "SAMPLE: Cancel at least 6 hours before your slot by calling 0331 7776024. Bookings not cancelled "
                        "in time and not attended are marked as no-show.",
        "refund": "SAMPLE: If you cancel at least 6 hours before your slot, the advance is refunded in full or moved to "
                  "another date of your choice. Cancellations later than 6 hours before the slot are not refunded, but can "
                  "be rescheduled once if a slot is free. If Play Zone has to cancel (for example maintenance), you get a full refund.",
        "rules": "SAMPLE: Please arrive 10 minutes early. Slots start and end on time so the next team can play. "
                 "Players are responsible for their own belongings.",
        "is_sample": True,
    },
}


def _load(db: Session, key: str) -> dict:
    row = db.get(Setting, key)
    base = deepcopy(DEFAULTS.get(key, {}))
    if row:
        try:
            base.update(json.loads(row.value))
        except (ValueError, TypeError):
            pass
    return base


def get_group(db: Session, key: str) -> dict:
    return _load(db, key)


def get_all(db: Session) -> dict:
    return {k: _load(db, k) for k in DEFAULTS}


def set_group(db: Session, key: str, values: dict) -> dict:
    if key not in DEFAULTS:
        raise KeyError(key)
    current = _load(db, key)
    current.update(values)
    row = db.get(Setting, key)
    if row:
        row.value = json.dumps(current)
    else:
        db.add(Setting(key=key, value=json.dumps(current)))
    db.commit()
    return current


def ensure_defaults(db: Session) -> None:
    for key, val in DEFAULTS.items():
        if not db.get(Setting, key):
            db.add(Setting(key=key, value=json.dumps(val)))
    db.commit()
