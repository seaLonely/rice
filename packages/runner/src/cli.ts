#!/usr/bin/env node

import { parseArgs } from "util";

interface Step {
  node_id: string;
  action: string;
  target?: { candidates: Array<{ type: string; value: string }> };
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

  const browser = await chromium.launch({
    headless: false,
    args: ["--start-maximized"],
  });

  const context = await browser.newContext();
  const page = await context.newPage();

  console.log(
    JSON.stringify({
      type: "log",
      level: "info",
      message: `正在导航到: ${options.url}`,
      timestamp: new Date().toISOString(),
    })
  );

  await page.goto(options.url);

  const steps: Step[] = [];

  // 监听点击事件
  page.on("click", async (data) => {
    try {
      const target = data.target();
      const selector = await target.evaluate((el: Element) => {
        // 生成稳定的 CSS 选择器
        if (el.id) return `#${el.id}`;
        if (el.className && typeof el.className === "string") {
          return el.className
            .split(" ")
            .filter((c) => c)
            .map((c: string) => `.${c}`)
            .join("");
        }
        return el.tagName.toLowerCase();
      });

      const step: Step = {
        node_id: `step_${Date.now()}`,
        action: "click",
        target: { candidates: [{ type: "css", value: selector }] },
        next: [],
      };
      steps.push(step);

      console.log(
        JSON.stringify({
          type: "step",
          action: "click",
          selector,
          node_id: step.node_id,
          timestamp: new Date().toISOString(),
        })
      );
    } catch (error) {
      console.log(
        JSON.stringify({
          type: "log",
          level: "error",
          message: `Click event error: ${error}`,
          timestamp: new Date().toISOString(),
        })
      );
    }
  });

  // 监听输入事件
  page.on("input", async (data) => {
    try {
      const target = data.target();
      const selector = await target.evaluate((el: Element) => {
        if (el.id) return `#${el.id}`;
        if (el.className && typeof el.className === "string") {
          return el.className
            .split(" ")
            .filter((c) => c)
            .map((c: string) => `.${c}`)
            .join("");
        }
        return el.tagName.toLowerCase();
      });

      const step: Step = {
        node_id: `step_${Date.now()}`,
        action: "type",
        target: { candidates: [{ type: "css", value: selector }] },
        input: "[user input]",
        next: [],
      };
      steps.push(step);

      console.log(
        JSON.stringify({
          type: "step",
          action: "type",
          selector,
          node_id: step.node_id,
          timestamp: new Date().toISOString(),
        })
      );
    } catch (error) {
      console.log(
        JSON.stringify({
          type: "log",
          level: "error",
          message: `Input event error: ${error}`,
          timestamp: new Date().toISOString(),
        })
      );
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
      message:
        "录制已开始，请在浏览器中操作。完成后按 Ctrl+C 停止。",
      timestamp: new Date().toISOString(),
    })
  );

  // 保持进程运行，直到用户中断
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
      switch (step.action) {
        case "navigate":
          await page.goto(step.target?.candidates?.[0]?.value || step.input || "");
          break;
        case "click":
          await page.click(step.target?.candidates?.[0]?.value, { timeout: 5000 });
          break;
        case "type":
          await page.fill(step.target?.candidates?.[0]?.value, step.input || "");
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

  // AI Judge evaluation if goal is provided
  if (options.goal && options.aiJudge !== false) {
    console.log(
      JSON.stringify({
        type: "log",
        level: "info",
        message: "正在调用 AI Judge 进行目标判断...",
        timestamp: new Date().toISOString(),
      })
    );

    try {
      const finalUrl = page.url();
      const title = await page.title();
      const content = await page.content();

      // Extract signals from page
      const signals: string[] = [
        `url: ${finalUrl}`,
        `title: ${title}`,
      ];

      // Simple heuristic signals
      if (content.includes("dashboard") || content.includes("仪表盘")) {
        signals.push("page contains dashboard");
      }
      if (content.includes("welcome") || content.includes("欢迎")) {
        signals.push("page contains welcome message");
      }
      if (content.includes("error") || content.includes("错误")) {
        signals.push("page contains error");
      }

      // Import AI Judge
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
      } else {
        console.log(
          JSON.stringify({
            type: "log",
            level: "warn",
            message: "MINIMAX_API_KEY not set, skipping AI judge",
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
        console.error(
          "Missing required options: --caseId, --url, --goal"
        );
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
