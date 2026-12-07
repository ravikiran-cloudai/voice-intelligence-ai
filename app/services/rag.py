
from uuid import UUID

from app.config import settings

from app.analysis.meeting import transcript_fingerprint

from app.analysis.chunking import (
    build_chunks,
    CHUNK_VERSION
)

from app.schemas.retrieval import RetrievedChunk

from app.services.persistence import require_transcript

from app.providers.pinecone_db import (
    get_pinecone,
    embed_texts,
    EMBED_MODEL
)


def index_recording(recording_id: UUID) -> dict:

    transcript = require_transcript(recording_id)

    chunks = build_chunks(transcript)

    fingerprint = transcript_fingerprint(transcript)

    count = 0


    with get_pinecone() as pc:

        with pc.index(
            name=settings.pinecone_index
        ) as index:

            for start in range(0, len(chunks), 32):

                batch = chunks[start:start + 32]

                vectors = embed_texts(
                    pc,
                    [c.text for c in batch],
                    "passage"
                )

                documents = [

                    {
                        "_id": chunk.chunk_id,
                        "embedding": vector,
                        "source_hash": fingerprint,
                        "chunk_version": CHUNK_VERSION,
                        "embedding_model": EMBED_MODEL
                    }

                    for chunk, vector in zip(
                        batch, vectors
                    )
                ]


                response = index.documents.upsert(
                    namespace=str(recording_id),
                    documents=documents
                )


                if response.upserted_count != len(batch):

                    raise ValueError(
                        "Incomplete vector upsert"
                    )

                count += response.upserted_count


    return {
        "recording_id": str(recording_id),
        "chunks_accepted": count,
        "source_hash": fingerprint,
        "status": "accepted"
    }



def retrieve_chunks(
    recording_id: UUID,
    question: str,
    top_k: int = 3
) -> list[RetrievedChunk]:

    question = question.strip()

    if (
        not question
        or len(question) > 1000
        or not 1 <= top_k <= 10
    ):

        raise ValueError(
            "Invalid question or top_k"
        )


    transcript = require_transcript(recording_id)

    chunks = {
        c.chunk_id: c
        for c in build_chunks(transcript)
    }


    with get_pinecone() as pc:

        vector = embed_texts(
            pc,
            [question],
            "query"
        )[0]


        with pc.index(
            name=settings.pinecone_index
        ) as index:

            response = index.documents.search(

                namespace=str(recording_id),

                top_k=top_k,

                score_by=[{
                    "type": "dense_vector",
                    "fields": ["embedding"],
                    "values": vector
                }],

                filter={
                    "source_hash": {
                        "$eq": transcript_fingerprint(
                            transcript
                        )
                    },

                    "chunk_version": {
                        "$eq": CHUNK_VERSION
                    },

                    "embedding_model": {
                        "$eq": EMBED_MODEL
                    }
                }
            )


    hits = []

    for match in response.matches:

        chunk = chunks.get(match.id)

        if chunk is not None:

            hits.append(
                RetrievedChunk(
                    **chunk.model_dump(),
                    score=match.score
                )
            )

    return hits
