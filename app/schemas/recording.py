from pydantic import BaseModel, Field
from typing import Literal

class RecordingCreate(BaseModel):
    filename: str = Field(min_length=3, max_length=100, description="The filename must be between 3 and 100 characters long.")
    duration: int = Field(gt=0, description="The duration must be a positive integer.")
    status: Literal["Pending", "In Progress", "Completed"] = "Pending"

class RecordingResponse(BaseModel):
    id: int = Field(gt=0)
    filename: str
    status: Literal["Pending", "In Progress", "Completed"] = "Pending"
    timestamp: str | None = None


class RecordingReplace(BaseModel):
    filename: str = Field(min_length=3, max_length=100, description="The filename must be between 3 and 100 characters long.")
    duration: int = Field(gt=0, description="The duration must be a positive integer.")

class RecordingUpdate(BaseModel):
    filename: str | None = Field(min_length=3, max_length=100, description="The filename must be between 3 and 100 characters long.")
    duration: int | None = Field(gt=0, description="The duration must be a positive integer.")

