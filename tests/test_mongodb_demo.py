
from datetime import datetime, timezone
from uuid import uuid4

from app.db.client import (
    get_database,
    close_client
)


collection = get_database()["concept33_smoke"]

key = str(uuid4())


try:

    # CREATE

    collection.insert_one({
        "_id": key,
        "status": "created",
        "created_at": datetime.now(timezone.utc),
        "metrics": {
            "action_items": 2
        }
    })

    print("CREATE passed")


    # READ

    row = collection.find_one({
        "_id": key
    })

    assert row is not None

    assert row["metrics"]["action_items"] == 2

    assert row["created_at"].tzinfo is not None

    print("READ passed")


    # UPDATE

    result = collection.update_one(
        {"_id": key},
        {"$set": {"status": "verified"}}
    )

    assert result.modified_count == 1

    assert collection.find_one(
        {"_id": key}
    )["status"] == "verified"

    print("UPDATE passed")


finally:

    try:

        # DELETE

        collection.delete_one({
            "_id": key
        })

        assert collection.find_one(
            {"_id": key}
        ) is None

        print("DELETE and cleanup passed")

    finally:

        close_client()
