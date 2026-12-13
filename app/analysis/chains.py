
import logging
import httpx

from google.genai import errors
import json
from app.guardrails.pii import redact_data
from langchain_core.messages import AIMessage
from langchain_core.prompts import ChatPromptTemplate
from langchain_core.output_parsers import StrOutputParser
from langchain_core.runnables import RunnableLambda

from app.config import settings
from app.analysis.prompts import load_summary_prompt
from app.schemas.transcript import Transcript
from app.schemas.analysis import MeetingAnalysis
from app.analysis.prompts import load_analysis_prompt
from app.providers.gemini import (get_chat_model, GeminiProviderError, to_provider_error, trace_config)
from app.guardrails.transcript_checks import neutralize_data

logger = logging.getLogger(__name__)


def build_summary_prompt(version: str) -> ChatPromptTemplate:

    return ChatPromptTemplate.from_messages([
        ("system", "{instructions}"),
        ("human", "{transcript}")
    ]).partial(
        instructions=load_summary_prompt(version)
    )


def check_completion(message: AIMessage) -> AIMessage:

    if message.response_metadata.get("finish_reason") != "STOP":

        raise GeminiProviderError(
            502, "Gemini incomplete response"
        )

    return message


def build_summary_chain(model, version: str):

    prompt = build_summary_prompt(version)

    return (
        prompt
        | model
        | RunnableLambda(check_completion)
        | StrOutputParser()
    )


def summarize_with_chain(transcript: Transcript) -> str:

    payload = json.dumps(
    neutralize_data(redact_data(transcript.model_dump(mode="json"))),
    ensure_ascii=False,)


    chain = build_summary_chain(
        get_chat_model(),
        settings.summary_prompt_version
    )


    text = chain.invoke(
        {"transcript": payload},
        config=trace_config("summary", f"prompt-{settings.summary_prompt_version}")
    ).strip()
    
    return text




def parse_structured_result(result: dict) -> MeetingAnalysis:

    raw = result.get("raw")

    check_completion(raw)

    parsed = result.get("parsed")

    return parsed



def build_structured_chain(model):

    prompt = ChatPromptTemplate.from_messages([
        ("system", "{instructions}"),
        ("human", "{transcript}")
    ]).partial(
        instructions=load_analysis_prompt(settings.analysis_prompt_version)
    )

    structured_model = model.with_structured_output(
        MeetingAnalysis,
        method="json_schema",
        include_raw=True
    )

    return (
        prompt
        | structured_model
        | RunnableLambda(parse_structured_result)
    )



def analyze_structured(transcript: Transcript) -> MeetingAnalysis:

    payload = json.dumps(
        neutralize_data(redact_data(transcript.model_dump(mode="json"))),
        ensure_ascii=False,)

    chain = build_structured_chain(
            get_chat_model()
        )


    try:
        return chain.invoke(
            {"transcript": payload},
            config=trace_config("analyze", f"prompt-{settings.analysis_prompt_version}")
        )
    except GeminiProviderError:
        raise
    except Exception as exc:
        raise to_provider_error(exc) from exc


