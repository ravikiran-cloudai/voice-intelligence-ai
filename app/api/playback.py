from uuid import UUID

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

from app.config import BASE_DIR
from app.api.persistence import map_errors
from app.services.persistence import require_recording

router = APIRouter(prefix="/persisted", tags=["Audio playback"])


@router.get("/{recording_id}/audio", response_class=FileResponse)
def get_audio(recording_id: UUID):
    with map_errors():
        require_recording(recording_id)
        root = (BASE_DIR / "storage").resolve()
        path = (root / f"{recording_id}.wav").resolve()
        if path.parent != root or not path.is_file():
            raise HTTPException(404, "Recording audio unavailable")
        return FileResponse(
            path=path,
            media_type="audio/wav",
            headers={"Cache-Control": "no-store"},
        )
