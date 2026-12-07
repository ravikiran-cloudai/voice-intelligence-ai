
from datetime import datetime, timezone
from uuid import UUID

from pydantic import BaseModel, Field

from app.schemas.audio import AudioMetadata


class StoredRecording(BaseModel):

    recording_id: UUID

    original_filename: str = Field(min_length=1)

    metadata: AudioMetadata

    created_at: datetime = Field(
        default_factory=lambda: datetime.now(timezone.utc)
    )
