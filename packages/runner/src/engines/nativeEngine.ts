import type { Engine, EngineResult } from "./types";
import type { Node } from "@pkg/core";

export class NativeEngine implements Engine {
  name = "native";

  async run(node: Node): Promise<EngineResult> {
    // Native Playwright implementation
    // In production, this would execute directly via Playwright
    throw new Error("Native Playwright not implemented yet");
  }
}
