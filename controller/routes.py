"""FastAPI route definitions."""

from fastapi import APIRouter, HTTPException

from brain import handle_message
from controller.schemas import (
    GeneratedFile,
    RunFileContentResponse,
    RunFilesResponse,
    SendMessageRequest,
    SendMessageResponse,
)
from db import (
    InvalidRunPathError,
    RunFileNotFoundError,
    RunNotFoundError,
    list_run_files,
    read_run_file,
)

router = APIRouter()


@router.post("/send_message", response_model=SendMessageResponse)
def send_message(request: SendMessageRequest) -> SendMessageResponse:
    """Execute a coding prompt inside an isolated sandbox and return results."""
    try:
        result = handle_message(
            prompt=request.prompt,
            model=request.model,
            max_steps=request.max_steps,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc

    return SendMessageResponse(
        run_id=result.run_id,
        final_answer=result.final_answer,
        files=[
            GeneratedFile(path=path, content=content)
            for path, content in result.files.items()
        ],
        steps=result.steps,
    )


@router.get("/runs/{run_id}/files", response_model=RunFilesResponse)
def get_run_files(run_id: str) -> RunFilesResponse:
    """List relative generated file paths persisted for a run."""
    try:
        files = list_run_files(run_id)
    except InvalidRunPathError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RunNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    return RunFilesResponse(run_id=run_id, files=files)


@router.get("/runs/{run_id}/files/{file_path:path}", response_model=RunFileContentResponse)
def get_run_file(run_id: str, file_path: str) -> RunFileContentResponse:
    """Read a single generated file persisted for a run."""
    try:
        file_obj = read_run_file(run_id, file_path)
    except InvalidRunPathError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except (RunNotFoundError, RunFileNotFoundError) as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    return RunFileContentResponse(
        run_id=run_id,
        path=file_obj.path,
        content=file_obj.content,
        content_type=file_obj.content_type,
    )
