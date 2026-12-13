"""Intent router: keyword rules (English + Roman Urdu) first, embedding similarity to example
questions second. Runs in Python - the LLM never decides what kind of question it is."""
import re
import threading

import numpy as np

from . import embeddings

INTENTS = ("availability", "price", "timings", "booking_steps", "location", "policy", "contact", "payment",
           "sports", "facilities", "corporate", "booking_lookup", "greeting", "thanks", "offtopic", "other")

# (regex, weight). Patterns are matched against the lower-cased message.
RULES: dict[str, list[tuple[str, float]]] = {
    "availability": [
        (r"\b(available|availability|avail|free|khali|khaali|khaly|vacant|empty|open slot|milega|mil sakta|mil jaye|"
         r"booked\?|book ho sakta|is .* taken|slot[s]?)\b", 2.0),
        (r"\b(any|koi)\b.*\b(slot|time)\b", 1.0),
    ],
    "price": [
        (r"\b(price|prices|pricing|rate|rates|cost|costs|charge|charges|fee|fees|kitna|kitne|kitny|paise|paisay|"
         r"pkr|rupees|rs|how much|per hour|ghante ka|ghanta|peak|off-?peak|discount|deal|deals|offer|student|"
         r"package rate|kharcha)\b", 2.0),
    ],
    "timings": [
        (r"\b(timing|timings|opening hours|working hours|your hours|open|opening|close|closing|closed|band|khulta|khulte|khula|kab tak|kab se|"
         r"24/7|24 hours|24 ghante|what time|kis waqt|midnight|late night)\b", 1.6),
    ],
    "booking_steps": [
        (r"\b(how (do|can|to) (i|we)? ?book|how to book|book kaise|booking kaise|kaise book|kese book|"
         r"booking process|procedure|steps|reserve|reservation|book karna|book karni|book karwana)\b", 2.4),
    ],
    "location": [
        (r"\b(where|location|located|address|kahan|kahaan|kidhar|map|maps|directions|direction|route|reach|"
         r"johar town|block l|pin)\b", 2.0),
    ],
    "policy": [
        (r"\b(refund|refunds|cancel|cancellation|cancelled|policy|policies|wapis|wapas|money back|reschedule|"
         r"no.?show|late|rules|rule|terms)\b", 2.2),
    ],
    "contact": [
        (r"\b(contact|phone|number|call|mobile|rabta|instagram|facebook|insta|email|whatsapp|manager|owner)\b", 1.8),
    ],
    "payment": [
        (r"\b(pay|payment|jazzcash|jazz cash|easypaisa|easy paisa|advance|cash|card|bank|transfer|screenshot)\b", 1.9),
    ],
    "sports": [
        (r"\b(football|futsal|badminton|tennis|padel|volleyball|basketball|hockey|sports|games|other sport|"
         r"what sports|kaun se game|only cricket)\b", 2.0),
    ],
    "facilities": [
        (r"\b(parking|washroom|toilet|changing|equipment|bat|bats|ball|balls|kit|bring|shoes|water|"
         r"floodlight|lights|turf|nets|net|ac|air ?condition|canteen|food|seating|facility|facilities|size|"
         r"players|team size|how many players|kitne player|kitne log)\b", 1.5),
    ],
    "corporate": [
        (r"\b(corporate|office|company|companies|tournament|tournaments|event|events|team building|birthday|"
         r"league|bulk|monthly)\b", 2.0),
    ],
    "booking_lookup": [
        (r"\b(my booking|booking status|status of my|check (my )?booking|reference|ref no|pz-[a-z0-9]+|"
         r"booking confirm hui|confirmed\?)\b", 2.6),
    ],
    "greeting": [
        (r"^(hi+|hello+|hey+|salam|salaam|assalam[a-z ]*|aoa|a\.o\.a|good (morning|evening|afternoon)|yo)\b", 1.5),
    ],
    "thanks": [(r"\b(thanks|thank you|thx|shukriya|shukria|jazakallah|great|ok thanks)\b", 1.5)],
}

# Anything Play Zone related. If none of these appear AND retrieval is weak, the message is off-topic.
DOMAIN_RE = re.compile(
    r"\b(play ?zone|playzone|cricket|slot|slots|book|booking|booked|price|rate|hour|ghant|open|timing|arena|"
    r"turf|net|nets|ground|match|team|refund|cancel|policy|location|address|where|kahan|pay|advance|"
    r"jazzcash|easypaisa|football|badminton|sport|player|tournament|corporate|event|parking|kal|aaj|baje|"
    r"tomorrow|today|tonight|khali|free|available|venue|indoor|johar|lahore|contact|phone|call|reference|"
    r"deal|discount|student|bat|ball|shoes|kit|facility|facilities|play|khel|khelna|parking|washroom|toilet|"
    r"changing|ac|air ?condition|canteen|food|seating|equipment|lights|floodlight)\b", re.I)
FACILITY_RE = re.compile(r"\b(parking|washroom|toilet|changing|equipment|ac|air ?condition|canteen|food|seating|"
                         r"water|shoes|kit)\b", re.I)

