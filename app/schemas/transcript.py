from pydantic import BaseModel, Field, computed_field

class TranscriptSegment(BaseModel):
    segment_id: int = Field(ge=1)
    speaker_id: int  | None = Field(default=None, ge=0)
    start_ms: int = Field(ge=0)
    duration_ms: int = Field(ge=0)
    text: str

    @computed_field
    @property
    def end_ms(self) -> int:

        return self.start_ms + self.duration_ms


class Transcript(BaseModel):
    text: str
    duration_ms: int = Field(ge=0)
    segments: list[TranscriptSegment]