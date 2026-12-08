import shutil
import subprocess
import wave
from pathlib import Path
from typing import BinaryIO
from uuid import uuid4
from app.schemas.audio import (AudioMetadata, UploadedAudio)


# Every upload is converted to exactly what Azure Speech expects.
TARGET_SAMPLE_RATE = 16000
CONVERT_TIMEOUT_SECONDS = 600

ALLOWED_EXTENSIONS = {
    ".wav", ".mp3", ".m4a", ".aac", ".ogg", ".oga", ".opus",
    ".flac", ".webm", ".wma", ".amr", ".3gp", ".mp4",
}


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


class ConverterUnavailable(RuntimeError):
    """ffmpeg could not be found. This is a server setup problem, not a bad upload."""
    pass


def find_ffmpeg() -> str:
    """Return the ffmpeg program: the one bundled with imageio-ffmpeg, else one on PATH."""
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except (ImportError, RuntimeError):
        system_ffmpeg = shutil.which("ffmpeg")
        if system_ffmpeg:
            return system_ffmpeg
        raise ConverterUnavailable("Audio converter (ffmpeg) is not available")


def convert_to_wav(source: Path, destination: Path) -> None:
    """Convert any audio file ffmpeg can read into 16 kHz, mono, 16-bit PCM WAV."""
    command = [
        find_ffmpeg(),
        "-hide_banner",
        "-loglevel", "error",            # only print real errors
        "-nostdin",                      # never wait for keyboard input
        "-y",                            # overwrite destination if it exists
        "-i", str(source),
        "-vn",                           # drop video / album-art streams
        "-ac", "1",                      # mono
        "-ar", str(TARGET_SAMPLE_RATE),  # 16 kHz
        "-c:a", "pcm_s16le",             # 16-bit PCM
        "-f", "wav",
        str(destination),
    ]

    try:
        result = subprocess.run(
            command,
            capture_output=True,
            text=True,
            timeout=CONVERT_TIMEOUT_SECONDS,
            check=False,
        )
    except subprocess.TimeoutExpired as exc:
        raise InvalidAudio("Audio conversion took too long") from exc

    if result.returncode != 0:
        raise InvalidAudio("Could not read this audio file. Upload a valid audio recording.")


def save_wav_upload(source: BinaryIO, filename: str, storage_dir: Path, max_bytes: int) -> UploadedAudio:
    """Save any supported audio upload as a 16 kHz mono 16-bit WAV."""
    orginal = filename.replace("\\", "/").rsplit("/", 1)[-1]

    extension = Path(orginal).suffix.lower()
    if extension not in ALLOWED_EXTENSIONS:
        allowed = ", ".join(sorted(ALLOWED_EXTENSIONS))
        raise UnsupportedAudio(f"Unsupported file type '{extension or 'none'}'. Allowed: {allowed}")

    storage_dir.mkdir(parents=True, exist_ok=True)
    upload_id = uuid4()
    temp_path = storage_dir / f"{upload_id}.upload"    # original bytes, any format
    destination = storage_dir / f"{upload_id}.wav"     # converted result

    success = False

    try:
        # 1. Stream the upload to disk, enforcing the size limit.
        total = 0
        with temp_path.open("xb") as output:
            while chunk := source.read(64 * 1024):
                total += len(chunk)
                if total > max_bytes:
                    raise UploadTooLarge("Audio exceeds upload limit")
                output.write(chunk)

        if total == 0:
            raise InvalidAudio("The uploaded file is empty")

        # 2. Convert to the exact WAV format Azure Speech needs.
        convert_to_wav(temp_path, destination)

        # 3. Read metadata from the converted file.
        try:
            metadata = get_audio_metadata(destination)
        except (wave.Error, EOFError, ValueError, ZeroDivisionError) as exc:
            raise InvalidAudio("Converted audio could not be read") from exc

        if metadata.total_frames == 0:
            raise InvalidAudio("No audio found in this file")

        result = UploadedAudio(upload_id=upload_id, orginal_filename=orginal, metadata=metadata)
        success = True
        return result

    finally:
        temp_path.unlink(missing_ok=True)          # always remove the temp file
        if not success:
            destination.unlink(missing_ok=True)    # remove a half-written WAV
