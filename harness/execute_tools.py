"""Tool dispatch layer executing agent tool calls against a sandbox."""

from __future__ import annotations

from typing import Any, Protocol


class ExecOutputProtocol(Protocol):
    """Minimal protocol for command execution results."""

    exit_code: int
    stdout: str
    stderr: str


class SandboxProtocol(Protocol):
    """Minimal sandbox surface needed by harness tool execution."""

    def write_file(self, path: str, content: str) -> str: ...

    def read_file(self, path: str) -> str: ...

    def exec_command(self, command: str, timeout: int | None = None) -> ExecOutputProtocol: ...


def execute_tool(name: str, args: dict[str, Any], sandbox: SandboxProtocol) -> dict[str, Any]:
    """Execute a named harness tool inside the provided sandbox."""
    try:
        if name == "create_file":
            path = args.get("path")
            content = args.get("content")
            if not isinstance(path, str) or not isinstance(content, str):
                return {"ok": False, "error": "'create_file' requires string 'path' and 'content'."}
            written_path = sandbox.write_file(path, content)
            return {"ok": True, "path": written_path, "bytes": len(content.encode("utf-8"))}

        if name == "read_file":
            path = args.get("path")
            if not isinstance(path, str):
                return {"ok": False, "error": "'read_file' requires string 'path'."}
            content = sandbox.read_file(path)
            return {"ok": True, "path": path, "content": content}

        if name == "run_command":
            command = args.get("command")
            if not isinstance(command, str):
                return {"ok": False, "error": "'run_command' requires string 'command'."}
            result = sandbox.exec_command(command)
            exit_code = int(result.exit_code)
            return {
                "ok": exit_code == 0,
                "exit_code": exit_code,
                "stdout": result.stdout if result.stdout is not None else "",
                "stderr": result.stderr if result.stderr is not None else "",
            }

        return {"ok": False, "error": f"Unknown tool: '{name}'."}
    except Exception as exc:  # noqa: BLE001 — surface sandbox errors back to the model
        return {"ok": False, "error": str(exc)}
