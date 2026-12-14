from fastapi import FastAPI
from app.config import settings
from app.api.recordings import router as recordings_router
from app.api.recordings import samples_router as samples_router
from pymongo.errors import PyMongoError
from fastapi import HTTPException
from app.db.client import get_database
from app.api.persistence import router as persistence_router
from app.api.rag import router as rag_router
from app.api.playback import router as playback_router
from app.guardrails.rate_limit import limiter, rate_limit_handler
from slowapi.errors import RateLimitExceeded
from fastapi.middleware.cors import CORSMiddleware


app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description="Voice Intelligence AI API",
)

# CORS: let the frontend website (Vercel) call this API from the browser
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in settings.cors_origins.split(",") if o.strip()],
    allow_methods=["GET", "POST", "PATCH", "HEAD"],
    allow_headers=["*"],
)



# Rate limiting: the limiter, and a 429 response when a limit is exceeded.
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, rate_limit_handler)

app.include_router(recordings_router)
app.include_router(samples_router)
app.include_router(persistence_router)
app.include_router(rag_router)
app.include_router(playback_router)



@app.api_route("/", methods=["GET", "HEAD"])
def home():
    return {
        "application": settings.app_name,
        "version": settings.app_version,
    }

@app.get("/health")
def health_check():
    return {
        "status": "healthy",
        "message": "The application is running smoothly.",
    }

@app.get("/info")
def info():
    return {
        "application": settings.app_name,
        "version": settings.app_version,
        "description": "A fast and efficient voice intelligence application."
    }

@app.get("/config")
def get_config():
    return {
        "app_name": settings.app_name,
        "app_version": settings.app_version,
        "app_env": settings.app_env,
        "max_upload_mb": settings.max_upload_mb,
    }


@app.get("/health/db")
def database_health():

    try:

        get_database().command("ping")

    except (PyMongoError, ValueError) as exc:

        raise HTTPException(
            status_code=503,
            detail="Database unavailable"
        ) from exc

    return {
        "status": "healthy",
        "database": "mongodb"
    }
