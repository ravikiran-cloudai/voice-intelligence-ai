from typing import Literal
from pydantic import BaseModel, Field, ConfigDict
from uuid import UUID


class AudioMetadata(BaseModel):
    model_config = ConfigDict(extra="forbid")
    file_name: str = Field(min_length=1)
    format: Literal["wav"] = "wav"
    channels: int = Field(gt=0, description="Number of audio channels must be a positive integer.")
    sample_rate: int = Field(gt=0, description="Sample rate must be a positive integer.")
    bit_depth: int = Field(gt=0, description="Bit depth must be a positive integer.")
    total_frames: int = Field(gt=0, description="Total frames must be a positive integer.")
    duration_seconds: float = Field(gt=0, description="Duration in seconds must be a positive float.")
    file_size_bytes: int = Field(gt=0, description="File size in bytes must be a positive integer.")


class UploadedAudio(BaseModel):
    upload_id: UUID
    orginal_filename: str = Field(min_length=1)
    metadata: AudioMetadata