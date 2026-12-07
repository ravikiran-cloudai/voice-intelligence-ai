from pydantic import BaseModel, Field


class TranscriptChunk(BaseModel):

    chunk_id: str
    text: str
    segment_ids: list[int]
    start_ms: int
    end_ms: int


class RetrievedChunk(TranscriptChunk):

    score: float


class RetrievalRequest(BaseModel):

    question: str = Field(min_length=1,max_length=1000)
    top_k: int = Field(default=3,ge=1,le=10)


