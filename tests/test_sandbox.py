"""Unit tests for the sandbox/ Docker lifecycle package using a mocked DockerClient."""

from __future__ import annotations

import io
import tarfile
from unittest.mock import MagicMock

import pytest
from docker.errors import NotFound
from requests.exceptions import ReadTimeout

from sandbox import DockerSandbox, SandboxConfig, SandboxError


def _make_tar_bytes(files: dict[str, bytes]) -> bytes:
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w") as tar:
        for name, data in files.items():
            info = tarfile.TarInfo(name=name)
            info.size = len(data)
            tar.addfile(info, io.BytesIO(data))
    return buf.getvalue()


def test_resolve_path_confines_to_workspace() -> None:
    sb = DockerSandbox(SandboxConfig(workdir="/workspace"))
    assert sb.resolve_path("hello.py") == "/workspace/hello.py"
    assert sb.resolve_path("src/app.py") == "/workspace/src/app.py"
    assert sb.resolve_path("/workspace/sub/mod.py") == "/workspace/sub/mod.py"

    with pytest.raises(SandboxError):
        sb.resolve_path("../etc/passwd")
    with pytest.raises(SandboxError):
        sb.resolve_path("/etc/passwd")
    with pytest.raises(SandboxError):
        sb.resolve_path("/workspace")
    with pytest.raises(SandboxError):
        sb.resolve_path("   ")


def test_create_exec_write_read_collect_destroy() -> None:
    mock_container = MagicMock()
    mock_container.id = "container-123"
    mock_container.exec_run.side_effect = [
        (0, b""),  # mkdir -p /workspace during create()
        (0, (b"Hello Cloud Harness\n", b"")),  # exec_command()
    ]
    mock_container.put_archive.return_value = True

    read_tar = _make_tar_bytes({"hello.py": b"print('Hello Cloud Harness')\n"})
    collect_tar = _make_tar_bytes(
        {
            "workspace/hello.py": b"print('Hello Cloud Harness')\n",
            "workspace/__pycache__/hello.cpython-312.pyc": b"\x00\x01",
            "workspace/bin.dat": b"\xff\xfe\x00",
        }
    )
    mock_container.get_archive.side_effect = [
        ([read_tar], {}),
        ([collect_tar], {}),
    ]

    mock_client = MagicMock()
    mock_client.containers.create.return_value = mock_container

    sb = DockerSandbox(client=mock_client)
    assert sb.create() == "container-123"
    mock_container.start.assert_called_once()

    written = sb.write_file("src/hello.py", "print('Hello Cloud Harness')\n")
    assert written == "src/hello.py"
    put_workdir, put_bytes = mock_container.put_archive.call_args.args
    assert put_workdir == "/workspace"
    with tarfile.open(fileobj=io.BytesIO(put_bytes), mode="r") as tar:
        names = tar.getnames()
        assert "src" in names
        assert "src/hello.py" in names

    res = sb.exec_command("python hello.py")
    assert res.exit_code == 0
    assert res.stdout == "Hello Cloud Harness\n"
    assert res.stderr == ""

    assert sb.read_file("hello.py") == "print('Hello Cloud Harness')\n"
    collected = sb.collect_files()
    assert collected == {"hello.py": "print('Hello Cloud Harness')\n"}

    sb.destroy()
    mock_container.remove.assert_called_once_with(force=True)
    # Idempotent destroy after already destroyed
    sb.destroy()
    assert mock_container.remove.call_count == 1


def test_destroy_ignores_not_found() -> None:
    mock_container = MagicMock()
    mock_container.exec_run.return_value = (0, b"")
    mock_container.remove.side_effect = NotFound("already gone")

    mock_client = MagicMock()
    mock_client.containers.create.return_value = mock_container

    sb = DockerSandbox(client=mock_client)
    sb.create()
    sb.destroy()
    mock_container.remove.assert_called_once_with(force=True)


def test_create_cleans_up_container_if_start_times_out() -> None:
    mock_container = MagicMock()
    mock_container.start.side_effect = ReadTimeout("daemon timed out")

    mock_client = MagicMock()
    mock_client.containers.create.return_value = mock_container

    sb = DockerSandbox(client=mock_client)
    with pytest.raises(SandboxError, match="Failed to create Docker sandbox"):
        sb.create()

    mock_container.remove.assert_called_once_with(force=True)
