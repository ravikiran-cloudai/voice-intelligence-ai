
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, model_validator

from app.schemas.analysis import (
    AnalysisModel,
    EvidenceClaim
)


class AnswerDraft(AnalysisModel):

    status: Literal[
        "answered",
        "insufficient_evidence"
    ]

    claims: list[EvidenceClaim]

    @model_validator(mode="after")
    def check_status(self):

        if (
            (self.status == "answered")
            != bool(self.claims)
        ):
            raise ValueError(
                "Status and claims disagree"
            )

        return self


class QACitation(BaseModel):

    segment_id: int
    speaker_id: int | None
    start_ms: int
    end_ms: int
    text: str


class QAResponse(BaseModel):

    recording_id: UUID
    question: str

    status: Literal[
        "answered",
        "insufficient_evidence"
    ]

    answer: str
    claims: list[EvidenceClaim]
    citations: list[QACitation]
