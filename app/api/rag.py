
from uuid import UUID

from app.guardrails.rate_limit import limiter, ASK_LIMIT

from pinecone.exceptions import PineconeException

from app.api.persistence import map_errors

from app.schemas.retrieval import (
    RetrievalRequest,
    RetrievedChunk
)

from app.services.rag import (
    index_recording,
    retrieve_chunks
)

from app.schemas.qa import QAResponse
from fastapi import APIRouter, HTTPException
from starlette.requests import Request


router = APIRouter(
    prefix="/persisted",
    tags=["RAG retrieval"]
)


@router.post(
    "/{recording_id}/index",
    status_code=202
)
def index_api(recording_id: UUID):

    with map_errors():

        try:

            return index_recording(recording_id)

        except PineconeException as exc:

            raise HTTPException(
                502,
                "Pinecone request failed"
            ) from exc

        except ValueError as exc:

            raise HTTPException(
                500,
                "Index preparation failed"
            ) from exc


@router.post(
    "/{recording_id}/retrieve",
    response_model=list[RetrievedChunk]
)
def retrieve_api(
    recording_id: UUID,
    request: RetrievalRequest
):

    if not request.question.strip():

        raise HTTPException(
            422,
            "Question is empty"
        )

    with map_errors():

        try:

            return retrieve_chunks(
                recording_id,
                request.question,
                request.top_k
            )

        except PineconeException as exc:

            raise HTTPException(
                502,
                "Pinecone request failed"
            ) from exc

        except ValueError as exc:

            raise HTTPException(
                500,
                "Retrieval preparation failed"
            ) from exc



from app.services.qa import (
    ask_recording,
    QAError
)


@router.post(
    "/{recording_id}/ask",
    response_model=QAResponse
)
@limiter.limit(ASK_LIMIT)
def ask_api(
    request: Request,
    recording_id: UUID,
    body: RetrievalRequest
):

    with map_errors():

        try:

            return ask_recording(
                recording_id,
                body.question,
                body.top_k
            )

        except QAError as exc:

            raise HTTPException(
                exc.status_code,
                str(exc)
            ) from exc

        except PineconeException as exc:

            raise HTTPException(
                502,
                "Pinecone request failed"
            ) from exc

        except ValueError as exc:

            raise HTTPException(
                500,
                "QA preparation failed"
            ) from exc


