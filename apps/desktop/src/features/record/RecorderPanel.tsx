import { useState, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen, UnlistenFn } from "@tauri-apps/api/event";
import { addLog as globalAddLog } from "../console/ConsolePanel";

export interface RecordedStep {
  node_id: string;
  action: string;
  target?: string;
  selector?: string;
  input?: string;
}

export interface RecorderLog {
  timestamp: string;
  message: string;
  type: "info" | "success" | "error";
}

export interface RecorderPanelProps {
  onCaseCreated?: (caseData: { url: string; goal: string; steps: RecordedStep[] }) => void;
}

export function RecorderPanel({ onCaseCreated }: RecorderPanelProps) {
  const [isRecording, setIsRecording] = useState(false);
  const [steps, setSteps] = useState<RecordedStep[]>([]);
  const [url, setUrl] = useState("");
  const [goal, setGoal] = useState("");
  const [caseId, setCaseId] = useState<string | null>(null);

  const addLog = (message: string, type: RecorderLog["type"] = "info") => {
    globalAddLog(type, message, "录制");
  };

  useEffect(() => {
    let unlistenStep: UnlistenFn;
    let unlistenStatus: UnlistenFn;

    const setupListeners = async () => {
      unlistenStep = await listen<RecordedStep>("recording-step", (event) => {
        const step = event.payload;
        setSteps((prev) => [
          ...prev,
          {
            node_id: step.node_id,
            action: step.action,
            target: step.selector,
            selector: step.selector,
          },
        ]);
        addLog(`录制步骤: ${step.action}${step.selector ? ` -> ${step.selector}` : ""}`, "info");
      });

      unlistenStatus = await listen<{ level?: string; message?: string }>("recording-status", (event) => {
        const { level, message } = event.payload;
        if (message) {
          addLog(message, level === "error" ? "error" : level === "info" ? "info" : "success");
        }
      });
    };

    setupListeners();

    return () => {
      unlistenStep?.();
      unlistenStatus?.();
    };
  }, []);

  const toggleRecording = async () => {
    if (isRecording) {
      setIsRecording(false);
      addLog("正在停止录制...", "info");

      try {
        await invoke("stop_runner");
        addLog("录制已停止", "info");

        if (steps.length > 0 && caseId) {
          const stepsJson = JSON.stringify({
            case_id: caseId,
            version: 1,
            start_url: url,
            goal: goal || "录制浏览器操作",
            nodes: steps.map((s, i) => ({
              node_id: s.node_id,
              action: s.action,
              target: { candidates: [{ type: "css", value: s.target || s.selector || "" }] },
              next: i < steps.length - 1 ? [steps[i + 1].node_id] : [],
            })),
            metadata: { browser: "chrome", tags: [] },
          });

          const result = await invoke<{ success: boolean; case_id: string; version: number }>("save_steps", {
            input: {
              caseId: caseId,
              startUrl: url,
              goal: goal || "录制浏览器操作",
              stepsJson,
            },
          });

          if (result.success) {
            addLog(`已保存 ${steps.length} 个步骤到用例 ${caseId}`, "success");
            onCaseCreated?.({ url, goal, steps });
          }
        }
      } catch (error) {
        addLog(`停止录制失败: ${error}`, "error");
      }
    } else {
      if (!url) {
        addLog("请先输入 URL", "error");
        return;
      }

      setSteps([]);
      setIsRecording(true);
      addLog("正在启动录制...", "info");

      const newCaseId = `case_${Date.now()}`;
      setCaseId(newCaseId);

      try {
        const result = await invoke<{ success: boolean; message: string }>("start_recording", {
          caseId: newCaseId,
          url: url,
          goal: goal || "录制浏览器操作",
        });

        if (result.success) {
          addLog("录制已启动，请在浏览器中操作", "success");
        } else {
          addLog("录制启动失败: " + result.message, "error");
          setIsRecording(false);
          setCaseId(null);
        }
      } catch (error) {
        addLog(`启动失败: ${error}`, "error");
        setIsRecording(false);
        setCaseId(null);
      }
    }
  };

  const addMockStep = () => {
    const newStep: RecordedStep = {
      node_id: `n_${Date.now()}`,
      action: "click",
      target: "button[type='submit']",
    };
    setSteps([...steps, newStep]);
    addLog("添加了模拟步骤", "info");
  };

  return (
    <div className="recorder-panel">
      {!isRecording && steps.length === 0 && (
        <div className="recorder-form">
          <div className="form-group">
            <label htmlFor="record-url" className="form-label">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="10"/>
                <line x1="2" y1="12" x2="22" y2="12"/>
                <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>
              </svg>
              目标 URL
            </label>
            <input
              id="record-url"
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://example.com"
              className="glass-input"
            />
          </div>

          <div className="form-group">
            <label htmlFor="record-goal" className="form-label">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="10"/>
                <circle cx="12" cy="12" r="6"/>
                <circle cx="12" cy="12" r="2"/>
              </svg>
              测试目标
            </label>
            <input
              id="record-goal"
              type="text"
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              placeholder="例如：登录并查看仪表盘"
              className="glass-input"
            />
          </div>
        </div>
      )}

      <div className="recorder-actions">
        <button
          className={`glass-button ${isRecording ? "danger" : "primary"}`}
          onClick={toggleRecording}
        >
          {isRecording ? (
            <>
              <span className="recording-dot"></span>
              停止录制
            </>
          ) : (
            <>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                <circle cx="12" cy="12" r="8"/>
              </svg>
              开始录制
            </>
          )}
        </button>

        <button
          className="glass-button"
          onClick={addMockStep}
          disabled={!isRecording}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="12" y1="5" x2="12" y2="19"/>
            <line x1="5" y1="12" x2="19" y2="12"/>
          </svg>
          添加步骤
        </button>
      </div>

      <div className="steps-section">
        <div className="steps-header">
          <h4>
            <span className="rice-icon">🌾</span>
            录制的步骤
          </h4>
          <span className="chip primary">{steps.length} 步</span>
        </div>

        {steps.length === 0 ? (
          <div className="empty-steps">
            <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <circle cx="12" cy="12" r="10"/>
              <circle cx="12" cy="12" r="3" fill="currentColor" className={isRecording ? "recording-dot-small" : ""}/>
            </svg>
            <p>暂无录制步骤</p>
            <span>输入 URL 后点击"开始录制"，在浏览器中操作</span>
          </div>
        ) : (
          <ul className="steps-list">
            {steps.map((step, index) => (
              <li key={step.node_id} className="step-item">
                <span className="step-number">{index + 1}</span>
                <div className="step-content">
                  <span className="step-action">{step.action}</span>
                  <span className="step-target">{step.target || "(no target)"}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <style>{`
        .recorder-panel {
          padding: 24px;
        }

        .recorder-form {
          display: flex;
          flex-direction: column;
          gap: 16px;
          margin-bottom: 20px;
          padding: 20px;
          background: var(--bg-tertiary);
          border-radius: var(--radius-lg);
        }

        .form-group {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }

        .form-label {
          display: flex;
          align-items: center;
          gap: 8px;
          color: var(--text-secondary);
          font-size: 13px;
          font-weight: 500;
        }

        .form-label svg {
          color: var(--accent-primary);
        }

        .recorder-actions {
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

        .recording-dot {
          width: 10px;
          height: 10px;
          background: white;
          border-radius: 50%;
          animation: pulse 1s ease-in-out infinite;
        }

        .recording-dot-small {
          animation: pulse 1s ease-in-out infinite;
        }

        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.5; }
        }

        .steps-section {
          background: var(--bg-tertiary);
          border-radius: var(--radius-lg);
          padding: 20px;
        }

        .steps-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin-bottom: 16px;
        }

        .steps-header h4 {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 15px;
          font-weight: 500;
          color: var(--text-primary);
        }

        .rice-icon {
          font-size: 16px;
        }

        .empty-steps {
          display: flex;
          flex-direction: column;
          align-items: center;
          padding: 32px;
          color: var(--text-muted);
          text-align: center;
          gap: 12px;
        }

        .empty-steps svg {
          opacity: 0.4;
        }

        .empty-steps p {
          color: var(--text-secondary);
          font-size: 14px;
          font-weight: 500;
        }

        .empty-steps span {
          font-size: 13px;
        }

        .steps-list {
          list-style: none;
          display: flex;
          flex-direction: column;
          gap: 8px;
        }

        .step-item {
          display: flex;
          align-items: center;
          gap: 12px;
          padding: 12px 16px;
          background: var(--bg-secondary);
          border-radius: var(--radius-md);
          transition: all 0.2s ease;
        }

        .step-item:hover {
          box-shadow: var(--shadow-sm);
        }

        .step-number {
          display: flex;
          align-items: center;
          justify-content: center;
          width: 24px;
          height: 24px;
          background: var(--accent-light);
          color: var(--accent-primary);
          border-radius: 50%;
          font-size: 12px;
          font-weight: 600;
        }

        .step-content {
          flex: 1;
          display: flex;
          align-items: center;
          gap: 8px;
        }

        .step-action {
          padding: 4px 10px;
          background: var(--accent-light);
          color: var(--accent-primary);
          border-radius: 4px;
          font-size: 12px;
          font-weight: 600;
          text-transform: uppercase;
        }

        .step-target {
          color: var(--text-primary);
          font-size: 13px;
          font-family: monospace;
        }
      `}</style>
    </div>
  );
}