EXAMPLES: dict[str, list[str]] = {
    "availability": ["Is 9pm free tomorrow?", "kal raat 10 baje slot available hai?", "Any slots today evening?",
                     "aaj koi slot khali hai", "Can I play at 8 tonight?", "Do you have space on Friday night?"],
    "price": ["What is the price per hour?", "1 ghante ka rate kya hai", "How much for two hours?",
              "Peak hour charges?", "Any student discount?", "kitne paise lagte hain"],
    "timings": ["What are your timings?", "When do you open?", "Are you open at night?", "kab tak khula hai"],
    "booking_steps": ["How do I book?", "booking kaise karte hain", "How can I reserve the ground?"],
    "location": ["Where are you located?", "address kya hai", "How do I reach you?"],
    "policy": ["Can I get a refund?", "What is your cancellation policy?", "paise wapis milenge?",
               "Can I reschedule my booking?"],
    "contact": ["What's your phone number?", "How can I contact you?"],
    "payment": ["How do I pay?", "Do you take JazzCash?", "Is advance payment required?"],
    "sports": ["Do you have football?", "Which sports can I play?", "badminton court hai?"],
    "facilities": ["Is parking available?", "Do you provide bats and balls?", "What should I bring?",
                   "How many players per team?"],
    "corporate": ["Do you do corporate events?", "Can we host an office tournament?"],
    "booking_lookup": ["How do I check my booking status?", "Is my booking confirmed?"],
    "offtopic": ["Who is the prime minister?", "Write me a poem", "What's the weather today?",
                 "Tell me a joke", "Solve this math problem", "What is the capital of France?",
                 "Who won the cricket world cup?", "Recommend a movie"],
}

_example_cache: dict[str, tuple[np.ndarray, list[str]]] = {}
_cache_lock = threading.Lock()


def keyword_scores(text: str) -> dict[str, float]:
    t = text.lower().strip()
    scores: dict[str, float] = {}
    for intent, rules in RULES.items():
        for pattern, weight in rules:
            hits = len(re.findall(pattern, t))
            if hits:
                scores[intent] = scores.get(intent, 0) + weight * min(hits, 2)
    return scores


def embedding_intent(text: str) -> tuple[str | None, float]:
    vecs, backend = embeddings.embed([text])
    with _cache_lock:
        if backend not in _example_cache:
            labels, sents = [], []
            for intent, exs in EXAMPLES.items():
                for e in exs:
                    labels.append(intent)
                    sents.append(e)
            ev, _ = embeddings.embed(sents, prefer=backend)
            _example_cache[backend] = (ev, labels)
        ev, labels = _example_cache[backend]
    sims = ev @ vecs[0]
    i = int(np.argmax(sims))
    threshold = 0.30 if backend == "hash" else 0.45
    return (labels[i], float(sims[i])) if sims[i] >= threshold else (None, float(sims[i]))


def has_time_or_date(text: str) -> bool:
    return bool(re.search(r"\b(\d{1,2}\s*(am|pm|baje|bje)|\d{1,2}:\d{2}|today|tonight|tomorrow|kal|aaj|parson|"
                          r"monday|tuesday|wednesday|thursday|friday|saturday|sunday|jumma|hafta|itwar|evening|"
                          r"morning|night|raat|shaam|subah)\b", text.lower()))


def route(text: str) -> tuple[str, dict]:
    t = text.lower().strip()
    scores = keyword_scores(t)
    info = {"keyword_scores": scores, "domain": bool(DOMAIN_RE.search(t))}
    if not t:
        return "other", info

    # conversational openers only when nothing else was asked
    if set(scores) <= {"greeting", "thanks"} and scores:
        return ("greeting" if "greeting" in scores else "thanks"), info
    scores.pop("greeting", None)
    if "thanks" in scores and len(scores) > 1:
        scores.pop("thanks")

    timeish = has_time_or_date(t)
    if "policy" in scores and re.search(r"refund|wapis|wapas|cancel|reschedule|money back", t):
        return "policy", info
    if FACILITY_RE.search(t) and not timeish and not re.search(r"\bslots?\b", t):
        return "facilities", info
    # explicit precedence for common overlaps
    if "booking_lookup" in scores:
        return "booking_lookup", info
    if "booking_steps" in scores and "availability" not in scores:
        return "booking_steps", info
    if "availability" in scores and ("price" not in scores or timeish):
        if "timings" in scores and not re.search(r"\bslot", t) and not re.search(r"\b(free|khali|khaali|available)\b", t):
            return "timings", info
        return "availability", info
    if "sports" in scores:
        return "sports", info
    if "price" in scores:
        return "price", info
    if timeish and re.search(r"\b(book|play|khel|game|match)\b", t) and "policy" not in scores and "timings" not in scores:
        return "availability", info
    if scores:
        best = max(scores, key=scores.get)
        return best, info

    intent, sim = embedding_intent(t)
    info["embedding"] = (intent, round(sim, 3))
    if intent:
        if intent == "offtopic" and info["domain"] and sim < 0.55:
            return "other", info
        return intent, info
    return ("other" if info["domain"] else "offtopic"), info
