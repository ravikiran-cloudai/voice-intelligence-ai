from slowapi import Limiter
from slowapi.util import get_remote_address
from fastapi import Request
from fastapi.responses import JSONResponse
from slowapi.errors import RateLimitExceeded

# One shared limiter for the whole app. It counts requests per client IP address.
limiter = Limiter(key_func=get_remote_address)

# Limits for the routes that cost money (Gemini / Pinecone calls).
ASK_LIMIT = "100/minute"
ANALYZE_LIMIT = "5/minute"


def rate_limit_handler(request: Request, exc: RateLimitExceeded) -> JSONResponse:
    """Reply in FastAPI's usual {"detail": ...} format, which the dashboard shows."""
    return JSONResponse(
        status_code=429,
        content={"detail": f"Too many requests ({exc.detail}). Please wait a minute and try again."},
    )