"""Pricing, slot generation, availability and booking creation - the single source of truth
for anything involving times and money. The website, admin and chatbot all use this module."""
import secrets
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..config import get_settings
from ..models import BlockedSlot, Booking, BookingSlot, Sport, TimeBand
from . import site

ACTIVE_STATUSES = ("pending", "confirmed", "completed", "no_show")
ALL_STATUSES = ("pending", "confirmed", "completed", "cancelled", "no_show")
REF_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


class BookingError(Exception):
    def __init__(self, message: str, status_code: int = 400):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def tz() -> ZoneInfo:
    return ZoneInfo(get_settings().TIMEZONE)


def now_local() -> datetime:
    return datetime.now(tz())


def fmt_time(minutes: int) -> str:
    """600 -> '10:00 AM', 1260 -> '9:00 PM', 0/1440 -> '12:00 AM'."""
    minutes %= 1440
    h, m = divmod(minutes, 60)
    suffix = "AM" if h < 12 else "PM"
    h12 = h % 12 or 12
    return f"{h12}:{m:02d} {suffix}"


def fmt_short(minutes: int) -> str:
    """'9 PM' / '9:30 PM'."""
    minutes %= 1440
    h, m = divmod(minutes, 60)
    suffix = "AM" if h < 12 else "PM"
    h12 = h % 12 or 12
    return f"{h12} {suffix}" if m == 0 else f"{h12}:{m:02d} {suffix}"


def fmt_pkr(amount: int) -> str:
    return f"PKR {amount:,}"


def fmt_date(d: date) -> str:
    return d.strftime("%a %d %b %Y")


@dataclass
class SlotInfo:
    start_min: int
    end_min: int
    status: str          # available | booked | blocked | past
    price: int
    is_peak: bool
    band: str
    reason: str = ""

    def to_dict(self) -> dict:
        return {
            "start_min": self.start_min, "end_min": self.end_min,
            "label": f"{fmt_time(self.start_min)} - {fmt_time(self.end_min)}",
            "short": fmt_short(self.start_min),
            "status": self.status, "price": self.price, "is_peak": self.is_peak, "band": self.band,
            "reason": self.reason,
        }


# ---------------------------------------------------------------- pricing
def bands_for_sport(db: Session, sport_id: int | None) -> list[TimeBand]:
    rows = []
    if sport_id is not None:
        rows = list(db.scalars(select(TimeBand).where(TimeBand.sport_id == sport_id).order_by(TimeBand.start_hour)))
    if not rows:
        rows = list(db.scalars(select(TimeBand).where(TimeBand.sport_id.is_(None)).order_by(TimeBand.start_hour)))
    return rows


def _day_matches(band: TimeBand, d: date) -> bool:
    if band.days == "weekdays":
        return d.weekday() < 5
    if band.days == "weekends":
        return d.weekday() >= 5
    return True


