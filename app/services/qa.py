
import json

from pathlib import Path
from uuid import UUID

from app.schemas.qa import (
    AnswerDraft,
    QACitation,
    QAResponse
)

from app.schemas.retrieval import RetrievedChunk
from app.schemas.transcript import Transcript

from app.guardrails.errors import GuardrailError
from app.guardrails.input_checks import check_question

from app.guardrails.pii import redact_data
from app.guardrails.output_checks import check_answer
from app.guardrails.transcript_checks import neutralize_data


class QAError(RuntimeError):

    def __init__(self, status_code: int, detail: str):

        super().__init__(detail)

        self.status_code = status_code


ABSTAIN = "Insufficient evidence in the retrieved transcript."


def prepare_context(hits: list[RetrievedChunk]):

    selected = []
    allowed_ids = set()
    seen = set()

    for hit in hits:

        if hit.chunk_id in seen:
            continue

        item = {
            "chunk_id": hit.chunk_id,
            "text": hit.text,
            "segment_ids": hit.segment_ids
        }

        candidate = json.dumps(
            selected + [item],
            ensure_ascii=False
        )

        if len(candidate) > 16000:
            break

        selected.append(item)

        seen.add(hit.chunk_id)

        allowed_ids.update(hit.segment_ids)

    return (
        json.dumps(selected, ensure_ascii=False),
        allowed_ids
    )



def finalize_answer(
    recording_id: UUID,
    question: str,
    transcript: Transcript,
    allowed_ids: set[int],
    draft: AnswerDraft
) -> QAResponse:

    refs = {
        sid
        for claim in draft.claims
        for sid in claim.evidence_segment_ids
    }

    segments = {
        s.segment_id: s
        for s in transcript.segments
    }

    if not refs.issubset(
        allowed_ids & segments.keys()
    ):

        raise QAError(
            502, "Invalid answer citation"
        )

    citations = [

        QACitation(
            segment_id=s.segment_id,
            speaker_id=s.speaker_id,
            start_ms=s.start_ms,
            end_ms=s.end_ms,
            text=s.text
        )

        for s in sorted(
            (segments[sid] for sid in refs),
            key=lambda s: (
                s.start_ms,
                s.segment_id
            )
        )
    ]

    return QAResponse(

        recording_id=recording_id,

        question=question,

        status=draft.status,

        answer="\n".join(
            c.text for c in draft.claims
        ) or ABSTAIN,

        claims=draft.claims,

        citations=citations
    )



def generate_draft(
    question: str,
    context: str
) -> AnswerDraft:

    from langchain_core.messages import AIMessage

    from langchain_core.prompts import ChatPromptTemplate

    from app.providers.gemini import (
        get_chat_model,
        to_provider_error,
        trace_config,
    )

    from app.analysis.chains import check_completion


    path = (
        Path(__file__).resolve().parents[1]
        / "analysis"
        / "prompts"
        / "meeting_qa_v1.txt"
    )


    try:

        instructions = path.read_text(
            encoding="utf-8"
        ).strip()

        if not instructions:
            raise ValueError("Empty prompt")


        prompt = ChatPromptTemplate.from_messages([
            ("system", "{instructions}"),
            ("human", "{payload}")
        ]).partial(
            instructions=instructions
        )


        model = get_chat_model("qa").with_structured_output(
            AnswerDraft,
            method="json_schema",
            include_raw=True
        )

    except (OSError, ValueError) as exc:

        raise QAError(
            500, "QA configuration failed"
        ) from exc


    payload = json.dumps(neutralize_data(redact_data({
        "question": question,
        "chunks": json.loads(context)})), ensure_ascii=False)


    try:

        result = (prompt | model).invoke(
            {"payload": payload},
            config=trace_config("qa")
        )

        if not isinstance(result, dict) or not isinstance(
            result.get("raw"), AIMessage
        ):

            raise QAError(
                502, "Invalid model response"
            )


        check_completion(result["raw"])


        if (
            result.get("parsing_error") is not None
            or not isinstance(
                result.get("parsed"),
                AnswerDraft
            )
        ):

            raise QAError(
                502, "Invalid QA output"
            )

        return result["parsed"]


    except QAError:
        raise

    except Exception as exc:

        # Works for every Gemini error, including the ones LangChain wraps
        # (429 quota, 503 overloaded, 504 timeout, invalid key, ...).
        error = to_provider_error(exc)

        raise QAError(
            error.status_code, str(error)
        ) from exc



def ask_recording(
    recording_id: UUID,
    question: str,
    top_k: int = 3
) -> QAResponse:

    from app.services.rag import retrieve_chunks

    from app.services.persistence import require_transcript


    question = question.strip()


    if (
        not question
        or len(question) > 1000
        or not 1 <= top_k <= 10
    ):

        raise QAError(
            422, "Invalid question or top_k"
        )


    # Guardrail: block unsafe or junk questions before Pinecone and Gemini are called.
    try:
        question = check_question(question)
    except GuardrailError as exc:
        raise QAError(exc.status_code, f"Question blocked: {exc.reason}") from exc


    hits = retrieve_chunks(
        recording_id,
        question,
        top_k
    )


    context, allowed_ids = prepare_context(hits)


    transcript = require_transcript(recording_id)


    if not allowed_ids:

        draft = AnswerDraft(
            status="insufficient_evidence",
            claims=[]
        )

    else:

        draft = generate_draft(
            question,
            context
        )

        # Guardrail: check Gemini's answer before it reaches the user.
        try:
            draft = check_answer(draft)
        except GuardrailError as exc:
            raise QAError(exc.status_code, f"Answer blocked: {exc.reason}") from exc


    return finalize_answer(
        recording_id,
        question,
        transcript,
        allowed_ids,
        draft
    )
