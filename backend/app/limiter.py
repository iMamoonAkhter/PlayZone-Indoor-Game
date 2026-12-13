import os

from slowapi import Limiter
from slowapi.util import get_remote_address

# RATE_LIMIT_ENABLED=0 turns limits off (used by the test suite)
limiter = Limiter(key_func=get_remote_address, enabled=os.getenv("RATE_LIMIT_ENABLED", "1") != "0")
