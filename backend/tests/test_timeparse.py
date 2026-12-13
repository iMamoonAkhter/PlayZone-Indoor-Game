from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import pytest

from app.services.timeparse import parse_when

# Tuesday 8 Dec 2026, 3 PM Karachi time
NOW = datetime(2026, 12, 8, 15, 0, tzinfo=ZoneInfo("Asia/Karachi"))
TODAY = NOW.date()


@pytest.mark.parametrize("text,days,hour", [
    ("Is 9pm free tomorrow?", 1, 21),
    ("kal raat 10 baje slot available hai?", 1, 22),
    ("kal 8 baje slot khali hai?", 1, 20),          # bare 'baje' -> PM (flagged)
    ("aaj 7:30 pm", 0, 19),
    ("today at 21:00", 0, 21),
    ("subah 8 baje", 0, 8),
    ("raat 2 baje", 0, 2),
    ("raat 12 baje", 0, 0),
    ("parson shaam 6 baje", 2, 18),
    ("day after tomorrow 11am", 2, 11),
    ("friday 8pm", 3, 20),                           # Tue -> Fri
    ("jumma 9 baje", 3, 21),
    ("itwar ko 5 pm", 5, 17),                        # Sunday
    ("12/12 at 6pm", 4, 18),
    ("dec 15 10pm", 7, 22),
    ("12pm tomorrow", 1, 12),
    ("12am", 0, 0),
])
def test_dates_and_times(text, days, hour):
    p = parse_when(text, NOW)
    assert p.date == TODAY + timedelta(days=days), text
    assert p.hour == hour, text


@pytest.mark.parametrize("text,window", [
    ("aaj shaam koi slot?", (17, 21)),
    ("tomorrow evening", (17, 21)),
    ("kal subah", (6, 12)),
    ("any slot tonight", (18, 24)),
])
def test_periods(text, window):
    p = parse_when(text, NOW)
    assert p.hour is None and p.window == window


def test_numbers_that_are_not_times_are_ignored():
    assert parse_when("1 ghante ka rate kya hai", NOW).hour is None
    assert parse_when("we are 10 players", NOW).hour is None
    assert parse_when("2 hours booking price", NOW).hour is None


def test_assumed_pm_is_flagged():
    assert parse_when("kal 8 baje", NOW).assumed_pm is True
    assert parse_when("kal 8 pm", NOW).assumed_pm is False


def test_no_date_defaults_to_today():
    p = parse_when("is 9pm free", NOW)
    assert p.date == TODAY and p.date_explicit is False
