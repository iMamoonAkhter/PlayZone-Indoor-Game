"""PlayZone AI - the chat orchestrator.

Flow per message:
  1. intents.route()  -> what is being asked (Python rules + embeddings, never the LLM)
  2. live tools        -> availability / prices / hours / contact straight from the database
  3. RAG               -> FAISS search over FAQs, policy, content and uploaded docs
  4. LLM (optional)    -> phrases the RAG answer from the retrieved context only
  5. guardrails        -> any number/price/time in the LLM answer must exist in the facts, else template answer

Availability, prices, hours, location and contact are always answered by deterministic templates built from
the database, so they can never drift from what the booking page shows.
"""
import re
import time
from dataclasses import dataclass, field
from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import ChatLog, Deal, Sport
from . import intents, kb, llm, site
from .slots import (bands_for_sport, day_slots, fmt_date, fmt_pkr, fmt_short, fmt_time, get_sport, now_local,
                    slot_starts)
from .timeparse import parse_when

PHONE = site.PHONE
CALL_LINE = f"For anything else, call {PHONE}."
NOT_SURE = f"I'm not sure about that - please call {PHONE} and the Play Zone team will help."
QUICK_REPLIES = ["Slots today", "Price per hour", "How to book", "Location"]

_sessions: dict[str, dict] = {}


@dataclass
class Reply:
    answer: str
    intent: str
    answered: bool = True
    source: str = "template"   # template | llm | faq | fallback
    chips: list[dict] = field(default_factory=list)
    links: list[dict] = field(default_factory=list)
    quick_replies: list[str] = field(default_factory=lambda: list(QUICK_REPLIES))
    facts: str = ""

    def to_dict(self) -> dict:
        return {"answer": self.answer, "intent": self.intent, "answered": self.answered, "source": self.source,
                "chips": self.chips, "links": self.links, "quick_replies": self.quick_replies}


# ------------------------------------------------------------------ helpers
def _session(sid: str) -> dict:
    now = time.time()
    for k in [k for k, v in _sessions.items() if now - v.get("ts", 0) > 3600]:
        _sessions.pop(k, None)
    s = _sessions.setdefault(sid or "anon", {})
    s["ts"] = now
    return s


def _sample_tag(db: Session) -> str:
    return " (sample rates - Play Zone will confirm final prices)" if site.get_group(db, "booking").get(
        "pricing_is_sample", True) else ""


def _clean_sample(text: str) -> str:
    return re.sub(r"^SAMPLE:\s*", "(Sample policy) ", text.strip())


def _chip(sport: Sport, d: date, start_min: int, price: int | None = None) -> dict:
    label = f"{d.strftime('%a %d %b')} · {fmt_short(start_min)}"
    return {"label": label, "url": f"/book?sport={sport.slug}&date={d.isoformat()}&start={start_min}",
            "sport": sport.slug, "date": d.isoformat(), "start_min": start_min, "price": price}


def _find_sport(db: Session, text: str) -> tuple[Sport | None, str | None]:
    """Returns (bookable sport, name of an unavailable sport the user asked for)."""
    t = text.lower()
    all_sports = list(db.scalars(select(Sport).order_by(Sport.sort_order, Sport.id)))
    for s in all_sports:
        if s.name.lower() in t or s.slug in t:
            return (s, None) if s.is_active else (None, s.name)
    for word in ("football", "futsal", "badminton", "tennis", "padel", "volleyball", "basketball", "hockey"):
        if re.search(rf"\b{word}\b", t):
            return None, word.capitalize()
    return get_sport(db), None


def _bands_text(db: Session, sport: Sport) -> tuple[str, list[int]]:
    _, step = slot_starts(db)
    lines, prices = [], []
    for b in bands_for_sport(db, sport.id):
        days = "" if b.days == "all" else f", {b.days}"
        lines.append(f"• {b.name} ({fmt_short(b.start_hour * 60)} - {fmt_short(b.end_hour * 60)}{days}): "
                     f"{fmt_pkr(b.price_per_hour)}/hour")
        prices.append(b.price_per_hour)
    return "\n".join(lines), prices


