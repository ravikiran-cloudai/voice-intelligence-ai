
from app.schemas.transcript import (
    Transcript,
    TranscriptSegment
)

from app.schemas.analysis import (
    MeetingAnalysis,
    ActionItem
)

from app.analysis.meeting import (
    build_meeting_report,
    MeetingReportError
)


transcript = Transcript(

    text="Alex will test tomorrow. Update documentation.",

    duration_ms=6000,

    segments=[

        TranscriptSegment(
            segment_id=1,
            speaker_id=0,
            start_ms=0,
            duration_ms=3000,
            text="Alex will test tomorrow."
        ),

        TranscriptSegment(
            segment_id=2,
            speaker_id=None,
            start_ms=3000,
            duration_ms=3000,
            text="Update documentation."
        )
    ]
)


analysis = MeetingAnalysis(

    summary=None,
    decisions=[],
    risks=[],
    open_questions=[],

    action_items=[

        ActionItem(
            task="Test",
            owner="Alex",
            deadline="tomorrow",
            evidence_segment_ids=[1]
        ),

        ActionItem(
            task="Update documentation",
            owner=None,
            deadline=None,
            evidence_segment_ids=[2]
        )
    ]
)


report = build_meeting_report(
    transcript,
    analysis,
    "offline-test"
)


assert report.metrics.action_items == 2

assert report.metrics.unassigned_actions == 1

assert report.metrics.actions_without_deadline == 1

assert report.metrics.known_speakers == 1

assert report.transcript_sha256 == build_meeting_report(
    transcript,
    analysis,
    "offline-test"
).transcript_sha256


print("Metrics and fingerprint passed")



bad = analysis.model_copy(deep=True)

bad.action_items[0].evidence_segment_ids = [999]

try:

    build_meeting_report(
        transcript,
        bad,
        "offline-test"
    )

except MeetingReportError as exc:

    assert exc.status_code == 502

    print("Unknown reference rejected")

else:

    raise AssertionError("Expected report error")



duplicate = transcript.model_copy(deep=True)

duplicate.segments[1].segment_id = 1

try:

    build_meeting_report(
        duplicate,
        analysis,
        "offline-test"
    )

except MeetingReportError as exc:

    assert exc.status_code == 422

    print("Duplicate input segment rejected")

else:

    raise AssertionError("Expected report error")
