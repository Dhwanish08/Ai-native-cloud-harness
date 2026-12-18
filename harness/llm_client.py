"""Thin Google GenAI SDK wrapper for normalized tool-calling responses."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from typing import Any

from google import genai
from google.genai import types


@dataclass(frozen=True)
class ToolCall:
    """Normalized function/tool call returned by the LLM."""

    name: str
    args: dict[str, Any]
    id: str | None = None


@dataclass(frozen=True)
class LLMResponse:
    """Normalized model turn containing optional text and/or tool calls."""

    text: str
    tool_calls: list[ToolCall] = field(default_factory=list)
    raw_content: Any = None


class LLMClient:
    """Google GenAI SDK client wrapper."""

    def __init__(self, api_key: str | None = None, client: genai.Client | None = None) -> None:
        self._api_key = api_key
        self._client = client

    def _get_client(self) -> genai.Client:
        if self._client is None:
            key = self._api_key or os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")
            if not key:
                raise RuntimeError("Missing GEMINI_API_KEY (or GOOGLE_API_KEY) environment variable.")
            self._client = genai.Client(api_key=key)
        return self._client

    def generate(
        self,
        *,
        model: str,
        contents: list[Any],
        system_instruction: str,
        tools: list[Any],
    ) -> LLMResponse:
        """Run one model generation step and normalize text + tool calls."""
        client = self._get_client()
        response = client.models.generate_content(
            model=model,
            contents=contents,
            config=types.GenerateContentConfig(
                system_instruction=system_instruction,
                tools=tools,
            ),
        )

        raw_content = None
        text_parts: list[str] = []
        tool_calls: list[ToolCall] = []

        candidates = getattr(response, "candidates", None) or []
        if candidates and getattr(candidates[0], "content", None) is not None:
            raw_content = candidates[0].content
            for part in getattr(raw_content, "parts", None) or []:
                part_text = getattr(part, "text", None)
                if part_text:
                    text_parts.append(part_text)
                fn_call = getattr(part, "function_call", None)
                if fn_call is not None:
                    tool_calls.append(
                        ToolCall(
                            id=getattr(fn_call, "id", None),
                            name=str(fn_call.name),
                            args=dict(fn_call.args or {}),
                        )
                    )

        # Fallback if function_calls were populated directly on response without parts
        if not tool_calls and getattr(response, "function_calls", None):
            for fn_call in response.function_calls:
                tool_calls.append(
                    ToolCall(
                        id=getattr(fn_call, "id", None),
                        name=str(fn_call.name),
                        args=dict(fn_call.args or {}),
                    )
                )

        if not text_parts and not tool_calls:
            fallback_text = getattr(response, "text", None)
            if isinstance(fallback_text, str) and fallback_text:
                text_parts.append(fallback_text)

        return LLMResponse(
            text="\n".join(text_parts).strip(),
            tool_calls=tool_calls,
            raw_content=raw_content,
        )
