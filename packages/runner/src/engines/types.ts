import type { Node } from "@pkg/core";

export interface Engine {
  name: string;
  run(node: Node): Promise<EngineResult>;
  initialize?(): Promise<void>;
  close?(): Promise<void>;
}

export interface EngineResult {
  success: boolean;
  error?: string;
  data?: unknown;
}

export interface ExecuteNodeResult {
  engine: "mcp" | "native" | "ai";
  success: boolean;
  error?: string;
  data?: unknown;
}

export interface SelectorCandidate {
  type: "role" | "text" | "css" | "xpath";
  value: string;
}

export interface PageState {
  url: string;
  title: string;
  content?: string;
  screenshot?: string;
}
