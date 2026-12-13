"""Admin API (JWT). Staff: dashboard, bookings, calendar, enquiries. Owner: everything."""
import re
import uuid
from collections import Counter
from datetime import date, datetime, timedelta

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from ..auth import create_token, current_user, hash_password, owner_only, verify_password
from ..config import get_settings
from ..db import get_db
from ..limiter import limiter
from ..models import (FAQ, BlockedSlot, Booking, BookingSlot, ChatLog, Deal, Enquiry, GalleryImage, KBDocument,
                      Sport, TimeBand, User)
from ..services import kb, llm, site, slots
from ..services.slots import BookingError, booking_to_dict
from .public import save_image, sport_dict

router = APIRouter(prefix="/api/admin", tags=["admin"])


def user_dict(u: User) -> dict:
    return {"id": u.id, "email": u.email, "name": u.name, "role": u.role, "is_active": u.is_active}


# ------------------------------------------------------------------ auth
class LoginIn(BaseModel):
    email: str
    password: str
    remember: bool = False


@router.post("/auth/login")
@limiter.limit(lambda: get_settings().LOGIN_RATE_LIMIT)
def login(request: Request, body: LoginIn, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(func.lower(User.email) == body.email.strip().lower()))
    if not user or not user.is_active or not verify_password(body.password, user.password_hash):
        raise HTTPException(401, "Incorrect email or password")
    token, exp = create_token(user, body.remember)
    return {"token": token, "expires_at": exp.isoformat(), "user": user_dict(user)}


@router.get("/auth/me")
def me(user: User = Depends(current_user)):
    return user_dict(user)


