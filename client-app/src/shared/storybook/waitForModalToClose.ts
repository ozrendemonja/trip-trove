import { expect, waitFor } from "storybook/test";

// Tabster can reveal the page on a delayed update after the modal is gone.
export const waitForModalToClose = (
  canvasElement: HTMLElement,
  modal: HTMLElement
): Promise<void> =>
  waitFor(() => {
    expect(modal).not.toBeInTheDocument();
    expect(canvasElement.closest('[aria-hidden="true"]')).toBeNull();
  });