# ------------------------------------------------------------------ live-data answers
def answer_availability(db: Session, text: str, sess: dict) -> Reply:
    sport, missing = _find_sport(db, text)
    if missing or not sport:
        return Reply(f"Online booking is currently available for {get_sport(db).name if get_sport(db) else 'cricket'} "
                     f"only. For {missing or 'other sports'}, please call {PHONE} to check.", "availability")
    now = now_local()
    pw = parse_when(text, now)
    if not pw.date_explicit and sess.get("date") and sess["date"] >= now.date():
        pw.date = sess["date"]
        pw.date_label = "today" if pw.date == now.date() else pw.date.strftime("%A %d %b")
    sess["date"] = pw.date
    window_days = int(site.get_group(db, "booking").get("booking_window_days") or 30)
    if pw.date < now.date():
        return Reply("That date has already passed. Which upcoming day would you like to check?", "availability")
    if pw.date > now.date() + timedelta(days=window_days):
        return Reply(f"Online booking opens up to {window_days} days ahead. Please pick an earlier date or call {PHONE}.",
                     "availability")

    slots = day_slots(db, sport.id, pw.date)
    free = [s for s in slots if s.status == "available"]
    day_txt = "today" if pw.date == now.date() else ("tomorrow" if pw.date == now.date() + timedelta(days=1)
                                                    else pw.date.strftime("%A %d %b"))
    facts = [f"{sport.name} on {fmt_date(pw.date)}: " + ", ".join(f"{fmt_short(s.start_min)}={s.status}" for s in slots)]
    note = (f" (I took that as {fmt_short(pw.start_min)} - for the morning say 'subah' or 'am'.)"
            if pw.assumed_pm and pw.start_min is not None else "")

    def nearest(target: int, n: int = 3):
        return sorted(free, key=lambda s: abs(s.start_min - target))[:n]

    if pw.start_min is not None:
        slot = next((s for s in slots if s.start_min <= pw.start_min < s.end_min), None)
        if not slot:
            hours = site.get_group(db, "business")["hours_text"]
            return Reply(f"{fmt_short(pw.start_min)} is outside our booking hours ({hours}).", "availability",
                         facts="\n".join(facts))
        day_full = f"{day_txt} ({pw.date.strftime('%a %d %b')})" if day_txt in ("today", "tomorrow") else day_txt
        when = f"{day_full} at {fmt_time(slot.start_min)} - {fmt_time(slot.end_min)}"
        if slot.status == "available":
            peak = "peak" if slot.is_peak else "off-peak"
            sample = " Sample rates - Play Zone will confirm final prices." if _sample_tag(db) else ""
            ans = (f"Yes! {sport.name} {when} is available - {fmt_pkr(slot.price)} for the slot ({peak} rate).{sample} "
                   f"Tap the time below to book it.{note}")
            return Reply(ans, "availability", chips=[_chip(sport, pw.date, slot.start_min, slot.price)],
                         facts="\n".join(facts))
        reason = {"booked": "already booked", "blocked": "not available (blocked by the arena)",
                  "past": "already over"}[slot.status]
        alts = nearest(slot.start_min)
        if alts:
            ans = (f"Sorry, {sport.name} {when} is {reason}.{note} Nearest free slots {day_txt}: "
                   + ", ".join(fmt_short(s.start_min) for s in sorted(alts, key=lambda s: s.start_min)) + ".")
            chips = [_chip(sport, pw.date, s.start_min, s.price) for s in sorted(alts, key=lambda s: s.start_min)]
        else:
            ans = f"Sorry, {sport.name} {when} is {reason}, and there are no other free slots {day_txt}.{note} Try another day?"
            chips = []
        return Reply(ans, "availability", chips=chips, facts="\n".join(facts))

    pool = free
    label = day_txt
    if pw.window:
        a, b = pw.window
        pool = [s for s in free if a * 60 <= s.start_min < b * 60]
        label = f"{day_txt} in that time ({fmt_short(a * 60)} - {fmt_short(b * 60 % 1440)})"
    if not pool:
        nxt = None
        for i in range(1, 8):
            d2 = pw.date + timedelta(days=i)
            f2 = [s for s in day_slots(db, sport.id, d2) if s.status == "available"]
            if f2:
                nxt = (d2, f2)
                break
        if nxt:
            d2, f2 = nxt
            return Reply(f"No free {sport.name} slots {label}. The next free slots are on {d2.strftime('%A %d %b')}: "
                         + ", ".join(fmt_short(s.start_min) for s in f2[:6]) + ".", "availability",
                         chips=[_chip(sport, d2, s.start_min, s.price) for s in f2[:6]], facts="\n".join(facts))
        return Reply(f"No free {sport.name} slots {label}. Please call {PHONE}.", "availability", facts="\n".join(facts))
    shown = pool[:8]
    more = f" (+{len(pool) - len(shown)} more on the booking page)" if len(pool) > len(shown) else ""
    ans = (f"Free {sport.name} slots {label} ({pw.date.strftime('%a %d %b')}): "
           + ", ".join(fmt_short(s.start_min) for s in shown) + f"{more}. Tap a time to book it.")
    return Reply(ans, "availability", chips=[_chip(sport, pw.date, s.start_min, s.price) for s in shown],
                 facts="\n".join(facts))


