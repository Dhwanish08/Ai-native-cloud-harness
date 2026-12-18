import { useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  FileCode2,
  Folder,
  FolderOpen,
  History,
  Loader2,
  RefreshCw,
  XCircle,
} from "lucide-react";
import type { RunSummary } from "../types/ide";

interface TreeNode {
  name: string;
  path: string;
  type: "dir" | "file";
  children: TreeNode[];
}

function buildWorkspaceTree(paths: string[]): TreeNode[] {
  const root: TreeNode[] = [];

  const getOrCreateDir = (nodes: TreeNode[], name: string, path: string): TreeNode => {
    const existing = nodes.find((node) => node.type === "dir" && node.name === name);
    if (existing) return existing;
    const created: TreeNode = { name, path, type: "dir", children: [] };
    nodes.push(created);
    return created;
  };

  for (const rawPath of paths) {
    const segments = rawPath.split("/").filter((part) => part.length > 0);
    if (segments.length === 0) continue;

    let currentNodes = root;
    for (let idx = 0; idx < segments.length; idx += 1) {
      const segment = segments[idx];
      const segmentPath = segments.slice(0, idx + 1).join("/");
      const isFile = idx === segments.length - 1;

      if (isFile) {
        if (!currentNodes.some((node) => node.type === "file" && node.path === segmentPath)) {
          currentNodes.push({
            name: segment,
            path: segmentPath,
            type: "file",
            children: [],
          });
        }
      } else {
        const dirNode = getOrCreateDir(currentNodes, segment, segmentPath);
        currentNodes = dirNode.children;
      }
    }
  }

  const sortNodes = (nodes: TreeNode[]): TreeNode[] =>
    nodes
      .sort((a, b) => {
        if (a.type !== b.type) return a.type === "dir" ? -1 : 1;
        return a.name.localeCompare(b.name);
      })
      .map((node) => ({
        ...node,
        children: sortNodes(node.children),
      }));

  return sortNodes(root);
}

interface SidebarProps {
  filePaths: string[];
  activeFilePath: string | null;
  activeRunId: string | null;
  isLoadingFiles: boolean;
  filesError: string | null;
  onSelectFile: (path: string) => void;
  onRetryFiles: () => void;
  runs: RunSummary[];
  selectedRunId: string | null;
  onSelectRun: (runId: string) => void;
}

