from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field


SegmentID = Annotated[int, Field(gt=0)]
NonEmptyText = Annotated[str, Field(min_length=1)]


class AnalysisModel(BaseModel):

    model_config = ConfigDict(
        extra="forbid",
        strict=True,
        str_strip_whitespace=True
    )



class EvidenceClaim(AnalysisModel):

    text: NonEmptyText

    evidence_segment_ids: list[SegmentID] = Field(
        min_length=1
    )


class ActionItem(AnalysisModel):

    task: NonEmptyText

    owner: NonEmptyText | None

    deadline: NonEmptyText | None

    evidence_segment_ids: list[SegmentID] = Field(
        min_length=1
    )
    

class MeetingAnalysis(AnalysisModel):

    summary: EvidenceClaim | None

    decisions: list[EvidenceClaim]

    action_items: list[ActionItem]

    risks: list[EvidenceClaim]

    open_questions: list[EvidenceClaim]