
from uuid import uuid4

from pydantic import ValidationError

from app.schemas.transcript import (
    Transcript,
    TranscriptSegment
)

from app.schemas.retrieval import RetrievedChunk

from app.schemas.qa import AnswerDraft

from app.services.qa import (
    prepare_context,
    finalize_answer,
    QAError
)


rid = uuid4()

t = Transcript(
    text="Alex will test Thursday.",
    duration_ms=5000,
    segments=[
        TranscriptSegment(
            segment_id=1,
            speaker_id=0,
            start_ms=0,
            duration_ms=5000,
            text="Alex will test Thursday."
        )
    ]
)


hit = RetrievedChunk(
    chunk_id="chunk-00000",
    text=t.text,
    segment_ids=[1],
    start_ms=0,
    end_ms=5000,
    score=0.8
)


context, ids = prepare_context([hit, hit])

assert ids == {1}

assert context.count("chunk-00000") == 1


draft = AnswerDraft.model_validate({
    "status": "answered",
    "claims": [{
        "text": "Alex",
        "evidence_segment_ids": [1]
    }]
})


result = finalize_answer(
    rid, "Who will test?", t, ids, draft
)


assert result.answer == "Alex"

assert result.citations[0].end_ms == 5000

print("Context and citation checks passed")


try:

    finalize_answer(
        rid, "Who will test?", t, set(), draft
    )

except QAError as exc:

    assert exc.status_code == 502

else:

    raise AssertionError(
        "Expected invalid citation rejection"
    )

print("Out-of-context citation rejected")


empty = AnswerDraft(
    status="insufficient_evidence",
    claims=[]
)

assert finalize_answer(
    rid, "Budget?", t, set(), empty
).citations == []


try:

    AnswerDraft(
        status="answered",
        claims=[]
    )

except ValidationError:

    pass

else:

    raise AssertionError(
        "Expected status validation failure"
    )

print("Abstention and schema checks passed")
