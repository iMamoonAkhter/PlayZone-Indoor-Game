"""Public API: site content, availability, bookings, lookups, enquiries and the chatbot."""
import uuid
from datetime import date
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import get_settings
from ..db import get_db
from ..limiter import limiter
from ..models import Booking, Deal, Enquiry, GalleryImage, Sport
from ..services import chatbot, site, slots
from ..services.slots import BookingError, booking_to_dict

router = APIRouter(prefix="/api", tags=["public"])

IMAGE_TYPES = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp"}
MAX_UPLOAD = 5 * 1024 * 1024


def sport_dict(s: Sport) -> dict:
    return {"id": s.id, "name": s.name, "slug": s.slug, "description": s.description,
            "max_players_per_side": s.max_players_per_side, "is_active": s.is_active}


def save_image(upload: UploadFile, folder: str) -> str:
    ext = IMAGE_TYPES.get(upload.content_type or "")
    if not ext:
        raise HTTPException(400, "Please upload a JPG, PNG or WEBP image.")
    data = upload.file.read(MAX_UPLOAD + 1)
    if len(data) > MAX_UPLOAD:
        raise HTTPException(400, "Image is too large (max 5 MB).")
    name = f"{uuid.uuid4().hex}{ext}"
    path: Path = get_settings().upload_dir / folder / name
    path.write_bytes(data)
    return name


@router.get("/health")
def health():
    return {"ok": True}


@router.get("/site")
def site_info(db: Session = Depends(get_db)):
    data = site.get_all(db)
    data["payment"] = {k: v for k, v in data["payment"].items()}
    sports = list(db.scalars(select(Sport).where(Sport.is_active.is_(True)).order_by(Sport.sort_order, Sport.id)))
    bands_by_sport = {}
    for s in sports:
        bands_by_sport[s.slug] = [
            {"id": b.id, "name": b.name, "start_hour": b.start_hour, "end_hour": b.end_hour, "days": b.days,
             "price_per_hour": b.price_per_hour, "is_peak": b.is_peak,
             "label": f"{slots.fmt_short(b.start_hour * 60)} - {slots.fmt_short(b.end_hour * 60)}"}
            for b in slots.bands_for_sport(db, s.id)]
    data["sports"] = [sport_dict(s) for s in sports]
    data["bands"] = bands_by_sport
    data["deals"] = [{"id": d.id, "title": d.title, "description": d.description, "badge": d.badge}
                     for d in db.scalars(select(Deal).where(Deal.is_active.is_(True)))]
    data["gallery"] = [{"id": g.id, "url": g.url, "caption": g.caption, "credit": g.credit, "credit_url": g.credit_url,
                        "is_stock": g.is_stock}
                       for g in db.scalars(select(GalleryImage).order_by(GalleryImage.sort_order, GalleryImage.id))]
    data["today"] = slots.now_local().date().isoformat()
    return data


@router.get("/availability")
def availability(sport: str, date: date, db: Session = Depends(get_db)):
    s = db.scalar(select(Sport).where(Sport.slug == sport, Sport.is_active.is_(True)))
    if not s:
        raise HTTPException(404, "Sport not found")
    return {"sport": sport_dict(s), "date": date.isoformat(), "date_label": slots.fmt_date(date),
            "slot_minutes": slots.slot_starts(db)[1],
            "slots": [x.to_dict() for x in slots.day_slots(db, s.id, date)]}


class QuoteIn(BaseModel):
    sport_id: int
    date: date
    start_min: int
    count: int = Field(ge=1, le=12)


@router.post("/quote")
def quote(body: QuoteIn, db: Session = Depends(get_db)):
    return slots.quote(db, body.sport_id, body.date, body.start_min, body.count)


@router.post("/bookings")
@limiter.limit("10/minute")
def create_booking(request: Request,
                   sport_id: int = Form(...), date: date = Form(...), start_min: int = Form(...),
                   count: int = Form(...), customer_name: str = Form(...), phone: str = Form(...),
                   team_name: str = Form(""), players: int = Form(0), payment_method: str = Form("venue"),
                   screenshot: UploadFile | None = File(None), db: Session = Depends(get_db)):
    cfg = site.get_group(db, "booking")
    if payment_method == "advance" and not cfg.get("allow_advance", True):
        raise HTTPException(400, "Advance payment is not available right now.")
    if payment_method == "venue" and not cfg.get("allow_pay_at_venue", True):
        raise HTTPException(400, "Pay at venue is not available right now.")
    shot = save_image(screenshot, "payments") if (screenshot and screenshot.filename) else None
    try:
        b = slots.create_booking(db, sport_id=sport_id, d=date, start_min=start_min, count=count,
                                 customer_name=customer_name, phone=phone, team_name=team_name, players=players,
                                 payment_method=payment_method, payment_screenshot=shot)
    except BookingError as e:
        if shot:
            (get_settings().upload_dir / "payments" / shot).unlink(missing_ok=True)
        raise HTTPException(e.status_code, e.message)
    return booking_to_dict(b, include_private=False)


class LookupIn(BaseModel):
    reference: str
    phone: str


@router.post("/bookings/lookup")
@limiter.limit("20/minute")
def lookup(request: Request, body: LookupIn, db: Session = Depends(get_db)):
    b = db.scalar(select(Booking).where(Booking.reference == body.reference.strip().upper()))
    if not b or b.phone != slots.normalize_phone(body.phone):
        raise HTTPException(404, "No booking found with that reference and phone number.")
    return booking_to_dict(b, include_private=False)


class EnquiryIn(BaseModel):
    kind: str = "contact"
    name: str = Field(min_length=2, max_length=120)
    phone: str = Field(min_length=7, max_length=30)
    email: str = ""
    company: str = ""
    package: str = ""
    preferred_date: str = ""
    message: str = Field(default="", max_length=3000)


@router.post("/enquiries")
@limiter.limit("5/minute")
def enquiry(request: Request, body: EnquiryIn, db: Session = Depends(get_db)):
    data = body.model_dump()
    data["kind"] = "corporate" if body.kind == "corporate" else "contact"
    db.add(Enquiry(**data))
    db.commit()
    return {"ok": True}


class ChatIn(BaseModel):
    message: str = Field(min_length=1, max_length=500)
    session_id: str = Field(default="", max_length=64)


@router.post("/chat")
@limiter.limit(lambda: get_settings().CHAT_RATE_LIMIT)
def chat(request: Request, body: ChatIn, db: Session = Depends(get_db)):
    reply = chatbot.respond(db, body.message, body.session_id)
    chatbot.log_chat(db, body.session_id, body.message, reply)
    return reply.to_dict()
