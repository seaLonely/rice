import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NewCaseForm } from "./NewCaseForm";

test("submits url and goal", async () => {
  const onSubmit = vi.fn();
  render(<NewCaseForm onSubmit={onSubmit} />);

  await userEvent.type(screen.getByLabelText("URL"), "https://m.f6car.com/");
  await userEvent.type(screen.getByLabelText("Goal"), "login and open dashboard");
  await userEvent.click(screen.getByRole("button", { name: "Create Case" }));

  expect(onSubmit).toHaveBeenCalledWith({
    url: "https://m.f6car.com/",
    goal: "login and open dashboard",
  });
});
