import {
  Bot,
  Box,
  PanelBottom,
  PanelLeft,
  PanelRight,
  Radio,
} from "lucide-react";
import { API_BASE_URL } from "../config/env";
import type { ConnectionStatus } from "../types/ide";

interface HeaderProps {
  showSidebar: boolean;
  showTerminal: boolean;
  showAgent: boolean;
  connectionStatus: ConnectionStatus;
  onToggleSidebar: () => void;
  onToggleTerminal: () => void;
  onToggleAgent: () => void;
  onCheckConnection: () => void;
}

const CONNECTION_META: Record<
  ConnectionStatus,
  { dotClass: string; label: string; textClass: string }
> = {
  checking: {
    dotClass: "bg-amber-400 animate-pulse",
    label: "Checking",
    textClass: "text-amber-300",
  },
  connected: {
    dotClass: "bg-emerald-400",
    label: "Connected",
    textClass: "text-emerald-300",
  },
  disconnected: {
    dotClass: "bg-rose-400",
    label: "Offline",
    textClass: "text-rose-300",
  },
};

export function Header({
  showSidebar,
  showTerminal,
  showAgent,
  connectionStatus,
  onToggleSidebar,
  onToggleTerminal,
  onToggleAgent,
  onCheckConnection,
}: HeaderProps) {
  const statusInfo = CONNECTION_META[connectionStatus];
  const targetDisplay = API_BASE_URL || "same-origin proxy";

  return (
    <header className="flex h-12 shrink-0 items-center justify-between border-b border-[#212936] bg-[#11161d] px-3 sm:px-4">
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-md border border-[#2a3545] bg-[#161e29] text-sky-400">
            <Box className="h-4 w-4" strokeWidth={1.75} />
          </span>
          <div className="flex items-baseline gap-2">
            <span className="text-sm font-semibold tracking-tight text-[#e6edf3]">
              Cloud Harness
            </span>
            <span className="hidden rounded border border-[#263140] bg-[#161c24] px-1.5 py-0.5 text-[11px] font-medium text-[#93a1b3] sm:inline-block">
              Sandbox IDE
            </span>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <div
          className="hidden items-center gap-1 rounded-md border border-[#212936] bg-[#0e1319] p-0.5 lg:flex"
          role="group"
          aria-label="Toggle workspace panels"
        >
          <button
            type="button"
            onClick={onToggleSidebar}
            aria-pressed={showSidebar}
            title="Toggle sidebar"
            className={`flex items-center gap-1.5 rounded px-2 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sky-400 ${
              showSidebar
                ? "bg-[#1b2430] text-[#e6edf3]"
                : "text-[#8b98a9] hover:text-[#e6edf3]"
            }`}
          >
            <PanelLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>Explorer</span>
          </button>
          <button
            type="button"
            onClick={onToggleTerminal}
            aria-pressed={showTerminal}
            title="Toggle terminal"
            className={`flex items-center gap-1.5 rounded px-2 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sky-400 ${
              showTerminal
                ? "bg-[#1b2430] text-[#e6edf3]"
                : "text-[#8b98a9] hover:text-[#e6edf3]"
            }`}
          >
            <PanelBottom className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>Terminal</span>
          </button>
          <button
            type="button"
            onClick={onToggleAgent}
            aria-pressed={showAgent}
            title="Toggle agent panel"
            className={`flex items-center gap-1.5 rounded px-2 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sky-400 ${
              showAgent
                ? "bg-[#1b2430] text-[#e6edf3]"
                : "text-[#8b98a9] hover:text-[#e6edf3]"
            }`}
          >
            <PanelRight className="h-3.5 w-3.5" strokeWidth={1.75} />
            <Bot className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>
        </div>

        <button
          type="button"
          onClick={onCheckConnection}
          aria-live="polite"
          title={`Backend status (${statusInfo.label}): ${targetDisplay} — click to re-check`}
          className="flex items-center gap-2 rounded-md border border-[#242e3d] bg-[#0e1319] px-2.5 py-1 text-xs transition-colors hover:border-[#324055] hover:bg-[#131922] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sky-400"
        >
          <span className="relative flex h-2 w-2">
            <span className={`h-2 w-2 rounded-full ${statusInfo.dotClass}`} />
          </span>
          <Radio className="hidden h-3.5 w-3.5 text-[#8b98a9] sm:block" strokeWidth={1.75} />
          <span className={`font-medium ${statusInfo.textClass}`}>{statusInfo.label}</span>
          <span className="hidden font-mono-code text-[11px] text-[#7f8d9f] md:inline">
            {targetDisplay}
          </span>
        </button>
      </div>
    </header>
  );
}
