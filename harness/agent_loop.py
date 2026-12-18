"""Bounded tool-calling agent loop."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from typing import Any

from google.genai import types

from harness.execute_tools import SandboxProtocol, execute_tool
from harness.llm_client import LLMClient
from harness.tools import HARNESS_TOOLS

DEFAULT_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")
DEFAULT_MAX_STEPS = int(os.getenv("MAX_AGENT_STEPS", "12"))

SYSTEM_INSTRUCTION = (
    "You are an autonomous coding assistant running inside an isolated Linux container "
    "whose working directory is /workspace. Use create_file, read_file, and run_command "
    "to write code, run tests or scripts to verify your work, and then provide a concise "
    "final answer summarizing what you built and verified."
)


@dataclass(frozen=True)
class AgentResult:
    """Final output and step trace of an agent loop execution."""

    final_answer: str
    steps: int
    tool_history: list[dict[str, Any]] = field(default_factory=list)


def run_agent_loop(
    prompt: str,
    sandbox: SandboxProtocol,
    *,
    model: str | None = None,
    max_steps: int | None = None,
    llm_client: LLMClient | None = None,
) -> AgentResult:
    """Run the LLM tool-calling loop until completion or max_steps."""
    resolved_model = model or DEFAULT_MODEL
    step_limit = max_steps if max_steps is not None else DEFAULT_MAX_STEPS
    if step_limit < 1:
        raise ValueError("max_steps must be at least 1.")

    client = llm_client or LLMClient()
    contents: list[Any] = [
        types.Content(
            role="user",
            parts=[types.Part.from_text(text=prompt)],
        )
    ]
    tool_history: list[dict[str, Any]] = []
    last_text = ""

    for step in range(1, step_limit + 1):
        response = client.generate(
            model=resolved_model,
            contents=contents,
            system_instruction=SYSTEM_INSTRUCTION,
            tools=HARNESS_TOOLS,
        )
        if response.text:
            last_text = response.text

        if response.raw_content is not None:
            contents.append(response.raw_content)

        if not response.tool_calls:
            return AgentResult(
                final_answer=response.text or last_text,
                steps=step,
                tool_history=tool_history,
            )

        response_parts: list[types.Part] = []
        for call in response.tool_calls:
            result = execute_tool(call.name, call.args, sandbox)
            tool_history.append(
                {
                    "step": step,
                    "tool": call.name,
                    "args": call.args,
                    "result": result,
                }
            )
            response_parts.append(
                types.Part.from_function_response(
                    name=call.name,
                    response=result,
                )
            )

        contents.append(types.Content(role="user", parts=response_parts))

    fallback = last_text or f"Reached max_steps ({step_limit}) before completing the task."
    return AgentResult(
        final_answer=fallback,
        steps=step_limit,
        tool_history=tool_history,
    )
