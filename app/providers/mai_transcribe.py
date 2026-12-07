
import json
import wave
from pathlib import Path

import httpx

from app.config import settings
from app.services.audio import get_audio_metadata
from app.schemas.transcript import ( Transcript, TranscriptSegment)


class SpeechProviderError(RuntimeError):

    def __init__(self, status_code: int, detail: str):
        super().__init__(detail)
        self.status_code = status_code


def _request_transcription( path: str | Path, *, diarization: bool = False ) -> dict:

    path = Path(path)

    # Validate audio metadata
    try:
        metadata = get_audio_metadata(path)

    except (wave.Error, EOFError, ValueError) as exc:
        raise SpeechProviderError(
            422, "Invalid WAV"
        ) from exc

    if (
        path.suffix.lower() != ".wav"
        or (
            metadata.channels,
            metadata.sample_rate,
            metadata.bit_depth
        ) != (1, 16000, 16)
        or metadata.total_frames == 0
    ):
        raise SpeechProviderError(
            422, "Expected 16 kHz mono PCM WAV"
        )

    # Retrieve Azure configuration
    endpoint = settings.azure_speech_endpoint.rstrip("/")
    key = settings.azure_speech_key

    if (
        not endpoint.startswith("https://")
        or not key
        or not key.get_secret_value()
    ):
        raise SpeechProviderError(
            503, "Speech service not configured"
        )

    # Prepare Azure API request
    url = endpoint + "/speechtotext/transcriptions:transcribe"

    definition = {
        "enhancedMode": {
            "enabled": True,
            "model": settings.azure_speech_model
                       }
                }

    if diarization:
        definition["diarization"] = {
            "enabled": True
        }

        definition["enhancedMode"]["modelOptions"] = {
            "timestamps": "segment"
        }

    # Send audio to Azure
    try:

        with path.open("rb") as audio:

            api_version=settings.azure_speech_api_version

            response = httpx.post(
                url,
                params={
                    "api-version": api_version
                },
                headers={
                    "Ocp-Apim-Subscription-Key":
                        key.get_secret_value()
                },
                files={
                    "audio": (
                        path.name,
                        audio,
                        "audio/wav"
                    )
                },
                data={
                    "definition": json.dumps(definition)
                },
                timeout=120.0,
                follow_redirects=False
            )

    except httpx.TimeoutException as exc:

        raise SpeechProviderError(
            504, "Speech service timed out"
        ) from exc

    except httpx.RequestError as exc:

        raise SpeechProviderError(
            502, "Speech service unreachable"
        ) from exc

    # Validate HTTP response
    if response.status_code == 429:

        raise SpeechProviderError(
            503, "Speech service rate limited"
        )

    if response.status_code != 200:

        raise SpeechProviderError(
            502,
            f"Speech provider error ({response.status_code})"
        )

    # Extract transcript
    try:

        result = response.json()

        if not isinstance(result, dict):
            raise ValueError("Expected JSON object")

        return result

    except ValueError as exc:

        raise SpeechProviderError(
            502, "Invalid speech response"
        ) from exc



def transcribe_wav(path: str | Path) -> str:

    result = _request_transcription(path)

    try:

        return " ".join(
            phrase["text"]
            for phrase in result["combinedPhrases"]
        )

    except (TypeError, KeyError) as exc:

        raise SpeechProviderError(
            502, "Invalid speech response"
        ) from exc





def parse_transcription(result: dict) -> Transcript:

    try:

        segments = [
            TranscriptSegment(
                segment_id=i,
                speaker_id=p.get("speaker"),
                start_ms=p["offsetMilliseconds"],
                duration_ms=p["durationMilliseconds"],
                text=p["text"]
            )
            for i, p in enumerate(
                result["phrases"], start=1
            )
        ]

        segments.sort(key=lambda s: s.start_ms)

        return Transcript(
            text=" ".join(
                p["text"]
                for p in result["combinedPhrases"]
            ),
            duration_ms=result["durationMilliseconds"],
            segments=segments
        )

    except (
        ValueError,
        TypeError,
        KeyError,
        AttributeError
    ) as exc:

        raise SpeechProviderError(
            502,
            "Invalid structured speech response"
        ) from exc


def transcribe_wav_segments( path: str | Path) -> Transcript:

    result = _request_transcription(
        path,
        diarization=True
    )

    return parse_transcription(result)
