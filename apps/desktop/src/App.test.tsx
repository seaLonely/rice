import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "./App";

test("renders app shell title", () => {
  render(<App />);
  expect(screen.getByText("AI Playwright Recorder")).toBeInTheDocument();
});

test("navigates between tabs", async () => {
  render(<App />);

  expect(screen.getByText("New Case")).toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: "Record" }));
  expect(screen.getByText("Recorder")).toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: "Replay" }));
  expect(screen.getByRole("heading", { name: "Replay" })).toBeInTheDocument();
});

test("creates a case from url and goal", async () => {
  render(<App />);

  await userEvent.type(screen.getByLabelText("URL"), "https://m.f6car.com/");
  await userEvent.type(screen.getByLabelText("Goal"), "login and open dashboard");
  await userEvent.click(screen.getByRole("button", { name: "Create Case" }));

  expect(await screen.findByText("Current Case")).toBeInTheDocument();
  expect(screen.getByText(/case_\d+/)).toBeInTheDocument();
});
