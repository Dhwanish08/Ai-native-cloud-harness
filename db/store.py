"""Minimal metadata logging and local filesystem storage stub."""

from __future__ import annotations

import json
import logging
import math
import mimetypes
import os
import re
from collections.abc import Mapping
from dataclasses import asdict, dataclass, field, fields, is_dataclass
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath, PureWindowsPath
from typing import Any

logger = logging.getLogger("harness.db")

DEFAULT_RUNS_DIR = Path(os.getenv("HARNESS_RUNS_DIR", ".runs"))

_SENSITIVE_KEY_NAMES = frozenset(
    {
        "api_key",
        "apikey",
        "gemini_api_key",
        "google_api_key",
        "openai_api_key",
        "access_token",
        "auth_token",
        "refresh_token",
        "secret",
        "secret_key",
        "password",
        "passwd",
        "authorization",
        "x-goog-api-key",
    }
)

_SECRET_PATTERNS = (
    re.compile(r"AIza[0-9A-Za-z_-]{20,}"),
    re.compile(r"\bsk-[A-Za-z0-9_-]{16,}"),
)

_ASSIGNMENT_SECRET_RE = re.compile(
    r"(?i)((?:GEMINI_API_KEY|GOOGLE_API_KEY|OPENAI_API_KEY|API_KEY|SECRET_KEY|ACCESS_TOKEN|AUTHORIZATION)\s*[:=]\s*['\"]?)([^\s'\"]+)"
)
_BEARER_RE = re.compile(r"(?i)(Bearer\s+)[A-Za-z0-9._~+/=-]{12,}")
_QUERY_SECRET_RE = re.compile(r"(?i)([?&](?:key|api_key|token|secret)=)[^&\s]+")

_ENV_SECRET_VARS = ("GEMINI_API_KEY", "GOOGLE_API_KEY", "OPENAI_API_KEY")


def _redact_string(text: str) -> str:
    """Redact common API key/token patterns and active env secret values from text."""
    redacted = text
    for env_var in _ENV_SECRET_VARS:
        secret = os.getenv(env_var)
        if secret and len(secret) >= 8:
            redacted = redacted.replace(secret, "[REDACTED]")
    for pattern in _SECRET_PATTERNS:
        redacted = pattern.sub("[REDACTED]", redacted)
    redacted = _ASSIGNMENT_SECRET_RE.sub(r"\1[REDACTED]", redacted)
    redacted = _BEARER_RE.sub(r"\1[REDACTED]", redacted)
    redacted = _QUERY_SECRET_RE.sub(r"\1[REDACTED]", redacted)
    return redacted


def _sanitize_value(value: Any, *, _depth: int = 0) -> Any:
    """Convert arbitrary values into JSON-safe structures with secrets redacted."""
    if _depth > 20:
        return "[MAX_DEPTH_EXCEEDED]"

    if value is None or isinstance(value, (bool, int)):
        return value
    if isinstance(value, float):
        return value if math.isfinite(value) else str(value)
    if isinstance(value, str):
        return _redact_string(value)
    if isinstance(value, (bytes, bytearray)):
        return _redact_string(bytes(value).decode("utf-8", errors="replace"))
    if isinstance(value, Path):
        return _redact_string(str(value))
    if is_dataclass(value) and not isinstance(value, type):
        return _sanitize_value(asdict(value), _depth=_depth + 1)
    if isinstance(value, Mapping):
        sanitized: dict[str, Any] = {}
        for key, item in value.items():
            key_str = str(key)
            if key_str.lower() in _SENSITIVE_KEY_NAMES:
                sanitized[key_str] = "[REDACTED]"
            else:
                sanitized[key_str] = _sanitize_value(item, _depth=_depth + 1)
        return sanitized
    if isinstance(value, (list, tuple, set, frozenset)):
        return [_sanitize_value(item, _depth=_depth + 1) for item in value]
    return _redact_string(str(value))


@dataclass(frozen=True)
class RunRecord:
    """Metadata recorded for a single harness execution."""

    run_id: str
    prompt: str
    model: str
    status: str
    steps: int
    final_answer: str
    file_paths: list[str] = field(default_factory=list)
    tool_history: list[dict[str, Any]] = field(default_factory=list)
    error: str | None = None
    created_at: str = field(default_factory=lambda: datetime.now(timezone.utc).isoformat())


class RunNotFoundError(FileNotFoundError):
    """Raised when a run directory or its files directory does not exist."""


class RunFileNotFoundError(FileNotFoundError):
    """Raised when a requested file inside a run does not exist."""


class InvalidRunPathError(ValueError):
    """Raised when a run_id or file_path fails path-safety validation."""


@dataclass(frozen=True)
class RunFileContent:
    """Read-only file payload returned from a persisted run's files directory."""

    path: str
    content: str
    content_type: str


