"""Orchestrates sandbox creation, agent execution, output persistence, and cleanup."""

from __future__ import annotations

import logging
import os
import uuid
from dataclasses import dataclass
from typing import Any

from db import RunRecord, save_run
from harness import run_agent_loop
from sandbox import DockerSandbox

logger = logging.getLogger("harness.brain")


@dataclass(frozen=True)
class BrainResult:
    """Result returned by the orchestrator to the HTTP controller."""

    run_id: str
    final_answer: str
    files: dict[str, str]
    steps: int


def handle_message(
    prompt: str,
    *,
    model: str | None = None,
    max_steps: int | None = None,
    sandbox: DockerSandbox | None = None,
    llm_client: Any | None = None,
) -> BrainResult:
    """Run an isolated coding task end-to-end and always destroy the sandbox."""
    run_id = uuid.uuid4().hex
    resolved_model = model or os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")
    active_sandbox = sandbox or DockerSandbox()

    try:
        active_sandbox.create()
        agent_result = run_agent_loop(
            prompt=prompt,
            sandbox=active_sandbox,
            model=resolved_model,
            max_steps=max_steps,
            llm_client=llm_client,
        )
        files = active_sandbox.collect_files()

        save_run(
            RunRecord(
                run_id=run_id,
                prompt=prompt,
                model=resolved_model,
                status="completed",
                steps=agent_result.steps,
                final_answer=agent_result.final_answer,
                file_paths=list(files.keys()),
                tool_history=agent_result.tool_history,
            ),
            files=files,
        )

        return BrainResult(
            run_id=run_id,
            final_answer=agent_result.final_answer,
            files=files,
            steps=agent_result.steps,
        )
    except Exception as exc:
        try:
            save_run(
                RunRecord(
                    run_id=run_id,
                    prompt=prompt,
                    model=resolved_model,
                    status="failed",
                    steps=0,
                    final_answer="",
                    error=str(exc),
                )
            )
        except Exception:  # noqa: BLE001 — never mask original error
            logger.exception("Failed to persist error record for run %s", run_id)
        raise
    finally:
        try:
            active_sandbox.destroy()
        except Exception:  # noqa: BLE001 — best-effort cleanup on failure
            logger.exception("Failed to destroy sandbox for run %s", run_id)
