
import hashlib
import json

from datetime import datetime, timezone
from uuid import uuid4

from app.schemas.transcript import Transcript
from app.schemas.analysis import MeetingAnalysis
from app.config import settings
from app.analysis.chains import analyze_structured

from app.schemas.report import (MeetingMetrics, MeetingReport)


class MeetingReportError(RuntimeError):

    def __init__(self, status_code: int, detail: str):

        super().__init__(detail)

        self.status_code = status_code



def validate_transcript(transcript: Transcript) -> set[int]:

    segment_ids = [
        s.segment_id
        for s in transcript.segments
    ]

    if len(segment_ids) != len(set(segment_ids)):
        raise MeetingReportError(
            422, "Duplicate transcript segment ID"
        )

    return set(segment_ids)



def validate_references(analysis: MeetingAnalysis, ids: set[int]):

    claims = [
        *analysis.decisions,
        *analysis.action_items,
        *analysis.risks,
        *analysis.open_questions
    ]

    if analysis.summary is not None:

        claims.append(analysis.summary)

    for claim in claims:

        refs = claim.evidence_segment_ids

        if not set(refs).issubset(ids):

            raise MeetingReportError(
                502, "Unknown evidence segment ID"
            )



def transcript_fingerprint(transcript: Transcript) -> str:

    payload = json.dumps(
        transcript.model_dump(mode="json"),
        sort_keys=True,
        ensure_ascii=False,
        separators=(",", ":")
    )

    return hashlib.sha256(
        payload.encode("utf-8")
    ).hexdigest()



def build_meeting_report(transcript: Transcript,analysis: MeetingAnalysis,model: str) -> MeetingReport:

    ids = validate_transcript(transcript)

    validate_references(analysis, ids)

    metrics = MeetingMetrics(

        segments=len(transcript.segments),

        known_speakers=len({
            s.speaker_id
            for s in transcript.segments
            if s.speaker_id is not None
        }),

        decisions=len(analysis.decisions),

        action_items=len(analysis.action_items),

        unassigned_actions=sum(
            a.owner is None
            for a in analysis.action_items
        ),

        actions_without_deadline=sum(
            a.deadline is None
            for a in analysis.action_items
        ),

        risks=len(analysis.risks),

        open_questions=len(analysis.open_questions)
    )

    return MeetingReport(

        report_id=uuid4(),

        created_at=datetime.now(timezone.utc),

        model=model,

        prompt_version=settings.analysis_prompt_version,

        transcript_sha256=transcript_fingerprint(
            transcript
        ),

        metrics=metrics,

        analysis=analysis
    )


def analyze_meeting(transcript: Transcript) -> MeetingReport:

    analysis = analyze_structured(transcript)

    return build_meeting_report(
        transcript=transcript,
        analysis=analysis,
        model=settings.gemini_model,
    )


