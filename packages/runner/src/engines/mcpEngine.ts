import type { Engine, EngineResult } from "./types";
import type { Node } from "@pkg/core";

export class McpEngine implements Engine {
  name = "mcp";

  async run(node: Node): Promise<EngineResult> {
    // MCP adapter implementation
    // In production, this would call Playwright MCP server
    throw new Error("MCP not implemented yet");
  }
}
