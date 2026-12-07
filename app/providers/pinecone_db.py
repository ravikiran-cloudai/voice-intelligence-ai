
from pinecone import Pinecone, SchemaBuilder

from app.config import settings


EMBED_MODEL = "llama-text-embed-v2"

DIMENSION = 1024


def get_pinecone():

    key = settings.pinecone_api_key

    return Pinecone(
        api_key=key.get_secret_value()
    )


def ensure_index():

    with get_pinecone() as pc:

        name = settings.pinecone_index

        if not pc.indexes.exists(name):

            schema = SchemaBuilder().add_dense_vector_field(
                "embedding",
                dimension=DIMENSION,
                metric="cosine"
            ).build()

            pc.indexes.create(
                name=name,
                schema=schema,
                timeout=120
            )

        desc = pc.indexes.describe(name)

        field = desc.schema.fields["embedding"]

        print(
            name,
            "ready",
            field.dimension,
            field.metric
        )


def embed_texts(
    pc,
    texts: list[str],
    input_type: str
):

    result = pc.inference.embed(
        model=EMBED_MODEL,
        inputs=texts,
        parameters={
            "input_type": input_type,
            "truncate": "NONE"
        }
    )

    vectors = [
        list(item.values)
        for item in result
    ]

    if len(vectors) != len(texts) or any(
        len(v) != DIMENSION
        for v in vectors
    ):

        raise ValueError(
            "Unexpected embedding shape"
        )

    return vectors


if __name__ == "__main__":

    ensure_index()
