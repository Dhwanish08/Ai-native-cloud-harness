"""Unit tests for db/ metadata persistence, safe serialization, and secret redaction."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from db import (
    InvalidRunPathError,
    RunFileNotFoundError,
    RunNotFoundError,
    RunRecord,
    list_run_files,
    read_run_file,
    save_run,
)


class _CustomObj:
    def __str__(self) -> str:
        return "custom-object-repr"


def test_save_run_handles_non_json_types_safely(tmp_path: Path) -> None:
    record = RunRecord(
        run_id="run-safe-1",
        prompt="Test serialization",
        model="gemini-3.5-flash-lite",
        status="completed",
        steps=2,
        final_answer="Done",
        file_paths=["hello.py"],
        tool_history=[
            {
                "step": 1,
                "tool": "run_command",
                "args": {"path": Path("/workspace/hello.py"), 42: "int-key"},
                "result": {
                    "ok": True,
                    "exit_code": 0,
                    "stdout": b"Hello Cloud Harness\n",
                    "stderr": b"",
                    "extra": _CustomObj(),
                    "tags": ("a", "b"),
                    "nan_val": float("nan"),
                },
            }
        ],
    )

    run_dir = save_run(record, files={"hello.py": "print('Hello')\n"}, base_dir=tmp_path)
    meta = json.loads((run_dir / "metadata.json").read_text(encoding="utf-8"))

    assert meta["run_id"] == "run-safe-1"
    entry = meta["tool_history"][0]
    assert entry["args"]["path"] in ("/workspace/hello.py", "\\workspace\\hello.py")
    assert entry["args"]["42"] == "int-key"
    assert entry["result"]["stdout"] == "Hello Cloud Harness\n"
    assert entry["result"]["extra"] == "custom-object-repr"
    assert entry["result"]["tags"] == ["a", "b"]
    assert entry["result"]["nan_val"] == "nan"


def test_save_run_redacts_api_keys_and_secrets(tmp_path: Path, monkeypatch) -> None:  # type: ignore[no-untyped-def]
    active_key = "test-active-secret-value-12345"
    monkeypatch.setenv("GEMINI_API_KEY", active_key)

    record = RunRecord(
        run_id="run-redact-1",
        prompt="Check env",
        model="gemini-3.5-flash-lite",
        status="completed",
        steps=2,
        final_answer=f"Used key {active_key}",
        file_paths=[],
        tool_history=[
            {
                "step": 1,
                "tool": "run_command",
                "args": {
                    "command": "env",
                    "api_key": "should-never-appear",
                    "authorization": "Bearer some-secret-token-value",
                },
                "result": {
                    "ok": True,
                    "exit_code": 0,
                    "stdout": (
                        "GEMINI_API_KEY=my-secret-value\n"
                        "GOOGLE=AIzaSyDummyKeyValue123456789012345\n"
                        "OPENAI=sk-proj-1234567890abcdef123456\n"
                        "URL=https://example.com/?key=secretquery123\n"
                        "Hello Cloud Harness\n"
                    ),
                    "stderr": f"leaked={active_key}",
                },
            }
        ],
        error=f"HTTP error with {active_key}",
    )

    run_dir = save_run(record, base_dir=tmp_path)
    raw_text = (run_dir / "metadata.json").read_text(encoding="utf-8")
    meta = json.loads(raw_text)

    assert active_key not in raw_text
    assert "should-never-appear" not in raw_text
    assert "my-secret-value" not in raw_text
    assert "AIzaSyDummyKeyValue" not in raw_text
    assert "sk-proj-1234567890" not in raw_text
    assert "secretquery123" not in raw_text
    assert "some-secret-token-value" not in raw_text

    entry = meta["tool_history"][0]
    assert entry["args"]["api_key"] == "[REDACTED]"
    assert entry["args"]["authorization"] == "[REDACTED]"
    assert "Hello Cloud Harness" in entry["result"]["stdout"]


def test_list_and_read_nested_run_files(tmp_path: Path) -> None:
    record = RunRecord(
        run_id="run-files-1",
        prompt="Create package",
        model="gemini-3.5-flash-lite",
        status="completed",
        steps=2,
        final_answer="Done",
        file_paths=["hello.py", "src/utils/math.py"],
    )
    save_run(
        record,
        files={
            "hello.py": "print('hi')\n",
            "src/utils/math.py": "def add(a, b):\n    return a + b\n",
        },
        base_dir=tmp_path,
    )

    listed = list_run_files("run-files-1", base_dir=tmp_path)
    assert listed == ["hello.py", "src/utils/math.py"]

    root_file = read_run_file("run-files-1", "hello.py", base_dir=tmp_path)
    assert root_file.path == "hello.py"
    assert root_file.content == "print('hi')\n"
    assert root_file.content_type == "text/x-python"

    nested_file = read_run_file("run-files-1", "src/utils/math.py", base_dir=tmp_path)
    assert nested_file.path == "src/utils/math.py"
    assert "return a + b" in nested_file.content
    assert nested_file.content_type == "text/x-python"


def test_run_file_access_rejects_traversal_and_missing(tmp_path: Path) -> None:
    record = RunRecord(
        run_id="run-sec-1",
        prompt="Create hello",
        model="gemini-3.5-flash-lite",
        status="completed",
        steps=1,
        final_answer="Done",
        file_paths=["hello.py"],
    )
    save_run(record, files={"hello.py": "print(1)\n"}, base_dir=tmp_path)

    with pytest.raises(RunNotFoundError):
        list_run_files("missing-run", base_dir=tmp_path)

    with pytest.raises(RunNotFoundError):
        read_run_file("missing-run", "hello.py", base_dir=tmp_path)

    with pytest.raises(RunFileNotFoundError):
        read_run_file("run-sec-1", "does_not_exist.py", base_dir=tmp_path)

    with pytest.raises(RunFileNotFoundError):
        read_run_file("run-sec-1", "metadata.json", base_dir=tmp_path)

    for bad_path in (
        "../metadata.json",
        "..\\metadata.json",
        "src/../../metadata.json",
        "/etc/passwd",
        "//etc/passwd",
        "C:/Windows/win.ini",
        "C:\\Windows\\win.ini",
        "",
        "   ",
    ):
        with pytest.raises(InvalidRunPathError):
            read_run_file("run-sec-1", bad_path, base_dir=tmp_path)

    for bad_run_id in ("..", ".", "a/b", "a\\b"):
        with pytest.raises(InvalidRunPathError):
            list_run_files(bad_run_id, base_dir=tmp_path)
