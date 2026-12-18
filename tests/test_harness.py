"""Unit tests for the harness/ tool execution and agent loop."""

from __future__ import annotations

from dataclasses import dataclass
from types import SimpleNamespace
from typing import Any

from google.genai import types

from harness import run_agent_loop
from harness.execute_tools import execute_tool
from harness.llm_client import LLMClient, LLMResponse, ToolCall


@dataclass
class _FakeExecResult:
    exit_code: int
    stdout: str
    stderr: str


class _FakeSandbox:
    def __init__(self) -> None:
        self.files: dict[str, str] = {}
        self.commands: list[str] = []

    def write_file(self, path: str, content: str) -> str:
        if ".." in path:
            raise ValueError("Path escapes workspace")
        self.files[path] = content
        return path

    def read_file(self, path: str) -> str:
        if path not in self.files:
            raise FileNotFoundError(f"Missing: {path}")
        return self.files[path]

    def exec_command(self, command: str, timeout: int | None = None) -> _FakeExecResult:
        self.commands.append(command)
        if "fail" in command:
            return _FakeExecResult(exit_code=1, stdout="", stderr="boom")
        return _FakeExecResult(exit_code=0, stdout="ok\n", stderr="")


class _FakeLLMClient:
    def __init__(self, responses: list[LLMResponse]) -> None:
        self._responses = list(responses)
        self.calls: list[dict[str, Any]] = []

    def generate(
        self,
        *,
        model: str,
        contents: list[Any],
        system_instruction: str,
        tools: list[Any],
    ) -> LLMResponse:
        self.calls.append(
            {
                "model": model,
                "contents_len": len(contents),
                "system_instruction": system_instruction,
                "tools": tools,
            }
        )
        return self._responses.pop(0)


def test_execute_tool_dispatches_and_handles_errors() -> None:
    sb = _FakeSandbox()

    res_create = execute_tool("create_file", {"path": "a.py", "content": "x = 1\n"}, sb)
    assert res_create == {"ok": True, "path": "a.py", "bytes": 6}

    res_read = execute_tool("read_file", {"path": "a.py"}, sb)
    assert res_read == {"ok": True, "path": "a.py", "content": "x = 1\n"}

    res_cmd = execute_tool("run_command", {"command": "python a.py"}, sb)
    assert res_cmd == {"ok": True, "exit_code": 0, "stdout": "ok\n", "stderr": ""}

    res_unknown = execute_tool("delete_everything", {}, sb)
    assert res_unknown["ok"] is False
    assert "Unknown tool" in res_unknown["error"]

    res_bad_path = execute_tool("create_file", {"path": "../secret", "content": "x"}, sb)
    assert res_bad_path["ok"] is False
    assert "escapes workspace" in res_bad_path["error"]


def test_agent_loop_runs_tools_then_returns_final_answer() -> None:
    sb = _FakeSandbox()
    fake_llm = _FakeLLMClient(
        [
            LLMResponse(
                text="",
                tool_calls=[
                    ToolCall(
                        name="create_file",
                        args={"path": "hello.py", "content": "print('hi')\n"},
                    )
                ],
                raw_content=types.Content(
                    role="model",
                    parts=[types.Part.from_text(text="creating hello.py")],
                ),
            ),
            LLMResponse(
                text="",
                tool_calls=[
                    ToolCall(name="run_command", args={"command": "python hello.py"})
                ],
                raw_content=types.Content(
                    role="model",
                    parts=[types.Part.from_text(text="running hello.py")],
                ),
            ),
            LLMResponse(
                text="Created hello.py and verified it outputs hi.",
                tool_calls=[],
                raw_content=types.Content(
                    role="model",
                    parts=[types.Part.from_text(text="Created hello.py and verified it outputs hi.")],
                ),
            ),
        ]
    )

    result = run_agent_loop(
        "Create hello.py and run it",
        sb,
        model="gemini-3.5-flash-lite",
        max_steps=5,
        llm_client=fake_llm,  # type: ignore[arg-type]
    )

    assert result.final_answer == "Created hello.py and verified it outputs hi."
    assert result.steps == 3
    assert len(result.tool_history) == 2
    assert sb.files["hello.py"] == "print('hi')\n"
    assert sb.commands == ["python hello.py"]


def test_agent_loop_stops_at_max_steps() -> None:
    sb = _FakeSandbox()
    looping_response = LLMResponse(
        text="",
        tool_calls=[ToolCall(name="run_command", args={"command": "echo loop"})],
        raw_content=None,
    )
    fake_llm = _FakeLLMClient([looping_response, looping_response])

    result = run_agent_loop(
        "Loop forever",
        sb,
        max_steps=2,
        llm_client=fake_llm,  # type: ignore[arg-type]
    )

    assert result.steps == 2
    assert "Reached max_steps (2)" in result.final_answer
    assert len(result.tool_history) == 2


def test_llm_client_normalizes_text_and_function_calls() -> None:
    fn_call = types.FunctionCall(name="create_file", args={"path": "x.py", "content": "pass\n"})
    candidate_content = types.Content(
        role="model",
        parts=[
            types.Part.from_text(text="Writing file"),
            types.Part(function_call=fn_call),
        ],
    )
    fake_raw_response = SimpleNamespace(
        candidates=[SimpleNamespace(content=candidate_content)],
        function_calls=[fn_call],
        text="Writing file",
    )

    class _FakeModels:
        def generate_content(self, **kwargs: Any) -> Any:
            return fake_raw_response

    fake_genai_client = SimpleNamespace(models=_FakeModels())
    client = LLMClient(client=fake_genai_client)  # type: ignore[arg-type]

    resp = client.generate(
        model="gemini-3.5-flash-lite",
        contents=[types.Content(role="user", parts=[types.Part.from_text(text="hi")])],
        system_instruction="sys",
        tools=[],
    )

    assert resp.text == "Writing file"
    assert len(resp.tool_calls) == 1
    assert resp.tool_calls[0].name == "create_file"
    assert resp.tool_calls[0].args == {"path": "x.py", "content": "pass\n"}
    assert resp.raw_content is candidate_content

