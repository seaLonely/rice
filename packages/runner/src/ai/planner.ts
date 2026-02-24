import type { Node } from "@pkg/core";

export interface Planner {
  replan(input: ReplanInput): Promise<Node[]>;
}

export interface ReplanInput {
  goal: string;
  failedNode: Node;
  completedTrace: Node[];
  currentPageState: PageState;
}

export interface PageState {
  url: string;
  title: string;
  content?: string;
}

export async function runWithRecovery(input: {
  engines: { mcp: { run: (n: Node) => Promise<any>; native: { run: (n: Node) => Promise<any> } } };
  planner: Planner;
  goal: string;
  node: Node;
}): Promise<{ engine: string; result: unknown; detour: Node[] }> {
  const { engines, planner, goal, node } = input;

  // Try MCP first
  try {
    const res = await engines.mcp.run(node);
    return { engine: "mcp", result: res, detour: [] };
  } catch {
    // Fall through to native
  }

  // Try native
  try {
    const res = await engines.native.run(node);
    return { engine: "native", result: res, detour: [] };
  } catch {
    // Both failed, call AI planner
  }

  // Both engines failed, request AI replan
  const detour = await planner.replan({
    goal,
    failedNode: node,
    completedTrace: [],
    currentPageState: { url: "", title: "" },
  });

  return { engine: "ai", result: null, detour };
}
