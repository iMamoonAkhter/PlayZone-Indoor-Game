"""Seed the database (idempotent - safe to run again).

    python -m app.scripts.seed          # owner account, sports, SAMPLE prices/deals, settings, FAQs, gallery, index
    python -m app.scripts.seed --demo   # also adds a few clearly-labelled SAMPLE bookings for the admin demo
"""
import random
import sys
from datetime import timedelta

from sqlalchemy import select

from ..auth import hash_password
from ..config import get_settings
from ..db import SessionLocal
from ..models import FAQ, Booking, Deal, GalleryImage, Sport, TimeBand, User
from ..services import site, slots
from ..services.kb import kb_index

P = site.PHONE

FAQS = [
    ("hours", "What are your timings? / Are you open at night?",
     "Play Zone is open 24 hours a day, 7 days a week, so you can book any hour - day or night."),
    ("location", "Where is Play Zone located?",
     "Play Zone is at 257 L Block Rd, Block L, Johar Town, Lahore. Use the map on the Contact page for directions."),
    ("booking", "How do I book a slot?",
     "Open the Book a Slot page, choose the sport and date, tap the free hours you want, enter your name, phone, "
     "team name and number of players, choose Pay at venue or Advance payment, and submit. You get a booking "
     "reference (like PZ-ABC123). The booking is pending until Play Zone confirms it."),
    ("payment", "What payment options do you have?",
     "You can pay at the venue, or send an advance by JazzCash or EasyPaisa and upload the payment screenshot when "
     "you book. The account details are shown on the booking page. (Sample policy - Play Zone will confirm.)"),
    ("booking", "How do I check my booking status?",
     "Go to My Booking and enter your booking reference and the phone number you booked with to see whether it is "
     "pending, confirmed, completed or cancelled."),
    ("facilities", "What should I bring?",
     "Wear comfortable sportswear and non-marking or turf shoes, and bring water and your own bat if you prefer. "
     f"Please call {P} to confirm whether balls and bats are available at the arena."),
    ("policy", "Can I cancel my booking?",
     f"(Sample policy) Call {P} at least 6 hours before your slot to cancel. Bookings that are not cancelled in time "
     "and not attended are marked as no-show."),
    ("policy", "Can I get a refund?",
     "(Sample policy) If you cancel at least 6 hours before your slot, your advance is refunded in full or moved to "
     "another date. Later cancellations are not refunded but can be rescheduled once if a slot is free. If Play Zone "
     "cancels, you get a full refund."),
    ("corporate", "Do you take corporate or office bookings and tournaments?",
     "Yes - Play Zone welcomes office teams, company leagues and tournaments. Send an enquiry from the Corporate & "
     f"Events page or call {P}, and the team will share packages and prices."),
    ("contact", "How can I contact Play Zone?",
     f"Call {P}. You can also reach Play Zone on Instagram (@playzonejt) and Facebook (playzonejt) or send a message "
     "from the Contact page."),
    ("sports", "Which sports can I book?",
     f"Online booking is for indoor cricket. For other sports please call {P} to check availability."),
    ("booking", "Can I book more than one hour?",
     "Yes. On the booking page you can select several consecutive slots (the booking page shows the maximum) and the "
     "total price is calculated automatically, with peak and off-peak rates applied."),
    ("general", "Is Play Zone indoor?",
     "Yes. Play Zone is an indoor cricket arena, so you can play in rain, heat or at night."),
]

# Free Unsplash photos, downloaded into frontend/public/images (see /credits)
GALLERY = [
    ("/images/gallery-1.jpg", "Cricket under the lights"),
    ("/images/gallery-2.jpg", "Ball, bat and stumps"),
    ("/images/gallery-3.jpg", "Practice in the nets"),
    ("/images/gallery-4.jpg", "Game time"),
    ("/images/gallery-5.jpg", "Turf ready to play"),
    ("/images/gallery-6.jpg", "Team spirit"),
]


