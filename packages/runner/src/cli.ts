#!/usr/bin/env node

import { parseArgs } from "util";

interface Step {
  node_id: string;
  action: string;
  selector?: string;
  input?: string;
  next: string[];
}

interface RecordOptions {
  caseId: string;
  url: string;
  goal: string;
}

interface ReplayOptions {
  caseId: string;
  steps: Step[];
  goal?: string;
  aiJudge?: boolean;
}

const RECORDER_SCRIPT = `
(() => {
  if (window.__riceRecorderInstalled) return;
  window.__riceRecorderInstalled = true;

  function isElementNode(node) {
    return !!node && node.nodeType === Node.ELEMENT_NODE;
  }

  function pickActionElement(target) {
    if (!isElementNode(target)) return null;
    const el = target;
    const interactive = el.closest("input, textarea, button, a, select, [role='button'], [contenteditable='true']");
    return interactive || el;
  }

  function escapeCss(value) {
    if (window.CSS && typeof window.CSS.escape === "function") {
      return window.CSS.escape(value);
    }
    return String(value).replace(/["\\\\]/g, "\\\\$&");
  }

  function isUniqueSelector(selector) {
    if (!selector) return false;
    try {
      return document.querySelectorAll(selector).length === 1;
    } catch (err) {
      return false;
    }
  }

  function withNthOfType(el, base) {
    const parent = el.parentElement;
    if (!parent) return base;
    const siblings = Array.from(parent.children).filter(c => c.tagName === el.tagName);
    if (siblings.length <= 1) return base;
    const index = siblings.indexOf(el) + 1;
    return base + ":nth-of-type(" + index + ")";
  }

  function buildPathSelector(el) {
    let current = el;
    const segments = [];
    let depth = 0;

    while (current && current.tagName && depth < 6) {
      let part = current.tagName.toLowerCase();
      const id = current.id;

      if (id) {
        part = "#" + escapeCss(id);
        segments.unshift(part);
        return segments.join(" > ");
      }

      const className = typeof current.className === "string" ? current.className : "";
      const classes = className
        .split(" ")
        .map(c => c.trim())
        .filter(c => c && !c.includes(":"))
        .slice(0, 2);

      if (classes.length > 0) {
        part += "." + classes.map(escapeCss).join(".");
      }

      part = withNthOfType(current, part);
      segments.unshift(part);

      const candidate = segments.join(" > ");
      if (isUniqueSelector(candidate)) {
        return candidate;
      }

      current = current.parentElement;
      depth++;
    }

    return segments.join(" > ");
  }

  function getSelector(el) {
    if (!el || !el.tagName) return "";
    if (el.getAttribute && el.getAttribute("data-testid")) {
      const selector = '[data-testid="' + el.getAttribute("data-testid") + '"]';
      if (isUniqueSelector(selector)) return selector;
    }
    if (el.id) {
      const selector = "#" + escapeCss(el.id);
      if (isUniqueSelector(selector)) return selector;
    }
    if (el.name) {
      const selector = el.tagName.toLowerCase() + '[name="' + el.name + '"]';
      if (isUniqueSelector(selector)) return selector;
    }
    const ariaLabel = el.getAttribute ? el.getAttribute("aria-label") : "";
    if (ariaLabel) {
      const selector = el.tagName.toLowerCase() + '[aria-label="' + ariaLabel + '"]';
      if (isUniqueSelector(selector)) return selector;
    }
    if (el.className && typeof el.className === "string") {
      const classes = el.className.split(" ").filter(c => c && !c.includes(":"));
      if (classes.length > 0) {
        const selector = "." + classes.slice(0, 2).map(escapeCss).join(".");
        if (isUniqueSelector(selector)) return selector;
      }
    }
    const tagSelector = withNthOfType(el, el.tagName.toLowerCase());
    if (isUniqueSelector(tagSelector)) return tagSelector;
    return buildPathSelector(el);
  }

  let lastClickTime = 0;

  function sendAction(action, selector, value) {
    console.log("[RICE] " + JSON.stringify({ type: "action", action, selector, value }));
  }

  document.addEventListener("click", function(e) {
    if (!e.isTrusted) return;
    const now = Date.now();
    if (now - lastClickTime < 100) return;
    lastClickTime = now;
    const actionEl = pickActionElement(e.target);
    if (!actionEl) return;
    const selector = getSelector(actionEl);
    sendAction("click", selector, null);
  }, true);

  let activeInput = null;
  let initialValue = "";
  let inputChangedByUser = false;

  document.addEventListener("focus", function(e) {
    if (!e.isTrusted) return;
    if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA") {
      activeInput = e.target;
      initialValue = e.target.value || "";
      inputChangedByUser = false;
    }
  }, true);

  document.addEventListener("input", function(e) {
    if (!e.isTrusted) return;
    if (activeInput && activeInput === e.target) {
      inputChangedByUser = true;
    }
  }, true);

  document.addEventListener("blur", function(e) {
    if (!e.isTrusted) return;
    if ((e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA") && activeInput === e.target) {
      const currentValue = e.target.value || "";
      if (inputChangedByUser && currentValue !== initialValue) {
        const selector = getSelector(e.target);
        sendAction("type", selector, currentValue);
      }
      activeInput = null;
      inputChangedByUser = false;
    }
  }, true);

  document.addEventListener("keydown", function(e) {
    if (!e.isTrusted) return;
    if (e.isComposing || e.repeat) return;
    if (e.key === "Enter" && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")) {
      const selector = getSelector(e.target);
      sendAction("press_enter", selector, null);
    }
  }, true);

  console.log("[RICE] Recorder script loaded");
})();
`;

