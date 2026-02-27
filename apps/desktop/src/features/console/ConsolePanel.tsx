import { useState } from "react";

export interface ConsoleLog {
  id: string;
  timestamp: string;
  level: "info" | "success" | "error" | "ai" | "warning";
  message: string;
  source?: string;
}

export interface ConsolePanelProps {
  logs?: ConsoleLog[];
  externalLogs?: ConsoleLog[];
}

// Global log store for sharing logs between components
let globalLogs: ConsoleLog[] = [];
let logListeners: ((logs: ConsoleLog[]) => void)[] = [];

export function addLog(level: ConsoleLog["level"], message: string, source?: string) {
  const log: ConsoleLog = {
    id: `log_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
    timestamp: new Date().toLocaleTimeString(),
    level,
    message,
    source,
  };
  globalLogs = [...globalLogs, log];
  logListeners.forEach((listener) => listener(globalLogs));
}

export function clearLogs() {
  globalLogs = [];
  logListeners.forEach((listener) => listener(globalLogs));
}

export function subscribeToLogs(listener: (logs: ConsoleLog[]) => void) {
  logListeners.push(listener);
  listener(globalLogs);
  return () => {
    logListeners = logListeners.filter((l) => l !== listener);
  };
}

export function ConsolePanel({ logs: externalLogs }: ConsolePanelProps) {
  const [logs, setLogs] = useState<ConsoleLog[]>([]);
  const [autoScroll, setAutoScroll] = useState(true);

  // Subscribe to global logs
  useState(() => {
    const unsubscribe = subscribeToLogs(setLogs);
    return unsubscribe;
  });

  const displayLogs = externalLogs || logs;

  const getLevelIcon = (level: ConsoleLog["level"]) => {
    switch (level) {
      case "success":
        return (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <polyline points="20,6 9,17 4,12" />
          </svg>
        );
      case "error":
        return (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="10" />
            <line x1="15" y1="9" x2="9" y2="15" />
            <line x1="9" y1="9" x2="15" y2="15" />
          </svg>
        );
      case "warning":
        return (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
            <line x1="12" y1="9" x2="12" y2="13" />
            <line x1="12" y1="17" x2="12.01" y2="17" />
          </svg>
        );
      case "ai":
        return (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M12 2a2 2 0 0 1 2 2c0 .74-.4 1.39-1 1.73V7h1a7 7 0 0 1 7 7h1a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1h-1v1a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-1H2a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1h1a7 7 0 0 1 7-7h1V5.73c-.6-.34-1-.99-1-1.73a2 2 0 0 1 2-2z" />
            <circle cx="8" cy="14" r="1" />
            <circle cx="16" cy="14" r="1" />
          </svg>
        );
      default:
        return (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="16" x2="12" y2="12" />
            <line x1="12" y1="8" x2="12.01" y2="8" />
          </svg>
        );
    }
  };

  return (
    <div className="console-panel">
      <div className="console-toolbar">
        <div className="console-title">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <polyline points="4,17 10,11 4,5" />
            <line x1="12" y1="19" x2="20" y2="19" />
          </svg>
          <span>控制台</span>
          <span className="log-count">{displayLogs.length} 条日志</span>
        </div>
        <div className="console-actions">
          <label className="auto-scroll-toggle">
            <input
              type="checkbox"
              checked={autoScroll}
              onChange={(e) => setAutoScroll(e.target.checked)}
            />
            自动滚动
          </label>
          <button className="glass-button small" onClick={clearLogs}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polyline points="3,6 5,6 21,6" />
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
            </svg>
            清空
          </button>
        </div>
      </div>

      <div className="console-logs">
        {displayLogs.length === 0 ? (
          <div className="console-empty">
            <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <polyline points="4,17 10,11 4,5" />
              <line x1="12" y1="19" x2="20" y2="19" />
            </svg>
            <p>暂无日志</p>
            <span>运行测试时日志将显示在这里</span>
          </div>
        ) : (
          <div className="logs-container" data-auto-scroll={autoScroll}>
            {displayLogs.map((log) => (
              <div key={log.id} className={`log-entry ${log.level}`}>
                <span className="log-icon">{getLevelIcon(log.level)}</span>
                <span className="log-time">{log.timestamp}</span>
                {log.source && <span className="log-source">[{log.source}]</span>}
                <span className="log-message">{log.message}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <style>{`
        .console-panel {
          display: flex;
          flex-direction: column;
          height: 100%;
        }

        .console-toolbar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 12px 16px;
          background: rgba(0, 0, 0, 0.3);
          border-bottom: 1px solid rgba(255, 255, 255, 0.1);
        }

        .console-title {
          display: flex;
          align-items: center;
          gap: 8px;
          color: #F1F5F9;
          font-size: 14px;
          font-weight: 500;
        }

        .console-title svg {
          color: #3B82F6;
        }

        .log-count {
          padding: 2px 8px;
          background: rgba(59, 130, 246, 0.2);
          color: #60A5FA;
          border-radius: 10px;
          font-size: 12px;
        }

        .console-actions {
          display: flex;
          align-items: center;
          gap: 12px;
        }

        .auto-scroll-toggle {
          display: flex;
          align-items: center;
          gap: 6px;
          color: #94A3B8;
          font-size: 13px;
          cursor: pointer;
        }

        .auto-scroll-toggle input {
          accent-color: #3B82F6;
        }

        .glass-button.small {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 6px 12px;
          background: rgba(255, 255, 255, 0.05);
          border: 1px solid rgba(255, 255, 255, 0.1);
          border-radius: 8px;
          color: #94A3B8;
          font-family: inherit;
          font-size: 12px;
          cursor: pointer;
          transition: all 0.2s ease;
        }

        .glass-button.small:hover {
          background: rgba(255, 255, 255, 0.1);
          color: #F1F5F9;
        }

        .console-logs {
          flex: 1;
          overflow-y: auto;
          padding: 16px;
          font-family: 'SF Mono', 'Monaco', 'Inconsolata', 'Fira Code', monospace;
          font-size: 13px;
          background: rgba(0, 0, 0, 0.2);
        }

        .console-empty {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          height: 100%;
          color: #64748B;
          text-align: center;
          gap: 12px;
        }

        .console-empty svg {
          opacity: 0.4;
        }

        .console-empty p {
          color: #94A3B8;
          font-size: 14px;
          font-weight: 500;
          font-family: inherit;
        }

        .console-empty span {
          font-size: 13px;
          font-family: inherit;
        }

        .logs-container {
          display: flex;
          flex-direction: column;
          gap: 4px;
        }

        .log-entry {
          display: flex;
          align-items: flex-start;
          gap: 8px;
          padding: 8px 12px;
          background: rgba(255, 255, 255, 0.02);
          border-radius: 6px;
          border-left: 3px solid transparent;
          animation: fadeIn 0.2s ease;
        }

        @keyframes fadeIn {
          from { opacity: 0; transform: translateX(-4px); }
          to { opacity: 1; transform: translateX(0); }
        }

        .log-entry.info {
          border-left-color: #3B82F6;
        }

        .log-entry.success {
          border-left-color: #10B981;
        }

        .log-entry.error {
          border-left-color: #EF4444;
        }

        .log-entry.warning {
          border-left-color: #F59E0B;
        }

        .log-entry.ai {
          border-left-color: #A855F7;
        }

        .log-icon {
          flex-shrink: 0;
          margin-top: 2px;
        }

        .log-entry.info .log-icon { color: #3B82F6; }
        .log-entry.success .log-icon { color: #10B981; }
        .log-entry.error .log-icon { color: #EF4444; }
        .log-entry.warning .log-icon { color: #F59E0B; }
        .log-entry.ai .log-icon { color: #A855F7; }

        .log-time {
          color: #64748B;
          flex-shrink: 0;
          font-size: 12px;
        }

        .log-source {
          color: #94A3B8;
          flex-shrink: 0;
          font-size: 12px;
        }

        .log-message {
          color: #E2E8F0;
          word-break: break-word;
        }
      `}</style>
    </div>
  );
}