def answer_price(db: Session, text: str) -> Reply:
    sport, missing = _find_sport(db, text)
    if missing or not sport:
        return Reply(f"We only have online rates for {get_sport(db).name if get_sport(db) else 'cricket'} right now. "
                     f"For {missing or 'other sports'} please call {PHONE}.", "price")
    _, step = slot_starts(db)
    bands_txt, _ = _bands_text(db, sport)
    deals = [d for d in db.scalars(select(Deal).where(Deal.is_active.is_(True)))]
    now = now_local()
    pw = parse_when(text, now)
    head = ""
    if pw.start_min is not None:
        slot = next((s for s in day_slots(db, sport.id, pw.date) if s.start_min <= pw.start_min < s.end_min), None)
        if slot:
            head = (f"{fmt_time(slot.start_min)} on {pw.date.strftime('%a %d %b')} is {'peak' if slot.is_peak else 'off-peak'}: "
                    f"{fmt_pkr(slot.price)} for {step} minutes.\n")
    deal_txt = ""
    if deals:
        deal_txt = "\nDeals: " + "; ".join(f"{d.title}{' - ' + d.description if d.description else ''}" for d in deals)
    ans = (f"{head}{sport.name} rates per hour{_sample_tag(db)}:\n{bands_txt}\nSlots are {step} minutes; the booking page "
           f"applies peak/off-peak pricing automatically.{deal_txt}")
    return Reply(ans, "price", links=[{"label": "See pricing", "url": "/pricing"}, {"label": "Book a Slot", "url": "/book"}])


def answer_timings(db: Session, text: str) -> Reply:
    biz = site.get_group(db, "business")
    cfg = site.get_group(db, "booking")
    starts, step = slot_starts(db)
    extra = ""
    pw = parse_when(text, now_local())
    if pw.start_min is not None:
        inside = any(s <= pw.start_min < s + step for s in starts)
        extra = (f" Yes, {fmt_short(pw.start_min)} is within our hours." if inside
                 else f" {fmt_short(pw.start_min)} is outside our booking hours.")
    hours = biz["hours_text"]
    if int(cfg.get("open_hour", 0)) != 0 or int(cfg.get("close_hour", 24)) != 24:
        hours = f"{hours} (bookable {fmt_short(starts[0])} - {fmt_short(starts[-1] + step)})"
    return Reply(f"Play Zone is {hours[0].lower() + hours[1:]}.{extra} Slots are {step} minutes and can be booked up to "
                 f"{cfg.get('booking_window_days', 30)} days ahead.", "timings",
                 links=[{"label": "Slots today", "prompt": "Slots today"}])


def answer_location(db: Session) -> Reply:
    biz = site.get_group(db, "business")
    return Reply(f"We're at {biz['address']}. Open in Google Maps for directions, or call {biz['phone']} if you need help "
                 f"finding us.", "location", links=[{"label": "Open in Google Maps", "url": biz["map_link"], "external": True},
                                                    {"label": "Contact page", "url": "/contact"}])


def answer_contact(db: Session) -> Reply:
    biz = site.get_group(db, "business")
    return Reply(f"Call Play Zone on {biz['phone']} (open 24/7). You can also message us on Instagram (@playzonejt) or "
                 f"Facebook, or use the contact form.", "contact",
                 links=[{"label": f"Call {biz['phone']}", "url": f"tel:{biz['phone_tel']}", "external": True},
                        {"label": "Contact form", "url": "/contact"}])


def answer_booking_steps(db: Session) -> Reply:
    cfg = site.get_group(db, "booking")
    pay = []
    if cfg.get("allow_pay_at_venue", True):
        pay.append("Pay at venue")
    if cfg.get("allow_advance", True):
        pay.append("Advance payment (JazzCash/EasyPaisa + screenshot)")
    ans = ("Booking takes about a minute:\n1. Open Book a Slot and pick the sport and date.\n"
           "2. Tap the free hours you want (consecutive slots).\n3. Enter your name, phone, team name and players.\n"
           f"4. Choose {' or '.join(pay)}.\n5. Submit and save your booking reference (e.g. PZ-ABC123).\n"
           "Your booking is pending until Play Zone confirms it - check it any time on My Booking.")
    return Reply(ans, "booking_steps", links=[{"label": "Book a Slot", "url": "/book"},
                                              {"label": "My Booking", "url": "/my-booking"}])