async function recordMode(options: RecordOptions) {
  const { chromium } = await import("playwright");

  console.log(
    JSON.stringify({
      type: "log",
      level: "info",
      message: "正在启动浏览器...",
      timestamp: new Date().toISOString(),
    })
  );

  let browser;
  try {
    browser = await chromium.launch({
      channel: "chromium",
      headless: false,
      args: ["--start-maximized"],
    });
  } catch (error: any) {
    console.log(
      JSON.stringify({
        type: "log",
        level: "warning",
        message: `chromium channel launch failed, fallback to default: ${error.message}`,
        timestamp: new Date().toISOString(),
      })
    );
    browser = await chromium.launch({
      headless: false,
      args: ["--start-maximized"],
    });
  }

  const context = await browser.newContext();
  const page = await context.newPage();

  const steps: Step[] = [];
  let stepCounter = 0;

  // Handle console messages from the page
  page.on("console", (msg) => {
    const text = msg.text();
    if (text.startsWith("[RICE] ")) {
      try {
        const data = JSON.parse(text.substring(7));
        if (data.type === "action") {
          stepCounter++;
          const step: Step = {
            node_id: `step_${Date.now()}_${stepCounter}`,
            action: data.action,
            selector: data.selector,
            input: data.value,
            next: [],
          };
          steps.push(step);

          console.log(
            JSON.stringify({
              type: "step",
              action: data.action,
              selector: data.selector,
              input: data.value,
              node_id: step.node_id,
              timestamp: new Date().toISOString(),
            })
          );
        }
      } catch (e) {
        // Not JSON, ignore
      }
    }
  });

  console.log(
    JSON.stringify({
      type: "log",
      level: "info",
      message: `正在导航到: ${options.url}`,
      timestamp: new Date().toISOString(),
    })
  );

  await page.goto(options.url, { waitUntil: "domcontentloaded" });

  // Inject the recording script after page load
  await page.evaluate(RECORDER_SCRIPT);

  // Re-inject on navigation
  page.on("framenavigated", async (frame) => {
    if (frame === page.mainFrame()) {
      try {
        await frame.evaluate(RECORDER_SCRIPT);
      } catch {}
    }
  });

  console.log(
    JSON.stringify({
      type: "ready",
      mode: "recording",
      stepsCount: 0,
    })
  );
  console.log(
    JSON.stringify({
      type: "log",
      level: "info",
      message: "录制已开始，请在浏览器中操作。完成后点击停止录制。",
      timestamp: new Date().toISOString(),
    })
  );

  // Keep the process running
  await new Promise(() => {});
}