def run(demo: bool = False):
    s = get_settings()
    with SessionLocal() as db:
        site.ensure_defaults(db)
        if not db.scalar(select(User).where(User.email == s.OWNER_EMAIL.lower())):
            db.add(User(email=s.OWNER_EMAIL.lower(), name=s.OWNER_NAME, password_hash=hash_password(s.OWNER_PASSWORD),
                        role="owner"))
            print(f"Owner account created: {s.OWNER_EMAIL}")
        if not db.scalar(select(Sport)):
            db.add(Sport(name="Indoor Cricket", slug="cricket", description="Indoor playground cricket with nets and lights.",
                         max_players_per_side=8, is_active=True, sort_order=0))
            db.add(Sport(name="Football", slug="football", description="Not confirmed yet - enable from admin if offered.",
                         max_players_per_side=6, is_active=False, sort_order=1))
            db.add(Sport(name="Badminton", slug="badminton", description="Not confirmed yet - enable from admin if offered.",
                         max_players_per_side=2, is_active=False, sort_order=2))
        if not db.scalar(select(TimeBand)):
            db.add(TimeBand(name="Off-peak", start_hour=0, end_hour=17, days="all", price_per_hour=2000, is_peak=False))
            db.add(TimeBand(name="Peak", start_hour=17, end_hour=24, days="all", price_per_hour=2500, is_peak=True))
        if not db.scalar(select(Deal)):
            db.add(Deal(title="Student Deal (sample)", description="Show a valid student card for off-peak weekday slots - "
                        "discount to be confirmed by Play Zone.", badge="Students"))
            db.add(Deal(title="Weekday Daytime (sample)", description="Quieter weekday daytime hours at the off-peak rate.",
                        badge="Weekdays"))
            db.add(Deal(title="Corporate Packages (sample)", description="Office teams and leagues - price on request.",
                        badge="Corporate"))
        if not db.scalar(select(FAQ)):
            for cat, q, a in FAQS:
                db.add(FAQ(question=q, answer=a, category=cat, is_sample=True))
        if not db.scalar(select(GalleryImage)):
            for i, (url, cap) in enumerate(GALLERY):
                db.add(GalleryImage(url=url, caption=cap, is_stock=True, sort_order=i, credit="Unsplash (see Credits)"))
        db.commit()

        if demo and not db.scalar(select(Booking).where(Booking.notes.like("%SAMPLE%"))):
            sport = db.scalar(select(Sport).where(Sport.slug == "cricket"))
            today = slots.now_local().date()
            rnd = random.Random(7)
            names = ["Ali (sample)", "Hamza (sample)", "Usman (sample)", "Bilal (sample)", "Saad (sample)",
                     "Fahad (sample)", "Zain (sample)", "Omer (sample)"]
            plan = [(-6, 20 * 60, 2, "completed"), (-5, 21 * 60, 1, "completed"), (-3, 19 * 60, 2, "completed"),
                    (-2, 22 * 60, 1, "no_show"), (-1, 18 * 60, 2, "completed"), (0, 21 * 60, 2, "confirmed"),
                    (0, 23 * 60, 1, "pending"), (1, 20 * 60, 1, "confirmed"), (2, 19 * 60, 2, "pending"),
                    (3, 22 * 60, 1, "confirmed")]
            for i, (off, start, count, status) in enumerate(plan):
                try:
                    slots.create_booking(db, sport_id=sport.id, d=today + timedelta(days=off), start_min=start, count=count,
                                         customer_name=names[i % len(names)], phone=f"0300000{rnd.randint(1000, 9999)}",
                                         team_name=f"Sample XI {i + 1}", players=rnd.randint(8, 14),
                                         payment_method="venue", source=["online", "phone", "walkin"][i % 3],
                                         notes="SAMPLE demo booking - delete any time", status=status, allow_past=True)
                except slots.BookingError as e:
                    print("skip sample booking:", e.message)
            print("Sample bookings added.")
    print("Building knowledge index...")
    st = kb_index.rebuild()
    print(f"Index ready: {st['chunks']} chunks, embeddings={st['backend']}, engine={st['engine']}")
    print("Seed complete.")


if __name__ == "__main__":
    run(demo="--demo" in sys.argv)
