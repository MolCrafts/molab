import { Button } from "@fluentui/react-components";
import { afterEach, expect, it } from "@rstest/core";
import { cleanup, fireEvent, within } from "@testing-library/react";
import { useState } from "react";
import { renderWorkbench } from "@/__fixtures__/renderWorkbench";
import { useConfirm } from "../ConfirmDialog";
import { usePrompt } from "../PromptDialog";

afterEach(cleanup);

function Decisions() {
  const { confirm, dialog: confirmation } = useConfirm();
  const { prompt, dialog: question } = usePrompt();
  const [answer, setAnswer] = useState("");
  return (
    <>
      <Button
        onClick={async () =>
          setAnswer(
            (await confirm({ title: "Delete run?", destructive: true })) ? "Deleted" : "Kept",
          )
        }
      >
        Delete run
      </Button>
      <Button
        onClick={async () =>
          setAnswer(
            (await prompt({ title: "Rename run", label: "Name", defaultValue: "Test" })) ??
              "Cancelled",
          )
        }
      >
        Rename run
      </Button>
      <output>{answer}</output>
      {confirmation}
      {question}
    </>
  );
}
it("C5.2 destructive confirmation returns the chosen decision", async () => {
  const view = renderWorkbench(<Decisions />);
  for (const [button, answer] of [
    ["Cancel", "Kept"],
    ["Confirm", "Deleted"],
  ]) {
    fireEvent.click(view.getByRole("button", { name: "Delete run" }));
    const dialog = await view.findByRole("alertdialog", { name: "Delete run?" });
    fireEvent.click(within(dialog).getByRole("button", { name: button }));
    expect(await view.findByText(answer, { selector: "output" })).toBeDefined();
  }
});
it("C5.1 prompt commits a trimmed name and returns null on cancel", async () => {
  const view = renderWorkbench(<Decisions />);
  fireEvent.click(view.getByRole("button", { name: "Rename run" }));
  const dialog = await view.findByRole("dialog", { name: "Rename run" });
  const input = within(dialog).getByRole("textbox", { name: "Name" }) as HTMLInputElement;
  expect(input.value).toBe("Test");
  fireEvent.change(input, { target: { value: "  New run  " } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Confirm" }));
  expect(await view.findByText("New run", { selector: "output" })).toBeDefined();
  fireEvent.click(view.getByRole("button", { name: "Rename run" }));
  fireEvent.click(within(await view.findByRole("dialog")).getByRole("button", { name: "Cancel" }));
  expect(await view.findByText("Cancelled", { selector: "output" })).toBeDefined();
});
