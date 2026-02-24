import { render, screen } from "@testing-library/react";
import App from "./App";

test("renders app shell title", () => {
  render(<App />);
  expect(screen.getByText("AI Playwright Recorder")).toBeInTheDocument();
});
