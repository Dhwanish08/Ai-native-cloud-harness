import { useCallback, useEffect, useRef, useState } from "react";
import { Bot, Code2, FolderTree, TerminalSquare } from "lucide-react";
import {
  ApiError,
  checkBackendHealth,
  listRunFiles,
  readRunFile,
  sendMessage,
} from "./api/harnessClient";
import { AgentPanel } from "./components/AgentPanel";
import { Header } from "./components/Header";
import { Sidebar } from "./components/Sidebar";
import { TerminalPanel } from "./components/TerminalPanel";
import { WorkspacePane } from "./components/WorkspacePane";
import {
  SAMPLE_RUN_HISTORY,
  SAMPLE_SANDBOX_LOG,
  SAMPLE_TERMINAL_OUTPUT,
} from "./data/mockShellData";
import type {
  ChatMessage,
  ConnectionStatus,
  MobilePane,
  TerminalLine,
  TerminalTab,
  WorkspaceFile,
} from "./types/ide";

function formatTimestamp(): string {
  return new Date().toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function App() {
  const [showSidebar, setShowSidebar] = useState(true);
  const [showTerminal, setShowTerminal] = useState(true);
  const [showAgent, setShowAgent] = useState(true);
  const [mobilePane, setMobilePane] = useState<MobilePane>("workspace");

  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const activeRunRef = useRef<string | null>(null);

  const [workspaceFilePaths, setWorkspaceFilePaths] = useState<string[]>([]);
  const [isLoadingFiles, setIsLoadingFiles] = useState(false);
  const [filesError, setFilesError] = useState<string | null>(null);

  const [openTabPaths, setOpenTabPaths] = useState<string[]>([]);
  const [activeFilePath, setActiveFilePath] = useState<string | null>(null);
  const [loadedFiles, setLoadedFiles] = useState<Record<string, WorkspaceFile>>({});
  const [loadingFilePaths, setLoadingFilePaths] = useState<Record<string, boolean>>({});
  const [fileErrors, setFileErrors] = useState<Record<string, string>>({});

  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);

  const [terminalTab, setTerminalTab] = useState<TerminalTab>("output");
  const [terminalCollapsed, setTerminalCollapsed] = useState(false);
  const [outputLines, setOutputLines] = useState<TerminalLine[]>(SAMPLE_TERMINAL_OUTPUT);
  const [sandboxLines, setSandboxLines] = useState<TerminalLine[]>(SAMPLE_SANDBOX_LOG);

  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>("checking");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isSending, setIsSending] = useState(false);
  const inFlightRef = useRef(false);

  const verifyConnection = useCallback(async (signal?: AbortSignal) => {
    setConnectionStatus("checking");
    const ok = await checkBackendHealth(signal);
    if (!signal?.aborted) {
      setConnectionStatus(ok ? "connected" : "disconnected");
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void verifyConnection(controller.signal);
    return () => controller.abort();
  }, [verifyConnection]);

  const fetchRunFiles = useCallback(async (runId: string) => {
    setIsLoadingFiles(true);
    setFilesError(null);

    try {
      const response = await listRunFiles(runId);
      if (activeRunRef.current !== runId) return;
      setWorkspaceFilePaths(response.files);
    } catch (error) {
      if (activeRunRef.current !== runId) return;
      if (error instanceof ApiError && error.isNetworkError) {
        setConnectionStatus("disconnected");
      }
      const message =
        error instanceof Error ? error.message : "Failed to load generated files.";
      setFilesError(message);
    } finally {
      if (activeRunRef.current === runId) {
        setIsLoadingFiles(false);
      }
    }
  }, []);

  const fetchFileContent = useCallback(async (runId: string, filePath: string) => {
    setLoadingFilePaths((prev) => ({ ...prev, [filePath]: true }));
    setFileErrors((prev) => {
      if (!(filePath in prev)) return prev;
      const next = { ...prev };
      delete next[filePath];
      return next;
    });

    try {
      const response = await readRunFile(runId, filePath);
      if (activeRunRef.current !== runId) return;
      setLoadedFiles((prev) => ({
        ...prev,
        [filePath]: {
          path: response.path,
          content: response.content,
          contentType: response.content_type,
        },
      }));
    } catch (error) {
      if (activeRunRef.current !== runId) return;
      if (error instanceof ApiError && error.isNetworkError) {
        setConnectionStatus("disconnected");
      }
      const message =
        error instanceof Error ? error.message : `Failed to load ${filePath}.`;
      setFileErrors((prev) => ({ ...prev, [filePath]: message }));
    } finally {
      if (activeRunRef.current === runId) {
        setLoadingFilePaths((prev) => {
          const next = { ...prev };
          delete next[filePath];
          return next;
        });
      }
    }
  }, []);

  const handleSelectFile = (path: string) => {
    setOpenTabPaths((prev) => (prev.includes(path) ? prev : [...prev, path]));
    setActiveFilePath(path);
    setMobilePane("workspace");

    if (activeRunId && !loadedFiles[path] && !loadingFilePaths[path]) {
      void fetchFileContent(activeRunId, path);
    }
  };

  const handleSelectTab = (path: string) => {
    setActiveFilePath(path);
    if (activeRunId && !loadedFiles[path] && !loadingFilePaths[path] && !fileErrors[path]) {
      void fetchFileContent(activeRunId, path);
    }
  };

  const handleCloseTab = (path: string) => {
    setOpenTabPaths((prev) => {
      const next = prev.filter((item) => item !== path);
      if (activeFilePath === path) {
        setActiveFilePath(next[next.length - 1] ?? null);
      }
      return next;
    });
  };

  const handleRetryFile = (path: string) => {
    if (!activeRunId) return;
    void fetchFileContent(activeRunId, path);
  };

  const handleRetryFiles = () => {
    if (!activeRunId) return;
    void fetchRunFiles(activeRunId);
  };

  const handleSelectRun = (runId: string) => {
    setSelectedRunId(runId);
  };

  const handleSendPrompt = async (prompt: string) => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setIsSending(true);

    const userMessage: ChatMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      content: prompt,
      timestamp: formatTimestamp(),
    };
    setMessages((prev) => [...prev, userMessage]);

    try {
      const response = await sendMessage({ prompt });
      setConnectionStatus("connected");
      setMessages((prev) => [
        ...prev,
        {
          id: `assistant-${Date.now()}`,
          role: "assistant",
          content: response.final_answer,
          timestamp: formatTimestamp(),
          runId: response.run_id,
          steps: response.steps,
          fileCount: response.files.length,
          status: "success",
        },
      ]);

      activeRunRef.current = response.run_id;
      setActiveRunId(response.run_id);
      setWorkspaceFilePaths([]);
      setOpenTabPaths([]);
      setActiveFilePath(null);
      setLoadedFiles({});
      setLoadingFilePaths({});
      setFileErrors({});

      await fetchRunFiles(response.run_id);
    } catch (error) {
      if (error instanceof ApiError && error.isNetworkError) {
        setConnectionStatus("disconnected");
      } else {
        setConnectionStatus("connected");
      }

      const errorMessage =
        error instanceof Error ? error.message : "An unexpected error occurred.";
      setMessages((prev) => [
        ...prev,
        {
          id: `error-${Date.now()}`,
          role: "assistant",
          content: errorMessage,
          timestamp: formatTimestamp(),
          status: "error",
        },
      ]);
    } finally {
      inFlightRef.current = false;
      setIsSending(false);
    }
  };

  const activeTerminalLines = terminalTab === "output" ? outputLines : sandboxLines;

  const handleClearTerminal = () => {
    if (terminalTab === "output") {
      setOutputLines([]);
    } else {
      setSandboxLines([]);
    }
  };

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#0b0f14] text-[#e6edf3]">
      <Header
        showSidebar={showSidebar}
        showTerminal={showTerminal}
        showAgent={showAgent}
        connectionStatus={connectionStatus}
        onToggleSidebar={() => setShowSidebar((prev) => !prev)}
        onToggleTerminal={() => setShowTerminal((prev) => !prev)}
        onToggleAgent={() => setShowAgent((prev) => !prev)}
        onCheckConnection={() => void verifyConnection()}
      />

      {/* Responsive pane switcher for small screens */}
      <nav
        aria-label="Mobile workspace view switcher"
        className="grid grid-cols-4 border-b border-[#212936] bg-[#0e1319] lg:hidden"
      >
        {(
          [
            { id: "sidebar", label: "Files", icon: FolderTree },
            { id: "workspace", label: "Editor", icon: Code2 },
            { id: "agent", label: "Agent", icon: Bot },
            { id: "terminal", label: "Terminal", icon: TerminalSquare },
          ] as const
        ).map(({ id, label, icon: Icon }) => {
          const isCurrent = mobilePane === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setMobilePane(id)}
              className={`flex items-center justify-center gap-1.5 border-b-2 py-2 text-xs font-medium transition-colors ${
                isCurrent
                  ? "border-sky-400 bg-[#141b24] text-[#f0f6fc]"
                  : "border-transparent text-[#8b98a9] hover:text-[#d2dce6]"
              }`}
            >
              <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Desktop IDE layout */}
      <div className="hidden min-h-0 flex-1 lg:flex">
        {showSidebar && (
          <Sidebar
            filePaths={workspaceFilePaths}
            activeFilePath={activeFilePath}
            activeRunId={activeRunId}
            isLoadingFiles={isLoadingFiles}
            filesError={filesError}
            onSelectFile={handleSelectFile}
            onRetryFiles={handleRetryFiles}
            runs={SAMPLE_RUN_HISTORY}
            selectedRunId={selectedRunId}
            onSelectRun={handleSelectRun}
          />
        )}

        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <WorkspacePane
            openTabPaths={openTabPaths}
            activeFilePath={activeFilePath}
            loadedFiles={loadedFiles}
            loadingFilePaths={loadingFilePaths}
            fileErrors={fileErrors}
            hasActiveRun={activeRunId !== null}
            onSelectTab={handleSelectTab}
            onCloseTab={handleCloseTab}
            onRetryFile={handleRetryFile}
          />

          {showTerminal && (
            <TerminalPanel
              activeTab={terminalTab}
              onSelectTab={setTerminalTab}
              lines={activeTerminalLines}
              collapsed={terminalCollapsed}
              onToggleCollapse={() => setTerminalCollapsed((prev) => !prev)}
              onClear={handleClearTerminal}
            />
          )}
        </div>

        {showAgent && (
          <AgentPanel
            messages={messages}
            isLoading={isSending}
            onSendPrompt={(prompt) => void handleSendPrompt(prompt)}
          />
        )}
      </div>

      {/* Mobile / tablet single-pane layout */}
      <div className="flex min-h-0 flex-1 flex-col lg:hidden">
        {mobilePane === "sidebar" && (
          <Sidebar
            filePaths={workspaceFilePaths}
            activeFilePath={activeFilePath}
            activeRunId={activeRunId}
            isLoadingFiles={isLoadingFiles}
            filesError={filesError}
            onSelectFile={handleSelectFile}
            onRetryFiles={handleRetryFiles}
            runs={SAMPLE_RUN_HISTORY}
            selectedRunId={selectedRunId}
            onSelectRun={handleSelectRun}
          />
        )}

        {mobilePane === "workspace" && (
          <WorkspacePane
            openTabPaths={openTabPaths}
            activeFilePath={activeFilePath}
            loadedFiles={loadedFiles}
            loadingFilePaths={loadingFilePaths}
            fileErrors={fileErrors}
            hasActiveRun={activeRunId !== null}
            onSelectTab={handleSelectTab}
            onCloseTab={handleCloseTab}
            onRetryFile={handleRetryFile}
          />
        )}

        {mobilePane === "agent" && (
          <AgentPanel
            messages={messages}
            isLoading={isSending}
            onSendPrompt={(prompt) => void handleSendPrompt(prompt)}
          />
        )}

        {mobilePane === "terminal" && (
          <div className="flex min-h-0 flex-1 flex-col">
            <TerminalPanel
              activeTab={terminalTab}
              onSelectTab={setTerminalTab}
              lines={activeTerminalLines}
              collapsed={false}
              onToggleCollapse={() => setMobilePane("workspace")}
              onClear={handleClearTerminal}
            />
          </div>
        )}
      </div>
    </div>
  );
}

export default App;
