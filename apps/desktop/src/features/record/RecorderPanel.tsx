import { useEffect, useState } from "react";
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

interface RecordingDraft {
  caseId: string;
  url: string;
  goal: string;
  steps: RecordedStep[];
  stepGraph: Record<string, unknown>;
  playwrightCode: string;
  tags: string[];
}

export interface RecorderLog {
  timestamp: string;
  message: string;
  type: "info" | "success" | "error";
}

export interface RecorderPanelProps {
  availableTags?: string[];
  onCaseCreated?: (caseData: { caseId: string; url: string; goal: string; steps: RecordedStep[]; tags: string[] }) => void;
}

const URL_OPTIONS = [
  { key: "test", label: "test: m-test.f6car.org", value: "https://m-test.f6car.org" },
  { key: "sst", label: "sst: m-sst.f6car.org", value: "https://m-sst.f6car.org" },
  { key: "pre", label: "pre: m-pre.f6car.com", value: "https://m-pre.f6car.com" },
  { key: "prod", label: "prod: m.f6car.com", value: "https://m.f6car.com" },
];

function buildStepGraph(caseId: string, url: string, goal: string, steps: RecordedStep[]) {
  return {
    case_id: caseId,
    version: 1,
    start_url: url,
    goal: goal || "录制用例",
    nodes: steps.map((step, index) => ({
      node_id: step.node_id,
      action: step.action,
      target: {
        candidates: [
          {
            type: "css",
            value: step.target || step.selector || "",
          },
        ],
      },
      input: step.input,
      next: index < steps.length - 1 ? [steps[index + 1].node_id] : [],
    })),
    metadata: {
      browser: "playwright",
      tags: [],
    },
  };
}

function buildPlaywrightCode(url: string, goal: string, steps: RecordedStep[]) {
  const lines: string[] = [
    "import { test, expect } from '@playwright/test';",
    "",
    `test('${goal || "录制用例"}', async ({ page }) => {`,
    `  await page.goto('${url}');`,
  ];

  for (const step of steps) {
    const selector = step.selector || step.target || "";
    if (step.action === "click") {
      lines.push(`  await page.click('${selector}');`);
      continue;
    }
    if (step.action === "type") {
      lines.push(`  await page.fill('${selector}', '${(step.input || "").replace(/'/g, "\\'")}');`);
      continue;
    }
    if (step.action === "press_enter") {
      lines.push(`  await page.focus('${selector}');`);
      lines.push("  await page.keyboard.press('Enter');");
      continue;
    }
    lines.push(`  // TODO: unsupported action '${step.action}'`);
  }

  lines.push("});");
  return lines.join("\n");
}

function parseStepsFromPlaywrightCode(code: string): RecordedStep[] {
  const steps: RecordedStep[] = [];
  const lines = code.split("\n").map((line) => line.trim());
  let index = 0;

  const makeNodeId = () => `code_step_${Date.now()}_${index++}`;

  for (const line of lines) {
    let match = line.match(/^await page\.goto\('([^']*)'/);
    if (match) {
      steps.push({
        node_id: makeNodeId(),
        action: "navigate",
        selector: match[1],
        target: match[1],
      });
      continue;
    }

    match = line.match(/^await page\.click\('([^']*)'\)/);
    if (match) {
      steps.push({
        node_id: makeNodeId(),
        action: "click",
        selector: match[1],
        target: match[1],
      });
      continue;
    }

    match = line.match(/^await page\.fill\('([^']*)',\s*'((?:\\'|[^'])*)'\)/);
    if (match) {
      steps.push({
        node_id: makeNodeId(),
        action: "type",
        selector: match[1],
        target: match[1],
        input: match[2].replace(/\\'/g, "'"),
      });
      continue;
    }

    match = line.match(/^await page\.focus\('([^']*)'\)/);
    if (match) {
      steps.push({
        node_id: makeNodeId(),
        action: "focus",
        selector: match[1],
        target: match[1],
      });
      continue;
    }

    if (line === "await page.keyboard.press('Enter');") {
      steps.push({
        node_id: makeNodeId(),
        action: "press_enter",
      });
    }
  }

  return steps;
}

