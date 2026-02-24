import { useState } from "react";

export interface RecordedStep {
  node_id: string;
  action: string;
  target?: string;
  input?: string;
}

export interface RecorderPanelProps {
  onSave?: (steps: RecordedStep[]) => void;
}

export function RecorderPanel({ onSave }: RecorderPanelProps) {
  const [isRecording, setIsRecording] = useState(false);
  const [steps, setSteps] = useState<RecordedStep[]>([]);

  const toggleRecording = () => {
    setIsRecording(!isRecording);
  };

  const handleSave = () => {
    onSave?.(steps);
    setSteps([]);
    setIsRecording(false);
  };

  // Mock: Add a step for demonstration
  const addMockStep = () => {
    const newStep: RecordedStep = {
      node_id: `n_${Date.now()}`,
      action: "click",
      target: "button[type='submit']",
    };
    setSteps([...steps, newStep]);
  };

  return (
    <div style={{ padding: "1rem" }}>
      <div style={{ display: "flex", gap: "0.5rem", marginBottom: "1rem" }}>
        <button onClick={toggleRecording} style={{ padding: "0.5rem 1rem" }}>
          {isRecording ? "Stop Recording" : "Start Recording"}
        </button>
        <button onClick={handleSave} disabled={steps.length === 0} style={{ padding: "0.5rem 1rem" }}>
          Save Steps
        </button>
        <button onClick={addMockStep} disabled={!isRecording} style={{ padding: "0.5rem 1rem" }}>
          + Add Mock Step
        </button>
      </div>
      <div>
        <h3>Recorded Steps ({steps.length})</h3>
        {steps.length === 0 ? (
          <p style={{ color: "#666" }}>No steps recorded yet</p>
        ) : (
          <ul>
            {steps.map((step, index) => (
              <li key={step.node_id}>
                {index + 1}. {step.action} - {step.target || "(no target)"}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
