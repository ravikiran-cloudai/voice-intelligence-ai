from pydantic import BaseModel, Field
from typing import Literal

class Recording(BaseModel):
    id: int = Field(gt=0, description="The ID must be a positive integer.")
    title: str = Field(min_length=3, max_length=100, description="The title must be between 3 and 100 characters long.")
    status: Literal["Pending", "In Progress", "Completed"] = "Pending"


try:
    recordings = Recording(id=0, title="AI", status="Completed")
    print(recordings.model_dump_json(indent=4))

except Exception as error:
    print("Validation error:", error)
    print("Total errors:", error.error_count())
    print("Errors:", error.errors())
    print("Errors_Json:", error.json(indent=4))
    print("String Errors:", str(error))

else:
    print("Recording created successfully")

finally:
    print("Execution completed.")