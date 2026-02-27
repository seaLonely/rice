import { useState } from "react";
import { NewCaseForm, RecorderPanel, ReplayPanel, ConsolePanel } from "./features";

type Tab = "cases" | "record" | "replay" | "console";

export default function App() {
  const [activeTab, setActiveTab] = useState<Tab>("cases");
  const [currentCase, setCurrentCase] = useState<{ caseId: string; url: string; goal: string } | null>(null);
  const [isRunning, setIsRunning] = useState(false);

  const handleCreateCase = (data: { url: string; goal: string }) => {
    const caseId = `case_${Date.now()}`;
    setCurrentCase({ caseId, url: data.url, goal: data.goal });
    setIsRunning(false);
  };

  return (
    <div className="app-container">
      {/* Header with Rice Pattern */}
      <header className="app-header">
        <div className="header-top">
          <div className="logo-section">
            {/* Rice Grain Logo */}
            <div className="logo-icon">
              <svg width="40" height="40" viewBox="0 0 40 40" fill="none">
                {/* Rice bowl */}
                <ellipse cx="20" cy="28" rx="14" ry="6" fill="#8B7355" opacity="0.2"/>
                <path d="M6 20C6 16 10 12 20 12C30 12 34 16 34 20V24C34 26 30 28 20 28C10 28 6 26 6 24V20Z" fill="#F5F0E1" stroke="#D4A84B" strokeWidth="1.5"/>
                {/* Rice grains inside */}
                <ellipse cx="14" cy="18" rx="2" ry="4" fill="#FFFEF7" transform="rotate(-15 14 18)"/>
                <ellipse cx="20" cy="17" rx="2" ry="4" fill="#FFFEF7"/>
                <ellipse cx="26" cy="18" rx="2" ry="4" fill="#FFFEF7" transform="rotate(15 26 18)"/>
                <ellipse cx="17" cy="21" rx="1.5" ry="3" fill="#FFFEF7" transform="rotate(-8 17 21)"/>
                <ellipse cx="23" cy="21" rx="1.5" ry="3" fill="#FFFEF7" transform="rotate(8 23 21)"/>
              </svg>
            </div>
            <div className="logo-text">
              <h1 className="app-title">Rice</h1>
              <span className="app-subtitle">浏览器自动化测试工具</span>
            </div>
          </div>

          {/* Tab Navigation */}
          <nav className="tab-nav">
            <button
              className={`tab-button ${activeTab === "cases" ? "active" : ""}`}
              onClick={() => setActiveTab("cases")}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                <polyline points="14,2 14,8 20,8"/>
              </svg>
              测试用例
            </button>
            <button
              className={`tab-button ${activeTab === "record" ? "active" : ""}`}
              onClick={() => setActiveTab("record")}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="10"/>
                <circle cx="12" cy="12" r="3" fill="currentColor"/>
              </svg>
              录制
            </button>
            <button
              className={`tab-button ${activeTab === "replay" ? "active" : ""}`}
              onClick={() => setActiveTab("replay")}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <polygon points="5,3 19,12 5,21" fill="currentColor"/>
              </svg>
              回放
            </button>
            <button
              className={`tab-button ${activeTab === "console" ? "active" : ""}`}
              onClick={() => setActiveTab("console")}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <polyline points="4,17 10,11 4,5"/>
                <line x1="12" y1="19" x2="20" y2="19"/>
              </svg>
              控制台
            </button>
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="app-main">
        <div className="content-wrapper">
          {activeTab === "cases" && (
            <section className="animate-fade-in">
              <div className="section-header">
                <h2>创建新测试用例</h2>
                <p className="section-description">定义 URL 和测试目标，开始录制浏览器自动化步骤</p>
              </div>
              <div className="glass-card form-card">
                <NewCaseForm onSubmit={handleCreateCase} />
              </div>

              {currentCase && (
                <div className="glass-card current-case-card animate-fade-in">
                  <div className="case-header">
                    <h3>
                      <span className="rice-icon">🌾</span>
                      当前用例
                    </h3>
                    {isRunning && <span className="status-badge running">运行中</span>}
                  </div>
                  <div className="case-details">
                    <div className="case-item">
                      <span className="case-label">用例 ID</span>
                      <span className="case-value chip">{currentCase.caseId}</span>
                    </div>
                    <div className="case-item">
                      <span className="case-label">URL</span>
                      <span className="case-value url">{currentCase.url}</span>
                    </div>
                    <div className="case-item">
                      <span className="case-label">目标</span>
                      <span className="case-value">{currentCase.goal}</span>
                    </div>
                  </div>
                </div>
              )}
            </section>
          )}

          {activeTab === "record" && (
            <section className="animate-fade-in">
              <div className="section-header">
                <h2>录制浏览器操作</h2>
                <p className="section-description">录制您的浏览器交互以创建自动化测试步骤</p>
              </div>
              <div className="glass-card">
                <RecorderPanel onCaseCreated={(caseData) => {
                  const caseId = `case_${Date.now()}`;
                  setCurrentCase({ caseId, url: caseData.url, goal: caseData.goal });
                  setIsRunning(false);
                }} />
              </div>
            </section>
          )}

          {activeTab === "replay" && (
            <section className="animate-fade-in">
              <div className="section-header">
                <h2>回放测试用例</h2>
                <p className="section-description">运行录制的测试用例，AI 自动判断目标是否达成</p>
              </div>
              <div className="glass-card">
                {currentCase ? (
                  <ReplayPanel caseId={currentCase.caseId} goal={currentCase.goal} />
                ) : (
                  <div className="empty-state">
                    <div className="empty-icon">
                      <svg width="64" height="64" viewBox="0 0 64 64" fill="none">
                        <circle cx="32" cy="32" r="28" stroke="#E0E0E0" strokeWidth="2"/>
                        <polygon points="26,20 44,32 26,44" fill="#BDBDBD"/>
                      </svg>
                    </div>
                    <p>请先创建测试用例</p>
                    <button className="glass-button primary" onClick={() => setActiveTab("cases")}>
                      创建用例
                    </button>
                  </div>
                )}
              </div>
            </section>
          )}

          {activeTab === "console" && (
            <section className="animate-fade-in">
              <div className="glass-card console-card">
                <ConsolePanel />
              </div>
            </section>
          )}
        </div>
      </main>

      {/* Footer */}
      <footer className="app-footer">
        <div className="footer-content glass-card">
          <div className="footer-header">
            <h3>运行历史</h3>
            <span className="footer-badge">0 次运行</span>
          </div>
          <div className="empty-state small">
            <div className="rice-decorations">
              <span className="rice-grain animated" style={{ animationDelay: '0s' }}></span>
              <span className="rice-grain animated" style={{ animationDelay: '0.5s' }}></span>
              <span className="rice-grain animated" style={{ animationDelay: '1s' }}></span>
            </div>
            <p>暂无运行记录</p>
            <span className="hint-text">创建用例并运行测试以查看历史</span>
          </div>
        </div>
      </footer>

      <style>{`
        .app-container {
          min-height: 100vh;
          display: flex;
          flex-direction: column;
          background: var(--bg-primary);
        }

        /* Header Styles */
        .app-header {
          background: var(--bg-secondary);
          border-bottom: 1px solid #E0E0E0;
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

        /* Tab Navigation */
        .tab-nav {
          display: flex;
          gap: 4px;
          background: var(--bg-tertiary);
          padding: 4px;
          border-radius: var(--radius-lg);
        }

        /* Main Content */
        .app-main {
          flex: 1;
          padding: 24px;
        }

        .content-wrapper {
          max-width: 800px;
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

        /* Form Card */
        .form-card {
          padding: 24px;
        }

        /* Current Case Card */
        .current-case-card {
          margin-top: 20px;
          padding: 20px;
          border-left: 3px solid var(--accent-primary);
        }

        .case-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin-bottom: 16px;
        }

        .case-header h3 {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 16px;
          color: var(--text-primary);
        }

        .rice-icon {
          font-size: 18px;
        }

        .case-details {
          display: flex;
          flex-direction: column;
          gap: 12px;
        }

        .case-item {
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding: 10px 0;
          border-bottom: 1px solid #F0F0F0;
        }

        .case-item:last-child {
          border-bottom: none;
        }

        .case-label {
          color: var(--text-secondary);
          font-size: 13px;
        }

        .case-value {
          color: var(--text-primary);
          font-size: 14px;
          font-weight: 500;
        }

        .case-value.url {
          color: var(--accent-primary);
        }

        /* Console Card */
        .console-card {
          overflow: hidden;
        }

        /* Footer */
        .app-footer {
          padding: 24px;
          background: var(--bg-tertiary);
          border-top: 1px solid #E0E0E0;
        }

        .footer-content {
          padding: 20px;
          max-width: 800px;
          margin: 0 auto;
        }

        .footer-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin-bottom: 16px;
        }

        .footer-header h3 {
          font-size: 15px;
          color: var(--text-primary);
        }

        .footer-badge {
          padding: 4px 10px;
          background: var(--bg-tertiary);
          border-radius: 12px;
          font-size: 12px;
          color: var(--text-secondary);
        }

        .rice-decorations {
          display: flex;
          gap: 8px;
          margin-bottom: 12px;
        }

        .hint-text {
          font-size: 13px;
          color: var(--text-muted);
        }

        .empty-state.small {
          padding: 24px;
        }

        .empty-icon {
          margin-bottom: 8px;
        }

        /* Responsive */
        @media (max-width: 768px) {
          .header-top {
            flex-direction: column;
            gap: 16px;
          }

          .tab-nav {
            width: 100%;
            justify-content: center;
          }

          .app-main {
            padding: 16px;
          }
        }
      `}</style>
    </div>
  );
}