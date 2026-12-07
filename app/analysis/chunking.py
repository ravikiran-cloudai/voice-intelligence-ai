
from textwrap import wrap

from app.schemas.transcript import Transcript
from app.schemas.retrieval import TranscriptChunk
from app.analysis.meeting import validate_transcript


CHUNK_VERSION = "v1"
MAX_PART_CHARACTERS = 400
PARTS_PER_CHUNK = 3
OVERLAPPING_PARTS = 1


def build_chunks(transcript: Transcript) -> list[TranscriptChunk]:
    """Split transcript text into small, slightly-overlapping search chunks."""

    validate_transcript(transcript)

    # Keep each text piece connected to its original segment for IDs and times.
    parts = []

    ordered_segments = sorted(
        transcript.segments,
        key=lambda segment: (segment.start_ms, segment.segment_id),
    )

    for segment in ordered_segments:
        text_parts = wrap(
            segment.text,
            width=MAX_PART_CHARACTERS,
            break_on_hyphens=False,
        )

        for text_part in text_parts:
            parts.append((segment, text_part))


    chunks = []
    step = PARTS_PER_CHUNK - OVERLAPPING_PARTS

    # Move forward by two parts each time, so neighboring chunks share one.
    for start in range(0, len(parts), step):

        group = parts[start:start + PARTS_PER_CHUNK]

        text = "\n".join(
            f"[Segment {s.segment_id}] {part}"
            for s, part in group
        )

        chunks.append(
            TranscriptChunk(

                chunk_id=f"chunk-{start:05d}",

                text=text,

                segment_ids=list(dict.fromkeys(
                    s.segment_id for s, _ in group
                )),

                start_ms=min(
                    s.start_ms for s, _ in group
                ),

                end_ms=max(
                    s.end_ms for s, _ in group
                )
            )
        )

        # Stop once this group reaches the end; don't make a tiny duplicate tail chunk.
        if start + PARTS_PER_CHUNK >= len(parts):
            break

    if not chunks:
        raise ValueError("No searchable transcript text")

    return chunks
