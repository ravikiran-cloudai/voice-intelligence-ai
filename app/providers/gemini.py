import os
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


# Gemini's HTTP status -> (status our API returns, message the user sees)
GEMINI_ERRORS = {
    400: (502, "Gemini rejected the request"),
    401: (503, "Gemini API key is invalid"),
    403: (503, "Gemini API key has no access to this model"),
    404: (503, "Gemini model not found. Check GEMINI_MODEL"),
    429: (503, "Gemini quota exceeded. Try again later or check your plan"),
    500: (502, "Gemini internal error"),
    503: (503, "Gemini is overloaded. Try again in a minute"),
    504: (504, "Gemini request timed out"),
}


def to_provider_error(exc: BaseException) -> GeminiProviderError:
    """Turn any error from a Gemini call into a clear GeminiProviderError.

    LangChain wraps Google's errors in its own classes (for example a 429
    becomes GoogleRateLimitError), so walk the __cause__ chain to find the
    original error and its HTTP status.
    """
    cause: BaseException | None = exc
    while cause is not None:
        if isinstance(cause, GeminiProviderError):
            return cause
        if isinstance(cause, httpx.TimeoutException):
            return GeminiProviderError(504, "Gemini timed out")
        if isinstance(cause, httpx.RequestError):
            return GeminiProviderError(502, "Gemini unreachable")
        if isinstance(cause, errors.APIError):
            status, detail = GEMINI_ERRORS.get(
                cause.code, (502, f"Gemini API error ({cause.code})")
            )
            return GeminiProviderError(status, detail)
        cause = cause.__cause__

    return GeminiProviderError(502, "Gemini call failed")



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




# Per-feature output limits (cost control). Thinking tokens are billed as
# output: None keeps the model's default thinking, a number caps it.
FEATURE_LIMITS = {
    "analyze": {"max_tokens": 4096, "thinking_budget": None},  # once per meeting, cached: quality first
    "summary": {"max_tokens": 2048, "thinking_budget": None},
    "qa":      {"max_tokens": 1024, "thinking_budget": 512},   # every question: keep it cheap
}


def get_chat_model(feature: str = "analyze") -> ChatGoogleGenerativeAI:

    key = settings.google_api_key

    if not key or not key.get_secret_value():

        raise GeminiProviderError(
            503, "Gemini not configured"
        )

    limits = FEATURE_LIMITS[feature]
    extra = {}
    if limits["thinking_budget"] is not None:
        extra["thinking_budget"] = limits["thinking_budget"]

    return ChatGoogleGenerativeAI(
        model=settings.gemini_model,
        api_key=key.get_secret_value(),
        vertexai=False,
        max_tokens=limits["max_tokens"],
        timeout=240,
        max_retries=0,
        **extra,
    )


def tracing_callbacks() -> list:
    """Langfuse tracing callback when its keys are set; otherwise none (tracing off)."""
    if not (os.environ.get("LANGFUSE_PUBLIC_KEY") and os.environ.get("LANGFUSE_SECRET_KEY")):
        return []

    from langfuse.langchain import CallbackHandler
    return [CallbackHandler()]


# Scripts add their own tag here, e.g. "labelling" or "eval", so their
# calls can be told apart from real app usage.
EXTRA_TAGS: list[str] = []


def trace_config(name: str, *tags: str) -> dict:
    """LangChain config for one Gemini call: tracing callback, trace name and tags.

    The tags reach both Langfuse and LangSmith. Every call is also tagged with
    the model and the app environment, so you can filter by them.
    """
    all_tags = [name, *tags, settings.gemini_model, settings.app_env, *EXTRA_TAGS]
    return {
        "callbacks": tracing_callbacks(),
        "run_name": name,
        "tags": all_tags,
        "metadata": {"langfuse_trace_name": name},
    }
