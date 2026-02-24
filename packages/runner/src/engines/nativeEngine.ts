import * as playwright from "playwright";
import type { Engine, EngineResult, PageState } from "./types";
import type { Node } from "@pkg/core";
import { findWorkingSelector } from "./selectors";
import { capturePageState } from "./pageState";

export class NativeEngine implements Engine {
  name = "native";
  private browser: playwright.Browser | null = null;
  private page: playwright.Page | null = null;

  async initialize(): Promise<void> {
    const chromium = playwright.chromium;
    this.browser = await chromium.launch({
      headless: false,
      args: ["--start-maximized"],
    });
    this.page = await this.browser.newPage();
  }

  async close(): Promise<void> {
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
      this.page = null;
    }
  }

  async run(node: Node): Promise<EngineResult> {
    if (!this.page) {
      await this.initialize();
    }

    try {
      switch (node.action) {
        case "navigate":
          return await this.navigate(node);
        case "click":
          return await this.click(node);
        case "type":
          return await this.type(node);
        case "select":
          return await this.select(node);
        case "wait":
          return await this.wait(node);
        case "assert_hint":
          return await this.assertHint(node);
        default:
          return {
            success: false,
            error: `Unknown action: ${node.action}`,
          };
      }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : "Unknown error",
      };
    }
  }

  private async navigate(node: Node): Promise<EngineResult> {
    if (!this.page) throw new Error("Page not initialized");

    const url = node.input || node.target?.candidates?.[0]?.value;
    if (!url) {
      return { success: false, error: "No URL provided for navigation" };
    }

    await this.page.goto(url, { waitUntil: "networkidle", timeout: 30000 });
    const state = await capturePageState(this.page);

    return {
      success: true,
      data: { pageState: state },
    };
  }

  private async click(node: Node): Promise<EngineResult> {
    if (!this.page) throw new Error("Page not initialized");

    const candidates = node.target?.candidates || [];
    if (candidates.length === 0) {
      return { success: false, error: "No selector candidates provided" };
    }

    const selector = await findWorkingSelector(this.page, candidates);
    await this.page.click(selector, { timeout: 5000 });
    await this.page.waitForLoadState("networkidle", { timeout: 5000 });

    const state = await capturePageState(this.page);

    return {
      success: true,
      data: { selector, pageState: state },
    };
  }

  private async type(node: Node): Promise<EngineResult> {
    if (!this.page) throw new Error("Page not initialized");

    const candidates = node.target?.candidates || [];
    if (candidates.length === 0) {
      return { success: false, error: "No selector candidates provided" };
    }

    const text = node.input || "";
    const selector = await findWorkingSelector(this.page, candidates);

    await this.page.fill(selector, text, { timeout: 5000 });

    const state = await capturePageState(this.page);

    return {
      success: true,
      data: { selector, pageState: state },
    };
  }

  private async select(node: Node): Promise<EngineResult> {
    if (!this.page) throw new Error("Page not initialized");

    const candidates = node.target?.candidates || [];
    if (candidates.length === 0) {
      return { success: false, error: "No selector candidates provided" };
    }

    const value = node.input || "";
    const selector = await findWorkingSelector(this.page, candidates);

    await this.page.selectOption(selector, value, { timeout: 5000 });

    const state = await capturePageState(this.page);

    return {
      success: true,
      data: { selector, pageState: state },
    };
  }

  private async wait(node: Node): Promise<EngineResult> {
    if (!this.page) throw new Error("Page not initialized");

    const timeout = node.input ? parseInt(node.input, 10) : 1000;
    await new Promise((resolve) => setTimeout(resolve, timeout));

    const state = await capturePageState(this.page);

    return {
      success: true,
      data: { pageState: state },
    };
  }

  private async assertHint(node: Node): Promise<EngineResult> {
    if (!this.page) throw new Error("Page not initialized");

    const expected = node.expected_state_hint;
    if (!expected) {
      return { success: true, data: { asserted: true } };
    }

    try {
      if (expected.url_contains) {
        const url = this.page.url();
        if (!url.includes(expected.url_contains)) {
          return {
            success: false,
            error: `URL does not contain "${expected.url_contains}": ${url}`,
          };
        }
      }

      if (expected.text_contains) {
        const content = await this.page.content();
        if (!content.includes(expected.text_contains)) {
          return {
            success: false,
            error: `Page does not contain text "${expected.text_contains}"`,
          };
        }
      }

      return { success: true, data: { asserted: true } };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : "Assertion failed",
      };
    }
  }
}
