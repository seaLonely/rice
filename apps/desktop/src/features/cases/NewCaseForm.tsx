import { useState, type FormEvent } from "react";

export interface NewCaseFormData {
  url: string;
  goal: string;
}

export interface NewCaseFormProps {
  onSubmit: (data: NewCaseFormData) => void;
}

export function NewCaseForm({ onSubmit }: NewCaseFormProps) {
  const [url, setUrl] = useState("");
  const [goal, setGoal] = useState("");

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (url && goal) {
      onSubmit({ url, goal });
      setUrl("");
      setGoal("");
    }
  };

  return (
    <form onSubmit={handleSubmit} className="glass-form">
      <div className="form-group">
        <label htmlFor="url" className="form-label">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="10"/>
            <line x1="2" y1="12" x2="22" y2="12"/>
            <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>
          </svg>
          URL
        </label>
        <input
          id="url"
          type="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://example.com"
          className="glass-input"
          required
        />
      </div>

      <div className="form-group">
        <label htmlFor="goal" className="form-label">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="10"/>
            <circle cx="12" cy="12" r="6"/>
            <circle cx="12" cy="12" r="2"/>
          </svg>
          测试目标
        </label>
        <input
          id="goal"
          type="text"
          value={goal}
          onChange={(e) => setGoal(e.target.value)}
          placeholder="例如：登录并查看仪表盘"
          className="glass-input"
          required
        />
      </div>

      <button type="submit" className="glass-button primary">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M12 5v14M5 12h14"/>
        </svg>
        创建用例
      </button>

      <style>{`
        .glass-form {
          display: flex;
          flex-direction: column;
          gap: 20px;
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
      `}</style>
    </form>
  );
}