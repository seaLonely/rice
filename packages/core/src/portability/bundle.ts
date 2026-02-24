import type { StepGraph } from "../types/stepGraph";

export interface CaseBundle {
  version: number;
  payload: Omit<StepGraph, "secrets">;
  exportedAt: string;
}

export function packBundle(input: StepGraph & { secrets?: string[] }): CaseBundle {
  const { secrets, ...payload } = input;
  return {
    version: 1,
    payload: payload as Omit<StepGraph, "secrets">,
    exportedAt: new Date().toISOString(),
  };
}

export function unpackBundle(raw: string): StepGraph {
  const bundle: CaseBundle = JSON.parse(raw);
  return bundle.payload;
}

export function validateBundle(raw: string): boolean {
  try {
    const bundle: CaseBundle = JSON.parse(raw);
    return bundle.version === 1 && !!bundle.payload.case_id;
  } catch {
    return false;
  }
}
