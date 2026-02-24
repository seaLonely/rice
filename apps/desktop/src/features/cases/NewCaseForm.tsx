import { useState, FormEvent } from "react";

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
    onSubmit({ url, goal });
  };

  return (
    <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "1rem", maxWidth: "400px" }}>
      <div>
        <label htmlFor="url">URL</label>
        <input
          id="url"
          type="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://example.com"
          style={{ width: "100%", padding: "0.5rem", marginTop: "0.25rem" }}
        />
      </div>
      <div>
        <label htmlFor="goal">Goal</label>
        <input
          id="goal"
          type="text"
          value={goal}
          onChange={(e) => setGoal(e.target.value)}
          placeholder="Describe what you want to achieve"
          style={{ width: "100%", padding: "0.5rem", marginTop: "0.25rem" }}
        />
      </div>
      <button type="submit" style={{ padding: "0.5rem 1rem", cursor: "pointer" }}>
        Create Case
      </button>
    </form>
  );
}