async function replayMode(options: ReplayOptions) {
  const { chromium } = await import("playwright");

  console.log(
    JSON.stringify({
      type: "log",
      level: "info",
      message: "正在启动浏览器...",
      timestamp: new Date().toISOString(),
    })
  );

  const browser = await chromium.launch({ headless: false });
  const page = await browser.newPage();

  const completedSteps: string[] = [];
  const errors: string[] = [];

  for (let i = 0; i < options.steps.length; i++) {
    const step = options.steps[i];

    console.log(
      JSON.stringify({
        type: "step_executing",
        stepIndex: i + 1,
        action: step.action,
        timestamp: new Date().toISOString(),
      })
    );

    try {
      const selector = step.selector;

      switch (step.action) {
        case "navigate":
          await page.goto(selector || step.input || "");
          break;
        case "click":
          if (selector) {
            await page.click(selector, { timeout: 5000 });
          }
          break;
        case "type":
          if (selector && step.input) {
            await page.fill(selector, step.input);
          }
          break;
        case "press_enter":
          if (selector) {
            await page.focus(selector);
            await page.keyboard.press("Enter");
          }
          break;
      }

      completedSteps.push(step.action);

      console.log(
        JSON.stringify({
          type: "step_success",
          stepIndex: i + 1,
          action: step.action,
          timestamp: new Date().toISOString(),
        })
      );

      await page.waitForTimeout(300);
    } catch (error: any) {
      errors.push(`Step ${i + 1} (${step.action}): ${error.message}`);

      console.log(
        JSON.stringify({
          type: "step_error",
          stepIndex: i + 1,
          action: step.action,
          error: error.message,
          timestamp: new Date().toISOString(),
        })
      );
      break;
    }
  }

  // AI Judge
  if (options.goal && options.aiJudge !== false) {
    console.log(
      JSON.stringify({
        type: "log",
        level: "info",
        message: "正在调用 AI Judge...",
        timestamp: new Date().toISOString(),
      })
    );

    try {
      const finalUrl = page.url();
      const title = await page.title();
      const content = await page.content();

      const signals: string[] = [`url: ${finalUrl}`, `title: ${title}`];

      if (content.includes("dashboard") || content.includes("仪表盘")) {
        signals.push("page contains dashboard");
      }

      const { AIJudge } = await import("./ai/judgeImpl.js");
      const { MinimaxProvider } = await import("./llm/minimax.js");

      const apiKey = process.env.MINIMAX_API_KEY;
      if (apiKey) {
        const llm = new MinimaxProvider(apiKey);
        const judge = new AIJudge(llm);

        const verdict = await judge.judge({
          goal: options.goal,
          finalUrl,
          signals,
          trace: { steps: completedSteps, errors },
        });

        console.log(
          JSON.stringify({
            type: "ai_verdict",
            verdict: verdict.verdict,
            reason: verdict.reason,
            confidence: verdict.confidence,
            timestamp: new Date().toISOString(),
          })
        );
      }
    } catch (error: any) {
      console.log(
        JSON.stringify({
          type: "log",
          level: "error",
          message: `AI Judge error: ${error.message}`,
          timestamp: new Date().toISOString(),
        })
      );
    }
  }

  console.log(
    JSON.stringify({
      type: "complete",
      stepsCompleted: completedSteps.length,
      errors: errors.length,
      timestamp: new Date().toISOString(),
    })
  );

  await browser.close();
}

async function main() {
  const { positionals, values } = parseArgs({
    options: {
      caseId: { type: "string" },
      url: { type: "string" },
      goal: { type: "string" },
      steps: { type: "string" },
      aiJudge: { type: "boolean", default: true },
    },
    allowPositionals: true,
    strict: true,
  });

  const [command] = positionals;

  switch (command) {
    case "record": {
      if (!values.caseId || !values.url || !values.goal) {
        console.error("Missing required options: --caseId, --url, --goal");
        process.exit(1);
      }
      await recordMode({
        caseId: values.caseId,
        url: values.url,
        goal: values.goal,
      });
      break;
    }
    case "replay": {
      if (!values.caseId || !values.steps) {
        console.error("Missing required options: --caseId, --steps");
        process.exit(1);
      }
      try {
        const steps = JSON.parse(values.steps);
        await replayMode({
          caseId: values.caseId,
          steps,
          goal: values.goal,
          aiJudge: values.aiJudge,
        });
      } catch (error) {
        console.error("Failed to parse steps:", error);
        process.exit(1);
      }
      break;
    }
    default:
      console.error("Unknown command");
      process.exit(1);
  }
}

main();
