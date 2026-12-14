
from datetime import datetime, timezone
from uuid import UUID

from app.schemas.persistence import StoredRecording
from app.schemas.transcript import Transcript
from app.schemas.report import MeetingReport


class RecordingRepository:

    def __init__(self, db):

        self.collection = db["recordings"]


    def create(
        self,
        recording: StoredRecording
    ) -> UUID:

        payload = recording.model_dump(mode="python")

        payload["recording_id"] = str(
            recording.recording_id
        )

        self.collection.insert_one({
            "_id": str(recording.recording_id),
            "recording": payload
        })

        return recording.recording_id


    def get(
        self,
        recording_id: UUID
    ) -> StoredRecording | None:

        doc = self.collection.find_one({
            "_id": str(recording_id)
        })

        if doc is None:
            return None

        return StoredRecording.model_validate(
            doc["recording"]
        )


    def rename(
        self,
        recording_id: UUID,
        title: str
    ) -> StoredRecording | None:

        result = self.collection.update_one(
            {"_id": str(recording_id)},
            {"$set": {"recording.title": title}}
        )

        if result.matched_count == 0:
            return None

        return self.get(recording_id)


    def list_recent(
        self,
        limit: int = 20
    ) -> list[StoredRecording]:

        if not 1 <= limit <= 50:
            raise ValueError(
                "Limit must be between 1 and 50"
            )

        cursor = self.collection.find().sort([
            ("recording.created_at", -1),
            ("_id", -1)
        ]).limit(limit)

        return [
            StoredRecording.model_validate(d["recording"])
            for d in cursor
        ]





class TranscriptRepository:

    def __init__(self, db):

        self.collection = db["transcripts"]


    def create(
        self,
        recording_id: UUID,
        transcript: Transcript
    ) -> None:

        payload = transcript.model_dump(
            mode="python",
            exclude={
                "segments": {
                    "__all__": {"end_ms"}
                }
            }
        )

        self.collection.insert_one({
            "_id": str(recording_id),
            "created_at": datetime.now(timezone.utc),
            "transcript": payload
        })


    def get(
        self,
        recording_id: UUID
    ) -> Transcript | None:

        doc = self.collection.find_one({
            "_id": str(recording_id)
        })

        if doc is None:
            return None

        return Transcript.model_validate(
            doc["transcript"]
        )



class AnalysisRepository:

    def __init__(self, db):

        self.collection = db["analyses"]


    def create(
        self,
        recording_id: UUID,
        report: MeetingReport
    ) -> UUID:

        payload = report.model_dump(mode="python")

        payload["report_id"] = str(
            report.report_id
        )

        self.collection.insert_one({
            "_id": str(report.report_id),
            "recording_id": str(recording_id),
            "report": payload
        })

        return report.report_id


    def get(
        self,
        recording_id: UUID,
        report_id: UUID
    ) -> MeetingReport | None:

        doc = self.collection.find_one({
            "_id": str(report_id),
            "recording_id": str(recording_id)
        })

        if doc is None:
            return None

        return MeetingReport.model_validate(
            doc["report"]
        )



    def latest(
        self,
        recording_id: UUID
    ) -> MeetingReport | None:

        doc = self.collection.find_one(
            {"recording_id": str(recording_id)},
            sort=[
                ("report.created_at", -1),
                ("_id", -1)
            ]
        )

        if doc is None:
            return None

        return MeetingReport.model_validate(
            doc["report"]
        )


    def prune(
        self,
        recording_id: UUID,
        keep: int
    ) -> int:
        """Delete all but the newest `keep` reports of one recording. Returns how many were deleted."""

        old_ids = [
            doc["_id"]
            for doc in self.collection.find(
                {"recording_id": str(recording_id)},
                {"_id": 1},
                sort=[
                    ("report.created_at", -1),
                    ("_id", -1)
                ]
            ).skip(keep)
        ]

        if not old_ids:
            return 0

        return self.collection.delete_many(
            {"_id": {"$in": old_ids}}
        ).deleted_count