export function RecorderPanel({ availableTags = [], onCaseCreated }: RecorderPanelProps) {
  const [isRecording, setIsRecording] = useState(false);
  const [steps, setSteps] = useState<RecordedStep[]>([]);
  const [url, setUrl] = useState(URL_OPTIONS[3].value);
  const [goal, setGoal] = useState("");
  const [caseId, setCaseId] = useState<string | null>(null);
  const [draft, setDraft] = useState<RecordingDraft | null>(null);
  const [previewTab, setPreviewTab] = useState<"playwright" | "graph">("playwright");
  const [customTag, setCustomTag] = useState("");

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
            input: step.input,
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

  const stopRecordingWithPreview = async () => {
    setIsRecording(false);
    addLog("正在停止录制...", "info");

    try {
      await invoke("stop_runner");
      addLog("录制已停止", "info");

      const [backendSteps, backendPlaywrightCode] = await Promise.all([
        invoke<RecordedStep[]>("get_recorded_steps").catch(() => []),
        invoke<string | null>("get_recorded_playwright_code").catch(() => null),
      ]);

      // Prefer backend cache when it contains more complete steps than frontend event stream.
      let finalSteps =
        backendSteps.length >= steps.length && backendSteps.length > 0 ? backendSteps : steps;

      const normalizedCode = (backendPlaywrightCode || "").trim();
      if (finalSteps.length === 0 && normalizedCode) {
        finalSteps = parseStepsFromPlaywrightCode(normalizedCode);
      }

      if ((finalSteps.length === 0 && !normalizedCode) || !caseId) {
        addLog("本次录制没有捕获到步骤", "error");
        setCaseId(null);
        return;
      }

      if (steps.length === 0 && finalSteps.length > 0) {
        addLog(`已从后端恢复 ${finalSteps.length} 个录制步骤`, "info");
      }

      const stepGraph = buildStepGraph(caseId, url, goal, finalSteps);
      const playwrightCode = normalizedCode || buildPlaywrightCode(url, goal, finalSteps);
      setDraft({
        caseId,
        url,
        goal: goal || "录制用例",
        steps: finalSteps,
        stepGraph,
        playwrightCode,
        tags: [],
      });
      setPreviewTab("playwright");
      addLog("录制预览已生成，请选择保存为用例或丢弃", "info");
    } catch (error) {
      addLog(`停止录制失败: ${error}`, "error");
    }
  };

  const startRecording = async () => {
    if (!url) {
      addLog("请先输入 URL", "error");
      return;
    }

    if (draft) {
      addLog("请先保存或丢弃当前录制草稿", "error");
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
        url,
        goal: goal || "录制用例",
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
  };

  const toggleRecording = async () => {
    if (isRecording) {
      await stopRecordingWithPreview();
    } else {
      await startRecording();
    }
  };

  const toggleDraftTag = (tag: string) => {
    if (!draft) {
      return;
    }

    setDraft({
      ...draft,
      tags: draft.tags.includes(tag)
        ? draft.tags.filter((item) => item !== tag)
        : [...draft.tags, tag],
    });
  };

  const handleAddCustomTag = () => {
    if (!draft) {
      return;
    }

    const normalized = customTag.trim().toLowerCase();
    if (!normalized || draft.tags.includes(normalized)) {
      setCustomTag("");
      return;
    }

    setDraft({
      ...draft,
      tags: [...draft.tags, normalized],
    });
    setCustomTag("");
  };

  const handleUpdateDraftName = (name: string) => {
    if (!draft) {
      return;
    }

    setDraft({
      ...draft,
      goal: name,
      stepGraph: buildStepGraph(draft.caseId, draft.url, name, draft.steps),
    });
  };

  const handleSaveDraft = async () => {
    if (!draft) {
      return;
    }

    const normalizedGoal = draft.goal.trim();
    if (!normalizedGoal) {
      addLog("请先填写用例名称", "error");
      return;
    }

    try {
      const result = await invoke<{ success: boolean; case_id: string; version: number }>("save_steps", {
        input: {
          caseId: draft.caseId,
          startUrl: draft.url,
          goal: normalizedGoal,
          stepsJson: JSON.stringify(draft.stepGraph),
          playwrightCode: draft.playwrightCode,
          tags: draft.tags,
        },
      });

      if (result.success) {
        addLog(`已保存 ${draft.steps.length} 个步骤到用例 ${draft.caseId}`, "success");
        onCaseCreated?.({
          caseId: draft.caseId,
          url: draft.url,
          goal: normalizedGoal,
          steps: draft.steps,
          tags: draft.tags,
        });
        setDraft(null);
        setSteps([]);
        setCaseId(null);
      }
    } catch (error) {
      addLog(`保存失败: ${error}`, "error");
    }
  };

  const handleDiscardDraft = () => {
    setDraft(null);
    setSteps([]);
    setCaseId(null);
    addLog("已丢弃当前录制草稿", "info");
  };

  return (
    <div className="recorder-panel">
      {!isRecording && !draft && steps.length === 0 && (
        <div className="recorder-form">
          <div className="form-group">
            <label htmlFor="record-url" className="form-label">目标 URL 环境</label>
            <input
              id="record-url"
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              list="record-url-options"
              className="glass-input"
              placeholder="https://m.f6car.com"
            />
            <datalist id="record-url-options">
              {URL_OPTIONS.map((item) => (
                <option key={item.key} value={item.value} label={item.label} />
              ))}
            </datalist>
          </div>

          <div className="form-group">
            <label htmlFor="record-goal" className="form-label">测试目标</label>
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
        <button className={`glass-button ${isRecording ? "danger" : "primary"}`} onClick={toggleRecording}>
          {isRecording ? "停止录制" : "开始录制"}
        </button>
      </div>

      {draft && (
        <div className="preview-section">
          <div className="preview-header">
            <h4>录制预览（待保存）</h4>
            <span className="chip primary">{draft.steps.length} 步</span>
          </div>

          <div className="form-group">
            <label htmlFor="draft-case-name" className="form-label">用例名称</label>
            <input
              id="draft-case-name"
              className="glass-input"
              placeholder="例如：登录成功并进入首页"
              value={draft.goal}
              onChange={(e) => handleUpdateDraftName(e.target.value)}
            />
          </div>

          <div className="tag-picker">
            {availableTags.map((tag) => (
              <button
                key={tag}
                className={`chip preview-tag ${draft.tags.includes(tag) ? "active" : ""}`}
                onClick={() => toggleDraftTag(tag)}
              >
                #{tag}
              </button>
            ))}
          </div>

          <div className="custom-tag-row">
            <input
              className="glass-input"
              placeholder="添加自定义标签"
              value={customTag}
              onChange={(e) => setCustomTag(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAddCustomTag();
                }
              }}
            />
            <button className="glass-button" onClick={handleAddCustomTag}>添加</button>
          </div>

          <div className="preview-tabs">
            <button
              className={`glass-button ${previewTab === "playwright" ? "primary" : ""}`}
              onClick={() => setPreviewTab("playwright")}
            >
              Playwright TS
            </button>
            <button
              className={`glass-button ${previewTab === "graph" ? "primary" : ""}`}
              onClick={() => setPreviewTab("graph")}
            >
              Step Graph JSON
            </button>
          </div>

          <pre className="preview-code">
            {previewTab === "playwright"
              ? draft.playwrightCode
              : JSON.stringify(draft.stepGraph, null, 2)}
          </pre>

          <div className="preview-actions">
            <button className="glass-button primary" onClick={handleSaveDraft}>保存为用例</button>
            <button className="glass-button" onClick={handleDiscardDraft}>丢弃</button>
          </div>
        </div>
      )}

      <div className="steps-section">
        <div className="steps-header">
          <h4>录制的步骤</h4>
          <span className="chip primary">{steps.length} 步</span>
        </div>

        {steps.length === 0 ? (
          <div className="empty-steps">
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
          color: var(--text-secondary);
          font-size: 13px;
          font-weight: 500;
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

        .preview-section {
          margin-bottom: 20px;
          padding: 16px;
          border-radius: var(--radius-lg);
          background: var(--bg-tertiary);
          border: 1px solid #ebebeb;
        }

        .preview-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 12px;
        }

        .tag-picker {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
          margin-bottom: 10px;
        }

        .preview-tag.active {
          background: var(--accent-light);
          color: var(--accent-primary);
        }

        .custom-tag-row {
          display: grid;
          grid-template-columns: 1fr auto;
          gap: 8px;
          margin-bottom: 10px;
        }

        .preview-tabs {
          display: flex;
          gap: 8px;
          margin-bottom: 10px;
        }

        .preview-code {
          background: #151515;
          color: #f3f3f3;
          border-radius: 8px;
          padding: 12px;
          font-size: 12px;
          line-height: 1.5;
          max-height: 280px;
          overflow: auto;
          margin-bottom: 10px;
        }

        .preview-actions {
          display: flex;
          gap: 8px;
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

        .empty-steps {
          display: flex;
          flex-direction: column;
          align-items: center;
          padding: 24px;
          color: var(--text-muted);
          text-align: center;
          gap: 8px;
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

        @media (max-width: 768px) {
          .custom-tag-row {
            grid-template-columns: 1fr;
          }

          .preview-tabs,
          .preview-actions {
            flex-wrap: wrap;
          }
        }
      `}</style>
    </div>
  );
}
