"""Integration tests for controller/ -> brain/ -> harness/ -> sandbox/ -> db/."""

from __future__ import annotations

import json
from pathlib import Path

from fastapi.testclient import TestClient

from brain import handle_message
from main import app


class _InMemorySandbox:
    def __init__(self) -> None:
        self.created = False
        self.destroyed = False
        self.files: dict[str, str] = {}

    def create(self) -> str:
        self.created = True
        return "fake-container-id"

    def write_file(self, path: str, content: str) -> str:
        self.files[path] = content
        return path

    def read_file(self, path: str) -> str:
        return self.files[path]

    def exec_command(self, command: str, timeout: int | None = None):  # type: ignore[no-untyped-def]
        class _Res:
            exit_code = 0
            stdout = "Hello Cloud Harness\n"
            stderr = ""

        return _Res()

    def collect_files(self) -> dict[str, str]:
        return dict(self.files)

    def destroy(self) -> None:
        self.destroyed = True


def test_brain_orchestrates_persists_and_cleans_up(tmp_path: Path, monkeypatch) -> None:  # type: ignore[no-untyped-def]
    monkeypatch.setattr("db.store.DEFAULT_RUNS_DIR", tmp_path)

    sb = _InMemorySandbox()

    class _FakeLLM:
        def __init__(self) -> None:
            self.turn = 0

        def generate(self, **kwargs):  # type: ignore[no-untyped-def]
            from harness.llm_client import LLMResponse, ToolCall

            self.turn += 1
            if self.turn == 1:
                return LLMResponse(
                    text="",
                    tool_calls=[
                        ToolCall(
                            name="create_file",
                            args={"path": "hello.py", "content": "print('Hello')\n"},
                        )
                    ],
                )
            if self.turn == 2:
                return LLMResponse(
                    text="",
                    tool_calls=[
                        ToolCall(
                            name="run_command",
                            args={"command": "python hello.py"},
                        )
                    ],
                )
            return LLMResponse(text="Done!", tool_calls=[])

    result = handle_message(
        "Write hello.py",
        sandbox=sb,  # type: ignore[arg-type]
        llm_client=_FakeLLM(),
    )

    assert sb.created is True
    assert sb.destroyed is True
    assert result.final_answer == "Done!"
    assert result.steps == 3
    assert result.files == {"hello.py": "print('Hello')\n"}

    meta_file = tmp_path / result.run_id / "metadata.json"
    saved_code = tmp_path / result.run_id / "files" / "hello.py"
    assert meta_file.exists()
    assert saved_code.read_text(encoding="utf-8") == "print('Hello')\n"
    meta = json.loads(meta_file.read_text(encoding="utf-8"))
    assert meta["run_id"] == result.run_id
    assert meta["prompt"] == "Write hello.py"
    assert meta["status"] == "completed"
    assert meta["steps"] == 3
    assert meta["final_answer"] == "Done!"
    assert meta["file_paths"] == ["hello.py"]
    assert meta["error"] is None
    assert "created_at" in meta
    assert meta["tool_history"] == [
        {
            "step": 1,
            "tool": "create_file",
            "args": {"path": "hello.py", "content": "print('Hello')\n"},
            "result": {"ok": True, "path": "hello.py", "bytes": 15},
        },
        {
            "step": 2,
            "tool": "run_command",
            "args": {"command": "python hello.py"},
            "result": {
                "ok": True,
                "exit_code": 0,
                "stdout": "Hello Cloud Harness\n",
                "stderr": "",
            },
        },
    ]


def test_brain_destroys_sandbox_even_on_failure(tmp_path: Path, monkeypatch) -> None:  # type: ignore[no-untyped-def]
    monkeypatch.setattr("db.store.DEFAULT_RUNS_DIR", tmp_path)
    sb = _InMemorySandbox()

    class _BoomLLM:
        def generate(self, **kwargs):  # type: ignore[no-untyped-def]
            raise RuntimeError("LLM API unavailable")

    try:
        handle_message("Fail", sandbox=sb, llm_client=_BoomLLM())  # type: ignore[arg-type]
        raise AssertionError("Expected RuntimeError")
    except RuntimeError as exc:
        assert "LLM API unavailable" in str(exc)

    assert sb.created is True
    assert sb.destroyed is True
    run_dirs = list(tmp_path.iterdir())
    assert len(run_dirs) == 1
    meta = json.loads((run_dirs[0] / "metadata.json").read_text(encoding="utf-8"))
    assert meta["status"] == "failed"
    assert "LLM API unavailable" in meta["error"]


