import { useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { addLog as globalAddLog } from "../console/ConsolePanel";

export interface ReplayCaseInput {
  caseId: string;
  goal: string;
  tags?: string[];
}

export interface ReplayLog {
  timestamp: string;
  message: string;
  type: "info" | "success" | "error";
}

export interface ReplayPanelProps {
  cases: ReplayCaseInput[];
}

interface ReplayResultItem {
  caseId: string;
  status: "pass" | "fail" | "skipped";
  reason: string;
}

export function ReplayPanel({ cases }: ReplayPanelProps) {
  const [isRunning, setIsRunning] = useState(false);
  const [logs, setLogs] = useState<ReplayLog[]>([]);
  const [results, setResults] = useState<ReplayResultItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [reportPath, setReportPath] = useState<string | null>(null);

  const addLog = (message: string, type: ReplayLog["type"] = "info") => {
    const newLog = { timestamp: new Date().toLocaleTimeString(), message, type };
    setLogs((prev) => [...prev, newLog]);
    globalAddLog(type, message, "回放");
  };

  const summary = useMemo(() => {
    const total = results.length;
    const passed = results.filter((item) => item.status === "pass").length;
    const failed = results.filter((item) => item.status === "fail").length;
    const skipped = results.filter((item) => item.status === "skipped").length;
    return { total, passed, failed, skipped };
  }, [results]);

  const runBatchReplay = async () => {
    if (cases.length === 0) {
      addLog("请先在用例页面中选择至少一个用例", "error");
      return;
    }

    setIsRunning(true);
    setCurrentIndex(0);
    setReportPath(null);
    setLogs([]);
    setResults([]);
    try {
      addLog(`开始执行 ${cases.length} 条用例（Playwright 无头模式）`, "info");
      setCurrentIndex(1);
      const output = await invoke<{
        success: boolean;
        message: string;
        report_path: string | null;
        logs: string[];
        case_results: Array<{ case_id: string; status: string; reason: string }>;
      }>("generate_playwright_report", { caseIds: cases.map((item) => item.caseId) });

      output.logs.forEach((line) => {
        const cleanLine = line.replace(/\x1b\[[0-9;]*m/g, "").replace(/\x1b\[[0-9;]*[A-Za-z]/g, "").trim();
        if (!cleanLine) return;
        const lowered = cleanLine.toLowerCase();
        if (lowered.includes("error") || lowered.includes("failed") || lowered.includes("fail")) {
          addLog(cleanLine, "error");
        } else {
          addLog(cleanLine, "info");
        }
      });

      const mappedResults: ReplayResultItem[] = output.case_results.map((item) => ({
        caseId: item.case_id,
        status: item.status === "pass" ? "pass" : item.status === "skipped" ? "skipped" : "fail",
        reason: item.reason,
      }));

      setResults(mappedResults);
      setCurrentIndex(cases.length);
      setReportPath(output.report_path || null);
      addLog(output.message, output.success ? "success" : "error");
      if (output.report_path) {
        addLog(`报告路径: ${output.report_path}`, "success");
      }
    } catch (error) {
      addLog(`回放执行失败: ${error}`, "error");
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <div className="replay-panel">
      <div className="replay-info">
        <div className="info-item">
          <span className="info-label">待回放用例</span>
          <span className="chip">{cases.length} 条</span>
        </div>
        {isRunning && (
          <div className="info-item">
            <span className="info-label">执行进度</span>
            <span className="chip primary">{currentIndex}/{cases.length}</span>
          </div>
        )}
      </div>

      <div className="selected-cases">
        {cases.length === 0 ? (
          <div className="empty-state small">
            <p>暂无待回放用例，请先在用例页勾选用例。</p>
          </div>
        ) : (
          <ul className="selected-list">
            {cases.map((item) => (
              <li key={item.caseId} className="selected-item">
                <span className="chip">{item.caseId}</span>
                <span>{item.goal}</span>
                {item.tags && item.tags.length > 0 && (
                  <div className="tag-row">
                    {item.tags.map((tag) => (
                      <span key={`${item.caseId}-${tag}`} className="chip">#{tag}</span>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="replay-actions">
        <button className="glass-button primary" disabled={isRunning} onClick={runBatchReplay}>
          {isRunning ? "执行中..." : "开始批量回放"}
        </button>
      </div>

      {reportPath && (
        <div className="summary-panel">
          <h4>测试报告</h4>
          <p className="report-path">{reportPath}</p>
        </div>
      )}

      {results.length > 0 && (
        <div className="summary-panel">
          <h4>批次汇总</h4>
          <div className="summary-grid">
            <span className="chip">总数 {summary.total}</span>
            <span className="chip">通过 {summary.passed}</span>
            <span className="chip">失败 {summary.failed}</span>
            <span className="chip">跳过 {summary.skipped}</span>
          </div>
          <ul className="result-list">
            {results.map((item) => (
              <li key={`${item.caseId}-${item.status}`} className={`result-item ${item.status}`}>
                <span>{item.caseId}</span>
                <span>{item.status.toUpperCase()}</span>
                <span>{item.reason}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="console-section">
        <div className="console-header"><h4>执行日志</h4></div>
        <div className="console-logs">
          {logs.length === 0 ? (
            <div className="console-empty">
              <p>暂无日志</p>
              <span>点击“开始批量回放”查看执行详情</span>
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
          gap: 12px;
          flex-wrap: wrap;
          margin-bottom: 12px;
          padding: 12px;
          background: var(--bg-tertiary);
          border-radius: var(--radius-md);
        }

        .info-item {
          display: flex;
          gap: 8px;
          align-items: center;
        }

        .info-label {
          color: var(--text-secondary);
          font-size: 13px;
        }

        .selected-cases {
          margin-bottom: 12px;
        }

        .selected-list {
          list-style: none;
          display: flex;
          flex-direction: column;
          gap: 8px;
        }

        .selected-item {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
          align-items: center;
          padding: 10px;
          background: var(--bg-tertiary);
          border-radius: var(--radius-md);
        }

        .tag-row {
          display: flex;
          gap: 6px;
          flex-wrap: wrap;
        }

        .replay-actions {
          display: flex;
          gap: 12px;
          margin-bottom: 12px;
        }

        .glass-button.danger {
          background: var(--error);
          border-color: var(--error);
          color: white;
        }

        .summary-panel {
          margin-bottom: 12px;
          padding: 12px;
          border-radius: var(--radius-md);
          background: var(--bg-tertiary);
        }

        .summary-grid {
          display: flex;
          gap: 8px;
          flex-wrap: wrap;
          margin: 8px 0;
        }

        .result-list {
          list-style: none;
          display: flex;
          flex-direction: column;
          gap: 6px;
        }

        .result-item {
          display: grid;
          grid-template-columns: 1fr auto 2fr;
          gap: 8px;
          align-items: center;
          padding: 8px;
          border-radius: var(--radius-sm);
          font-size: 13px;
        }

        .result-item.pass {
          background: var(--success-light);
        }

        .result-item.fail {
          background: var(--error-light);
        }

        .result-item.skipped {
          background: var(--warning-light);
        }

        .console-section {
          border-radius: var(--radius-lg);
          overflow: hidden;
          border: 1px solid #f0f0f0;
        }

        .console-header {
          padding: 12px 16px;
          background: var(--bg-tertiary);
          border-bottom: 1px solid #f0f0f0;
        }

        .console-header h4 {
          font-size: 14px;
          color: var(--text-primary);
        }

        .console-logs {
          max-height: 320px;
          overflow-y: auto;
          background: var(--bg-secondary);
        }

        .console-empty {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          padding: 24px;
          color: var(--text-muted);
          gap: 8px;
        }

        .logs-list {
          list-style: none;
          margin: 0;
          padding: 0;
        }

        .log-entry {
          display: flex;
          align-items: flex-start;
          gap: 8px;
          padding: 8px 12px;
          border-bottom: 1px solid #f5f5f5;
          font-size: 12px;
          line-height: 1.5;
        }

        .log-time {
          color: var(--text-muted);
          min-width: 72px;
          font-family: monospace;
        }

        .log-badge {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          min-width: 54px;
          padding: 2px 6px;
          border-radius: 4px;
          font-size: 10px;
          font-weight: 600;
          text-transform: uppercase;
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
          background: var(--accent-light);
          color: var(--accent-primary);
        }

        .log-message {
          flex: 1;
          color: var(--text-primary);
          word-break: break-word;
        }

        @media (max-width: 768px) {
          .result-item {
            grid-template-columns: 1fr;
          }
        }
      `}</style>
    </div>
  );
}
