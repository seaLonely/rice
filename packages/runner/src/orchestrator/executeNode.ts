import type { Engine } from "./engines/types";
import type { Node } from "@pkg/core";

export interface Engines {
  mcp: Engine;
  native: Engine;
}

export async function executeNodeWithFallback(
  engines: Engines,
  node: Node
): Promise<{ engine: string; success: boolean; error?: string }> {
  try {
    const result = await engines.mcp.run(node);
    return { engine: "mcp", success: result.success };
  } catch (error) {
    console.log(`MCP failed: ${error instanceof Error ? error.message : 'unknown'}, falling back to native`);
  }

  try {
    const result = await engines.native.run(node);
    return { engine: "native", success: result.success };
  } catch (error) {
    return {
      engine: "none",
      success: false,
      error: error instanceof Error ? error.message : 'unknown'
    };
  }
}
