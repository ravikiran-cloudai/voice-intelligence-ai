import wave
from pathlib import Path
from typing import BinaryIO
from uuid import uuid4
from app.schemas.audio import (AudioMetadata, UploadedAudio)



def get_audio_metadata(file_path: str | Path) -> AudioMetadata:
    audio_path = Path(file_path)

    if not audio_path.exists():
        raise FileNotFoundError(f"File not found: {audio_path}")

    with wave.open(str(audio_path), "rb") as audio:
        file_name = audio_path.name
        format = "wav"
        channels = audio.getnchannels()
        sample_rate = audio.getframerate()
        total_frames = audio.getnframes()
        sample_width = audio.getsampwidth()
        bit_depth = sample_width * 8
        duration_seconds = total_frames / sample_rate
        file_size_bytes = audio_path.stat().st_size

        return AudioMetadata(
            file_name=file_name,
            channels=channels,
            sample_rate=sample_rate,
            total_frames=total_frames,
            duration_seconds=duration_seconds,
            bit_depth=bit_depth,
            format=format,
            file_size_bytes=file_size_bytes,
        )


class UnsupportedAudio(ValueError):
    pass


class UploadTooLarge(ValueError):
    pass


class InvalidAudio(ValueError):
    pass

def save_wav_upload(source: BinaryIO, filename: str, storage_dir: Path, max_bytes: int) -> UploadedAudio:
    orginal = filename.replace("\\", "/").rsplit("/", 1)[-1]
    storage_dir.mkdir(parents=True,exist_ok=True)
    upload_id=uuid4()
    destination= storage_dir / f"{upload_id}.wav"

    created = success = False

    try:
        total = 0
        with destination.open("xb") as output:
            created =  True

            while chunk := source.read(64 * 1024):
                total += len(chunk)

                if total > max_bytes:
                    raise UploadTooLarge("Audio exceeds upload limit")

                output.write(chunk)

        try:
            metadata = get_audio_metadata(destination)


        except ( wave.Error, EOFError, ValueError, ZeroDivisionError ) as exc:
            raise InvalidAudio("Invalid or empty PCM WAV") from exc

        result = UploadedAudio(upload_id=upload_id, orginal_filename=orginal,metadata=metadata)
        success = True

        return result
    
    finally:
        if created and not success:
            destination.unlink(missing_ok=True)