export interface WorkspaceFile {
  path: string;
  contentType: string;
  content: string;
}

export type RunStatus = "completed" | "failed" | "running";

export interface RunSummary {
  runId: string;
  prompt: string;
  model: string;
  status: RunStatus;
  steps: number;
  createdAt: string;
  files: string[];
}

export type ConnectionStatus = "checking" | "connected" | "disconnected";

export interface GeneratedFile {
  path: string;
  content: string;
}

export interface SendMessageRequest {
  prompt: string;
}

export interface SendMessageResponse {
  run_id: string;
  final_answer: string;
  files: GeneratedFile[];
  steps: number;
}

export interface RunFilesResponse {
  run_id: string;
  files: string[];
}

export interface RunFileContentResponse {
  run_id: string;
  path: string;
  content: string;
  content_type: string;
}

export type ChatMessageStatus = "success" | "error";

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  runId?: string;
  steps?: number;
  fileCount?: number;
  status?: ChatMessageStatus;
}

export interface TerminalLine {
  id: string;
  stream: "command" | "stdout" | "stderr" | "system";
  text: string;
}

export type MobilePane = "workspace" | "sidebar" | "agent" | "terminal";
export type TerminalTab = "output" | "sandbox";
