import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { RecorderPanel, ReplayPanel, ConsolePanel, addLog as addGlobalLog } from "./features";

type Tab = "record" | "replay" | "cases" | "logs" | "settings";

type CaseItem = {
  caseId: string;
  startUrl: string;
  goal: string;
  createdAt: string;
  updatedAt: string;
  latestVersion: number;
  tags: string[];
};

type TagItem = {
  id: number;
  name: string;
  is_system: boolean;
};

type InstallDependenciesOutput = {
  success: boolean;
  message: string;
  logs: string[];
};

type RuntimeDependencyStatus = {
  installed: boolean;
  message: string;
  runtime_dir: string;
  node_version?: string | null;
  playwright_version?: string | null;
};

type ReplayStep = {
  node_id: string;
  action: string;
  selector?: string;
  input?: string;
  next: string[];
};

const TAB_ITEMS: Array<{ key: Tab; label: string }> = [
  { key: "record", label: "录制" },
  { key: "replay", label: "回放" },
  { key: "cases", label: "用例" },
  { key: "logs", label: "日志" },
  { key: "settings", label: "设置" },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<Tab>("record");
  const [cases, setCases] = useState<CaseItem[]>([]);
  const [tags, setTags] = useState<TagItem[]>([]);
  const [currentCaseId, setCurrentCaseId] = useState<string | null>(null);
  const [detailCaseId, setDetailCaseId] = useState<string | null>(null);
  const [detailSteps, setDetailSteps] = useState<ReplayStep[]>([]);
  const [detailPlaywrightCode, setDetailPlaywrightCode] = useState("");
  const [detailLoading, setDetailLoading] = useState(false);
  const detailCardRef = useRef<HTMLDivElement | null>(null);

  const [searchKeyword, setSearchKeyword] = useState("");
  const [tagFilters, setTagFilters] = useState<string[]>([]);
  const [selectedCaseIds, setSelectedCaseIds] = useState<string[]>([]);
  const [tagDraftByCase, setTagDraftByCase] = useState<Record<string, string>>({});

  const [newTagName, setNewTagName] = useState("");
  const [reportOutputDir, setReportOutputDir] = useState("");
  const [caseOutputDir, setCaseOutputDir] = useState("");
  const [reportPathMessage, setReportPathMessage] = useState("");
  const [casePathMessage, setCasePathMessage] = useState("");
  const [importPath, setImportPath] = useState("");
  const [exportPath, setExportPath] = useState("");
  const [caseActionMessage, setCaseActionMessage] = useState("");
  const [isInstallingDependencies, setIsInstallingDependencies] = useState(false);
  const [dependencyMessage, setDependencyMessage] = useState("");
  const [dependencyLogs, setDependencyLogs] = useState<string[]>([]);
  const [dependencyStatus, setDependencyStatus] = useState<RuntimeDependencyStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadCases = async () => {
    const result = await invoke<
      Array<{
        case_id: string;
        start_url: string;
        goal: string;
        created_at: string;
        updated_at: string;
        latest_version: number;
        tags: string[];
      }>
    >("list_cases");

    setCases(
      result.map((item) => ({
        caseId: item.case_id,
        startUrl: item.start_url,
        goal: item.goal,
        createdAt: item.created_at,
        updatedAt: item.updated_at,
        latestVersion: item.latest_version,
        tags: item.tags,
      }))
    );
  };

  const loadTags = async () => {
    const result = await invoke<TagItem[]>("list_tags");
    setTags(result);
  };

  const loadReportOutputDir = async () => {
    const dir = await invoke<string>("get_report_output_dir");
    setReportOutputDir(dir || "");
  };

  const loadDependencyStatus = async () => {
    const result = await invoke<RuntimeDependencyStatus>("check_runtime_dependencies");
    setDependencyStatus(result);
  };

  const loadCaseOutputDir = async () => {
    const dir = await invoke<string>("get_case_output_dir");
    setCaseOutputDir(dir || "");
  };

  const refreshData = async () => {
    setLoading(true);
    setError(null);
    try {
      await Promise.all([loadCases(), loadTags(), loadReportOutputDir(), loadCaseOutputDir(), loadDependencyStatus()]);
    } catch (err) {
      setError(`加载数据失败: ${err}`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshData();
  }, []);

  useEffect(() => {
    setSelectedCaseIds((prev) => prev.filter((id) => cases.some((item) => item.caseId === id)));

    if (currentCaseId && !cases.some((item) => item.caseId === currentCaseId)) {
      setCurrentCaseId(null);
    }

    if (detailCaseId && !cases.some((item) => item.caseId === detailCaseId)) {
      setDetailCaseId(null);
      setDetailSteps([]);
      setDetailPlaywrightCode("");
    }
  }, [cases, currentCaseId, detailCaseId]);

  useEffect(() => {
    if (!detailCaseId) {
      return;
    }

    const timer = window.setTimeout(() => {
      detailCardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 30);

    return () => window.clearTimeout(timer);
  }, [detailCaseId]);

  const tagNames = useMemo(() => {
    const names = tags.map((item) => item.name.trim().toLowerCase()).filter(Boolean);
    return Array.from(new Set(names));
  }, [tags]);

  const customTags = useMemo(
    () => tags.map((tag) => tag.name),
    [tags]
  );

  const currentCase = useMemo(
    () => cases.find((item) => item.caseId === currentCaseId) ?? null,
    [cases, currentCaseId]
  );

  const detailCase = useMemo(
    () => cases.find((item) => item.caseId === detailCaseId) ?? null,
    [cases, detailCaseId]
  );

  const filteredCases = useMemo(() => {
    const keyword = searchKeyword.trim().toLowerCase();
    return cases.filter((item) => {
      const matchesKeyword =
        keyword.length === 0 ||
        item.caseId.toLowerCase().includes(keyword) ||
        item.startUrl.toLowerCase().includes(keyword) ||
        item.goal.toLowerCase().includes(keyword);

      const matchesTags = tagFilters.length === 0 || item.tags.some((tag) => tagFilters.includes(tag));
      return matchesKeyword && matchesTags;
    });
  }, [cases, searchKeyword, tagFilters]);

  const replayCases = useMemo(() => {
    const selected = cases.filter((item) => selectedCaseIds.includes(item.caseId));
    if (selected.length > 0) {
      return selected;
    }
    return currentCase ? [currentCase] : [];
  }, [cases, selectedCaseIds, currentCase]);

  const handleOpenCaseDetail = async (caseId: string) => {
    setCurrentCaseId(caseId);
    setDetailCaseId(caseId);
    setDetailLoading(true);
    setDetailSteps([]);
    setDetailPlaywrightCode("");

    const [stepsResult, codeResult] = await Promise.allSettled([
      invoke<ReplayStep[]>("get_case_replay_steps", { caseId }),
      invoke<string | null>("get_case_playwright_code", { caseId }),
    ]);

    if (stepsResult.status === "fulfilled") {
      setDetailSteps(Array.isArray(stepsResult.value) ? stepsResult.value : []);
    } else {
      setDetailSteps([]);
      setError(`加载用例步骤失败: ${stepsResult.reason}`);
    }

    if (codeResult.status === "fulfilled") {
      setDetailPlaywrightCode(codeResult.value || "");
    } else {
      setDetailPlaywrightCode("");
      setError(`加载 Playwright 代码失败: ${codeResult.reason}`);
    }

    setDetailLoading(false);
  };

  const handleToggleCaseSelection = (caseId: string) => {
    setSelectedCaseIds((prev) =>
      prev.includes(caseId) ? prev.filter((id) => id !== caseId) : [...prev, caseId]
    );
  };

  const handleSelectFilteredCases = () => {
    const next = new Set(selectedCaseIds);
    filteredCases.forEach((item) => next.add(item.caseId));
    setSelectedCaseIds(Array.from(next));
  };

  const handleClearSelection = () => {
    setSelectedCaseIds([]);
  };

  const toggleTagFilter = (tagName: string) => {
    setTagFilters((prev) =>
      prev.includes(tagName) ? prev.filter((tag) => tag !== tagName) : [...prev, tagName]
    );
  };

  const handleUpdateCaseTags = async (caseId: string, nextTags: string[]) => {
    try {
      await invoke("update_case_tags", {
        caseId,
        tagNames: nextTags,
      });
      await refreshData();
    } catch (err) {
      setError(`更新标签失败: ${err}`);
    }
  };

  const handleAddCaseTag = async (caseId: string) => {
    const draft = (tagDraftByCase[caseId] || "").trim().toLowerCase();
    if (!draft) {
      return;
    }

    const testCase = cases.find((item) => item.caseId === caseId);
    if (!testCase) {
      return;
    }

    if (testCase.tags.includes(draft)) {
      setTagDraftByCase((prev) => ({ ...prev, [caseId]: "" }));
      return;
    }

    await handleUpdateCaseTags(caseId, [...testCase.tags, draft]);
    setTagDraftByCase((prev) => ({ ...prev, [caseId]: "" }));
  };

  const handleCreateTag = async () => {
    const normalized = newTagName.trim().toLowerCase();
    if (!normalized) {
      return;
    }

    if (tagNames.includes(normalized)) {
      setNewTagName("");
      return;
    }

    try {
      await invoke("create_tag", { name: normalized });
      setNewTagName("");
      await loadTags();
    } catch (err) {
      setError(`创建标签失败: ${err}`);
    }
  };

  const handleDeleteCustomTag = async (name: string) => {
    try {
      await invoke("delete_tag", { name });
      setTagFilters((prev) => prev.filter((tag) => tag !== name));
      await refreshData();
    } catch (err) {
      setError(`删除标签失败: ${err}`);
    }
  };

  const handleInstallDependencies = async () => {
    if (isInstallingDependencies) {
      return;
    }

    setIsInstallingDependencies(true);
    setDependencyMessage("");
    setDependencyLogs([]);
    const isUpdating = dependencyStatus?.installed === true;
    addGlobalLog("info", isUpdating ? "开始更新运行依赖（Playwright Chromium）" : "开始安装运行依赖（Playwright Chromium）", "设置");

    try {
      const command = isUpdating ? "update_runtime_dependencies" : "install_runtime_dependencies";
      const result = await invoke<InstallDependenciesOutput>(command);
      setDependencyMessage(result.message);
      setDependencyLogs(result.logs);
      addGlobalLog("success", result.message, "设置");
      await loadDependencyStatus();
    } catch (err) {
      const message = `${isUpdating ? "依赖更新" : "依赖安装"}失败: ${err}`;
      setDependencyMessage(message);
      addGlobalLog("error", message, "设置");
    } finally {
      setIsInstallingDependencies(false);
    }
  };

  const handleSaveReportOutputDir = async () => {
    try {
      await invoke("set_report_output_dir", { path: reportOutputDir });
      setReportPathMessage("报告存储路径已保存");
      addGlobalLog("success", `报告存储路径已更新: ${reportOutputDir || "(默认临时目录)"}`, "设置");
    } catch (err) {
      const message = `保存报告路径失败: ${err}`;
      setReportPathMessage(message);
      addGlobalLog("error", message, "设置");
    }
  };

  const handleSaveCaseOutputDir = async () => {
    try {
      await invoke("set_case_output_dir", { path: caseOutputDir });
      setCasePathMessage("用例存储路径已保存");
      addGlobalLog("success", `用例存储路径已更新: ${caseOutputDir || "(未启用自动落盘)"}`, "设置");
    } catch (err) {
      const message = `保存用例路径失败: ${err}`;
      setCasePathMessage(message);
      addGlobalLog("error", message, "设置");
    }
  };

  const handleDeleteCase = async (caseId: string) => {
    if (!window.confirm(`确认删除用例 ${caseId} 吗？该操作不可恢复。`)) {
      return;
    }
    try {
      await invoke("delete_case", { caseId });
      setCaseActionMessage(`已删除用例 ${caseId}`);
      setSelectedCaseIds((prev) => prev.filter((id) => id !== caseId));
      if (detailCaseId === caseId) {
        setDetailCaseId(null);
        setDetailSteps([]);
        setDetailPlaywrightCode("");
      }
      await refreshData();
    } catch (err) {
      setCaseActionMessage(`删除失败: ${err}`);
    }
  };

  const handleDeleteSelectedCases = async () => {
    if (selectedCaseIds.length === 0) {
      setCaseActionMessage("请先勾选要删除的用例");
      return;
    }
    if (!window.confirm(`确认删除已选中的 ${selectedCaseIds.length} 条用例吗？该操作不可恢复。`)) {
      return;
    }

    let success = 0;
    for (const caseId of selectedCaseIds) {
      try {
        await invoke("delete_case", { caseId });
        success += 1;
      } catch (err) {
        addGlobalLog("error", `删除用例 ${caseId} 失败: ${err}`, "用例");
      }
    }

    setCaseActionMessage(`批量删除完成: ${success}/${selectedCaseIds.length}`);
    setSelectedCaseIds([]);
    await refreshData();
  };

  const handleExportCases = async () => {
    if (selectedCaseIds.length === 0) {
      setCaseActionMessage("请先勾选要导出的用例");
      return;
    }
    if (!exportPath.trim()) {
      setCaseActionMessage("请填写导出文件路径");
      return;
    }

    try {
      const result = await invoke<{ success: boolean; export_path: string; exported_count: number }>("export_cases", {
        caseIds: selectedCaseIds,
        exportPath,
      });
      setCaseActionMessage(`导出成功: ${result.exported_count} 条 -> ${result.export_path}`);
    } catch (err) {
      setCaseActionMessage(`导出失败: ${err}`);
    }
  };

  const handlePickExportPath = async () => {
    try {
      const selected = await invoke<string | null>("pick_export_file_path");
      if (selected) {
        setExportPath(selected);
      }
    } catch (err) {
      setCaseActionMessage(`选择导出路径失败: ${err}`);
    }
  };

  const handlePickImportPath = async () => {
    try {
      const selected = await invoke<string | null>("pick_import_file_path");
      if (selected) {
        setImportPath(selected);
      }
    } catch (err) {
      setCaseActionMessage(`选择导入文件失败: ${err}`);
    }
  };

  const handleImportCases = async () => {
    if (!importPath.trim()) {
      setCaseActionMessage("请填写导入文件路径");
      return;
    }

    try {
      const preview = await invoke<{ case_count: number; total_versions: number; case_ids: string[] }>("preview_import_cases", {
        importPath,
      });
      const shouldImport = window.confirm(
        `检测到 ${preview.case_count} 条用例、${preview.total_versions} 个版本，确认导入吗？`
      );
      if (!shouldImport) {
        return;
      }

      const result = await invoke<{ success: boolean; imported_count: number }>("import_cases", {
        importPath,
      });
      setCaseActionMessage(`导入成功: ${result.imported_count} 条`);
      await refreshData();
    } catch (err) {
      setCaseActionMessage(`导入失败: ${err}`);
    }
  };

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="header-top">
          <div className="logo-section">
            <div className="logo-icon">
              <svg width="40" height="40" viewBox="0 0 40 40" fill="none">
                <ellipse cx="20" cy="28" rx="14" ry="6" fill="#8B7355" opacity="0.2" />
                <path
                  d="M6 20C6 16 10 12 20 12C30 12 34 16 34 20V24C34 26 30 28 20 28C10 28 6 26 6 24V20Z"
                  fill="#F5F0E1"
                  stroke="#D4A84B"
                  strokeWidth="1.5"
                />
              </svg>
            </div>
            <div className="logo-text">
              <h1 className="app-title">Rice</h1>
              <span className="app-subtitle">浏览器自动化测试工具</span>
            </div>
          </div>

          <nav className="tab-nav">
            {TAB_ITEMS.map((item) => (
              <button
                key={item.key}
                className={`tab-button ${activeTab === item.key ? "active" : ""}`}
                onClick={() => setActiveTab(item.key)}
              >
                {item.label}
              </button>
            ))}
          </nav>
        </div>
      </header>

      <main className="app-main">
        <div className="content-wrapper">
          {activeTab === "record" && (
            <section className="animate-fade-in">
              <div className="section-header">
                <h2>录制浏览器操作</h2>
                <p className="section-description">停止录制后先预览，再决定是否保存为用例</p>
              </div>
              <div className="glass-card">
                <RecorderPanel
                  availableTags={tagNames}
                  onCaseCreated={async (caseData) => {
                    await refreshData();
                    await handleOpenCaseDetail(caseData.caseId);
                    setActiveTab("cases");
                  }}
                />
              </div>
            </section>
          )}

          {activeTab === "replay" && (
            <section className="animate-fade-in">
              <div className="section-header">
                <h2>批量回放</h2>
                <p className="section-description">串行执行，单用例失败后继续后续用例，最终统一汇总</p>
              </div>
              <div className="glass-card">
                <ReplayPanel
                  cases={replayCases.map((item) => ({
                    caseId: item.caseId,
                    goal: item.goal,
                    tags: item.tags,
                  }))}
                />
              </div>
            </section>
          )}

          {activeTab === "cases" && (
            <section className="animate-fade-in">
              <div className="section-header">
                <h2>用例管理</h2>
                <p className="section-description">支持标签分类、筛选、详情查看、批量选择与回归回放</p>
              </div>

              <div className="glass-card case-manager-card">
                <div className="manager-toolbar">
                  <input
                    className="glass-input"
                    placeholder="搜索用例 ID / URL / 目标"
                    value={searchKeyword}
                    onChange={(e) => setSearchKeyword(e.target.value)}
                  />
                  <div className="manager-actions">
                    <button className="glass-button" onClick={handleSelectFilteredCases}>全选筛选结果</button>
                    <button className="glass-button" onClick={handleClearSelection}>清空选择</button>
                    <button className="glass-button danger" onClick={handleDeleteSelectedCases}>删除选中</button>
                    <button className="glass-button primary" onClick={() => setActiveTab("replay")}>批量回放</button>
                  </div>
                </div>

                <div className="tag-filter-row">
                  {tagNames.map((tag) => (
                    <button
                      key={tag}
                      className={`chip tag-chip ${tagFilters.includes(tag) ? "active" : ""}`}
                      onClick={() => toggleTagFilter(tag)}
                    >
                      #{tag}
                    </button>
                  ))}
                </div>

                <div className="selection-summary">
                  已选择 {selectedCaseIds.length} 条用例，支持手动勾选 + 筛选后全选。
                </div>

                <div className="io-row">
                  <input
                    className="glass-input"
                    placeholder="导出路径，例如：/Users/cherish/Documents/rice/cases-export.json"
                    value={exportPath}
                    onChange={(e) => setExportPath(e.target.value)}
                  />
                  <button className="glass-button" onClick={handlePickExportPath}>选择文件</button>
                  <button className="glass-button" onClick={handleExportCases}>导出选中</button>
                </div>

                <div className="io-row">
                  <input
                    className="glass-input"
                    placeholder="导入路径，例如：/Users/cherish/Documents/rice/cases-export.json"
                    value={importPath}
                    onChange={(e) => setImportPath(e.target.value)}
                  />
                  <button className="glass-button" onClick={handlePickImportPath}>选择文件</button>
                  <button className="glass-button" onClick={handleImportCases}>手动导入</button>
                </div>

                {caseActionMessage && <p className="muted-text">{caseActionMessage}</p>}

                {loading ? (
                  <div className="empty-state small"><p>正在加载用例...</p></div>
                ) : filteredCases.length === 0 ? (
                  <div className="empty-state small"><p>暂无匹配用例</p></div>
                ) : (
                  <ul className="case-list">
                    {filteredCases.map((item) => (
                      <li key={item.caseId} className="case-list-item">
                        <div className="case-main-row">
                          <label className="case-select">
                            <input
                              type="checkbox"
                              checked={selectedCaseIds.includes(item.caseId)}
                              onChange={() => handleToggleCaseSelection(item.caseId)}
                            />
                            <span>{item.caseId}</span>
                          </label>
                          <div className="case-actions">
                            <button className="glass-button" onClick={() => setCurrentCaseId(item.caseId)}>设为当前回放</button>
                            <button className="glass-button" onClick={() => handleOpenCaseDetail(item.caseId)}>查看详情</button>
                            <button className="glass-button danger" onClick={() => handleDeleteCase(item.caseId)}>删除</button>
                          </div>
                        </div>

                        <div className="case-meta-row">
                          <span className="case-label">URL: {item.startUrl}</span>
                          <span className="case-label">目标: {item.goal}</span>
                          <span className="case-label">版本: v{item.latestVersion}</span>
                          <span className="case-label">更新时间: {item.updatedAt}</span>
                        </div>

                        <div className="case-tags-row">
                          {item.tags.length === 0 && <span className="case-label">暂无标签</span>}
                          {item.tags.map((tag) => (
                            <button
                              key={`${item.caseId}-${tag}`}
                              className="chip removable-chip"
                              onClick={() => handleUpdateCaseTags(item.caseId, item.tags.filter((t) => t !== tag))}
                            >
                              #{tag} ×
                            </button>
                          ))}
                        </div>

                        <div className="case-tag-editor">
                          <input
                            className="glass-input"
                            placeholder="添加标签，回车保存"
                            value={tagDraftByCase[item.caseId] || ""}
                            onChange={(e) =>
                              setTagDraftByCase((prev) => ({ ...prev, [item.caseId]: e.target.value }))
                            }
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                handleAddCaseTag(item.caseId);
                              }
                            }}
                          />
                          <button className="glass-button" onClick={() => handleAddCaseTag(item.caseId)}>添加标签</button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {detailCase && (
                <div ref={detailCardRef} className="glass-card detail-card animate-fade-in">
                  <div className="case-header">
                    <h3>用例详情</h3>
                    <span className="chip primary">{detailCase.caseId}</span>
                  </div>

                  <div className="case-details">
                    <div className="case-item">
                      <span className="case-label">起始 URL</span>
                      <span className="case-value url">{detailCase.startUrl}</span>
                    </div>
                    <div className="case-item">
                      <span className="case-label">测试目标</span>
                      <span className="case-value">{detailCase.goal}</span>
                    </div>
                    <div className="case-item">
                      <span className="case-label">最新版本</span>
                      <span className="case-value">v{detailCase.latestVersion}</span>
                    </div>
                    <div className="case-item">
                      <span className="case-label">标签</span>
                      <span className="case-value">{detailCase.tags.length > 0 ? detailCase.tags.join(", ") : "暂无"}</span>
                    </div>
                  </div>

                  <div className="detail-steps">
                    <h4>回放步骤预览</h4>
                    {detailLoading ? (
                      <p className="muted-text">正在加载步骤...</p>
                    ) : detailSteps.length === 0 ? (
                      <p className="muted-text">该用例暂无可回放步骤</p>
                    ) : (
                      <ol className="detail-step-list">
                        {detailSteps.map((step, index) => (
                          <li key={step.node_id || `${step.action}-${index}`} className="detail-step-item">
                            <span className="chip">{index + 1}</span>
                            <span className="case-value">{step.action}</span>
                            <span className="case-label">{step.selector || "(无选择器)"}</span>
                            {step.input != null && (
                              <code className="detail-input">输入: {step.input === "" ? "(空字符串)" : step.input}</code>
                            )}
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>

                  <div className="detail-steps">
                    <h4>已保存 Playwright 代码</h4>
                    {detailLoading ? (
                      <p className="muted-text">正在加载代码...</p>
                    ) : !detailPlaywrightCode ? (
                      <p className="muted-text">该用例暂无已保存的 Playwright 代码</p>
                    ) : (
                      <pre className="detail-script-code">{detailPlaywrightCode}</pre>
                    )}
                  </div>
                </div>
              )}
            </section>
          )}

          {activeTab === "logs" && (
            <section className="animate-fade-in">
              <div className="section-header">
                <h2>日志</h2>
                <p className="section-description">查看录制与回放的全过程日志</p>
              </div>
              <div className="glass-card console-card">
                <ConsolePanel />
              </div>
            </section>
          )}

          {activeTab === "settings" && (
            <section className="animate-fade-in">
              <div className="section-header">
                <h2>设置</h2>
                <p className="section-description">依赖安装、存储路径与标签管理</p>
              </div>

              <div className="settings-grid">
                <div className="glass-card settings-card">
                <div className="settings-block">
                  <h3>依赖安装工具</h3>
                  <p className="muted-text">
                    {dependencyStatus?.message || "首次打开会自动检测运行依赖，未安装时建议先安装。"}
                  </p>
                  {dependencyStatus && (
                    <p className="muted-text">
                      Node: {dependencyStatus.node_version || "未检测到"} | Playwright: {dependencyStatus.playwright_version || "未安装"}
                    </p>
                  )}
                  <div className="settings-row">
                    <button
                      className="glass-button primary"
                      onClick={handleInstallDependencies}
                      disabled={isInstallingDependencies}
                    >
                      {isInstallingDependencies
                        ? dependencyStatus?.installed
                          ? "更新中..."
                          : "安装中..."
                        : dependencyStatus?.installed
                          ? "更新依赖"
                          : "安装依赖"}
                    </button>
                  </div>
                  {dependencyMessage && (
                    <p className={`install-status ${dependencyMessage.includes("失败") ? "error" : "success"}`}>
                      {dependencyMessage}
                    </p>
                  )}
                  {dependencyLogs.length > 0 && (
                    <pre className="dependency-log">{dependencyLogs.join("\n")}</pre>
                  )}
                </div>
                </div>

                <div className="glass-card settings-card">
                <div className="settings-block">
                  <h3>存储路径</h3>
                  <p className="muted-text">支持报告存储路径与用例存储路径（录制保存后按天落盘）。</p>
                  <div className="settings-row">
                    <input
                      className="glass-input"
                      placeholder="报告路径，例如：/Users/cherish/Documents/reports"
                      value={reportOutputDir}
                      onChange={(e) => {
                        setReportOutputDir(e.target.value);
                        setReportPathMessage("");
                      }}
                    />
                    <button className="glass-button primary" onClick={handleSaveReportOutputDir}>保存报告路径</button>
                  </div>
                  {reportPathMessage && <p className="muted-text">{reportPathMessage}</p>}

                  <div className="settings-row">
                    <input
                      className="glass-input"
                      placeholder="用例路径，例如：/Users/cherish/Documents/rice/cases"
                      value={caseOutputDir}
                      onChange={(e) => {
                        setCaseOutputDir(e.target.value);
                        setCasePathMessage("");
                      }}
                    />
                    <button className="glass-button primary" onClick={handleSaveCaseOutputDir}>保存用例路径</button>
                  </div>
                  {casePathMessage && <p className="muted-text">{casePathMessage}</p>}
                </div>
                </div>

                <div className="glass-card settings-card">
                <div className="settings-block">
                  <h3>新增自定义标签</h3>
                  <div className="settings-row">
                    <input
                      className="glass-input"
                      placeholder="例如：critical-path"
                      value={newTagName}
                      onChange={(e) => setNewTagName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleCreateTag();
                        }
                      }}
                    />
                    <button className="glass-button primary" onClick={handleCreateTag}>新增标签</button>
                  </div>
                </div>

                <div className="settings-block">
                  <h3>标签列表</h3>
                  {customTags.length === 0 ? (
                    <p className="muted-text">暂无标签</p>
                  ) : (
                    <ul className="settings-tag-list">
                      {customTags.map((tag) => (
                        <li key={tag} className="settings-tag-item">
                          <span className="chip">#{tag}</span>
                          <button className="glass-button" onClick={() => handleDeleteCustomTag(tag)}>删除</button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
              </div>
            </section>
          )}

          {error && <div className="glass-card error-banner">{error}</div>}
        </div>
      </main>

      <style>{`
        .app-container {
          min-height: 100vh;
          display: flex;
          flex-direction: column;
          background: var(--bg-primary);
        }

        .app-header {
          background: var(--bg-secondary);
          border-bottom: 1px solid #e0e0e0;
          position: sticky;
          top: 0;
          z-index: 100;
        }

        .header-top {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 12px 24px;
          max-width: 1200px;
          margin: 0 auto;
        }

        .logo-section {
          display: flex;
          align-items: center;
          gap: 12px;
        }

        .logo-icon {
          display: flex;
          align-items: center;
          justify-content: center;
          width: 48px;
          height: 48px;
          background: linear-gradient(135deg, var(--accent-light) 0%, transparent 100%);
          border-radius: var(--radius-lg);
        }

        .logo-text {
          display: flex;
          flex-direction: column;
          gap: 2px;
        }

        .app-title {
          font-size: 22px;
          font-weight: 600;
          color: var(--text-primary);
          letter-spacing: -0.5px;
        }

        .app-subtitle {
          font-size: 12px;
          color: var(--text-muted);
        }

        .tab-nav {
          display: flex;
          gap: 4px;
          background: var(--bg-tertiary);
          padding: 4px;
          border-radius: var(--radius-lg);
        }

        .app-main {
          flex: 1;
          padding: 24px;
        }

        .content-wrapper {
          max-width: 980px;
          margin: 0 auto;
        }

        .section-header {
          margin-bottom: 20px;
        }

        .section-header h2 {
          font-size: 20px;
          font-weight: 600;
          color: var(--text-primary);
          margin-bottom: 4px;
        }

        .section-description {
          color: var(--text-secondary);
          font-size: 14px;
        }

        .case-manager-card {
          margin-top: 16px;
          padding: 20px;
        }

        .manager-toolbar {
          display: grid;
          grid-template-columns: 1fr auto;
          gap: 12px;
        }

        .manager-actions {
          display: flex;
          gap: 8px;
        }

        .tag-filter-row {
          margin-top: 12px;
          display: flex;
          gap: 8px;
          flex-wrap: wrap;
        }

        .tag-chip {
          border: 1px solid transparent;
          cursor: pointer;
        }

        .tag-chip.active {
          border-color: var(--accent-primary);
          background: var(--accent-light);
          color: var(--accent-primary);
        }

        .selection-summary {
          margin-top: 12px;
          font-size: 13px;
          color: var(--text-secondary);
        }

        .io-row {
          margin-top: 10px;
          display: grid;
          grid-template-columns: 1fr auto auto;
          gap: 8px;
        }

        .case-list {
          margin-top: 12px;
          list-style: none;
          display: flex;
          flex-direction: column;
          gap: 10px;
        }

        .case-list-item {
          border: 1px solid #ededed;
          border-radius: var(--radius-md);
          padding: 12px;
          background: var(--bg-secondary);
        }

        .case-main-row {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 12px;
        }

        .case-select {
          display: flex;
          align-items: center;
          gap: 8px;
          font-weight: 600;
          color: var(--text-primary);
        }

        .case-actions {
          display: flex;
          gap: 8px;
        }

        .case-meta-row {
          margin-top: 8px;
          display: flex;
          flex-direction: column;
          gap: 4px;
        }

        .case-tags-row {
          margin-top: 8px;
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
        }

        .removable-chip {
          border: none;
          cursor: pointer;
        }

        .case-tag-editor {
          margin-top: 10px;
          display: grid;
          grid-template-columns: 1fr auto;
          gap: 8px;
        }

        .detail-card {
          margin-top: 16px;
          padding: 16px;
          border-left: 3px solid var(--accent-primary);
        }

        .case-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 12px;
        }

        .case-details {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }

        .case-item {
          display: flex;
          justify-content: space-between;
          align-items: center;
          border-bottom: 1px solid #f0f0f0;
          padding: 6px 0;
          gap: 16px;
        }

        .case-item:last-child {
          border-bottom: none;
        }

        .case-label {
          color: var(--text-secondary);
          font-size: 13px;
          overflow-wrap: anywhere;
        }

        .case-value {
          color: var(--text-primary);
          font-size: 13px;
          font-weight: 500;
          overflow-wrap: anywhere;
        }

        .case-value.url {
          color: var(--accent-primary);
        }

        .detail-steps {
          margin-top: 12px;
        }

        .detail-steps h4 {
          margin-bottom: 8px;
        }

        .detail-step-list {
          list-style: none;
          display: flex;
          flex-direction: column;
          gap: 8px;
        }

        .detail-step-item {
          display: grid;
          grid-template-columns: auto auto 1fr;
          align-items: center;
          gap: 8px;
          padding: 8px;
          border-radius: var(--radius-sm);
          background: var(--bg-tertiary);
        }

        .detail-input {
          grid-column: 1 / -1;
          padding: 6px 8px;
          border-radius: var(--radius-sm);
          background: #101010;
          color: #f5f5f5;
          font-size: 12px;
          overflow-x: auto;
        }

        .detail-script-code {
          background: #151515;
          color: #f3f3f3;
          border-radius: 8px;
          padding: 12px;
          font-size: 12px;
          line-height: 1.5;
          overflow: auto;
          max-height: 360px;
        }

        .settings-grid {
          display: grid;
          gap: 14px;
        }

        .settings-card {
          padding: 20px;
          display: flex;
          flex-direction: column;
          gap: 16px;
        }

        .settings-block {
          display: flex;
          flex-direction: column;
          gap: 10px;
        }

        .settings-row {
          display: grid;
          grid-template-columns: 1fr auto;
          gap: 8px;
        }

        .settings-tag-list {
          list-style: none;
          display: flex;
          flex-direction: column;
          gap: 8px;
          margin: 0;
          padding: 0;
        }

        .settings-tag-item {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 8px;
          padding: 8px;
          border-radius: var(--radius-sm);
          background: var(--bg-tertiary);
        }

        .muted-text {
          color: var(--text-secondary);
          font-size: 13px;
        }

        .install-status {
          font-size: 13px;
          font-weight: 500;
        }

        .install-status.success {
          color: var(--success);
        }

        .install-status.error {
          color: var(--error);
        }

        .dependency-log {
          background: #151515;
          color: #f3f3f3;
          border-radius: 8px;
          padding: 12px;
          font-size: 12px;
          line-height: 1.5;
          overflow: auto;
          max-height: 220px;
          margin: 0;
        }

        .error-banner {
          margin-top: 16px;
          padding: 12px;
          border-left: 3px solid var(--error);
          color: var(--error);
          font-size: 13px;
        }

        .console-card {
          overflow: hidden;
        }

        @media (max-width: 768px) {
          .header-top {
            flex-direction: column;
            gap: 16px;
            align-items: stretch;
          }

          .tab-nav {
            overflow-x: auto;
          }

          .manager-toolbar {
            grid-template-columns: 1fr;
          }

          .manager-actions {
            flex-wrap: wrap;
          }

          .io-row {
            grid-template-columns: 1fr;
          }

          .case-main-row {
            flex-direction: column;
            align-items: flex-start;
          }

          .case-actions {
            width: 100%;
          }

          .case-actions .glass-button {
            flex: 1;
          }

          .case-tag-editor {
            grid-template-columns: 1fr;
          }

          .case-item {
            flex-direction: column;
            align-items: flex-start;
          }

          .detail-step-item {
            grid-template-columns: auto 1fr;
          }

          .settings-row {
            grid-template-columns: 1fr;
          }

          .app-main {
            padding: 16px;
          }
        }
      `}</style>
    </div>
  );
}
