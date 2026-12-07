from pydantic import BaseModel, Field
from typing import Literal


class Recording(BaseModel):
    id: int = Field(gt=0, description="The ID must be a positive integer.")
    title: str = Field(min_length=3, max_length=100, description="The title must be between 3 and 10 characters long.")
    status: Literal["Pending", "In Progress", "Completed"] ="Pending"


recordings = Recording(id=3,title="AI Learn", status="Completed")

print(recordings.model_dump_json(indent=4))