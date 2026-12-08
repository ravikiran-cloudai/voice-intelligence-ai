from fastapi import APIRouter, File, HTTPException, UploadFile, status
from pathlib import Path
from app.config import BASE_DIR, settings
from app.schemas.audio import AudioMetadata
from app.services.audio import get_audio_metadata
from app.schemas.recording import (RecordingCreate, RecordingResponse, RecordingReplace, RecordingUpdate)
from app.schemas.audio import UploadedAudio
from app.services.audio import ( save_wav_upload, UnsupportedAudio, UploadTooLarge, InvalidAudio, ConverterUnavailable )
from uuid import UUID
from app.providers.mai_transcribe import (transcribe_wav, SpeechProviderError)
from app.schemas.transcript import Transcript
from app.providers.mai_transcribe import (transcribe_wav_segments)
from app.providers.gemini import (summarize_transcript, GeminiProviderError)
from app.analysis.chains import summarize_with_chain
from app.schemas.analysis import MeetingAnalysis
from app.analysis.chains import analyze_structured
from app.schemas.report import MeetingReport
from app.analysis.meeting import (analyze_meeting,MeetingReportError)


router = APIRouter(prefix="/recordings", tags=["Recordings"])

recordings = [
    {
        "id": 1,
        "filename": "recording_1.wav",
        "duration": 120,
        "status": "Completed"
    },
    {
        "id": 2,
        "filename": "recording_2.wav",
        "duration": 90,
        "status": "Pending"
    },
    {
        "id": 3,
        "filename": "recording_3.wav",
        "duration": 150,
        "status": "In Progress"
    },
    {
        "id": 4,
        "filename": "recording_4.wav",
        "duration": 200,
        "status": "Completed"
    },
]


def find_recording(recording_id: int):
    for recording in recordings:
        if recording["id"] == recording_id:
            return recording
        
    raise HTTPException(
        status_code=404, 
        detail="Recording not found"
        )



@router.get("/recordings")
def get_recordings(status: str | None = None):
    if status is None:
        return recordings

    filtered_recordings =[]
    for recording in recordings:
        if recording["status"].lower() == status.lower():
            filtered_recordings.append(recording)
        # else:
        #     raise HTTPException(status_code=400, detail="Invalid status value. Use 'Completed' or 'Pending'.")
    return filtered_recordings


@router.get("/recordings/{recording_id}")
def get_recordings(recording_id: int):
    print(f"I am in get_recordings function with ID: {recording_id}")
    for recording in recordings:
        if recording["id"] == recording_id:
            return recording
    raise HTTPException(status_code=404, detail="Recording not found")






@router.post("/recordings", status_code=status.HTTP_201_CREATED)
def create_reording(recording: RecordingCreate):
    new_id = max((item["id"] for item in recordings), default=0) + 1
    print(f"I am in create_reording function with ID: {new_id}")
    new_recording = {
        "id": new_id,
        "filename": recording.filename,
        "duration": recording.duration,
        "status": recording.status
    }

    recordings.append(new_recording)

    return new_recording



@router.get("/recordings1", response_model=list[RecordingResponse])
def get_recordings(status: str | None = None):
    if status is None:
        return recordings

    filtered_recordings = []
    for recording in recordings:
        if recording["status"].lower() == status.lower():
            filtered_recordings.append(recording)

    return filtered_recordings



@router.get("/recordings2/{recording_id}", response_model=RecordingResponse)
def get_recording(recording_id: int):
    recording = find_recording(recording_id)
    return recording




@router.put("/recordings/{recording_id}", response_model=RecordingResponse)
def replace_recording(recording_id: int, data: RecordingReplace):
    recording = find_recording(recording_id)
    recording.update(data.model_dump())
    return recording


@router.patch("/recordings/{recording_id}", response_model=RecordingResponse)
def update_recording(recording_id: int, data: RecordingUpdate):
    recording = find_recording(recording_id)
    recording.update(data.model_dump(exclude_unset=True))
    return recording

@router.delete("/recordings/{recording_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_recording(recording_id: int):
    recording = find_recording(recording_id)
    recordings.remove(recording)
    return {"message": "Recording deleted successfully."}



#------------------------------

SAMPLES_DIR = Path(__file__).resolve().parents[2] / "samples"

SAMPLE_NAME = {
    "sample_meeting.wav",
    "sample_meeting_two_speakers.wav"
}


samples_router = APIRouter(prefix="/samples", tags=["Samples"])


@samples_router.get("/{sample_name}/metadata", response_model=AudioMetadata)
def get_sample_metadata(sample_name: str):
    if sample_name not in SAMPLE_NAME:
        raise HTTPException(status_code=404, detail="Sample not found")

    audio_path = SAMPLES_DIR / sample_name
    if not audio_path.is_file():
        raise HTTPException(
            status_code=404,
            detail="Sample not found"
        )
    
    metadata = get_audio_metadata(audio_path)
    return metadata


@samples_router.post("/upload", response_model=UploadedAudio, status_code=201)
def upload_recording(
    file: UploadFile = File(...)
):

    try:

        return save_wav_upload(
            source=file.file,
            filename=file.filename or "",
            storage_dir=BASE_DIR / "storage",
            max_bytes=settings.max_upload_mb * 1024 * 1024
        )

    except UnsupportedAudio as exc:

        raise HTTPException(
            status_code=415,
            detail=str(exc)
        ) from exc

    except UploadTooLarge as exc:

        raise HTTPException(
            status_code=413,
            detail=str(exc)
        ) from exc

    except InvalidAudio as exc:

        raise HTTPException(
            status_code=422,
            detail=str(exc)
        ) from exc

    except ConverterUnavailable as exc:

        raise HTTPException(
            status_code=503,
            detail=str(exc)
        ) from exc


@samples_router.post("/uploads/{upload_id}/transcribe")
def transcribe_upload(upload_id: UUID):
    source = (
        BASE_DIR
        / "storage"
        / f"{upload_id}.wav"
    )

    text = transcribe_wav(source)

    return {
        "upload_id": upload_id,
        "transcript": text
    }


@samples_router.post("/uploads/{upload_id}/transcribe/segments")
def transcribe_upload_segments(upload_id: UUID):
    source = (
        BASE_DIR
        / "storage"
        / f"{upload_id}.wav"
    )

    return transcribe_wav_segments(source)


@samples_router.post("/analyze")
def analyze_transcript(transcript: Transcript):

    try:

        return {
            "summary": summarize_transcript(transcript)
        }

    except GeminiProviderError as exc:

        raise HTTPException(
            status_code=exc.status_code,
            detail=str(exc)
        ) from exc



@samples_router.post("/analyze/chain")
def analyze_with_chain(transcript: Transcript):

    return {
        "summary": summarize_with_chain(transcript)
    }



@samples_router.post("/analyze/structured",response_model=MeetingAnalysis)
def analyze_structured_api(transcript: Transcript):

    return analyze_structured(transcript)



@samples_router.post("/analyze/report",response_model=MeetingReport)
def analyze_report_api(transcript: Transcript):

    return analyze_meeting(transcript)
