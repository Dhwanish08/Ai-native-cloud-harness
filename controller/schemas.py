"""Pydantic request and response schemas for the FastAPI controller."""

from pydantic import BaseModel, Field


class SendMessageRequest(BaseModel):
    """Input payload for POST /send_message."""

    prompt: str = Field(..., min_length=1, description="Coding task prompt for the agent.")
    model: str | None = Field(default=None, description="Optional model override.")
    max_steps: int | None = Field(
        default=None,
        ge=1,
        le=50,
        description="Optional cap on tool-calling loop iterations.",
    )


class GeneratedFile(BaseModel):
    """A single text file produced inside the sandbox workspace."""

    path: str
    content: str


class SendMessageResponse(BaseModel):
    """Output payload returned by POST /send_message."""

    run_id: str
    final_answer: str
    files: list[GeneratedFile]
    steps: int


class RunFilesResponse(BaseModel):
    """Output payload listing generated file paths for a run."""

    run_id: str
    files: list[str]


class RunFileContentResponse(BaseModel):
    """Output payload returning a single generated file's metadata and content."""

    run_id: str
    path: str
    content: str
    content_type: str
