
from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field

from app.schemas.analysis import MeetingAnalysis


class MeetingMetrics(BaseModel):

    segments: int
    known_speakers: int
    decisions: int
    action_items: int
    unassigned_actions: int
    actions_without_deadline: int
    risks: int
    open_questions: int


class MeetingReport(BaseModel):

    report_id: UUID

    created_at: datetime

    model: str

    prompt_version: str

    transcript_sha256: str = Field(
        pattern=r"^[a-f0-9]{64}$"
    )

    metrics: MeetingMetrics

    analysis: MeetingAnalysis
