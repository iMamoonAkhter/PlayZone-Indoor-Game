"""Parse dates and times from English and Roman Urdu chat messages (Asia/Karachi).

Examples:
    "Is 9pm free tomorrow?"            -> tomorrow, 21:00
    "kal raat 10 baje slot khali hai?" -> tomorrow, 22:00
    "aaj shaam"                         -> today, evening window
    "friday 8 baje"                     -> next Friday, 20:00 (bare 1-11 'baje' assumed PM, flagged)
"""
import re
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta

WEEKDAYS = {
    "monday": 0, "mon": 0, "pir": 0, "peer": 0, "somwar": 0,
    "tuesday": 1, "tue": 1, "tues": 1, "mangal": 1, "mangalwar": 1,
    "wednesday": 2, "wed": 2, "budh": 2, "budhwar": 2,
    "thursday": 3, "thu": 3, "thur": 3, "thurs": 3, "jumeraat": 3, "jumerat": 3, "jumairat": 3,
    "friday": 4, "fri": 4, "jumma": 4, "juma": 4, "jummah": 4,
    "saturday": 5, "sat": 5, "hafta": 5, "hafte": 5, "haftay": 5, "sanichar": 5,
    "sunday": 6, "sun": 6, "itwar": 6, "itwaar": 6, "atwar": 6,
}
MONTHS = {m: i for i, m in enumerate(
    ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"], start=1)}

# (start_hour, end_hour) windows, end exclusive (24 = midnight)
PERIODS = {
    "morning": (6, 12), "subah": (6, 12), "subha": (6, 12), "savere": (6, 12),
    "afternoon": (12, 17), "dopahar": (12, 17), "dopehar": (12, 17), "dophar": (12, 17), "noon": (12, 15),
    "evening": (17, 21), "shaam": (17, 21), "sham": (17, 21), "shām": (17, 21),
    "night": (21, 24), "raat": (21, 24), "rat": (21, 24), "tonight": (18, 24),
    "late night": (0, 5), "midnight": (0, 2),
}
PM_WORDS = {"shaam", "sham", "evening", "raat", "rat", "night", "tonight", "dopahar", "dopehar", "dophar", "afternoon"}
AM_WORDS = {"subah", "subha", "morning", "savere"}


@dataclass
class ParsedWhen:
    date: date
    date_explicit: bool = False
    date_label: str = "today"
    hour: int | None = None          # 0-23
    minute: int = 0
    window: tuple[int, int] | None = None  # hour window when only a period was given
    assumed_pm: bool = False
    notes: list[str] = field(default_factory=list)

    @property
    def start_min(self) -> int | None:
        return None if self.hour is None else self.hour * 60 + self.minute


def _tokens(text: str) -> list[str]:
    return re.findall(r"[a-zA-Z]+", text.lower())


def parse_date(text: str, today: date) -> tuple[date, bool, str]:
    t = text.lower()
    words = set(_tokens(t))
    if "day after tomorrow" in t or words & {"parson", "parso", "parsoon", "parsun"}:
        return today + timedelta(days=2), True, "day after tomorrow"
    if words & {"tomorrow", "tmrw", "tmr", "tomorow", "kal", "kl"}:
        return today + timedelta(days=1), True, "tomorrow"
    if words & {"today", "tonight", "aaj", "aj", "abhi", "now"}:
        return today, True, "today"
    # ISO date 2026-12-12
    m = re.search(r"\b(20\d\d)-(\d{1,2})-(\d{1,2})\b", t)
    if m:
        try:
            d = date(int(m[1]), int(m[2]), int(m[3]))
            return d, True, d.strftime("%a %d %b")
        except ValueError:
            pass
    # 12/12 or 12-12 (day/month, Pakistani format)
    m = re.search(r"\b(\d{1,2})/(\d{1,2})(?:/(\d{2,4}))?\b", t)
    if m:
        try:
            year = int(m[3]) if m[3] else today.year
            if year < 100:
                year += 2000
            d = date(year, int(m[2]), int(m[1]))
            if not m[3] and d < today:
                d = date(year + 1, d.month, d.day)
            return d, True, d.strftime("%a %d %b")
        except ValueError:
            pass
    # "12 dec", "dec 12", "12th december"
    m = re.search(r"\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?([a-z]{3})[a-z]*\b", t) or None
    m2 = re.search(r"\b([a-z]{3})[a-z]*\s+(\d{1,2})(?:st|nd|rd|th)?\b", t)
    for mm, day_i, mon_i in ((m, 1, 2), (m2, 2, 1)):
        if mm and mm[mon_i] in MONTHS:
            try:
                d = date(today.year, MONTHS[mm[mon_i]], int(mm[day_i]))
                if d < today:
                    d = date(today.year + 1, d.month, d.day)
                return d, True, d.strftime("%a %d %b")
            except ValueError:
                pass
    for w in _tokens(t):
        if w in WEEKDAYS:
            target = WEEKDAYS[w]
            delta = (target - today.weekday()) % 7
            if "next" in words and delta == 0:
                delta = 7
            d = today + timedelta(days=delta)
            return d, True, "today" if delta == 0 else d.strftime("%A %d %b")
    return today, False, "today"


TIME_RE = re.compile(
    r"\b(\d{1,2})(?::|\.)?(\d{2})?\s*(am|pm|a\.m\.|p\.m\.|baje|bje|bajay|baj|o'?clock|hrs|h)?\b", re.I)


def parse_time(text: str) -> tuple[int | None, int, tuple[int, int] | None, bool]:
    """Returns (hour, minute, window, assumed_pm)."""
    t = text.lower()
    words = set(_tokens(t))
    window = None
    for key in sorted(PERIODS, key=len, reverse=True):
        if (" " in key and key in t) or key in words:
            window = PERIODS[key]
            break
    has_pm_word = bool(words & PM_WORDS)
    has_am_word = bool(words & AM_WORDS)

    for m in TIME_RE.finditer(t):
        h = int(m[1])
        mins = int(m[2]) if m[2] else 0
        suffix = (m[3] or "").replace(".", "").lower()
        # skip numbers that are clearly not times
        after = t[m.end():m.end() + 12]
        before = t[max(0, m.start() - 4):m.start()]
        if not suffix and re.match(r"\s*(ghant|hour|hr\b|player|log|bande|aadmi|people|person|rupe|rs|pkr|min|slot|team|over)", after):
            continue
        if re.search(r"(rs|pkr)\s*$", before):
            continue
        if mins >= 60 or h > 24:
            continue
        if not suffix and not m[2]:
            # bare number: only treat as time with a time-ish context word
            if not (words & (PM_WORDS | AM_WORDS | {"at", "baje", "bje", "pe", "par", "time", "slot", "free",
                                                    "available", "khali", "khaali"})):
                continue
            if h > 24 or (h == 0):
                continue
        if suffix in ("am",):
            hour = 0 if h == 12 else h
            return hour % 24, mins, window, False
        if suffix in ("pm",):
            hour = 12 if h == 12 else h + 12
            return hour % 24, mins, window, False
        if h >= 13 or (m[2] and h == 0) or suffix in ("hrs", "h"):
            return h % 24, mins, window, False
        # 1-12 with baje / bare: use period words
        if h == 12:
            if words & {"raat", "rat", "night", "midnight"}:
                return 0, mins, window, False
            return 12, mins, window, False
        if has_am_word:
            return h, mins, window, False
        if words & {"raat", "rat", "night", "tonight"} and h <= 4:
            return h, mins, window, False  # "raat 2 baje" = 2 AM
        if has_pm_word:
            return h + 12, mins, window, False
        # no hint: an arena's 1-11 'baje' almost always means PM - flag the assumption
        return h + 12, mins, window, True
    return None, 0, window, False


def parse_when(text: str, now: datetime) -> ParsedWhen:
    d, explicit, label = parse_date(text, now.date())
    # remove date expressions so their numbers aren't read as times ("12/12 at 6pm", "dec 15 10pm")
    months = "|".join(MONTHS)
    time_text = re.sub(r"\b20\d\d-\d{1,2}-\d{1,2}\b|\b\d{1,2}/\d{1,2}(?:/\d{2,4})?\b", " ", text, flags=re.I)
    time_text = re.sub(rf"\b\d{{1,2}}(?:st|nd|rd|th)?\s+(?:of\s+)?(?:{months})[a-z]*\b|\b(?:{months})[a-z]*\s+\d{{1,2}}(?:st|nd|rd|th)?\b",
                       " ", time_text, flags=re.I)
    hour, minute, window, assumed = parse_time(time_text)
    words = set(_tokens(text.lower()))
    if "tonight" in words and not explicit:
        d, explicit, label = now.date(), True, "today"
    # "raat 1 baje" asked "kal raat" = after midnight of the next calendar day is ambiguous; keep calendar date.
    p = ParsedWhen(date=d, date_explicit=explicit, date_label=label, hour=hour, minute=minute,
                   window=None if hour is not None else window, assumed_pm=assumed)
    if assumed:
        p.notes.append("assumed_pm")
    return p
