import type { RunSummary, TerminalLine } from "../types/ide";

export const SAMPLE_RUN_HISTORY: RunSummary[] = [
  {
    runId: "d710ada0",
    prompt: "Create calculator.py with add, subtract, multiply, and divide functions.",
    model: "gemini-3.5-flash-lite",
    status: "completed",
    steps: 5,
    createdAt: "13:36",
    files: ["calculator.py", "test_calculator.py"],
  },
  {
    runId: "7b033aa9",
    prompt: "Write a Python script hello.py that prints Hello Cloud Harness.",
    model: "gemini-3.5-flash-lite",
    status: "completed",
    steps: 3,
    createdAt: "13:30",
    files: ["hello.py"],
  },
  {
    runId: "590d0af0",
    prompt: "Write a Python script hello.py and run it to verify output.",
    model: "gemini-2.5-flash",
    status: "failed",
    steps: 0,
    createdAt: "13:12",
    files: [],
  },
];

export const SAMPLE_TERMINAL_OUTPUT: TerminalLine[] = [
  { id: "t-1", stream: "system", text: "[sandbox] Container python:3.12-slim ready (/workspace)" },
  { id: "t-2", stream: "command", text: "$ python3 calculator.py" },
  { id: "t-3", stream: "stdout", text: "Running calculator sample inputs:" },
  { id: "t-4", stream: "stdout", text: "add(10, 5) = 15" },
  { id: "t-5", stream: "stdout", text: "subtract(10, 5) = 5" },
  { id: "t-6", stream: "stdout", text: "multiply(10, 5) = 50" },
  { id: "t-7", stream: "stdout", text: "divide(10, 5) = 2.0" },
  { id: "t-8", stream: "command", text: "$ python3 -m unittest test_calculator.py" },
  { id: "t-9", stream: "stderr", text: "Ran 4 tests in 0.000s — OK" },
  { id: "t-10", stream: "system", text: "[sandbox] Ephemeral container destroyed after completion" },
];

export const SAMPLE_SANDBOX_LOG: TerminalLine[] = [
  { id: "s-1", stream: "system", text: "IDE visual shell active (API integration pending)" },
  { id: "s-2", stream: "stdout", text: "Image: python:3.12-slim | Network: disabled | Memory: 512m" },
  { id: "s-3", stream: "stdout", text: "Endpoint target: POST /send_message" },
];
