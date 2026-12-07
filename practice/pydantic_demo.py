from pydantic import BaseModel


class recordings(BaseModel):
    id: int
    title: str
    status: str  = "Pending"



recording = recordings(
    id =1,
    title = "Recording 1",
)

recording1 = recordings(
    id =2,
    title = "Recording 2",
    status = "In Progress"
)



print(recording)
print(recording1)

print(recording.model_dump())
print(recording1.model_dump())


print(recording.model_dump_json())
print(recording1.model_dump_json())