export function Sidebar({
  filePaths,
  activeFilePath,
  activeRunId,
  isLoadingFiles,
  filesError,
  onSelectFile,
  onRetryFiles,
  runs,
  selectedRunId,
  onSelectRun,
}: SidebarProps) {
  const [workspaceOpen, setWorkspaceOpen] = useState(true);
  const [historyOpen, setHistoryOpen] = useState(true);
  const [collapsedDirs, setCollapsedDirs] = useState<Record<string, boolean>>({});

  const treeNodes = useMemo(() => buildWorkspaceTree(filePaths), [filePaths]);

  const toggleDir = (dirPath: string) => {
    setCollapsedDirs((prev) => ({
      ...prev,
      [dirPath]: !prev[dirPath],
    }));
  };

  const renderTree = (nodes: TreeNode[], depth = 0) =>
    nodes.map((node) => {
      if (node.type === "dir") {
        const isCollapsed = Boolean(collapsedDirs[node.path]);
        return (
          <li key={`dir:${node.path}`}>
            <button
              type="button"
              onClick={() => toggleDir(node.path)}
              style={{ paddingLeft: `${10 + depth * 12}px` }}
              className="flex w-full items-center gap-1.5 rounded py-1 pr-2 text-left font-mono-code text-xs text-[#b7c4d4] transition-colors hover:bg-[#151c25] hover:text-[#e6edf3] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sky-400"
            >
              {isCollapsed ? (
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#768599]" strokeWidth={1.75} />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#768599]" strokeWidth={1.75} />
              )}
              {isCollapsed ? (
                <Folder className="h-3.5 w-3.5 shrink-0 text-sky-400/80" strokeWidth={1.75} />
              ) : (
                <FolderOpen className="h-3.5 w-3.5 shrink-0 text-sky-400" strokeWidth={1.75} />
              )}
              <span className="truncate">{node.name}</span>
            </button>
            {!isCollapsed && node.children.length > 0 && (
              <ul className="space-y-0.5">{renderTree(node.children, depth + 1)}</ul>
            )}
          </li>
        );
      }

      const isActive = node.path === activeFilePath;
      return (
        <li key={`file:${node.path}`}>
          <button
            type="button"
            title={node.path}
            onClick={() => onSelectFile(node.path)}
            style={{ paddingLeft: `${14 + depth * 12}px` }}
            className={`flex w-full items-center gap-2 rounded py-1.5 pr-2.5 text-left font-mono-code text-xs transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sky-400 ${
              isActive
                ? "bg-[#192330] text-[#f0f6fc]"
                : "text-[#9fb0c3] hover:bg-[#151c25] hover:text-[#e6edf3]"
            }`}
          >
            <FileCode2
              className={`h-3.5 w-3.5 shrink-0 ${isActive ? "text-sky-400" : "text-[#768599]"}`}
              strokeWidth={1.75}
            />
            <span className="truncate">{node.name}</span>
          </button>
        </li>
      );
    });

  return (
    <aside
      aria-label="Workspace navigation and run history"
      className="flex h-full w-full flex-col border-r border-[#212936] bg-[#0e1319] lg:w-64 lg:shrink-0"
    >
      <div className="flex h-9 items-center justify-between border-b border-[#212936] px-3">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#8b98a9]">
          Explorer
        </span>
        <span className="font-mono-code text-[11px] text-[#677487]">
          {activeRunId ? `run:${activeRunId.slice(0, 8)}` : "/workspace"}
        </span>
      </div>

      <div className="flex-1 overflow-y-auto py-1.5">
        <section aria-label="Workspace files">
          <button
            type="button"
            onClick={() => setWorkspaceOpen((prev) => !prev)}
            className="flex w-full items-center gap-1.5 px-2.5 py-1.5 text-left text-xs font-medium text-[#c9d3df] hover:bg-[#161d26] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sky-400"
          >
            {workspaceOpen ? (
              <ChevronDown className="h-3.5 w-3.5 text-[#8b98a9]" strokeWidth={1.75} />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 text-[#8b98a9]" strokeWidth={1.75} />
            )}
            <FolderOpen className="h-3.5 w-3.5 text-sky-400" strokeWidth={1.75} />
            <span>workspace</span>
            <span className="ml-auto font-mono-code text-[11px] tabular-nums text-[#677487]">
              {filePaths.length}
            </span>
          </button>

          {workspaceOpen && (
            <div className="mt-0.5 px-1.5">
              {isLoadingFiles ? (
                <div className="flex items-center gap-2 rounded px-2.5 py-2 text-xs text-[#8b98a9]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" strokeWidth={1.75} />
                  <span>Loading files...</span>
                </div>
              ) : filesError ? (
                <div className="mx-1 rounded-md border border-rose-500/30 bg-rose-950/20 p-2 text-xs text-rose-200">
                  <div className="flex items-start gap-1.5">
                    <AlertCircle
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400"
                      strokeWidth={1.75}
                    />
                    <span className="break-words">{filesError}</span>
                  </div>
                  {activeRunId && (
                    <button
                      type="button"
                      onClick={onRetryFiles}
                      className="mt-2 inline-flex items-center gap-1 rounded border border-rose-400/30 bg-rose-500/10 px-2 py-0.5 text-[11px] font-medium text-rose-200 hover:bg-rose-500/20 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-rose-400"
                    >
                      <RefreshCw className="h-3 w-3" strokeWidth={1.75} />
                      <span>Retry</span>
                    </button>
                  )}
                </div>
              ) : filePaths.length === 0 ? (
                <p className="px-3 py-2 text-[11px] leading-relaxed text-[#677487]">
                  {activeRunId
                    ? "No generated files found for this run."
                    : "Send an agent prompt to inspect generated workspace files."}
                </p>
              ) : (
                <ul className="space-y-0.5">{renderTree(treeNodes)}</ul>
              )}
            </div>
          )}
        </section>

        <div className="my-2 border-t border-[#1b222d]" />

        <section aria-label="Run history">
          <button
            type="button"
            onClick={() => setHistoryOpen((prev) => !prev)}
            className="flex w-full items-center gap-1.5 px-2.5 py-1.5 text-left text-xs font-medium text-[#c9d3df] hover:bg-[#161d26] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sky-400"
          >
            {historyOpen ? (
              <ChevronDown className="h-3.5 w-3.5 text-[#8b98a9]" strokeWidth={1.75} />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 text-[#8b98a9]" strokeWidth={1.75} />
            )}
            <History className="h-3.5 w-3.5 text-[#8b98a9]" strokeWidth={1.75} />
            <span>Run History</span>
            <span className="ml-auto font-mono-code text-[11px] tabular-nums text-[#677487]">
              {runs.length}
            </span>
          </button>

          {historyOpen && (
            <ul className="mt-1 space-y-1 px-2">
              {runs.map((run) => {
                const isSelected = run.runId === selectedRunId;
                return (
                  <li key={run.runId}>
                    <button
                      type="button"
                      onClick={() => onSelectRun(run.runId)}
                      className={`w-full rounded-md border px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sky-400 ${
                        isSelected
                          ? "border-[#2f3d52] bg-[#161e29]"
                          : "border-transparent bg-transparent hover:border-[#212936] hover:bg-[#131922]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          {run.status === "completed" && (
                            <CheckCircle2
                              className="h-3.5 w-3.5 shrink-0 text-emerald-400"
                              strokeWidth={1.75}
                            />
                          )}
                          {run.status === "failed" && (
                            <XCircle
                              className="h-3.5 w-3.5 shrink-0 text-rose-400"
                              strokeWidth={1.75}
                            />
                          )}
                          {run.status === "running" && (
                            <Loader2
                              className="h-3.5 w-3.5 shrink-0 animate-spin text-sky-400"
                              strokeWidth={1.75}
                            />
                          )}
                          <span className="font-mono-code text-[11px] font-medium text-[#d2dce6]">
                            {run.runId}
                          </span>
                        </div>
                        <span className="flex items-center gap-1 font-mono-code text-[11px] tabular-nums text-[#768599]">
                          <Clock className="h-3 w-3" strokeWidth={1.75} />
                          {run.createdAt}
                        </span>
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs leading-snug text-[#93a1b3]">
                        {run.prompt}
                      </p>
                      <div className="mt-1.5 flex items-center justify-between text-[11px] text-[#677487]">
                        <span className="truncate font-mono-code">{run.model}</span>
                        <span className="shrink-0 tabular-nums">
                          {run.steps} {run.steps === 1 ? "step" : "steps"}
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </aside>
  );
}
