# AI-Native Cloud Coding Harness

A modular AI coding agent that turns a natural-language coding task into tool-driven work inside an ephemeral Docker container. A FastAPI service coordinates the Gemini tool-calling loop, sandbox lifecycle, and persistence of generated files and run metadata.

## How It Works

```text
Client
  |
  v
FastAPI Controller
  |
  v
Orchestrator
  |-------------------------------|
  v                               v
Gemini Agent Loop             Run Store
  |                           metadata + artifacts
  v
Sandbox Tool Execution
  |
  v
Ephemeral Docker Container
  create_file / read_file / run_command
```

1. The API receives a prompt and optional model / step-limit settings.
2. The orchestrator creates a Docker sandbox for the run.
3. The agent calls Gemini and responds to tool calls through a bounded loop.
4. File and command tools operate inside the container workspace.
5. Generated text files and a sanitized execution trace are persisted.
6. The orchestrator attempts container cleanup in a `finally` block.

## Engineering Highlights

- **Bounded agent loop:** configurable maximum tool-calling steps to prevent unbounded runs.
- **Ephemeral execution:** a dedicated Docker container is created and removed for each run.
- **Sandbox controls:** configurable network isolation, memory limit, workspace confinement, and command timeout.
- **Tool interface:** file creation, file reading, and shell command execution are exposed to the model.
- **Artifact persistence:** generated files and run metadata can be retrieved after execution.
- **Sensitive-data handling:** common API-key and token patterns are redacted from persisted run metadata and tool history.
- **Testability:** agent, orchestration, controller, persistence, and sandbox behaviour are structured as separate modules.

> This is an evolving local prototype, not a production-hardened multi-tenant execution platform. Container isolation and secret redaction should not be treated as complete security guarantees.

## Tech Stack

Python 3.11+, FastAPI, Pydantic, Google GenAI SDK, Docker SDK, pytest, HTTPX.

## API

Run the service and open the interactive API documentation at `http://127.0.0.1:8000/docs`.

| Method | Endpoint | Purpose |
|---|---|---|
| `POST` | `/send_message` | Execute a coding task and return the answer, steps, and generated files |
| `GET` | `/runs/{run_id}/files` | List files persisted for a run |
| `GET` | `/runs/{run_id}/files/{file_path}` | Retrieve a persisted generated file |

Example request:

```json
{
  "prompt": "Create hello.py that prints Hello, world! and run it.",
  "max_steps": 6
}
```

## Run Locally

### Prerequisites

- Python 3.11+
- Docker Engine or Docker Desktop running
- Gemini API key

### Install

```bash
git clone https://github.com/Dhwanish08/Ai-native-cloud-harness.git
cd Ai-native-cloud-harness

python -m venv .venv

# Windows PowerShell
.venv\\Scripts\\Activate.ps1

# macOS / Linux
source .venv/bin/activate

pip install -e ".[dev]"
```

Create a `.env` file:

```env
GEMINI_API_KEY=your_api_key
GEMINI_MODEL=gemini-3.5-flash-lite
MAX_AGENT_STEPS=12
SANDBOX_NETWORK_DISABLED=true
SANDBOX_MEM_LIMIT=512m
SANDBOX_COMMAND_TIMEOUT=30
HARNESS_RUNS_DIR=.runs
```

Start the API:

```bash
uvicorn main:app --reload
```

Then open `http://127.0.0.1:8000/docs`.

### Tests

```bash
pytest
```

## Project Structure

```text
controller/   FastAPI routes and request/response schemas
brain/        End-to-end run orchestration
harness/      Gemini client, agent loop, tool definitions and execution
sandbox/      Docker sandbox lifecycle and workspace operations
db/           Run metadata and generated-file persistence
tests/        Automated tests
frontend/     Client interface
main.py       FastAPI application entry point
```

## Current Scope

The current implementation focuses on the backend agent-execution lifecycle: request handling, model tool calls, isolated command execution, artifact collection, persistence, and cleanup. Production deployment, multi-user authorization, stronger sandbox hardening, distributed job execution, and production observability are outside the current scope.
