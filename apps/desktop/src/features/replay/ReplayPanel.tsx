import { useState, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen, UnlistenFn } from "@tauri-apps/api/event";
import { addLog as globalAddLog } from "../console/ConsolePanel";

export interface ReplayLog {
  timestamp: string;
  message: string;
  type: "info" | "success" | "error" | "ai";
}

export interface ReplayPanelProps {
  caseId?: string;
  goal?: string;
  steps?: any[];
}

export interface AIVerdict {
  verdict: "pass" | "fail";
  reason: string;
  confidence: number;
}

export function ReplayPanel({ caseId, goal, steps }: ReplayPanelProps) {
  const [isRunning, setIsRunning] = useState(false);
  const [logs, setLogs] = useState<ReplayLog[]>([]);
  const [verdict, setVerdict] = useState<AIVerdict | null>(null);

  const addLog = (message: string, type: ReplayLog["type"] = "info") => {
    const newLog = { timestamp: new Date().toLocaleTimeString(), message, type };
    setLogs((prev) => [...prev, newLog]);
    globalAddLog(type, message, "回放");
  };

  useEffect(() => {
    let unlistenStep: UnlistenFn;
    let unlistenLog: UnlistenFn;
    let unlistenVerdict: UnlistenFn;
    let unlistenComplete: UnlistenFn;

    const setupListeners = async () => {
      unlistenStep = await listen<any>("replay-step", (event) => {
        const data = event.payload;
        const msgType = data.type;
        const stepIndex = data.stepIndex;
        const action = data.action;

        if (msgType === "step_executing") {
          addLog(`步骤 ${stepIndex}: 执行 ${action}...`, "info");
        } else if (msgType === "step_success") {
          addLog(`步骤 ${stepIndex}: ${action} 成功`, "success");
        } else if (msgType === "step_error") {
          addLog(`步骤 ${stepIndex}: ${action} 失败 - ${data.error}`, "error");
        }
      });

      unlistenLog = await listen<{ level?: string; message?: string }>("replay-log", (event) => {
        const { level, message } = event.payload;
        if (message) {
          const logType = level === "error" ? "error" : level === "warn" ? "info" : level === "info" ? "info" : "success";
          addLog(message, logType);
        }
      });

      unlistenVerdict = await listen<AIVerdict>("replay-verdict", (event) => {
        const v = event.payload;
        setVerdict(v);
        addLog(`AI 判断: ${v.verdict.toUpperCase()} (置信度: ${(v.confidence * 100).toFixed(0)}%)`, "ai");
        addLog(`原因: ${v.reason}`, "ai");
      });

      unlistenComplete = await listen<{ stepsCompleted: number; errors: number }>("replay-complete", (event) => {
        const { stepsCompleted, errors } = event.payload;
        addLog(`回放完成: ${stepsCompleted} 步骤执行, ${errors} 错误`, errors > 0 ? "error" : "success");
        setIsRunning(false);
      });
    };

    setupListeners();

    return () => {
      unlistenStep?.();
      unlistenLog?.();
      unlistenVerdict?.();
      unlistenComplete?.();
    };
  }, []);

  const handleStartReplay = async () => {
    if (!caseId) {
      addLog("错误: 没有指定用例", "error");
      return;
    }

    setIsRunning(true);
    setLogs([]);
    setVerdict(null);
    addLog(`正在启动回放用例: ${caseId}`, "info");
    addLog(`目标: ${goal || "未指定目标"}`, "info");

    try {
      const stepsJson = steps ? JSON.stringify(steps) : JSON.stringify([]);

      const result = await invoke<{ success: boolean; message: string }>("start_replay", {
        caseId: caseId,
        stepsJson: stepsJson,
        goal: goal,
      });

      if (result.success) {
        addLog("回放已启动", "success");
      } else {
        addLog("回放启动失败: " + result.message, "error");
        setIsRunning(false);
      }
    } catch (error) {
      addLog(`启动失败: ${error}`, "error");
      setIsRunning(false);
    }
  };

  const handleStop = async () => {
    try {
      await invoke("stop_runner");
      setIsRunning(false);
      addLog("用户停止回放", "info");
    } catch (error) {
      addLog(`停止失败: ${error}`, "error");
    }
  };

  return (
    <div className="replay-panel">
      <div className="replay-info">
        <div className="info-item">
          <span className="info-label">用例 ID</span>
          <span className="chip">{caseId || "未选择"}</span>
        </div>
        <div className="info-item">
          <span className="info-label">测试目标</span>
          <span className="info-value">{goal || "未指定"}</span>
        </div>
      </div>

      <div className="replay-actions">
        <button
          className={`glass-button ${isRunning ? "danger" : "primary"}`}
          onClick={isRunning ? handleStop : handleStartReplay}
        >
          {isRunning ? (
            <>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                <rect x="6" y="6" width="12" height="12" rx="2"/>
              </svg>
              停止回放
            </>
          ) : (
            <>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                <polygon points="5,3 19,12 5,21"/>
              </svg>
              开始回放
            </>
          )}
        </button>
      </div>

      {/* AI Verdict Display */}
      {verdict && (
        <div className={`verdict-banner ${verdict.verdict}`}>
          <div className="verdict-icon">
            {verdict.verdict === "pass" ? (
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/>
                <polyline points="22 4 12 14.01 9 11.01"/>
              </svg>
            ) : (
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="10"/>
                <line x1="15" y1="9" x2="9" y2="15"/>
                <line x1="9" y1="9" x2="15" y2="15"/>
              </svg>
            )}
          </div>
          <div className="verdict-content">
            <div className="verdict-title">
              {verdict.verdict === "pass" ? "✨ 目标达成" : "❌ 目标未达成"}
              <span className="verdict-confidence">{(verdict.confidence * 100).toFixed(0)}%</span>
            </div>
            <div className="verdict-reason">{verdict.reason}</div>
          </div>
        </div>
      )}

      {/* Console Logs */}
      <div className="console-section">
        <div className="console-header">
          <h4>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polyline points="4,17 10,11 4,5"/>
              <line x1="12" y1="19" x2="20" y2="19"/>
            </svg>
            执行日志
          </h4>
        </div>

        <div className="console-logs">
          {logs.length === 0 ? (
            <div className="console-empty">
              <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <polyline points="4,17 10,11 4,5"/>
                <line x1="12" y1="19" x2="20" y2="19"/>
              </svg>
              <p>暂无日志</p>
              <span>点击"开始回放"查看执行详情</span>
            </div>
          ) : (
            <ul className="logs-list">
              {logs.map((log, index) => (
                <li key={index} className={`log-entry ${log.type}`}>
                  <span className="log-time">[{log.timestamp}]</span>
                  <span className={`log-badge ${log.type}`}>{log.type.toUpperCase()}</span>
                  <span className="log-message">{log.message}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <style>{`
        .replay-panel {
          padding: 24px;
        }

        .replay-info {
          display: flex;
          flex-direction: column;
          gap: 12px;
          margin-bottom: 20px;
          padding: 16px;
          background: var(--bg-tertiary);
          border-radius: var(--radius-lg);
        }

        .info-item {
          display: flex;
          align-items: center;
          justify-content: space-between;
        }

        .info-label {
          color: var(--text-secondary);
          font-size: 13px;
        }

        .info-value {
          color: var(--text-primary);
          font-size: 14px;
          font-weight: 500;
        }

        .replay-actions {
          display: flex;
          gap: 12px;
          margin-bottom: 20px;
        }

        .glass-button.danger {
          background: var(--error);
          border-color: var(--error);
          color: white;
        }

        .glass-button.danger:hover {
          background: #D32F2F;
        }

        /* Verdict Banner */
        .verdict-banner {
          display: flex;
          align-items: flex-start;
          gap: 16px;
          padding: 16px;
          margin-bottom: 20px;
          border-radius: var(--radius-lg);
        }

        .verdict-banner.pass {
          background: var(--success-light);
          border: 1px solid var(--success);
        }

        .verdict-banner.fail {
          background: var(--error-light);
          border: 1px solid var(--error);
        }

        .verdict-icon {
          flex-shrink: 0;
          width: 40px;
          height: 40px;
          display: flex;
          align-items: center;
          justify-content: center;
          border-radius: 50%;
        }

        .verdict-banner.pass .verdict-icon {
          background: rgba(76, 175, 80, 0.2);
          color: var(--success);
        }

        .verdict-banner.fail .verdict-icon {
          background: rgba(244, 67, 54, 0.2);
          color: var(--error);
        }

        .verdict-content {
          flex: 1;
        }

        .verdict-title {
          font-size: 16px;
          font-weight: 600;
          color: var(--text-primary);
          margin-bottom: 4px;
          display: flex;
          align-items: center;
          gap: 12px;
        }

        .verdict-confidence {
          font-size: 12px;
          font-weight: 500;
          color: var(--text-secondary);
          padding: 2px 8px;
          background: var(--bg-tertiary);
          border-radius: 12px;
        }

        .verdict-reason {
          font-size: 13px;
          color: var(--text-secondary);
          line-height: 1.5;
        }

        /* Console Section */
        .console-section {
          background: var(--bg-tertiary);
          border-radius: var(--radius-lg);
          overflow: hidden;
        }

        .console-header {
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 12px 16px;
          background: var(--bg-secondary);
          border-bottom: 1px solid #E0E0E0;
        }

        .console-header h4 {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 14px;
          font-weight: 500;
          color: var(--text-primary);
        }

        .console-header svg {
          color: var(--accent-primary);
        }

        .console-logs {
          min-height: 150px;
          max-height: 300px;
          overflow-y: auto;
          padding: 16px;
          font-family: 'SF Mono', 'Monaco', 'Consolas', monospace;
          font-size: 13px;
        }

        .console-empty {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          height: 150px;
          color: var(--text-muted);
          text-align: center;
          gap: 8px;
        }

        .console-empty svg {
          opacity: 0.4;
        }

        .console-empty p {
          color: var(--text-secondary);
          font-size: 14px;
          font-weight: 500;
        }

        .console-empty span {
          font-size: 12px;
        }

        .logs-list {
          list-style: none;
          display: flex;
          flex-direction: column;
          gap: 6px;
        }

        .log-entry {
          display: flex;
          align-items: flex-start;
          gap: 8px;
          padding: 8px 12px;
          background: var(--bg-secondary);
          border-radius: var(--radius-sm);
        }

        .log-time {
          color: var(--text-muted);
          font-size: 12px;
          flex-shrink: 0;
        }

        .log-badge {
          padding: 2px 6px;
          border-radius: 4px;
          font-size: 10px;
          font-weight: 600;
          flex-shrink: 0;
        }

        .log-badge.info {
          background: var(--info-light);
          color: var(--info);
        }

        .log-badge.success {
          background: var(--success-light);
          color: var(--success);
        }

        .log-badge.error {
          background: var(--error-light);
          color: var(--error);
        }

        .log-badge.ai {
          background: #F3E5F5;
          color: #9C27B0;
        }

        .log-message {
          color: var(--text-primary);
          flex: 1;
        }
      `}</style>
    </div>
  );
}