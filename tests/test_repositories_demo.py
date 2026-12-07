
from uuid import uuid4

from pymongo.errors import DuplicateKeyError

from app.db.client import (
    get_database,
    close_client
)

from app.db.repositories import (
    RecordingRepository,
    TranscriptRepository,
    AnalysisRepository
)

from app.schemas.persistence import StoredRecording

from app.schemas.transcript import (
    Transcript,
    TranscriptSegment
)

from app.schemas.analysis import (
    MeetingAnalysis,
    ActionItem
)

from app.analysis.meeting import build_meeting_report

from app.services.audio import get_audio_metadata


def run():

    db = get_database()

    recordings = RecordingRepository(db)

    transcripts = TranscriptRepository(db)

    analyses = AnalysisRepository(db)

    rid = uuid4()


    recording = StoredRecording(

        recording_id=rid,

        original_filename="sample_meeting.wav",

        metadata=get_audio_metadata(
            "samples/sample_meeting.wav"
        )
    )


    transcript = Transcript(

        text="Alex will test tomorrow.",

        duration_ms=3000,

        segments=[
            TranscriptSegment(
                segment_id=1,
                speaker_id=0,
                start_ms=0,
                duration_ms=3000,
                text="Alex will test tomorrow."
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
            )
        ]
    )


    report = build_meeting_report(
        transcript,
        analysis,
        "offline-test"
    )


    try:

        # TEST 1: Recording persistence

        assert recordings.create(recording) == rid

        saved = recordings.get(rid)

        assert saved is not None

        assert saved.recording_id == rid

        assert saved.created_at.tzinfo is not None

        print("Recording round trip passed")


        # TEST 2: Transcript persistence

        transcripts.create(rid, transcript)

        assert transcripts.get(rid) == transcript

        print("Transcript round trip passed")


        # TEST 3: Meeting report persistence

        assert analyses.create(
            rid,
            report
        ) == report.report_id

        saved_report = analyses.get(
            rid,
            report.report_id
        )

        assert saved_report is not None

        assert saved_report.analysis == report.analysis

        assert (
            saved_report.transcript_sha256
            == report.transcript_sha256
        )

        assert analyses.get(
            uuid4(),
            report.report_id
        ) is None

        assert recordings.get(uuid4()) is None

        print("Report and scoped lookup passed")


        # TEST 4: Duplicate transcript rejection

        try:

            transcripts.create(rid, transcript)

        except DuplicateKeyError:

            print("Duplicate transcript rejected")

        else:

            raise AssertionError(
                "Expected DuplicateKeyError"
            )


    finally:

        try:

            db["analyses"].delete_one({
                "_id": str(report.report_id),
                "recording_id": str(rid)
            })

            db["transcripts"].delete_one({
                "_id": str(rid)
            })

            db["recordings"].delete_one({
                "_id": str(rid)
            })

        finally:

            close_client()


if __name__ == "__main__":

    run()
