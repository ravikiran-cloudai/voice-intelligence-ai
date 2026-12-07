
import atexit
from threading import Lock
from pymongo import MongoClient
from app.config import settings


_client = None

_lock = Lock()


def get_client() -> MongoClient:

    global _client

    with _lock:

        if _client is None:

            _client = MongoClient(
                settings.mongodb_uri.get_secret_value(),
                serverSelectionTimeoutMS=5000,
                connectTimeoutMS=5000,
                timeoutMS=8000,
                maxPoolSize=20,
                tz_aware=True
            )

        return _client


def get_database():

    return get_client()[settings.mongodb_database]


def close_client():

    global _client

    with _lock:

        if _client is not None:

            _client.close()

            _client = None


atexit.register(close_client)
