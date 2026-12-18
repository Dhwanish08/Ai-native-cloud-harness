import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import {
  Bot,
  CheckCircle2,
  Loader2,
  SendHorizontal,
  User,
  XCircle,
} from "lucide-react";
import type { ChatMessage } from "../types/ide";

interface AgentPanelProps {
  messages: ChatMessage[];
  isLoading: boolean;
  onSendPrompt: (prompt: string) => void;
}

export function AgentPanel({ messages, isLoading, onSendPrompt }: AgentPanelProps) {
  const [draft, setDraft] = useState("");
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading]);

  const submitPrompt = () => {
    if (isLoading) return;
    const trimmed = draft.trim();
    if (!trimmed) return;
    onSendPrompt(trimmed);
    setDraft("");
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    submitPrompt();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submitPrompt();
    }
  };

  return (
    <aside
      aria-label="Agent chat panel"
      className="flex h-full w-full flex-col border-l border-[#212936] bg-[#11161d] lg:w-80 xl:w-96 lg:shrink-0"
    >
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-[#212936] px-3">
        <div className="flex items-center gap-2">
          <Bot className="h-3.5 w-3.5 text-sky-400" strokeWidth={1.75} />
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#c9d3df]">
            Agent
          </span>
        </div>
        <span className="rounded border border-[#263140] bg-[#0e1319] px-1.5 py-0.5 font-mono-code text-[11px] text-[#93a1b3]">
          gemini-3.5-flash-lite
        </span>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto p-3">
        {messages.length === 0 && !isLoading && (
          <div className="rounded-md border border-dashed border-[#263140] bg-[#0e1319] p-4 text-center">
            <div className="mx-auto flex h-8 w-8 items-center justify-center rounded-md border border-[#263140] bg-[#131a23] text-sky-400">
              <Bot className="h-4 w-4" strokeWidth={1.75} />
            </div>
            <p className="mt-2.5 text-xs font-medium text-[#d2dce6]">
              Ready for a sandbox coding task
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-[#7f8d9f]">
              Submit a prompt below to run the agent loop inside an isolated Docker container via{" "}
              <span className="font-mono-code text-[#9fb0c3]">POST /send_message</span>.
            </p>
          </div>
        )}

        {messages.map((message) => {
          const isError = message.status === "error";
          const isSuccess = message.status === "success";

          return (
            <div
              key={message.id}
              className={`rounded-md border p-3 ${
                message.role === "user"
                  ? "border-[#253041] bg-[#151c26]"
                  : isError
                    ? "border-rose-500/40 bg-rose-950/20"
                    : "border-[#1f2835] bg-[#0e1319]"
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5 font-medium text-[#d2dce6]">
                  {message.role === "user" ? (
                    <User className="h-3.5 w-3.5 text-[#8b98a9]" strokeWidth={1.75} />
                  ) : isError ? (
                    <XCircle className="h-3.5 w-3.5 text-rose-400" strokeWidth={1.75} />
                  ) : (
                    <Bot className="h-3.5 w-3.5 text-sky-400" strokeWidth={1.75} />
                  )}
                  <span>{message.role === "user" ? "Prompt" : "Harness Agent"}</span>

                  {isSuccess && (
                    <span className="inline-flex items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                      <CheckCircle2 className="h-2.5 w-2.5" strokeWidth={2} />
                      <span>Done</span>
                    </span>
                  )}
                  {isError && (
                    <span className="inline-flex items-center gap-1 rounded border border-rose-500/30 bg-rose-500/10 px-1.5 py-0.5 text-[10px] font-medium text-rose-300">
                      <XCircle className="h-2.5 w-2.5" strokeWidth={2} />
                      <span>Failed</span>
                    </span>
                  )}
                </div>

                <span className="font-mono-code text-[11px] tabular-nums text-[#677487]">
                  {message.timestamp}
                </span>
              </div>

              {message.runId && (
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded border border-[#1d2531] bg-[#131922] px-2 py-1 font-mono-code text-[11px] text-[#9fb0c3]">
                  <span>
                    run_id: <span className="text-[#e6edf3]">{message.runId}</span>
                  </span>
                  {typeof message.steps === "number" && (
                    <span className="tabular-nums text-[#7f8d9f]">
                      {message.steps} {message.steps === 1 ? "step" : "steps"}
                    </span>
                  )}
                  {typeof message.fileCount === "number" && (
                    <span className="tabular-nums text-[#7f8d9f]">
                      {message.fileCount} {message.fileCount === 1 ? "file" : "files"}
                    </span>
                  )}
                </div>
              )}

              <p
                className={`mt-2 whitespace-pre-wrap break-words text-xs leading-relaxed ${
                  isError ? "text-rose-200" : "text-[#cfd9e5]"
                }`}
              >
                {message.content}
              </p>
            </div>
          );
        })}

        {isLoading && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-md border border-sky-500/30 bg-[#0e1319] p-3"
          >
            <div className="flex items-center gap-2 text-xs font-medium text-[#e6edf3]">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" strokeWidth={1.75} />
              <span>Executing in Docker sandbox...</span>
            </div>
            <p className="mt-1.5 text-[11px] text-[#7f8d9f]">
              Waiting for agent loop completion from POST /send_message.
            </p>
          </div>
        )}

        <div ref={endRef} />
      </div>

      <form onSubmit={handleSubmit} className="shrink-0 border-t border-[#212936] p-3">
        <div className="rounded-md border border-[#263140] bg-[#0b0f14] p-2 focus-within:border-sky-400/70">
          <label htmlFor="agent-prompt-input" className="sr-only">
            Coding task prompt
          </label>
          <textarea
            id="agent-prompt-input"
            rows={3}
            value={draft}
            disabled={isLoading}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Describe a coding task for the Docker sandbox..."
            className="w-full resize-none bg-transparent text-xs leading-relaxed text-[#e6edf3] placeholder-[#677487] focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
          />
          <div className="mt-2 flex items-center justify-between gap-2 border-t border-[#19212c] pt-2">
            <span className="font-mono-code text-[11px] text-[#677487]">
              {isLoading ? "Running..." : "Enter to send"}
            </span>
            <button
              type="submit"
              disabled={isLoading || !draft.trim()}
              className="inline-flex items-center gap-1.5 rounded bg-sky-500 px-2.5 py-1 text-xs font-medium text-[#081018] transition-colors hover:bg-sky-400 disabled:cursor-not-allowed disabled:bg-[#1c2532] disabled:text-[#677487] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sky-300"
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.75} />
                  <span>Running</span>
                </>
              ) : (
                <>
                  <span>Send</span>
                  <SendHorizontal className="h-3.5 w-3.5" strokeWidth={1.75} />
                </>
              )}
            </button>
          </div>
        </div>
      </form>
    </aside>
  );
}