# ------------------------------------------------------------------ dashboard
@router.get("/dashboard")
def dashboard(user: User = Depends(current_user), db: Session = Depends(get_db)):
    today = slots.now_local().date()
    active = list(slots.ACTIVE_STATUSES)
    todays = list(db.scalars(select(Booking).where(Booking.date == today, Booking.status != "cancelled")
                             .order_by(Booking.start_min)))
    upcoming = list(db.scalars(select(Booking).where(Booking.date > today, Booking.date <= today + timedelta(days=7),
                                                     Booking.status.in_(["pending", "confirmed"]))
                               .order_by(Booking.date, Booking.start_min).limit(15)))
    week_start = today - timedelta(days=today.weekday())
    month_start = today.replace(day=1)
    paid = ["confirmed", "completed"]

    def revenue(start: date, end: date) -> int:
        return int(db.scalar(select(func.coalesce(func.sum(Booking.amount), 0)).where(
            Booking.date >= start, Booking.date <= end, Booking.status.in_(paid))) or 0)

    starts, step = slots.slot_starts(db)
    sports_n = max(1, db.scalar(select(func.count(Sport.id)).where(Sport.is_active.is_(True))) or 1)
    per_day_capacity = len(starts) * sports_n
    occupancy = []
    for i in range(7):
        d = today + timedelta(days=i)
        n = db.scalar(select(func.count(BookingSlot.id)).where(BookingSlot.date == d)) or 0
        occupancy.append({"date": d.isoformat(), "label": d.strftime("%a %d"), "booked": n,
                          "capacity": per_day_capacity, "percent": round(100 * n / per_day_capacity, 1)})
    hours = Counter()
    for b in db.scalars(select(Booking).where(Booking.date >= today - timedelta(days=30), Booking.status.in_(active))):
        for m in range(b.start_min, b.start_min + b.duration_min, step):
            hours[(m // 60) % 24] += 1
    busiest = [{"hour": h, "label": slots.fmt_short(h * 60), "count": c} for h, c in sorted(hours.items())]
    data = {
        "today": today.isoformat(),
        "todays_bookings": [booking_to_dict(b) for b in todays],
        "upcoming": [booking_to_dict(b) for b in upcoming],
        "counts": {
            "pending": db.scalar(select(func.count(Booking.id)).where(Booking.status == "pending")) or 0,
            "today": len(todays),
            "new": db.scalar(select(func.count(Booking.id)).where(Booking.seen_by_admin.is_(False))) or 0,
            "unanswered_chats": db.scalar(select(func.count(ChatLog.id)).where(ChatLog.answered.is_(False),
                                                                               ChatLog.resolved.is_(False))) or 0,
            "open_enquiries": db.scalar(select(func.count(Enquiry.id)).where(Enquiry.handled.is_(False))) or 0,
        },
        "occupancy": occupancy,
        "busiest_hours": busiest,
    }
    if user.role == "owner":
        data["revenue"] = {"week": revenue(week_start, week_start + timedelta(days=6)),
                           "month": revenue(month_start, today.replace(day=28) + timedelta(days=4)),
                           "note": "Confirmed + completed bookings"}
    return data


# ------------------------------------------------------------------ bookings
@router.get("/bookings")
def list_bookings(status: str | None = None, date_from: date | None = None, date_to: date | None = None,
                  q: str | None = None, sport_id: int | None = None, source: str | None = None,
                  page: int = 1, page_size: int = 25,
                  user: User = Depends(current_user), db: Session = Depends(get_db)):
    stmt = select(Booking)
    if status:
        stmt = stmt.where(Booking.status == status)
    if date_from:
        stmt = stmt.where(Booking.date >= date_from)
    if date_to:
        stmt = stmt.where(Booking.date <= date_to)
    if sport_id:
        stmt = stmt.where(Booking.sport_id == sport_id)
    if source:
        stmt = stmt.where(Booking.source == source)
    if q:
        like = f"%{q.strip()}%"
        stmt = stmt.where(or_(Booking.reference.ilike(like), Booking.customer_name.ilike(like),
                              Booking.phone.ilike(like), Booking.team_name.ilike(like)))
    total = db.scalar(select(func.count()).select_from(stmt.subquery()))
    rows = db.scalars(stmt.order_by(Booking.created_at.desc()).offset((page - 1) * page_size).limit(page_size))
    return {"total": total, "page": page, "items": [booking_to_dict(b) for b in rows]}


@router.get("/bookings/new-count")
def new_count(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return {"new": db.scalar(select(func.count(Booking.id)).where(Booking.seen_by_admin.is_(False))) or 0,
            "pending": db.scalar(select(func.count(Booking.id)).where(Booking.status == "pending")) or 0}


@router.post("/bookings/mark-seen")
def mark_seen(user: User = Depends(current_user), db: Session = Depends(get_db)):
    for b in db.scalars(select(Booking).where(Booking.seen_by_admin.is_(False))):
        b.seen_by_admin = True
    db.commit()
    return {"ok": True}


@router.get("/bookings/{booking_id}")
def get_booking(booking_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    b = db.get(Booking, booking_id)
    if not b:
        raise HTTPException(404, "Booking not found")
    if not b.seen_by_admin:
        b.seen_by_admin = True
        db.commit()
    return booking_to_dict(b)


@router.get("/bookings/{booking_id}/screenshot")
def booking_screenshot(booking_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    b = db.get(Booking, booking_id)
    if not b or not b.payment_screenshot:
        raise HTTPException(404, "No screenshot")
    path = get_settings().upload_dir / "payments" / b.payment_screenshot
    if not path.exists():
        raise HTTPException(404, "File missing")
    return FileResponse(path)


class StatusIn(BaseModel):
    status: str
    notes: str | None = None


@router.patch("/bookings/{booking_id}")
def update_booking(booking_id: int, body: StatusIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    b = db.get(Booking, booking_id)
    if not b:
        raise HTTPException(404, "Booking not found")
    if body.notes is not None:
        b.notes = body.notes
    try:
        slots.set_status(db, b, body.status)
    except BookingError as e:
        raise HTTPException(e.status_code, e.message)
    return booking_to_dict(b)


class ManualBookingIn(BaseModel):
    sport_id: int
    date: date
    start_min: int
    count: int = 1
    customer_name: str
    phone: str
    team_name: str = ""
    players: int = 0
    source: str = "phone"   # walkin | phone
    status: str = "confirmed"
    payment_method: str = "venue"
    notes: str = ""


@router.post("/bookings")
def manual_booking(body: ManualBookingIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    try:
        b = slots.create_booking(db, sport_id=body.sport_id, d=body.date, start_min=body.start_min, count=body.count,
                                 customer_name=body.customer_name, phone=body.phone, team_name=body.team_name,
                                 players=body.players, payment_method=body.payment_method,
                                 source=body.source if body.source in ("walkin", "phone") else "phone",
                                 notes=f"{body.notes} (added by {user.name or user.email})".strip(),
                                 status=body.status if body.status in ("pending", "confirmed") else "confirmed",
                                 allow_past=True)
    except BookingError as e:
        raise HTTPException(e.status_code, e.message)
    return booking_to_dict(b)


# ------------------------------------------------------------------ calendar & blocks
@router.get("/calendar")
def calendar(sport_id: int, date: date, user: User = Depends(current_user), db: Session = Depends(get_db)):
    day = slots.day_slots(db, sport_id, date)
    refs = {}
    for bs in db.scalars(select(BookingSlot).where(BookingSlot.sport_id == sport_id, BookingSlot.date == date)):
        b = bs.booking
        refs[bs.slot_min] = {"id": b.id, "reference": b.reference, "customer_name": b.customer_name,
                             "status": b.status, "team_name": b.team_name}
    blocks = {bl.slot_min: bl.id for bl in db.scalars(select(BlockedSlot).where(BlockedSlot.sport_id == sport_id,
                                                                                BlockedSlot.date == date))}
    out = []
    for s in day:
        d = s.to_dict()
        d["booking"] = refs.get(s.start_min)
        d["block_id"] = blocks.get(s.start_min)
        out.append(d)
    return {"date": date.isoformat(), "date_label": slots.fmt_date(date), "slots": out}


class BlockIn(BaseModel):
    sport_id: int
    date: date
    slot_mins: list[int]
    reason: str = "Maintenance"


@router.post("/blocks")
def block_slots(body: BlockIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    taken = set(db.scalars(select(BookingSlot.slot_min).where(BookingSlot.sport_id == body.sport_id,
                                                              BookingSlot.date == body.date)))
    existing = set(db.scalars(select(BlockedSlot.slot_min).where(BlockedSlot.sport_id == body.sport_id,
                                                                 BlockedSlot.date == body.date)))
    added, skipped = 0, []
    for m in body.slot_mins:
        if m in taken:
            skipped.append(slots.fmt_short(m))
            continue
        if m in existing:
            continue
        db.add(BlockedSlot(sport_id=body.sport_id, date=body.date, slot_min=m, reason=body.reason[:200]))
        added += 1
    db.commit()
    return {"added": added, "skipped_booked": skipped}


@router.delete("/blocks/{block_id}")
def unblock(block_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    bl = db.get(BlockedSlot, block_id)
    if bl:
        db.delete(bl)
        db.commit()
    return {"ok": True}


# ------------------------------------------------------------------ enquiries
@router.get("/enquiries")
def enquiries(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return [{"id": e.id, "kind": e.kind, "name": e.name, "phone": e.phone, "email": e.email, "company": e.company,
             "package": e.package, "preferred_date": e.preferred_date, "message": e.message, "handled": e.handled,
             "created_at": e.created_at.isoformat() + "Z"}
            for e in db.scalars(select(Enquiry).order_by(Enquiry.created_at.desc()).limit(200))]


@router.patch("/enquiries/{eid}")
def enquiry_handled(eid: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    e = db.get(Enquiry, eid)
    if not e:
        raise HTTPException(404)
    e.handled = not e.handled
    db.commit()
    return {"handled": e.handled}


# ------------------------------------------------------------------ sports, bands, deals (owner)
class SportIn(BaseModel):
    name: str = Field(min_length=2, max_length=60)
    description: str = ""
    max_players_per_side: int = Field(default=8, ge=1, le=30)
    is_active: bool = True
    sort_order: int = 0


@router.get("/sports")
def sports(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return [sport_dict(s) | {"sort_order": s.sort_order}
            for s in db.scalars(select(Sport).order_by(Sport.sort_order, Sport.id))]


@router.post("/sports")
def add_sport(body: SportIn, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    slug = re.sub(r"[^a-z0-9]+", "-", body.name.lower()).strip("-")
    if db.scalar(select(Sport).where(or_(Sport.slug == slug, Sport.name == body.name))):
        raise HTTPException(400, "A sport with that name already exists")
    s = Sport(slug=slug, **body.model_dump())
    db.add(s)
    db.commit()
    return sport_dict(s)


@router.put("/sports/{sid}")
def edit_sport(sid: int, body: SportIn, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    s = db.get(Sport, sid)
    if not s:
        raise HTTPException(404)
    for k, v in body.model_dump().items():
        setattr(s, k, v)
    db.commit()
    return sport_dict(s)


class BandIn(BaseModel):
    name: str
    sport_id: int | None = None
    start_hour: int = Field(ge=0, le=23)
    end_hour: int = Field(ge=1, le=24)
    days: str = "all"
    price_per_hour: int = Field(ge=0, le=1_000_000)
    is_peak: bool = False


def band_dict(b: TimeBand) -> dict:
    return {"id": b.id, "name": b.name, "sport_id": b.sport_id, "start_hour": b.start_hour, "end_hour": b.end_hour,
            "days": b.days, "price_per_hour": b.price_per_hour, "is_peak": b.is_peak, "is_sample": b.is_sample}


@router.get("/bands")
def bands(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return [band_dict(b) for b in db.scalars(select(TimeBand).order_by(TimeBand.sport_id, TimeBand.start_hour))]


@router.post("/bands")
def add_band(body: BandIn, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    if body.days not in ("all", "weekdays", "weekends"):
        raise HTTPException(400, "days must be all, weekdays or weekends")
    b = TimeBand(**body.model_dump(), is_sample=False)
    db.add(b)
    db.commit()
    return band_dict(b)


@router.put("/bands/{bid}")
def edit_band(bid: int, body: BandIn, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    b = db.get(TimeBand, bid)
    if not b:
        raise HTTPException(404)
    for k, v in body.model_dump().items():
        setattr(b, k, v)
    b.is_sample = False
    db.commit()
    return band_dict(b)


@router.delete("/bands/{bid}")
def del_band(bid: int, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    b = db.get(TimeBand, bid)
    if b:
        db.delete(b)
        db.commit()
    return {"ok": True}


class DealIn(BaseModel):
    title: str
    description: str = ""
    badge: str = ""
    is_active: bool = True


def deal_dict(d: Deal) -> dict:
    return {"id": d.id, "title": d.title, "description": d.description, "badge": d.badge, "is_active": d.is_active,
            "is_sample": d.is_sample}


@router.get("/deals")
def deals(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return [deal_dict(d) for d in db.scalars(select(Deal).order_by(Deal.id))]


@router.post("/deals")
def add_deal(body: DealIn, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    d = Deal(**body.model_dump(), is_sample=False)
    db.add(d)
    db.commit()
    return deal_dict(d)


@router.put("/deals/{did}")
def edit_deal(did: int, body: DealIn, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    d = db.get(Deal, did)
    if not d:
        raise HTTPException(404)
    for k, v in body.model_dump().items():
        setattr(d, k, v)
    d.is_sample = False
    db.commit()
    return deal_dict(d)


@router.delete("/deals/{did}")
def del_deal(did: int, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    d = db.get(Deal, did)
    if d:
        db.delete(d)
        db.commit()
    return {"ok": True}


# ------------------------------------------------------------------ settings & content (owner)
@router.get("/settings")
def get_settings_all(user: User = Depends(owner_only), db: Session = Depends(get_db)):
    return site.get_all(db)


@router.put("/settings/{group}")
def put_settings(group: str, body: dict, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    if group not in site.DEFAULTS:
        raise HTTPException(404, "Unknown settings group")
    allowed = set(site.DEFAULTS[group])
    clean = {k: v for k, v in body.items() if k in allowed}
    if group == "booking":
        sm = int(clean.get("slot_minutes", 60))
        if sm not in (30, 45, 60, 90, 120):
            raise HTTPException(400, "Slot length must be 30, 45, 60, 90 or 120 minutes")
        oh, ch = int(clean.get("open_hour", 0)), int(clean.get("close_hour", 24))
        if not (0 <= oh < ch <= 24):
            raise HTTPException(400, "Opening hour must be before closing hour (0-24)")
    out = site.set_group(db, group, clean)
    if group in ("policy", "content", "business"):
        kb.kb_index.mark_dirty()
    return out


@router.post("/hero")
def upload_hero(file: UploadFile = File(...), user: User = Depends(owner_only), db: Session = Depends(get_db)):
    name = save_image(file, "public")
    return site.set_group(db, "content", {"hero_image": f"/uploads/public/{name}"})


@router.get("/gallery")
def gallery(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return [{"id": g.id, "url": g.url, "caption": g.caption, "credit": g.credit, "credit_url": g.credit_url,
             "is_stock": g.is_stock, "sort_order": g.sort_order}
            for g in db.scalars(select(GalleryImage).order_by(GalleryImage.sort_order, GalleryImage.id))]


@router.post("/gallery")
def add_gallery(file: UploadFile = File(...), caption: str = Form(""), user: User = Depends(owner_only),
                db: Session = Depends(get_db)):
    name = save_image(file, "public")
    g = GalleryImage(url=f"/uploads/public/{name}", caption=caption[:200], is_stock=False, sort_order=-1)
    db.add(g)
    db.commit()
    return {"id": g.id, "url": g.url}


class GalleryEdit(BaseModel):
    caption: str = ""
    sort_order: int = 0


@router.put("/gallery/{gid}")
def edit_gallery(gid: int, body: GalleryEdit, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    g = db.get(GalleryImage, gid)
    if not g:
        raise HTTPException(404)
    g.caption, g.sort_order = body.caption[:200], body.sort_order
    db.commit()
    return {"ok": True}


@router.delete("/gallery/{gid}")
def del_gallery(gid: int, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    g = db.get(GalleryImage, gid)
    if g:
        if g.url.startswith("/uploads/public/"):
            (get_settings().upload_dir / "public" / g.url.rsplit("/", 1)[1]).unlink(missing_ok=True)
        db.delete(g)
        db.commit()
    return {"ok": True}


# ------------------------------------------------------------------ chatbot knowledge base (owner)
class FAQIn(BaseModel):
    question: str = Field(min_length=3)
    answer: str = Field(min_length=2)
    category: str = "general"
    is_active: bool = True
    resolve_log_id: int | None = None


def faq_dict(f: FAQ) -> dict:
    return {"id": f.id, "question": f.question, "answer": f.answer, "category": f.category, "is_sample": f.is_sample,
            "is_active": f.is_active}


@router.get("/kb/faqs")
def faqs(user: User = Depends(owner_only), db: Session = Depends(get_db)):
    return [faq_dict(f) for f in db.scalars(select(FAQ).order_by(FAQ.category, FAQ.id))]


@router.post("/kb/faqs")
def add_faq(body: FAQIn, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    f = FAQ(question=body.question, answer=body.answer, category=body.category, is_active=body.is_active)
    db.add(f)
    if body.resolve_log_id:
        log = db.get(ChatLog, body.resolve_log_id)
        if log:
            log.resolved = True
    db.commit()
    kb.kb_index.mark_dirty()
    return faq_dict(f)


@router.put("/kb/faqs/{fid}")
def edit_faq(fid: int, body: FAQIn, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    f = db.get(FAQ, fid)
    if not f:
        raise HTTPException(404)
    f.question, f.answer, f.category, f.is_active = body.question, body.answer, body.category, body.is_active
    f.is_sample = False
    db.commit()
    kb.kb_index.mark_dirty()
    return faq_dict(f)


@router.delete("/kb/faqs/{fid}")
def del_faq(fid: int, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    f = db.get(FAQ, fid)
    if f:
        db.delete(f)
        db.commit()
        kb.kb_index.mark_dirty()
    return {"ok": True}


@router.get("/kb/docs")
def docs(user: User = Depends(owner_only), db: Session = Depends(get_db)):
    return [{"id": d.id, "name": d.original_name, "chars": d.chars, "uploaded_at": d.uploaded_at.isoformat() + "Z"}
            for d in db.scalars(select(KBDocument).order_by(KBDocument.uploaded_at.desc()))]


@router.post("/kb/docs")
def upload_doc(file: UploadFile = File(...), user: User = Depends(owner_only), db: Session = Depends(get_db)):
    ext = (file.filename or "").rsplit(".", 1)[-1].lower()
    if ext not in ("pdf", "txt", "md"):
        raise HTTPException(400, "Upload a PDF, TXT or MD file")
    data = file.file.read(10 * 1024 * 1024 + 1)
    if len(data) > 10 * 1024 * 1024:
        raise HTTPException(400, "File too large (max 10 MB)")
    name = f"{uuid.uuid4().hex}.{ext}"
    path = get_settings().kb_docs_dir / name
    path.write_bytes(data)
    chars = len(kb.read_document(path))
    if chars == 0:
        path.unlink(missing_ok=True)
        raise HTTPException(400, "No readable text found in that file")
    d = KBDocument(filename=name, original_name=(file.filename or name)[:255], chars=chars)
    db.add(d)
    db.commit()
    kb.kb_index.mark_dirty()
    return {"id": d.id, "name": d.original_name, "chars": chars}


@router.delete("/kb/docs/{did}")
def del_doc(did: int, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    d = db.get(KBDocument, did)
    if d:
        (get_settings().kb_docs_dir / d.filename).unlink(missing_ok=True)
        db.delete(d)
        db.commit()
        kb.kb_index.mark_dirty()
    return {"ok": True}


@router.post("/kb/rebuild")
def rebuild(user: User = Depends(owner_only)):
    return kb.kb_index.rebuild()


@router.get("/kb/status")
def kb_status(user: User = Depends(owner_only)):
    kb.kb_index.ensure_ready()
    return {"index": kb.kb_index.status(), "llm": llm.status(), "embed_model": get_settings().HF_EMBED_MODEL}


@router.get("/chat/logs")
def chat_logs(unanswered: bool = False, limit: int = 100, user: User = Depends(owner_only),
              db: Session = Depends(get_db)):
    stmt = select(ChatLog)
    if unanswered:
        stmt = stmt.where(ChatLog.answered.is_(False), ChatLog.resolved.is_(False))
    rows = db.scalars(stmt.order_by(ChatLog.created_at.desc()).limit(min(limit, 500)))
    return [{"id": c.id, "session_id": c.session_id, "question": c.question, "answer": c.answer, "intent": c.intent,
             "answered": c.answered, "source": c.source, "resolved": c.resolved,
             "created_at": c.created_at.isoformat() + "Z"} for c in rows]


@router.patch("/chat/logs/{lid}/resolve")
def resolve_log(lid: int, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    c = db.get(ChatLog, lid)
    if c:
        c.resolved = True
        db.commit()
    return {"ok": True}


# ------------------------------------------------------------------ staff users (owner)
class StaffIn(BaseModel):
    email: str = Field(pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    name: str = ""
    password: str | None = Field(default=None, min_length=8)
    role: str = "staff"
    is_active: bool = True


@router.get("/users")
def users(user: User = Depends(owner_only), db: Session = Depends(get_db)):
    return [user_dict(u) for u in db.scalars(select(User).order_by(User.id))]


@router.post("/users")
def add_user(body: StaffIn, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    if not body.password:
        raise HTTPException(400, "Password required (min 8 characters)")
    if db.scalar(select(User).where(func.lower(User.email) == body.email.lower())):
        raise HTTPException(400, "That email is already used")
    u = User(email=body.email.lower(), name=body.name, password_hash=hash_password(body.password),
             role="owner" if body.role == "owner" else "staff", is_active=body.is_active)
    db.add(u)
    db.commit()
    return user_dict(u)


@router.put("/users/{uid}")
def edit_user(uid: int, body: StaffIn, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    u = db.get(User, uid)
    if not u:
        raise HTTPException(404)
    if u.id == user.id and (body.role != "owner" or not body.is_active):
        raise HTTPException(400, "You can't demote or disable your own account")
    u.email, u.name, u.is_active = body.email.lower(), body.name, body.is_active
    u.role = "owner" if body.role == "owner" else "staff"
    if body.password:
        u.password_hash = hash_password(body.password)
    db.commit()
    return user_dict(u)