def answer_payment(db: Session) -> Reply:
    cfg = site.get_group(db, "booking")
    pay = site.get_group(db, "payment")
    parts = []
    if cfg.get("allow_pay_at_venue", True):
        parts.append("pay at the venue")
    if cfg.get("allow_advance", True):
        parts.append(f"send an advance of {cfg.get('advance_percent', 50)}% by JazzCash or EasyPaisa and upload the "
                     f"screenshot while booking")
    sample = " (sample policy - Play Zone will confirm)" if pay.get("is_sample", True) else ""
    return Reply(f"You can {' or '.join(parts)}{sample}. The account details are shown on the booking page. "
                 f"Bookings stay pending until Play Zone checks them.", "payment",
                 links=[{"label": "Booking policy", "url": "/policy"}])


def answer_sports(db: Session, text: str) -> Reply:
    active = list(db.scalars(select(Sport).where(Sport.is_active.is_(True)).order_by(Sport.sort_order)))
    names = ", ".join(s.name for s in active) or "cricket"
    _, missing = _find_sport(db, text)
    if missing:
        return Reply(f"Online booking is currently for {names} only. For {missing.lower()}, please call {PHONE} to check "
                     f"with the Play Zone team.", "sports")
    return Reply(f"You can book {names} online. Other sports may be added later - call {PHONE} to ask.", "sports")


def answer_players(db: Session, text: str) -> Reply:
    sport, missing = _find_sport(db, text)
    sport = sport or get_sport(db)
    sample = " (sample setting - Play Zone will confirm)" if site.get_group(db, "booking").get("rules_are_sample", True) else ""
    return Reply(f"{sport.name} allows up to {sport.max_players_per_side} players per side "
                 f"({sport.max_players_per_side * 2} in total){sample}.", "facilities")


def answer_booking_lookup() -> Reply:
    return Reply("To check a booking, open My Booking and enter your booking reference (e.g. PZ-ABC123) and the phone "
                 "number you booked with. For privacy I can't show booking details in chat.", "booking_lookup",
                 links=[{"label": "My Booking", "url": "/my-booking"}])


# ------------------------------------------------------------------ RAG + LLM
NUM_RE = re.compile(r"\d[\d,]*(?:\.\d+)?")
FORBIDDEN = re.compile(r"\b(i('| ha)ve booked|booked (it )?for you|i (have )?confirmed|your booking is confirmed|"
                       r"as an ai|language model)\b", re.I)


def _numbers(text: str) -> set[str]:
    return {n.replace(",", "").rstrip(".") for n in NUM_RE.findall(text)}


def guard(answer: str, allowed_text: str) -> bool:
    """True if the LLM answer is safe to show: every number in it appears in the facts/context, it's short and it
    doesn't claim to have made a booking."""
    if not answer or FORBIDDEN.search(answer):
        return False
    if len(answer.split()) > 110:
        return False
    allowed = _numbers(allowed_text) | {"0331", "7776024", "03317776024"}
    extra = {n for n in _numbers(answer) if n not in allowed}
    # allow list numbering "1." "2." etc
    extra = {n for n in extra if not (n.isdigit() and int(n) <= 6 and re.search(rf"(^|\n)\s*{n}[.)]", answer))}
    if extra:
        return False
    if re.search(r"https?://", answer) and not re.search(re.escape(answer[answer.find('http'):].split()[0]), allowed_text):
        return False
    return True


STOPWORDS = set("""a an the is are am was were be been do does did can could would should will shall may might i
me my we our you your he she it they them this that these those there here what which who whom whose when where why
how to of in on at by for with about from into over under and or but if then so not no yes any some all much many
more most very just also please tell know want need get got have has had kya hai hain ka ki ke ko se me mein main
hum ap aap tum ye yeh wo woh koi kuch kaise kese kab kahan bhi to na nahi haan ji jee aur ya par pe sakta sakte
sakti hoga hogi raha rahi rahe karna karo karein kar mujhe hamein apna apni playzone play zone arena
available availability free provide provided offer have there room allowed""".split())


def _content_words(text: str) -> set[str]:
    return {w for w in re.findall(r"[a-z]+", text.lower()) if len(w) >= 3 and w not in STOPWORDS}


