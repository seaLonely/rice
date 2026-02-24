import type { Node } from "@pkg/core";

export interface Engine {
  name: string;
  run(node: Node): Promise<EngineResult>;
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
