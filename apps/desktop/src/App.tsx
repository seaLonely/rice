import { useState } from "react";
import { NewCaseForm, RecorderPanel, ReplayPanel } from "./features";

type Tab = "cases" | "record" | "replay";

export default function App() {
  const [activeTab, setActiveTab] = useState<Tab>("cases");
  const [currentCase, setCurrentCase] = useState<{ caseId: string; url: string; goal: string } | null>(null);

  const handleCreateCase = (data: { url: string; goal: string }) => {
    const caseId = `case_${Date.now()}`;
    setCurrentCase({ caseId, url: data.url, goal: data.goal });
    alert(`Case created: ${caseId}`);
  };

  return (
    <div style={{ fontFamily: "system-ui, sans-serif" }}>
      <header style={{ padding: "1rem", borderBottom: "1px solid #ccc" }}>
        <h1 style={{ margin: 0 }}>AI Playwright Recorder</h1>
        <nav style={{ marginTop: "0.5rem", display: "flex", gap: "0.5rem" }}>
          <button onClick={() => setActiveTab("cases")} style={{ padding: "0.25rem 0.75rem" }}>
            Cases
          </button>
          <button onClick={() => setActiveTab("record")} style={{ padding: "0.25rem 0.75rem" }}>
            Record
          </button>
          <button onClick={() => setActiveTab("replay")} style={{ padding: "0.25rem 0.75rem" }}>
            Replay
          </button>
        </nav>
      </header>

      <main style={{ padding: "1rem" }}>
        {activeTab === "cases" && (
          <div>
            <h2>New Case</h2>
            <NewCaseForm onSubmit={handleCreateCase} />
            {currentCase && (
              <div style={{ marginTop: "1rem", padding: "1rem", backgroundColor: "#e8f5e9", borderRadius: "4px" }}>
                <h3>Current Case</h3>
                <p><strong>ID:</strong> {currentCase.caseId}</p>
                <p><strong>URL:</strong> {currentCase.url}</p>
                <p><strong>Goal:</strong> {currentCase.goal}</p>
              </div>
            )}
          </div>
        )}

        {activeTab === "record" && (
          <div>
            <h2>Recorder</h2>
            {currentCase ? (
              <RecorderPanel onSave={(steps) => alert(`Saved ${steps.length} steps`)} />
            ) : (
              <p>Please create a case first.</p>
            )}
          </div>
        )}

        {activeTab === "replay" && (
          <div>
            <h2>Replay</h2>
            {currentCase ? (
              <ReplayPanel caseId={currentCase.caseId} goal={currentCase.goal} />
            ) : (
              <p>Please create a case first.</p>
            )}
          </div>
        )}
      </main>

      <footer style={{ padding: "1rem", borderTop: "1px solid #ccc", marginTop: "2rem" }}>
        <h3>Run History</h3>
        <p style={{ color: "#666" }}>No runs yet.</p>
      </footer>
    </div>
  );
}