def test_post_send_message_route(monkeypatch) -> None:  # type: ignore[no-untyped-def]
    from brain import BrainResult

    def _fake_handle_message(*, prompt: str, model: str | None = None, max_steps: int | None = None) -> BrainResult:
        return BrainResult(
            run_id="run-abc",
            final_answer=f"Handled: {prompt}",
            files={"app.py": "print(1)\n"},
            steps=2,
        )

    monkeypatch.setattr("controller.routes.handle_message", _fake_handle_message)

    client = TestClient(app)
    resp = client.post("/send_message", json={"prompt": "Build app.py"})
    assert resp.status_code == 200
    assert resp.json() == {
        "run_id": "run-abc",
        "final_answer": "Handled: Build app.py",
        "files": [{"path": "app.py", "content": "print(1)\n"}],
        "steps": 2,
    }


def test_get_run_files_and_file_content_routes(tmp_path: Path, monkeypatch) -> None:  # type: ignore[no-untyped-def]
    from db import RunRecord, save_run

    monkeypatch.setattr("db.store.DEFAULT_RUNS_DIR", tmp_path)

    save_run(
        RunRecord(
            run_id="run-http-1",
            prompt="Build calculator",
            model="gemini-3.5-flash-lite",
            status="completed",
            steps=3,
            final_answer="Done",
            file_paths=["calculator.py", "pkg/helper.py", "README.md"],
        ),
        files={
            "calculator.py": "print(2 + 2)\n",
            "pkg/helper.py": "VALUE = 42\n",
            "README.md": "# Calculator\n",
        },
        base_dir=tmp_path,
    )

    client = TestClient(app)

    list_resp = client.get("/runs/run-http-1/files")
    assert list_resp.status_code == 200
    assert list_resp.json() == {
        "run_id": "run-http-1",
        "files": ["README.md", "calculator.py", "pkg/helper.py"],
    }

    root_resp = client.get("/runs/run-http-1/files/calculator.py")
    assert root_resp.status_code == 200
    assert root_resp.json() == {
        "run_id": "run-http-1",
        "path": "calculator.py",
        "content": "print(2 + 2)\n",
        "content_type": "text/x-python",
    }

    nested_resp = client.get("/runs/run-http-1/files/pkg/helper.py")
    assert nested_resp.status_code == 200
    assert nested_resp.json() == {
        "run_id": "run-http-1",
        "path": "pkg/helper.py",
        "content": "VALUE = 42\n",
        "content_type": "text/x-python",
    }

    readme_resp = client.get("/runs/run-http-1/files/README.md")
    assert readme_resp.status_code == 200
    assert readme_resp.json()["content_type"] == "text/markdown"


def test_get_run_files_missing_and_security_routes(tmp_path: Path, monkeypatch) -> None:  # type: ignore[no-untyped-def]
    from db import RunRecord, save_run

    monkeypatch.setattr("db.store.DEFAULT_RUNS_DIR", tmp_path)

    save_run(
        RunRecord(
            run_id="run-http-sec",
            prompt="Test",
            model="gemini-3.5-flash-lite",
            status="completed",
            steps=1,
            final_answer="Done",
            file_paths=["hello.py"],
        ),
        files={"hello.py": "print('hi')\n"},
        base_dir=tmp_path,
    )

    client = TestClient(app)

    assert client.get("/runs/nonexistent-run/files").status_code == 404
    assert client.get("/runs/nonexistent-run/files/hello.py").status_code == 404
    assert client.get("/runs/run-http-sec/files/missing.py").status_code == 404
    assert client.get("/runs/run-http-sec/files/metadata.json").status_code == 404

    for unsafe_url in (
        "/runs/run-http-sec/files/%2e%2e/metadata.json",
        "/runs/run-http-sec/files/sub/%2e%2e/%2e%2e/metadata.json",
        "/runs/run-http-sec/files/..%5Cmetadata.json",
        "/runs/run-http-sec/files//etc/passwd",
        "/runs/run-http-sec/files/C:/Windows/win.ini",
    ):
        resp = client.get(unsafe_url)
        assert resp.status_code in (400, 404), f"Unexpected status for {unsafe_url}: {resp.status_code}"
        assert "gemini" not in resp.text.lower()
        assert "prompt" not in resp.text.lower()
