"""Docker Python SDK sandbox lifecycle (create, file I/O, exec, destroy)."""

from __future__ import annotations

import io
import os
import posixpath
import shlex
import tarfile
from dataclasses import dataclass
from typing import Any

import docker
from docker.errors import APIError, DockerException, NotFound
from requests.exceptions import RequestException


class SandboxError(RuntimeError):
    """Raised when a sandbox lifecycle or I/O operation fails."""


@dataclass(frozen=True)
class SandboxConfig:
    """Configuration for an isolated Docker sandbox container."""

    image: str = os.getenv("SANDBOX_IMAGE", "python:3.12-slim")
    workdir: str = "/workspace"
    network_disabled: bool = os.getenv("SANDBOX_NETWORK_DISABLED", "true").lower() == "true"
    mem_limit: str = os.getenv("SANDBOX_MEM_LIMIT", "512m")
    command_timeout: int = int(os.getenv("SANDBOX_COMMAND_TIMEOUT", "30"))


@dataclass(frozen=True)
class ExecResult:
    """Structured result of running a command inside the sandbox."""

    exit_code: int
    stdout: str
    stderr: str


class DockerSandbox:
    """Manages a single ephemeral Docker container for an agent run."""

    def __init__(
        self,
        config: SandboxConfig | None = None,
        client: docker.DockerClient | None = None,
    ) -> None:
        self.config = config or SandboxConfig()
        self._client = client
        self._container: Any | None = None

    def _get_client(self) -> docker.DockerClient:
        if self._client is None:
            try:
                self._client = docker.from_env()
            except DockerException as exc:
                raise SandboxError(f"Failed to connect to Docker daemon: {exc}") from exc
        return self._client

    def _require_container(self) -> Any:
        if self._container is None:
            raise SandboxError("Sandbox container has not been created.")
        return self._container

    def resolve_path(self, path: str) -> str:
        """Resolve and confine a file path inside the sandbox workspace."""
        cleaned = path.strip().replace("\\", "/")
        if not cleaned or "\x00" in cleaned:
            raise SandboxError("Invalid empty or malformed file path.")

        workdir = posixpath.normpath(self.config.workdir)
        if cleaned.startswith("/"):
            target = posixpath.normpath(cleaned)
        else:
            target = posixpath.normpath(posixpath.join(workdir, cleaned))

        if target != workdir and not target.startswith(workdir + "/"):
            raise SandboxError(f"Path '{path}' escapes workspace '{workdir}'.")
        if target == workdir:
            raise SandboxError("Path must refer to a file inside the workspace, not the root directory.")
        return target

    def create(self) -> str:
        """Create and start an isolated Docker container and prepare /workspace."""
        if self._container is not None:
            return str(self._container.id)

        client = self._get_client()
        try:
            self._container = client.containers.create(
                image=self.config.image,
                command=["sleep", "infinity"],
                working_dir=self.config.workdir,
                network_disabled=self.config.network_disabled,
                mem_limit=self.config.mem_limit,
                stdin_open=False,
                tty=False,
            )
            self._container.start()
            # Ensure workspace directory exists even if the image did not create it.
            mkdir_cmd = f"mkdir -p {shlex.quote(self.config.workdir)}"
            exit_code, output = self._container.exec_run(["/bin/sh", "-c", mkdir_cmd])
            if exit_code != 0:
                msg = output.decode("utf-8", errors="replace") if isinstance(output, bytes) else str(output)
                raise SandboxError(f"Failed to prepare workspace directory: {msg}")
            return str(self._container.id)
        except SandboxError:
            self.destroy()
            raise
        except (DockerException, RequestException) as exc:
            self.destroy()
            raise SandboxError(f"Failed to create Docker sandbox: {exc}") from exc

    def exec_command(self, command: str, timeout: int | None = None) -> ExecResult:
        """Execute a shell command inside the running container."""
        container = self._require_container()
        if not command or not command.strip():
            raise SandboxError("Command must not be empty.")

        effective_timeout = timeout if timeout is not None else self.config.command_timeout
        quoted_cmd = shlex.quote(command)
        if effective_timeout > 0:
            shell_script = (
                f"if command -v timeout >/dev/null 2>&1; then "
                f"timeout {int(effective_timeout)}s /bin/sh -c {quoted_cmd}; "
                f"else /bin/sh -c {quoted_cmd}; fi"
            )
        else:
            shell_script = command

        try:
            exit_code, output = container.exec_run(
                ["/bin/sh", "-c", shell_script],
                workdir=self.config.workdir,
                demux=True,
            )
        except (DockerException, RequestException) as exc:
            raise SandboxError(f"Command execution failed: {exc}") from exc

        stdout_bytes, stderr_bytes = output if isinstance(output, tuple) else (output, b"")
        stdout = stdout_bytes.decode("utf-8", errors="replace") if stdout_bytes else ""
        stderr = stderr_bytes.decode("utf-8", errors="replace") if stderr_bytes else ""
        return ExecResult(exit_code=int(exit_code), stdout=stdout, stderr=stderr)

    def write_file(self, path: str, content: str) -> str:
        """Create or overwrite a UTF-8 file inside the sandbox workspace."""
        container = self._require_container()
        target = self.resolve_path(path)
        rel_path = posixpath.relpath(target, posixpath.normpath(self.config.workdir))
        payload = content.encode("utf-8")

        buf = io.BytesIO()
        with tarfile.open(fileobj=buf, mode="w") as tar:
            # Add intermediate directories so put_archive creates nested paths reliably.
            parts = rel_path.split("/")
            for idx in range(1, len(parts)):
                dir_info = tarfile.TarInfo(name="/".join(parts[:idx]))
                dir_info.type = tarfile.DIRTYPE
                dir_info.mode = 0o755
                tar.addfile(dir_info)

            file_info = tarfile.TarInfo(name=rel_path)
            file_info.size = len(payload)
            file_info.mode = 0o644
            tar.addfile(file_info, io.BytesIO(payload))

        buf.seek(0)
        try:
            ok = container.put_archive(self.config.workdir, buf.getvalue())
            if not ok:
                raise SandboxError(f"Docker rejected archive write for '{rel_path}'.")
        except (DockerException, RequestException) as exc:
            raise SandboxError(f"Failed to write file '{rel_path}': {exc}") from exc
        return rel_path

    def read_file(self, path: str) -> str:
        """Read a UTF-8 file from the sandbox workspace."""
        container = self._require_container()
        target = self.resolve_path(path)
        try:
            stream, _ = container.get_archive(target)
        except NotFound as exc:
            raise SandboxError(f"File not found: '{path}'.") from exc
        except (APIError, DockerException, RequestException) as exc:
            raise SandboxError(f"Failed to read file '{path}': {exc}") from exc

        archive_bytes = b"".join(stream)
        with tarfile.open(fileobj=io.BytesIO(archive_bytes), mode="r:*") as tar:
            for member in tar.getmembers():
                if member.isfile():
                    extracted = tar.extractfile(member)
                    if extracted is None:
                        break
                    return extracted.read().decode("utf-8", errors="replace")
        raise SandboxError(f"Path '{path}' is not a readable regular file.")

    def collect_files(self, max_total_bytes: int = 1_048_576) -> dict[str, str]:
        """Collect all UTF-8 text files currently in the sandbox workspace."""
        container = self._require_container()
        workdir = posixpath.normpath(self.config.workdir)
        root_prefix = posixpath.basename(workdir) + "/"

        try:
            stream, _ = container.get_archive(workdir)
        except NotFound:
            return {}
        except (DockerException, RequestException) as exc:
            raise SandboxError(f"Failed to collect workspace files: {exc}") from exc

        archive_bytes = b"".join(stream)
        files: dict[str, str] = {}
        total_bytes = 0

        with tarfile.open(fileobj=io.BytesIO(archive_bytes), mode="r:*") as tar:
            for member in tar.getmembers():
                if not member.isfile():
                    continue
                name = member.name.lstrip("./")
                if name.startswith(root_prefix):
                    name = name[len(root_prefix) :]
                if not name or name.startswith("__pycache__/") or "/__pycache__/" in name:
                    continue
                if total_bytes + member.size > max_total_bytes:
                    continue
                extracted = tar.extractfile(member)
                if extracted is None:
                    continue
                raw = extracted.read()
                try:
                    files[name] = raw.decode("utf-8")
                    total_bytes += len(raw)
                except UnicodeDecodeError:
                    # Skip non-UTF-8 binary artifacts in the bare-minimum JSON response.
                    continue

        return dict(sorted(files.items()))

    def destroy(self) -> None:
        """Force-remove the sandbox container (idempotent)."""
        if self._container is None:
            return
        try:
            self._container.remove(force=True)
        except NotFound:
            pass
        except (DockerException, RequestException) as exc:
            raise SandboxError(f"Failed to destroy Docker sandbox: {exc}") from exc
        finally:
            self._container = None
