
from copy import deepcopy

from pydantic import ValidationError
from langchain_core.messages import AIMessage
from langchain_core.runnables import RunnableLambda

from app.schemas.analysis import MeetingAnalysis
from app.analysis.chains import build_structured_chain
from app.providers.gemini import GeminiProviderError


sample = {
    "summary": {
        "text": "Testing was discussed.",
        "evidence_segment_ids": [1]
    },
    "decisions": [],
    "risks": [],
    "open_questions": [],
    "action_items": [{
        "task": "Complete testing",
        "owner": "Alex",
        "deadline": None,
        "evidence_segment_ids": [1]
    }]
}


parsed = MeetingAnalysis.model_validate(sample)

assert parsed.action_items[0].deadline is None


# Test invalid data

invalid = deepcopy(sample)

invalid["action_items"][0]["evidence_segment_ids"] = ["1"]

try:

    MeetingAnalysis.model_validate(invalid)

except ValidationError:

    print("Strict schema rejection passed")

else:

    raise AssertionError("Expected ValidationError")


# Fake structured LLM

class FakeModel:

    def __init__(self, finish_reason):

        self.finish_reason = finish_reason

    def with_structured_output(self, schema, **kwargs):

        assert schema is MeetingAnalysis
        assert kwargs["include_raw"] is True

        return RunnableLambda(lambda _: {
            "raw": AIMessage(
                content="{}",
                response_metadata={
                    "finish_reason": self.finish_reason
                }
            ),
            "parsed": parsed,
            "parsing_error": None
        })


# Positive chain test

chain = build_structured_chain(
    FakeModel("STOP")
)

assert chain.invoke(
    {"transcript": '{"text":"test"}'}
) == parsed

print("Offline chain passed")


try:

    build_structured_chain(
        FakeModel("MAX_TOKENS")
    ).invoke(
        {"transcript": '{"text":"test"}'}
    )

except GeminiProviderError as exc:

    assert exc.status_code == 502

    print("Incomplete response rejection passed")

else:

    raise AssertionError("Expected GeminiProviderError")