def band_for(bands: list[TimeBand], d: date, start_min: int) -> TimeBand | None:
    hour = (start_min // 60) % 24
    # day-specific bands win over "all"
    ordered = sorted(bands, key=lambda b: 0 if b.days != "all" else 1)
    for b in ordered:
        if not _day_matches(b, d):
            continue
        if b.start_hour <= b.end_hour:
            if b.start_hour <= hour < b.end_hour:
                return b
        elif hour >= b.start_hour or hour < b.end_hour:  # wraps past midnight
            return b
    return None


def slot_price(band: TimeBand | None, slot_minutes: int) -> int:
    if not band:
        return 0
    return round(band.price_per_hour * slot_minutes / 60)


# ---------------------------------------------------------------- slots
def slot_starts(db: Session) -> tuple[list[int], int]:
    cfg = site.get_group(db, "booking")
    step = int(cfg.get("slot_minutes") or 60)
    open_m = int(cfg.get("open_hour", 0)) * 60
    close_m = int(cfg.get("close_hour", 24)) * 60
    if close_m <= open_m:
        close_m = 1440
    return list(range(open_m, close_m - step + 1, step)), step


def day_slots(db: Session, sport_id: int, d: date, include_past: bool = True) -> list[SlotInfo]:
    starts, step = slot_starts(db)
    bands = bands_for_sport(db, sport_id)
    booked = set(db.scalars(select(BookingSlot.slot_min).where(BookingSlot.sport_id == sport_id, BookingSlot.date == d)))
    blocked = {b.slot_min: b.reason for b in db.scalars(
        select(BlockedSlot).where(BlockedSlot.sport_id == sport_id, BlockedSlot.date == d))}
    now = now_local()
    out = []
    for s in starts:
        band = band_for(bands, d, s)
        status = "available"
        reason = ""
        if s in blocked:
            status, reason = "blocked", blocked[s]
        elif s in booked:
            status = "booked"
        elif d < now.date() or (d == now.date() and s < now.hour * 60 + now.minute):
            status = "past"
        if status == "past" and not include_past:
            continue
        out.append(SlotInfo(s, s + step, status, slot_price(band, step), bool(band and band.is_peak),
                            band.name if band else "", reason))
    return out


def get_sport(db: Session, sport_id: int | None = None, active_only: bool = True) -> Sport | None:
    q = select(Sport)
    if sport_id is not None:
        q = q.where(Sport.id == sport_id)
    if active_only:
        q = q.where(Sport.is_active.is_(True))
    return db.scalars(q.order_by(Sport.sort_order, Sport.id)).first()


def quote(db: Session, sport_id: int, d: date, start_min: int, count: int) -> dict:
    starts, step = slot_starts(db)
    bands = bands_for_sport(db, sport_id)
    wanted = [start_min + i * step for i in range(count)]
    lines, total = [], 0
    for s in wanted:
        band = band_for(bands, d, s)
        p = slot_price(band, step)
        total += p
        lines.append({"start_min": s, "label": f"{fmt_time(s)} - {fmt_time(s + step)}", "price": p,
                      "band": band.name if band else "", "is_peak": bool(band and band.is_peak)})
    return {"lines": lines, "total": total, "slot_minutes": step}


# ---------------------------------------------------------------- bookings
def new_reference(db: Session) -> str:
    while True:
        ref = "PZ-" + "".join(secrets.choice(REF_ALPHABET) for _ in range(6))
        if not db.scalar(select(Booking.id).where(Booking.reference == ref)):
            return ref


def normalize_phone(phone: str) -> str:
    digits = "".join(ch for ch in phone if ch.isdigit())
    if digits.startswith("92") and len(digits) == 12:
        digits = "0" + digits[2:]
    return digits


def create_booking(db: Session, *, sport_id: int, d: date, start_min: int, count: int, customer_name: str,
                   phone: str, team_name: str = "", players: int = 0, payment_method: str = "venue",
                   payment_screenshot: str | None = None, source: str = "online", notes: str = "",
                   status: str = "pending", allow_past: bool = False) -> Booking:
    sport = get_sport(db, sport_id, active_only=(source == "online"))
    if not sport:
        raise BookingError("This sport is not available for booking.", 404)
    cfg = site.get_group(db, "booking")
    starts, step = slot_starts(db)
    max_slots = int(cfg.get("max_slots_per_booking") or 4)
    if count < 1 or count > max_slots:
        raise BookingError(f"You can book between 1 and {max_slots} consecutive slots.")
    wanted = [start_min + i * step for i in range(count)]
    if any(s not in starts for s in wanted):
        raise BookingError("Those times are outside the bookable hours, or not consecutive.")
    now = now_local()
    if not allow_past:
        if d < now.date() or (d == now.date() and start_min < now.hour * 60 + now.minute):
            raise BookingError("That slot has already started. Please pick a later time.")
        if d > now.date() + timedelta(days=int(cfg.get("booking_window_days") or 30)):
            raise BookingError("That date is too far ahead for online booking.")
    if payment_method not in ("venue", "advance"):
        raise BookingError("Unknown payment method.")
    if payment_method == "advance" and source == "online" and not payment_screenshot:
        raise BookingError("Please upload the payment screenshot for an advance payment.")
    if players and players > sport.max_players_per_side * 2:
        raise BookingError(f"Maximum {sport.max_players_per_side * 2} players ({sport.max_players_per_side} per side).")
    if not customer_name.strip() or len(normalize_phone(phone)) < 10:
        raise BookingError("Please enter your name and a valid phone number.")

    q = quote(db, sport_id, d, start_min, count)
    try:
        # Check inside the transaction, then insert. The UNIQUE(sport_id, date, slot_min) constraint is
        # the final guard if two requests race past the check at the same moment.
        taken = set(db.scalars(select(BookingSlot.slot_min).where(
            BookingSlot.sport_id == sport_id, BookingSlot.date == d, BookingSlot.slot_min.in_(wanted))))
        blocked = set(db.scalars(select(BlockedSlot.slot_min).where(
            BlockedSlot.sport_id == sport_id, BlockedSlot.date == d, BlockedSlot.slot_min.in_(wanted))))
        if taken or blocked:
            raise BookingError("Sorry, one or more of those slots was just booked or is blocked. Please choose another time.", 409)
        b = Booking(reference=new_reference(db), sport_id=sport_id, date=d, start_min=start_min,
                    duration_min=count * step, customer_name=customer_name.strip()[:120],
                    phone=normalize_phone(phone), team_name=(team_name or "").strip()[:120], players=players or 0,
                    payment_method=payment_method, payment_screenshot=payment_screenshot, amount=q["total"],
                    status=status, source=source, notes=notes or "", seen_by_admin=(source != "online"))
        b.slots = [BookingSlot(sport_id=sport_id, date=d, slot_min=s) for s in wanted]
        db.add(b)
        db.commit()
        db.refresh(b)
        return b
    except IntegrityError:
        db.rollback()
        raise BookingError("Sorry, one or more of those slots was just booked. Please choose another time.", 409)
    except BookingError:
        db.rollback()
        raise


def set_status(db: Session, booking: Booking, status: str) -> Booking:
    if status not in ALL_STATUSES:
        raise BookingError("Unknown status.")
    if booking.status == "cancelled" and status != "cancelled":
        # re-activating a cancelled booking needs its slots back
        step = slot_starts(db)[1]
        if booking.duration_min % step:
            step = booking.duration_min
        wanted = list(range(booking.start_min, booking.start_min + booking.duration_min, step))
        try:
            booking.slots = [BookingSlot(sport_id=booking.sport_id, date=booking.date, slot_min=s) for s in wanted]
            booking.status = status
            db.commit()
        except IntegrityError:
            db.rollback()
            raise BookingError("Those slots have been booked by someone else since this booking was cancelled.", 409)
        return booking
    booking.status = status
    if status == "cancelled":
        booking.slots = []  # frees the slots for others
    db.commit()
    db.refresh(booking)
    return booking


def booking_to_dict(b: Booking, include_private: bool = True) -> dict:
    d = {
        "id": b.id, "reference": b.reference, "sport_id": b.sport_id, "sport": b.sport.name if b.sport else "",
        "date": b.date.isoformat(), "date_label": fmt_date(b.date), "start_min": b.start_min,
        "duration_min": b.duration_min, "time_label": f"{fmt_time(b.start_min)} - {fmt_time(b.start_min + b.duration_min)}",
        "status": b.status, "amount": b.amount, "payment_method": b.payment_method, "team_name": b.team_name,
        "players": b.players, "customer_name": b.customer_name,
    }
    if include_private:
        d.update({"phone": b.phone, "source": b.source, "notes": b.notes, "has_screenshot": bool(b.payment_screenshot),
                  "seen_by_admin": b.seen_by_admin, "created_at": b.created_at.isoformat() + "Z"})
    return d