def _overlaps(question: str, chunk: str) -> bool:
    """The chunk must share at least one meaningful word (or 5-letter stem / synonym) with the question, so a
    weak vector match never produces an unrelated answer."""
    from .embeddings import expand
    q = _content_words(expand(question))
    if not q:
        return True
    c = _content_words(expand(chunk))
    stems = {w[:5] for w in c}
    return any(w in c or (len(w) >= 5 and w[:5] in stems) for w in q)


def live_facts(db: Session) -> str:
    biz = site.get_group(db, "business")
    sport = get_sport(db)
    bands = _bands_text(db, sport)[0] if sport else ""
    return (f"Name: Play Zone. Address: {biz['address']}. Phone: {biz['phone']}. Hours: {biz['hours_text']}.\n"
            f"Rates{_sample_tag(db)}:\n{bands}")


def answer_rag(db: Session, text: str, intent: str, domain: bool) -> Reply:
    hits = kb.kb_index.search(text, k=4)
    threshold = 0.22 if kb.kb_index.backend == "hash" else 0.35
    if intent == "other":  # nothing in the router recognised it - demand a closer match
        threshold += 0.08
    good = [(c, s) for c, s in hits if s >= threshold and _overlaps(text, c.text)]
    if not good:
        if not domain:
            return answer_offtopic()
        return Reply(NOT_SURE, intent if intent != "other" else "other", answered=False, source="fallback")
    context = "\n---\n".join(c.text for c, _ in good[:4])
    facts = live_facts(db)
    out, _model = llm.generate(facts, context, text)
    if out:
        out = out.strip().strip('"')
        if "not sure" in out.lower() and len(out) < 140:
            return Reply(NOT_SURE, intent, answered=False, source="llm")
        if guard(out, facts + "\n" + context + "\n" + text):
            return Reply(out, intent, source="llm", facts=context)
    # Fallback: the best matching FAQ/policy text directly (accurate by construction)
    best = good[0][0]
    ans = _clean_sample(best.answer or best.text)
    if len(ans) > 600:
        ans = ans[:600].rsplit(" ", 1)[0] + "..."
    return Reply(f"{ans}\n{CALL_LINE}", intent, source="faq", facts=context)


def answer_offtopic() -> Reply:
    return Reply("I can only help with Play Zone - free slots, prices, timings, booking, policy and location. "
                 "Try \"Slots today\" or \"Price per hour\".", "offtopic")


# ------------------------------------------------------------------ entry point
def respond(db: Session, message: str, session_id: str = "") -> Reply:
    text = (message or "").strip()[:500]
    sess = _session(session_id)
    if not text:
        return Reply("Ask me about free slots, prices, timings or how to book.", "greeting")
    intent, info = intents.route(text)
    domain = info.get("domain", False)

    if intent == "greeting":
        r = Reply("Assalam-o-Alaikum! I'm PlayZone AI. I can check free slots, prices, timings and help you book. "
                  "What would you like to know?", "greeting")
    elif intent == "thanks":
        r = Reply(f"You're welcome! See you at Play Zone. {CALL_LINE}", "thanks")
    elif intent == "availability":
        r = answer_availability(db, text, sess)
    elif intent == "price":
        r = answer_price(db, text)
    elif intent == "timings":
        r = answer_timings(db, text)
    elif intent == "location":
        r = answer_location(db)
    elif intent == "contact":
        r = answer_contact(db)
    elif intent == "booking_steps":
        r = answer_booking_steps(db)
    elif intent == "payment" and not re.search(r"refund|wapis|wapas|cancel", text.lower()):
        r = answer_payment(db)
    elif intent == "sports":
        r = answer_sports(db, text)
    elif intent == "booking_lookup":
        r = answer_booking_lookup()
    elif intent == "offtopic":
        r = answer_offtopic()
    elif intent in ("facilities", "other") and re.search(r"\b(players?|log|bande|aadmi|team size|per side)\b", text.lower()):
        r = answer_players(db, text)
    else:  # policy, facilities, corporate, other -> RAG
        r = answer_rag(db, text, intent, domain or intent != "other")
        if intent == "corporate":
            r.links.append({"label": "Corporate & events", "url": "/corporate"})
        if intent == "policy":
            r.links.append({"label": "Booking policy", "url": "/policy"})
    return r


def log_chat(db: Session, session_id: str, question: str, reply: Reply) -> None:
    db.add(ChatLog(session_id=(session_id or "")[:64], question=question[:1000], answer=reply.answer[:2000],
                   intent=reply.intent, answered=reply.answered, source=reply.source))
    db.commit()
