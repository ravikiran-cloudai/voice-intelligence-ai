import re
from contextlib import contextmanager
from uuid import UUID

from fastapi import (
    APIRouter, File, Form, HTTPException, Query, UploadFile
)

from pymongo.errors import (
    ConnectionFailure, DuplicateKeyError,
    ExecutionTimeout, PyMongoError
)

from pydantic import ValidationError
from app.guardrails.rate_limit import limiter, ANALYZE_LIMIT
from app.db.client import get_database
from app.db.repositories import RecordingRepository

from app.schemas.persistence import StoredRecording, RenameRequest
from app.schemas.transcript import Transcript
from app.schemas.report import MeetingReport

from app.services.audio import (
    UnsupportedAudio, UploadTooLarge, InvalidAudio, ConverterUnavailable
)

from app.providers.mai_transcribe import SpeechProviderError
from app.providers.gemini import GeminiProviderError
from app.analysis.meeting import MeetingReportError
from fastapi import APIRouter, HTTPException
from starlette.requests import Request
from app.services.persistence import (
    PersistenceError,
    upload_saved,
    require_recording,
    require_transcript,
    transcribe_saved,
    analyze_saved,
    require_latest_report
)


router = APIRouter(
    prefix="/persisted",
    tags=["Persistent recordings"]
)


@contextmanager
def map_errors():

    try:

        yield

    except (
        PersistenceError,
        SpeechProviderError,
        GeminiProviderError,
        MeetingReportError
    ) as exc:

        raise HTTPException(
            exc.status_code, str(exc)
        ) from exc

    except UnsupportedAudio as exc:
        raise HTTPException(415, str(exc)) from exc

    except UploadTooLarge as exc:
        raise HTTPException(413, str(exc)) from exc

    except InvalidAudio as exc:
        raise HTTPException(422, str(exc)) from exc

    except ConverterUnavailable as exc:
        raise HTTPException(503, str(exc)) from exc

    except DuplicateKeyError as exc:
        raise HTTPException(409, "Duplicate record") from exc

    except (ConnectionFailure, ExecutionTimeout) as exc:

        raise HTTPException(
            503, "Database unavailable"
        ) from exc

    except (PyMongoError, ValidationError, OSError) as exc:

        raise HTTPException(
            500, "Persistence operation failed"
        ) from exc



@router.post(
    "/upload",
    response_model=StoredRecording,
    status_code=201
)
def upload(file: UploadFile = File(...), title: str | None = Form(None)):

    with map_errors():

        return upload_saved(
            file.file,
            file.filename or "",
            clean_title(title, file.filename or "")
        )


@router.patch(
    "/{recording_id}",
    response_model=StoredRecording
)
def rename_recording(recording_id: UUID, body: RenameRequest):

    with map_errors():

        if not " ".join(body.title.split()):
            raise HTTPException(422, "Title cannot be empty")

        record = RecordingRepository(get_database()).rename(
            recording_id,
            clean_title(body.title, "")
        )

        if record is None:
            raise HTTPException(404, "Recording not found")

        return record


@router.get(
    "",
    response_model=list[StoredRecording]
)
def list_recordings(
    limit: int = Query(20, ge=1, le=50)
):

    with map_errors():

        return RecordingRepository(
            get_database()
        ).list_recent(limit)


@router.get(
    "/{recording_id}",
    response_model=StoredRecording
)
def get_recording(recording_id: UUID):

    with map_errors():

        return require_recording(recording_id)



@router.post(
    "/{recording_id}/transcribe",
    response_model=Transcript
)
def transcribe(recording_id: UUID):

    with map_errors():

        return transcribe_saved(recording_id)


@router.get(
    "/{recording_id}/transcript",
    response_model=Transcript
)
def get_transcript(recording_id: UUID):

    with map_errors():

        return require_transcript(recording_id)



@router.post(
    "/{recording_id}/analyze",
    response_model=MeetingReport
)

@limiter.limit(ANALYZE_LIMIT)
def analyze(request: Request, recording_id: UUID):

    with map_errors():

        return analyze_saved(recording_id)

@router.get(
    "/{recording_id}/report",
    response_model=MeetingReport
)
def get_report(recording_id: UUID):

    with map_errors():

        return require_latest_report(recording_id)


def clean_title(raw: str | None, filename: str) -> str:
    """Trim the user's meeting name; fall back to the file name without its extension."""
    text = re.sub(r"[\x00-\x1f\x7f]", "", raw or "")    # remove control characters
    text = " ".join(text.split())[:100]                  # collapse spaces, max 100 chars
    return text or re.sub(r"\.[^.]+$", "", filename) or "Untitled meeting"

