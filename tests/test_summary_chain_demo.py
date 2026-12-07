
from langchain_core.messages import AIMessage
from langchain_core.runnables import RunnableLambda

from app.analysis.chains import build_summary_chain


def fake_model(prompt_value):

    messages = prompt_value.to_messages()

    assert messages[0].type == "system"

    assert messages[1].type == "human"

    assert messages[1].content == '{"text":"test"}'

    return AIMessage(
        content="Offline test passed",
        response_metadata={
            "finish_reason": "STOP"
        }
    )


chain = build_summary_chain(
    RunnableLambda(fake_model),
    "v2"
)

print(
    chain.invoke(
        {"transcript": '{"text":"test"}'}
    )
)

print(chain.get_graph())