import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen, UnlistenFn } from "@tauri-apps/api/event";
import { addLog as globalAddLog } from "../console/ConsolePanel";

export interface ReplayCaseInput {
  caseId: string;
  goal: string;
  tags?: string[];
}

export interface ReplayLog {
  timestamp: string;
  message: string;
  type: "info" | "success" | "error" | "ai";
}

export interface ReplayPanelProps {
  cases: ReplayCaseInput[];
}

interface ReplayResultItem {
  caseId: string;
  status: "pass" | "fail" | "skipped";
  reason: string;
}

interface ReplayStep {
  node_id: string;
  action: string;
  selector?: string;
  input?: string;
  next: string[];
}

export function ReplayPanel({ cases }: ReplayPanelProps) {
  const [isRunning, setIsRunning] = useState(false);
  const [logs, setLogs] = useState<ReplayLog[]>([]);
  const [results, setResults] = useState<ReplayResultItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(0);

  const completionResolverRef = useRef<((payload: { errors: number }) => void) | null>(null);
  const currentCaseHasErrorRef = useRef(false);
  const currentCaseVerdictRef = useRef<"pass" | "fail" | null>(null);
  const stopRequestedRef = useRef(false);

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
          currentCaseHasErrorRef.current = true;
          addLog(`步骤 ${stepIndex}: ${action} 失败 - ${data.error}`, "error");
        }
      });

      unlistenLog = await listen<{ level?: string; message?: string }>("replay-log", (event) => {
        const { level, message } = event.payload;
        if (message) {
          const type = level === "error" ? "error" : "info";
          addLog(message, type);
        }
      });

      unlistenVerdict = await listen<{ verdict: "pass" | "fail"; reason: string; confidence: number }>(
        "replay-verdict",
        (event) => {
          const verdict = event.payload;
          currentCaseVerdictRef.current = verdict.verdict;
          addLog(
            `AI 判断: ${verdict.verdict.toUpperCase()} (置信度 ${(verdict.confidence * 100).toFixed(0)}%) - ${verdict.reason}`,
            "ai"
          );
        }
      );

      unlistenComplete = await listen<{ errors: number }>("replay-complete", (event) => {
        const resolver = completionResolverRef.current;
        if (resolver) {
          resolver({ errors: event.payload.errors || 0 });
          completionResolverRef.current = null;
        }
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

  const waitForCurrentReplayComplete = () =>
    new Promise<{ errors: number }>((resolve) => {
      completionResolverRef.current = resolve;
      setTimeout(() => {
        if (completionResolverRef.current) {
          completionResolverRef.current({ errors: 1 });
          completionResolverRef.current = null;
        }
      }, 120000);
    });

  const runBatchReplay = async () => {
    if (cases.length === 0) {
      addLog("请先在用例页面中选择至少一个用例", "error");
      return;
    }

    stopRequestedRef.current = false;
    setIsRunning(true);
    setLogs([]);
    setResults([]);

    const nextResults: ReplayResultItem[] = [];

    for (let index = 0; index < cases.length; index++) {
      if (stopRequestedRef.current) {
        break;
      }

      const testCase = cases[index];
      setCurrentIndex(index + 1);
      addLog(`开始回放 [${index + 1}/${cases.length}] ${testCase.caseId}`, "info");

      let replaySteps: ReplayStep[] = [];
      try {
        replaySteps = await invoke<ReplayStep[]>("get_case_replay_steps", { caseId: testCase.caseId });
      } catch (error) {
        nextResults.push({
          caseId: testCase.caseId,
          status: "fail",
          reason: `读取用例步骤失败: ${error}`,
        });
        addLog(`读取 ${testCase.caseId} 的步骤失败: ${error}`, "error");
        continue;
      }

      if (replaySteps.length === 0) {
        nextResults.push({
          caseId: testCase.caseId,
          status: "fail",
          reason: "未找到可回放步骤",
        });
        addLog(`${testCase.caseId} 未找到可回放步骤`, "error");
        continue;
      }

      currentCaseHasErrorRef.current = false;
      currentCaseVerdictRef.current = null;

      const completePromise = waitForCurrentReplayComplete();

      try {
        const result = await invoke<{ success: boolean; message: string }>("start_replay", {
          caseId: testCase.caseId,
          stepsJson: JSON.stringify(replaySteps),
          goal: testCase.goal,
        });

        if (!result.success) {
          nextResults.push({
            caseId: testCase.caseId,
            status: "fail",
            reason: result.message || "回放启动失败",
          });
          addLog(`${testCase.caseId} 启动失败: ${result.message}`, "error");
          completionResolverRef.current = null;
          continue;
        }
      } catch (error) {
        nextResults.push({
          caseId: testCase.caseId,
          status: "fail",
          reason: `回放启动异常: ${error}`,
        });
        addLog(`${testCase.caseId} 回放启动异常: ${error}`, "error");
        completionResolverRef.current = null;
        continue;
      }

      const completion = await completePromise;
      const hasError =
        completion.errors > 0 ||
        currentCaseHasErrorRef.current ||
        currentCaseVerdictRef.current === "fail";

      if (hasError) {
        nextResults.push({
          caseId: testCase.caseId,
          status: "fail",
          reason: completion.errors > 0 ? `执行错误 ${completion.errors} 条` : "AI 判断未达成目标",
        });
      } else {
        nextResults.push({
          caseId: testCase.caseId,
          status: "pass",
          reason: "执行成功",
        });
      }

      setResults([...nextResults]);
    }

    if (stopRequestedRef.current) {
      const executedIds = new Set(nextResults.map((item) => item.caseId));
      for (const testCase of cases) {
        if (!executedIds.has(testCase.caseId)) {
          nextResults.push({
            caseId: testCase.caseId,
            status: "skipped",
            reason: "用户中止批量回放",
          });
        }
      }
    }

    setResults(nextResults);
    setIsRunning(false);
    addLog(
      `批量回放完成: 共 ${nextResults.length} 条，成功 ${nextResults.filter((r) => r.status === "pass").length}，失败 ${nextResults.filter((r) => r.status === "fail").length}`,
      "success"
    );
  };

  const handleStop = async () => {
    stopRequestedRef.current = true;
    try {
      await invoke("stop_runner");
      addLog("收到停止指令，当前用例结束后将终止批量回放", "info");
    } catch (error) {
      addLog(`停止失败: ${error}`, "error");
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
        <button className={`glass-button ${isRunning ? "danger" : "primary"}`} onClick={isRunning ? handleStop : runBatchReplay}>
          {isRunning ? "停止批量回放" : "开始批量回放"}
        </button>
      </div>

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
