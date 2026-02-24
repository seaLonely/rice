import { useState } from "react";

export interface ReplayLog {
  timestamp: string;
  message: string;
  type: "info" | "success" | "error" | "ai";
}

export interface ReplayPanelProps {
  caseId?: string;
  goal?: string;
}

export function ReplayPanel({ caseId, goal }: ReplayPanelProps) {
  const [isRunning, setIsRunning] = useState(false);
  const [logs, setLogs] = useState<ReplayLog[]>([]);

  const addLog = (message: string, type: ReplayLog["type"] = "info") => {
    setLogs((prev) => [...prev, { timestamp: new Date().toLocaleTimeString(), message, type }]);
  };

  const handleStartReplay = async () => {
    setIsRunning(true);
    setLogs([]);
    addLog(`Starting replay for case: ${caseId || "unknown"}`);
    addLog(`Goal: ${goal || "no goal specified"}`);

    // Simulate replay steps
    await new Promise((resolve) => setTimeout(resolve, 500));
    addLog("Initializing browser...", "info");

    await new Promise((resolve) => setTimeout(resolve, 500));
    addLog("Executing step 1: navigate to URL", "info");

    await new Promise((resolve) => setTimeout(resolve, 500));
    addLog("Step 1 completed", "success");

    await new Promise((resolve) => setTimeout(resolve, 500));
    addLog("AI analyzing goal completion...", "ai");

    await new Promise((resolve) => setTimeout(resolve, 500));
    addLog("Goal achieved! Verdict: PASS", "success");

    setIsRunning(false);
  };

  const handleStop = () => {
    setIsRunning(false);
    addLog("Replay stopped by user", "error");
  };

  return (
    <div style={{ padding: "1rem" }}>
      <div style={{ display: "flex", gap: "0.5rem", marginBottom: "1rem" }}>
        <button
          onClick={handleStartReplay}
          disabled={isRunning}
          style={{ padding: "0.5rem 1rem", backgroundColor: "#4CAF50", color: "white", border: "none", cursor: "pointer" }}
        >
          {isRunning ? "Running..." : "Start Replay"}
        </button>
        <button
          onClick={handleStop}
          disabled={!isRunning}
          style={{ padding: "0.5rem 1rem", backgroundColor: "#f44336", color: "white", border: "none", cursor: "pointer" }}
        >
          Stop
        </button>
      </div>

      <div
        style={{
          border: "1px solid #ccc",
          borderRadius: "4px",
          padding: "1rem",
          backgroundColor: "#f5f5f5",
          minHeight: "200px",
          fontFamily: "monospace",
          fontSize: "0.875rem",
        }}
      >
        <h4>Replay Console</h4>
        {logs.length === 0 ? (
          <p style={{ color: "#666" }}>No logs yet. Start a replay to see execution details.</p>
        ) : (
          <ul style={{ listStyle: "none", padding: 0 }}>
            {logs.map((log, index) => (
              <li key={index} style={{ marginBottom: "0.25rem" }}>
                <span style={{ color: "#666" }}>[{log.timestamp}]</span>{" "}
                <span
                  style={{
                    color:
                      log.type === "success"
                        ? "#4CAF50"
                        : log.type === "error"
                        ? "#f44336"
                        : log.type === "ai"
                        ? "#9C27B0"
                        : "#333",
                  }}
                >
                  {log.type.toUpperCase()}
                </span>{" "}
                {log.message}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
