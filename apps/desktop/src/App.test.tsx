import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "./App";

let mockCases: Array<{
  case_id: string;
  start_url: string;
  goal: string;
  created_at: string;
  updated_at: string;
  latest_version: number;
  tags: string[];
}> = [];

let mockTags: Array<{ id: number; name: string; is_system: boolean }> = [];

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(async (command: string, args?: any) => {
    if (command === "list_cases") {
      return mockCases;
    }

    if (command === "list_tags") {
      return mockTags;
    }

    if (command === "create_tag") {
      const name = (args?.name ?? "").trim().toLowerCase();
      if (name && !mockTags.some((tag) => tag.name === name)) {
        mockTags = [...mockTags, { id: mockTags.length + 1, name, is_system: false }];
      }
      return mockTags.find((tag) => tag.name === name);
    }

    if (command === "delete_tag") {
      const name = (args?.name ?? "").trim().toLowerCase();
      mockTags = mockTags.filter((tag) => tag.name !== name || tag.is_system);
      mockCases = mockCases.map((item) => ({
        ...item,
        tags: item.tags.filter((tag) => tag !== name),
      }));
      return null;
    }

    if (command === "update_case_tags") {
      const caseId = args?.caseId;
      const nextTags = Array.isArray(args?.tagNames) ? args.tagNames : [];
      mockCases = mockCases.map((item) =>
        item.case_id === caseId ? { ...item, tags: nextTags } : item
      );
      return null;
    }

    if (command === "get_case_replay_steps") {
      return [];
    }

    if (command === "get_case_playwright_code") {
      return "import { test } from '@playwright/test';";
    }

    if (command === "get_report_output_dir") {
      return "";
    }

    if (command === "set_report_output_dir") {
      return null;
    }

    if (command === "get_case_output_dir") {
      return "";
    }

    if (command === "set_case_output_dir") {
      return null;
    }

    if (command === "check_runtime_dependencies") {
      return {
        installed: true,
        message: "运行依赖已安装，可直接录制/回放。",
        runtime_dir: "/Users/cherish/.rice/runtime",
        node_version: "v20.20.0",
        playwright_version: "Version 1.58.2",
      };
    }

    if (command === "update_runtime_dependencies") {
      return { success: true, message: "依赖更新完成", logs: [] };
    }

    if (command === "delete_case") {
      const caseId = args?.caseId;
      mockCases = mockCases.filter((item) => item.case_id !== caseId);
      return null;
    }

    if (command === "export_cases") {
      return { success: true, export_path: args?.exportPath || "/tmp/cases.json", exported_count: 1 };
    }

    if (command === "import_cases") {
      return { success: true, imported_count: 0, imported_case_ids: [] };
    }

    if (command === "preview_import_cases") {
      return { case_count: 1, total_versions: 1, case_ids: ["case_1"] };
    }

    if (command === "pick_import_file_path") {
      return null;
    }

    if (command === "pick_export_file_path") {
      return null;
    }

    return { success: true, message: "ok" };
  }),
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn().mockResolvedValue(() => {}),
}));

beforeEach(() => {
  const now = "2026-02-27 00:00:00";
  mockCases = [
    {
      case_id: "case_1",
      start_url: "https://m.f6car.com",
      goal: "login",
      created_at: now,
      updated_at: now,
      latest_version: 1,
      tags: ["login"],
    },
  ];

  mockTags = [
    { id: 1, name: "smoke", is_system: false },
    { id: 2, name: "regression", is_system: false },
    { id: 3, name: "login", is_system: false },
    { id: 4, name: "payment", is_system: false },
    { id: 5, name: "search", is_system: false },
  ];
});

test("renders app shell title", async () => {
  render(<App />);
  expect(screen.getByText("Rice")).toBeInTheDocument();
  expect(await screen.findByText("录制浏览器操作")).toBeInTheDocument();
});

test("shows tabs in required order and navigates", async () => {
  render(<App />);

  const nav = screen.getByRole("navigation");
  const labels = within(nav)
    .getAllByRole("button")
    .map((button) => button.textContent);
  expect(labels).toEqual(["录制", "回放", "用例", "日志", "设置"]);

  await userEvent.click(screen.getByRole("button", { name: "回放" }));
  expect(screen.getByText("批量回放")).toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: "日志" }));
  expect(screen.getByRole("heading", { name: "日志" })).toBeInTheDocument();
});

test("case tab removes create-case section and supports detail", async () => {
  render(<App />);

  await userEvent.click(screen.getByRole("button", { name: "用例" }));
  expect(screen.getByRole("heading", { name: "用例管理" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "创建用例" })).not.toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: "查看详情" }));
  expect(await screen.findByRole("heading", { name: "用例详情" })).toBeInTheDocument();
  expect(screen.getAllByText("login").length).toBeGreaterThan(0);
});

test("settings tab can create custom tag", async () => {
  render(<App />);

  await userEvent.click(screen.getByRole("button", { name: "设置" }));
  await userEvent.type(screen.getByPlaceholderText("例如：critical-path"), "critical-path");
  await userEvent.click(screen.getByRole("button", { name: "新增标签" }));

  expect(await screen.findByText("#critical-path")).toBeInTheDocument();
});
