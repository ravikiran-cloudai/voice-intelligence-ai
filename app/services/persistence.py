
import logging

from uuid import UUID
from pymongo.errors import DuplicateKeyError, PyMongoError

from app.config import BASE_DIR, settings
from app.db.client import get_database

from app.db.repositories import (
    RecordingRepository,
    TranscriptRepository,
    AnalysisRepository
)

from app.schemas.persistence import StoredRecording
from app.services.audio import save_wav_upload
from app.providers.mai_transcribe import transcribe_wav_segments

from app.analysis.meeting import (
    analyze_meeting,
    transcript_fingerprint,
    validate_transcript
)


logger = logging.getLogger(__name__)


class PersistenceError(RuntimeError):

    def __init__(self, status_code: int, detail: str):

        super().__init__(detail)
        self.status_code = status_code


def upload_saved(source, filename: str, title: str | None = None) -> StoredRecording:

    repo = RecordingRepository(get_database())

    upload = save_wav_upload(
        source=source,
        filename=filename,
        storage_dir=BASE_DIR / "storage",
        max_bytes=settings.max_upload_mb * 1024 * 1024
    )

    original = (
        getattr(upload, "original_filename", None)
        or getattr(upload, "orginal_filename", None)
    )

    record = StoredRecording(
        recording_id=upload.upload_id,
        original_filename=original,
        title=title,
        metadata=upload.metadata
    )

    try:

        repo.create(record)

    except PyMongoError:

        logger.warning(
            "Recording write uncertain; id=%s",
            record.recording_id
        )

        raise

    return record




def require_recording(recording_id: UUID) -> StoredRecording:

    record = RecordingRepository(
        get_database()
    ).get(recording_id)

    if record is None:

        raise PersistenceError(
            404, "Recording not found"
        )

    return record


def require_transcript(recording_id: UUID):

    require_recording(recording_id)

    transcript = TranscriptRepository(
        get_database()
    ).get(recording_id)

    if transcript is None:

        raise PersistenceError(
            404, "Transcript not found"
        )

    return transcript



def transcribe_saved(recording_id: UUID):

    require_recording(recording_id)

    repo = TranscriptRepository(get_database())

    cached = repo.get(recording_id)

    if cached is not None:

        return cached

    path = BASE_DIR / "storage" / f"{recording_id}.wav"

    if not path.is_file():

        raise PersistenceError(
            409, "Recording audio unavailable"
        )

    transcript = transcribe_wav_segments(path)

    validate_transcript(transcript)

    try:

        repo.create(recording_id, transcript)

    except DuplicateKeyError:

        saved = repo.get(recording_id)

        if saved is None:
            raise

        return saved

    return transcript



def analyze_saved(recording_id: UUID):

    transcript = require_transcript(recording_id)

    repo = AnalysisRepository(get_database())

    cached = repo.latest(recording_id)

    if (
        cached is not None
        and cached.transcript_sha256
            == transcript_fingerprint(transcript)
        and cached.model == settings.gemini_model
        and cached.prompt_version == settings.analysis_prompt_version
    ):

        return cached

    report = analyze_meeting(transcript)

    repo.create(recording_id, report)

    try:
        deleted = repo.prune(recording_id, keep=settings.max_reports_per_recording)
        if deleted:
            logger.info("Pruned %d old report(s) for %s", deleted, recording_id)
    except PyMongoError:
        logger.warning("Could not prune old reports for %s", recording_id, exc_info=True)

    return report



def require_latest_report(recording_id: UUID):

    require_recording(recording_id)

    report = AnalysisRepository(
        get_database()
    ).latest(recording_id)

    if report is None:

        raise PersistenceError(
            404, "Meeting report not found"
        )

    return report
