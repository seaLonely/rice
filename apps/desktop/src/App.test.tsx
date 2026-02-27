import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "./App";

// Mock Tauri API
vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn().mockResolvedValue({ success: true, message: "ok" }),
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn().mockResolvedValue(() => {}),
}));

test("renders app shell title", () => {
  render(<App />);
  expect(screen.getByText("Rice")).toBeInTheDocument();
});

test("navigates between tabs", async () => {
  render(<App />);

  // 中文 UI
  expect(screen.getByText("创建新测试用例")).toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: /录制/ }));
  expect(screen.getByText("录制浏览器操作")).toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: /回放/ }));
  expect(screen.getByText("回放测试用例")).toBeInTheDocument();
});

test("creates a case from url and goal", async () => {
  render(<App />);

  await userEvent.type(screen.getByLabelText("URL"), "https://m.f6car.com/");
  await userEvent.type(screen.getByLabelText("Goal"), "login and open dashboard");
  await userEvent.click(screen.getByRole("button", { name: /Create Case/i }));

  expect(await screen.findByText("当前用例")).toBeInTheDocument();
  expect(screen.getByText(/case_\d+/)).toBeInTheDocument();
});
