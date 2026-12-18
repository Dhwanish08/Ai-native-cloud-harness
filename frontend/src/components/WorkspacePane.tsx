import { AlertCircle, Code2, FileCode2, Loader2, Lock, RefreshCw, X } from "lucide-react";
import type { WorkspaceFile } from "../types/ide";

function getBasename(filePath: string): string {
  const parts = filePath.split("/");
  return parts[parts.length - 1] || filePath;
}

interface WorkspacePaneProps {
  openTabPaths: string[];
  activeFilePath: string | null;
  loadedFiles: Record<string, WorkspaceFile>;
  loadingFilePaths: Record<string, boolean>;
  fileErrors: Record<string, string>;
  hasActiveRun: boolean;
  onSelectTab: (path: string) => void;
  onCloseTab: (path: string) => void;
  onRetryFile: (path: string) => void;
}

export function WorkspacePane({
  openTabPaths,
  activeFilePath,
  loadedFiles,
  loadingFilePaths,
  fileErrors,
  hasActiveRun,
  onSelectTab,
  onCloseTab,
  onRetryFile,
}: WorkspacePaneProps) {
  const activeFile = activeFilePath ? loadedFiles[activeFilePath] ?? null : null;
  const isLoadingActive = activeFilePath ? Boolean(loadingFilePaths[activeFilePath]) : false;
  const activeError = activeFilePath ? fileErrors[activeFilePath] : undefined;

  const lines = activeFile
    ? activeFile.content === ""
      ? []
      : activeFile.content.replace(/\n$/, "").split("\n")
    : [];

  const pathSegments = activeFilePath ? activeFilePath.split("/").filter(Boolean) : [];

  return (
    <main aria-label="Main workspace area" className="flex min-h-0 flex-1 flex-col bg-[#0b0f14]">
      <div className="flex h-9 shrink-0 items-center overflow-x-auto border-b border-[#212936] bg-[#0e1319]">
        {openTabPaths.map((tabPath) => {
          const isActive = activeFilePath === tabPath;
          const tabName = getBasename(tabPath);
          const hasDuplicateName =
            openTabPaths.filter((other) => getBasename(other) === tabName).length > 1;
          const label = hasDuplicateName ? tabPath : tabName;

          return (
            <div
              key={tabPath}
              className={`group flex h-full shrink-0 items-center border-r border-[#212936] ${
                isActive
                  ? "border-t-2 border-t-sky-400 bg-[#0b0f14] text-[#f0f6fc]"
                  : "bg-[#11161d] text-[#8b98a9] hover:bg-[#151c25] hover:text-[#d2dce6]"
              }`}
            >
              <button
                type="button"
                title={tabPath}
                onClick={() => onSelectTab(tabPath)}
                className="flex h-full items-center gap-2 pl-3 pr-2 font-mono-code text-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-sky-400"
              >
                <FileCode2
                  className={`h-3.5 w-3.5 ${isActive ? "text-sky-400" : "text-[#768599]"}`}
                  strokeWidth={1.75}
                />
                <span>{label}</span>
              </button>
              <button
                type="button"
                onClick={() => onCloseTab(tabPath)}
                aria-label={`Close ${tabPath}`}
                className="mr-1.5 rounded p-0.5 text-[#677487] opacity-80 transition-colors hover:bg-[#1d2633] hover:text-[#e6edf3] focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sky-400"
              >
                <X className="h-3 w-3" strokeWidth={1.75} />
              </button>
            </div>
          );
        })}
      </div>

      {activeFilePath ? (
        <>
          <div className="flex h-7 shrink-0 items-center justify-between gap-3 border-b border-[#19212c] bg-[#0b0f14] px-3 text-[11px] text-[#7f8d9f]">
            <div className="flex min-w-0 items-center gap-1 overflow-hidden font-mono-code">
              <span className="shrink-0">/workspace</span>
              {pathSegments.map((segment, idx) => {
                const isLast = idx === pathSegments.length - 1;
                return (
                  <span key={`${segment}-${idx}`} className="flex min-w-0 items-center gap-1">
                    <span className="shrink-0 text-[#536073]">/</span>
                    <span className={`truncate ${isLast ? "text-[#c9d3df]" : "text-[#8b98a9]"}`}>
                      {segment}
                    </span>
                  </span>
                );
              })}
            </div>
            <div className="flex shrink-0 items-center gap-3 font-mono-code tabular-nums">
              {activeFile && (
                <>
                  <span>{activeFile.contentType}</span>
                  <span>
                    {lines.length} {lines.length === 1 ? "line" : "lines"}
                  </span>
                </>
              )}
              <span className="inline-flex items-center gap-1 text-[#7f8d9f]">
                <Lock className="h-3 w-3" strokeWidth={1.75} />
                <span>Read-only</span>
              </span>
            </div>
          </div>

          {isLoadingActive ? (
            <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
              <Loader2 className="h-6 w-6 animate-spin text-sky-400" strokeWidth={1.75} />
              <p className="mt-3 font-mono-code text-xs text-[#d2dce6]">
                Loading {activeFilePath}...
              </p>
            </div>
          ) : activeError ? (
            <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-rose-500/30 bg-rose-950/20 text-rose-400">
                <AlertCircle className="h-5 w-5" strokeWidth={1.75} />
              </div>
              <p className="mt-3 text-sm font-medium text-[#e6edf3]">Unable to load file</p>
              <p className="mt-1 max-w-md text-xs text-rose-200">{activeError}</p>
              <button
                type="button"
                onClick={() => onRetryFile(activeFilePath)}
                className="mt-4 inline-flex items-center gap-1.5 rounded-md border border-[#2a3545] bg-[#161e29] px-3 py-1.5 text-xs font-medium text-[#e6edf3] transition-colors hover:bg-[#1d2736] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sky-400"
              >
                <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Retry</span>
              </button>
            </div>
          ) : activeFile ? (
            lines.length === 0 ? (
              <div className="flex flex-1 items-center justify-center p-6 text-xs text-[#677487]">
                This generated file is empty (0 bytes).
              </div>
            ) : (
              <div className="flex-1 overflow-auto p-3 font-mono-code text-[13px] leading-6">
                <div className="min-w-max">
                  {lines.map((line, index) => (
                    <div
                      key={`${activeFile.path}-${index + 1}`}
                      className="flex rounded px-1 hover:bg-[#131a23]"
                    >
                      <span className="w-10 shrink-0 select-none pr-4 text-right text-xs leading-6 tabular-nums text-[#536073]">
                        {index + 1}
                      </span>
                      <pre className="whitespace-pre text-[#e6edf3]">{line || " "}</pre>
                    </div>
                  ))}
                </div>
              </div>
            )
          ) : (
            <div className="flex flex-1 items-center justify-center p-6 text-xs text-[#7f8d9f]">
              Preparing file view...
            </div>
          )}
        </>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#212936] bg-[#11161d] text-[#7f8d9f]">
            <Code2 className="h-5 w-5" strokeWidth={1.75} />
          </div>
          <p className="mt-3 text-sm font-medium text-[#d2dce6]">No file selected</p>
          <p className="mt-1 max-w-sm text-xs text-[#7f8d9f]">
            {hasActiveRun
              ? "Click a generated file in the workspace explorer to fetch and inspect its contents."
              : "Run a prompt in the Agent panel, then select any generated file from the workspace explorer."}
          </p>
        </div>
      )}
    </main>
  );
}
