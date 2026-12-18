"""Tool declarations exposed to the LLM for sandboxed coding."""

from google.genai import types

CREATE_FILE_DECL = types.FunctionDeclaration(
    name="create_file",
    description="Create or overwrite a text file inside the sandbox /workspace directory.",
    parameters=types.Schema(
        type=types.Type.OBJECT,
        properties={
            "path": types.Schema(
                type=types.Type.STRING,
                description="Relative path (e.g. 'hello.py' or 'src/app.py') inside /workspace.",
            ),
            "content": types.Schema(
                type=types.Type.STRING,
                description="Full UTF-8 text content to write to the file.",
            ),
        },
        required=["path", "content"],
    ),
)

READ_FILE_DECL = types.FunctionDeclaration(
    name="read_file",
    description="Read the UTF-8 contents of a file inside the sandbox /workspace directory.",
    parameters=types.Schema(
        type=types.Type.OBJECT,
        properties={
            "path": types.Schema(
                type=types.Type.STRING,
                description="Relative path inside /workspace to read.",
            ),
        },
        required=["path"],
    ),
)

RUN_COMMAND_DECL = types.FunctionDeclaration(
    name="run_command",
    description="Run a shell command inside the sandbox /workspace directory and return exit code, stdout, and stderr.",
    parameters=types.Schema(
        type=types.Type.OBJECT,
        properties={
            "command": types.Schema(
                type=types.Type.STRING,
                description="Shell command to execute via /bin/sh -c inside /workspace.",
            ),
        },
        required=["command"],
    ),
)

HARNESS_TOOLS = [
    types.Tool(
        function_declarations=[
            CREATE_FILE_DECL,
            READ_FILE_DECL,
            RUN_COMMAND_DECL,
        ]
    )
]