_TEXT_CONTENT_TYPES: dict[str, str] = {
    ".py": "text/x-python",
    ".js": "text/javascript",
    ".mjs": "text/javascript",
    ".ts": "text/typescript",
    ".tsx": "text/tsx",
    ".jsx": "text/jsx",
    ".json": "application/json",
    ".md": "text/markdown",
    ".yaml": "application/yaml",
    ".yml": "application/yaml",
    ".toml": "application/toml",
    ".txt": "text/plain",
    ".csv": "text/csv",
    ".html": "text/html",
    ".css": "text/css",
    ".sh": "text/x-shellscript",
}


def _guess_content_type(rel_path: str) -> str:
    suffix = Path(rel_path).suffix.lower()
    if suffix in _TEXT_CONTENT_TYPES:
        return _TEXT_CONTENT_TYPES[suffix]
    guessed, _ = mimetypes.guess_type(rel_path)
    return guessed or "text/plain"


def _resolve_run_files_dir(run_id: str, base_dir: Path | None = None) -> Path:
    """Validate run_id and return the resolved .runs/<run_id>/files directory."""
    if not run_id or run_id in {".", ".."} or "\x00" in run_id or "/" in run_id or "\\" in run_id:
        raise InvalidRunPathError("Invalid run_id.")

    root = (base_dir or DEFAULT_RUNS_DIR).resolve()
    run_dir = (root / run_id).resolve()
    if run_dir.parent != root:
        raise InvalidRunPathError("Invalid run_id.")

    files_dir = (run_dir / "files").resolve()
    if not run_dir.is_dir() or files_dir.parent != run_dir or not files_dir.is_dir():
        raise RunNotFoundError(f"Run '{run_id}' not found.")

    return files_dir


def _resolve_run_file_path(files_dir: Path, file_path: str) -> tuple[str, Path]:
    """Validate a relative file_path and confine resolution inside files_dir."""
    if not file_path or not file_path.strip() or "\x00" in file_path:
        raise InvalidRunPathError("Invalid file path.")

    normalized = file_path.replace("\\", "/")
    if (
        normalized.startswith("/")
        or PurePosixPath(normalized).is_absolute()
        or PureWindowsPath(file_path).is_absolute()
        or re.match(r"^[A-Za-z]:", normalized)
    ):
        raise InvalidRunPathError("Absolute file paths are not allowed.")

    raw_parts = normalized.split("/")
    if any(part in {"", ".", ".."} for part in raw_parts):
        raise InvalidRunPathError("Invalid or traversing file path.")

    rel_posix = PurePosixPath(*raw_parts).as_posix()
    target = (files_dir / PurePosixPath(*raw_parts)).resolve()
    if files_dir not in target.parents:
        raise InvalidRunPathError("File path escapes run files directory.")

    if not target.is_file():
        raise RunFileNotFoundError(f"File '{rel_posix}' not found.")

    return rel_posix, target


def list_run_files(run_id: str, base_dir: Path | None = None) -> list[str]:
    """List sorted relative POSIX file paths inside .runs/<run_id>/files/."""
    files_dir = _resolve_run_files_dir(run_id, base_dir=base_dir)
    paths: list[str] = []
    for candidate in files_dir.rglob("*"):
        resolved = candidate.resolve()
        if resolved.is_file() and files_dir in resolved.parents:
            paths.append(resolved.relative_to(files_dir).as_posix())
    return sorted(paths)


def read_run_file(
    run_id: str,
    file_path: str,
    base_dir: Path | None = None,
) -> RunFileContent:
    """Read a single generated file inside .runs/<run_id>/files/."""
    files_dir = _resolve_run_files_dir(run_id, base_dir=base_dir)
    rel_path, target = _resolve_run_file_path(files_dir, file_path)
    content = target.read_text(encoding="utf-8", errors="replace")
    return RunFileContent(
        path=rel_path,
        content=content,
        content_type=_guess_content_type(rel_path),
    )


def save_run(
    record: RunRecord,
    files: dict[str, str] | None = None,
    base_dir: Path | None = None,
) -> Path:
    """Log run metadata and persist generated files to a local stub directory."""
    record_dict = {f.name: getattr(record, f.name) for f in fields(record)}
    payload = _sanitize_value(record_dict)
    serialized = json.dumps(payload, indent=2, ensure_ascii=False)
    logger.info("run_record=%s", json.dumps(payload, ensure_ascii=False))

    root = (base_dir or DEFAULT_RUNS_DIR).resolve()
    run_dir = (root / record.run_id).resolve()
    if root not in run_dir.parents:
        raise ValueError(f"Invalid run_id '{record.run_id}' escapes storage root.")

    files_dir = run_dir / "files"
    files_dir.mkdir(parents=True, exist_ok=True)

    metadata_path = run_dir / "metadata.json"
    metadata_path.write_text(serialized, encoding="utf-8")

    for rel_path, content in (files or {}).items():
        target = (files_dir / rel_path).resolve()
        if files_dir not in target.parents:
            raise ValueError(f"Refusing to write file outside run directory: '{rel_path}'")
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(content, encoding="utf-8")

    return run_dir
