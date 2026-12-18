import { ChevronDown, ChevronUp, TerminalSquare, Trash2 } from "lucide-react";
import type { TerminalLine, TerminalTab } from "../types/ide";

interface TerminalPanelProps {
  activeTab: TerminalTab;
  onSelectTab: (tab: TerminalTab) => void;
  lines: TerminalLine[];
  collapsed: boolean;
  onToggleCollapse: () => void;
  onClear: () => void;
}

export function TerminalPanel({
  activeTab,
  onSelectTab,
  lines,
  collapsed,
  onToggleCollapse,
  onClear,
}: TerminalPanelProps) {
  return (
    <section
      aria-label="Terminal panel"
      className={`flex shrink-0 flex-col border-t border-[#212936] bg-[#0e1319] ${
        collapsed ? "h-9" : "h-48 sm:h-52"
      }`}
    >
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-[#1c2430] px-3">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1.5 text-xs font-medium text-[#c9d3df]">
            <TerminalSquare className="h-3.5 w-3.5 text-[#8b98a9]" strokeWidth={1.75} />
            <span className="text-[11px] uppercase tracking-wider">Terminal</span>
          </div>

          <div className="flex items-center gap-1" role="tablist" aria-label="Terminal views">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "output"}
              onClick={() => onSelectTab("output")}
              className={`rounded px-2 py-0.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sky-400 ${
                activeTab === "output"
                  ? "bg-[#1a2330] text-[#f0f6fc]"
                  : "text-[#7f8d9f] hover:text-[#d2dce6]"
              }`}
            >
              Output
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "sandbox"}
              onClick={() => onSelectTab("sandbox")}
              className={`rounded px-2 py-0.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sky-400 ${
                activeTab === "sandbox"
                  ? "bg-[#1a2330] text-[#f0f6fc]"
                  : "text-[#7f8d9f] hover:text-[#d2dce6]"
              }`}
            >
              Sandbox
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onClear}
            title="Clear terminal output"
            aria-label="Clear terminal output"
            className="rounded p-1 text-[#7f8d9f] transition-colors hover:bg-[#19222d] hover:text-[#e6edf3] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sky-400"
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>
          <button
            type="button"
            onClick={onToggleCollapse}
            title={collapsed ? "Expand terminal" : "Collapse terminal"}
            aria-label={collapsed ? "Expand terminal" : "Collapse terminal"}
            className="rounded p-1 text-[#7f8d9f] transition-colors hover:bg-[#19222d] hover:text-[#e6edf3] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sky-400"
          >
            {collapsed ? (
              <ChevronUp className="h-3.5 w-3.5" strokeWidth={1.75} />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.75} />
            )}
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="flex-1 overflow-y-auto px-3 py-2 font-mono-code text-xs leading-5">
          {lines.length > 0 ? (
            lines.map((line) => {
              const lineColor =
                line.stream === "command"
                  ? "text-sky-400"
                  : line.stream === "stderr"
                    ? "text-emerald-400"
                    : line.stream === "system"
                      ? "text-[#7f8d9f]"
                      : "text-[#d2dce6]";

              return (
                <div key={line.id} className={`whitespace-pre-wrap break-words ${lineColor}`}>
                  {line.text}
                </div>
              );
            })
          ) : (
            <div className="text-[#677487]">
              No terminal output. Ready for sandbox command logs.
            </div>
          )}
        </div>
      )}
    </section>
  );
}
