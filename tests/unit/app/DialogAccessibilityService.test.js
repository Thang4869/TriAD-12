// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DialogAccessibilityService } from "../../../src/app/services/DialogAccessibilityService.js";

function createDialog({ hiddenAncestor = false, id = "app-dialog" } = {}) {
  const trigger = document.createElement("button");
  trigger.id = "dialog-trigger";
  trigger.textContent = "Open dialog";
  document.body.append(trigger);

  const ancestor = document.createElement("div");
  if (hiddenAncestor) ancestor.setAttribute("hidden", "");
  document.body.append(ancestor);

  const dialog = document.createElement("section");
  dialog.id = id;
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-modal", "true");
  dialog.setAttribute("tabindex", "-1");

  const first = document.createElement("button");
  first.textContent = "First action";
  const last = document.createElement("button");
  last.textContent = "Last action";

  for (const element of [first, last]) {
    vi.spyOn(element, "getClientRects").mockReturnValue([{}]);
  }

  dialog.append(first, last);
  ancestor.append(dialog);

  return { ancestor, dialog, first, last, trigger };
}

describe("DialogAccessibilityService", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    vi.stubGlobal("requestAnimationFrame", (callback) => callback());
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("ignores a dialog hidden by an ancestor", () => {
    const { dialog } = createDialog({ hiddenAncestor: true });
    const service = new DialogAccessibilityService();

    expect(service.activeDialog).toBeNull();
    expect(dialog.contains(document.activeElement)).toBe(false);
  });

  it("detects a dialog when its hidden ancestor becomes visible", async () => {
    const { ancestor, dialog } = createDialog({ hiddenAncestor: true });
    const service = new DialogAccessibilityService();

    ancestor.removeAttribute("hidden");

    await vi.waitFor(() => expect(service.activeDialog).toBe(dialog));
  });

  it("moves focus to the first focusable element when a dialog opens", () => {
    const { dialog, first } = createDialog();
    const service = new DialogAccessibilityService();

    expect(service.activeDialog).toBe(dialog);
    expect(document.activeElement).toBe(first);
  });

  it("traps Tab and Shift+Tab within the active dialog", () => {
    const { first, last } = createDialog();
    const service = new DialogAccessibilityService();

    last.focus();
    const forwardTab = new KeyboardEvent("keydown", {
      key: "Tab",
      bubbles: true,
      cancelable: true,
    });
    document.dispatchEvent(forwardTab);

    expect(forwardTab.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(first);

    const backwardTab = new KeyboardEvent("keydown", {
      key: "Tab",
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    document.dispatchEvent(backwardTab);

    expect(backwardTab.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(last);
  });

  it("restores focus to the previous target when the dialog closes", async () => {
    const { ancestor, first, trigger } = createDialog();
    trigger.focus();
    new DialogAccessibilityService();

    expect(document.activeElement).toBe(first);
    ancestor.setAttribute("hidden", "");

    await vi.waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it("keeps other visible application dialogs eligible when one is hidden", () => {
    const hiddenDialog = createDialog({
      hiddenAncestor: true,
      id: "hidden-dialog",
    });
    const visibleDialog = createDialog({ id: "visible-dialog" });
    const service = new DialogAccessibilityService();

    expect(service.activeDialog).toBe(visibleDialog.dialog);
    expect(service.activeDialog).not.toBe(hiddenDialog.dialog);
  });
});
