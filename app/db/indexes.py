
from pymongo import ASCENDING, DESCENDING
from app.db.client import get_database


def ensure_indexes(db):

    db["recordings"].create_index(
        [
            ("recording.created_at", DESCENDING),
            ("_id", DESCENDING)
        ],
        name="recordings_recent"
    )

    db["analyses"].create_index(
        [
            ("recording_id", ASCENDING),
            ("report.created_at", DESCENDING),
            ("_id", DESCENDING)
        ],
        name="analyses_recording_recent"
    )


if __name__ == "__main__":

    ensure_indexes(get_database())

    print("Application indexes ready")
