
import httpx
from google import genai
from google.genai import errors, types
from langchain_google_genai import ChatGoogleGenerativeAI
from app.config import settings
from app.schemas.transcript import Transcript
from app.analysis.prompts import load_summary_prompt


class GeminiProviderError(RuntimeError):

    def __init__(self, status_code: int, detail: str):
        super().__init__(detail)
        self.status_code = status_code



def summarize_transcript(transcript: Transcript) -> str:

    if not transcript.text.strip():
        raise GeminiProviderError(
            422, "Empty transcript"
        )

    payload = transcript.model_dump_json()

    if len(payload) > 100_000:
        raise GeminiProviderError(
            413, "Transcript too large"
        )

    key = settings.google_api_key

    if not key or not key.get_secret_value():
        raise GeminiProviderError(
            503, "Gemini not configured"
        )

    try:

        with genai.Client(
            api_key=key.get_secret_value(),
            http_options=types.HttpOptions(
                timeout=120_000
            )
        ) as client:

            response = client.models.generate_content(
                model=settings.gemini_model,
                contents=payload,
                config=types.GenerateContentConfig(
                    system_instruction=load_summary_prompt(settings.summary_prompt_version),
                    max_output_tokens=4096
                )
            )

    except errors.APIError as exc:

        if exc.code == 429:
            status = 503
            detail = "Gemini API rate limited"
        elif exc.code == 504:
            status = 504
            detail = "Gemini request deadline exceeded"
        else:
            status = 502
            detail = "Gemini API error"

        raise GeminiProviderError(
            status, detail
        ) from exc

    except httpx.TimeoutException as exc:

        raise GeminiProviderError(
            504, "Gemini timed out"
        ) from exc

    except httpx.RequestError as exc:

        raise GeminiProviderError(
            502, "Gemini unreachable"
        ) from exc

    if not response.candidates or (
        response.candidates[0].finish_reason
        != types.FinishReason.STOP
    ):
        raise GeminiProviderError(
            502, "Gemini incomplete response"
        )

    text = (response.text or "").strip()

    if not text:
        raise GeminiProviderError(
            502, "Gemini returned no text"
        )

    return text




def get_chat_model() -> ChatGoogleGenerativeAI:

    key = settings.google_api_key

    if not key or not key.get_secret_value():

        raise GeminiProviderError(
            503, "Gemini not configured"
        )

    return ChatGoogleGenerativeAI(
        model=settings.gemini_model,
        api_key=key.get_secret_value(),
        vertexai=False,
        max_tokens=4096,
        timeout=240,
        max_retries=0
    )


