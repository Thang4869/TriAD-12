// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SupportController } from "../../../../src/modules/support/SupportController.js";

describe("SupportController ticket creation and lookup handoff", () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <form id="support-create-form"><button type="submit">Create</button></form>
      <div id="support-created-dialog" hidden>
        <section role="dialog" aria-labelledby="support-created-title">
          <h2 id="support-created-title">Đã tạo phiếu hỗ trợ</h2>
          <button data-support-dialog-close></button>
          <p id="support-created-email-status"></p>
          <p id="support-created-ticket-number"></p>
          <code id="support-created-access-token"></code>
          <button data-support-copy-credentials></button>
        </section>
      </div>
      <form id="support-lookup-form">
        <input name="ticketNumber">
        <input name="accessToken">
      </form>
      <div id="support-ticket-result"></div>
    `;
    window.toast = { success: vi.fn(), error: vi.fn() };
  });

  it("shows one-time credentials and email delivery confirmation in a dialog", () => {
    const controller = new SupportController();
    controller.showCreatedDialog(
      {
        ticketNumber: "SUP-2026-33185BF8",
        accessToken: "SNe3alUnUM1FC5OkooHYOWSV75N5FeZHm93bRAv1Iy8",
        emailSent: true,
      },
      "customer@example.com",
    );

    expect(document.getElementById("support-created-dialog").hidden).toBe(
      false,
    );
    expect(
      document.getElementById("support-created-ticket-number").textContent,
    ).toBe("SUP-2026-33185BF8");
    expect(
      document.getElementById("support-created-access-token").textContent,
    ).toBe("SNe3alUnUM1FC5OkooHYOWSV75N5FeZHm93bRAv1Iy8");
    expect(
      document.getElementById("support-created-email-status").textContent,
    ).toContain("Đã gửi email xác nhận tạo phiếu đến customer@example.com");
  });

  it("keeps keyboard focus in the dialog and restores it on Escape", () => {
    const controller = new SupportController();
    const submit = document.querySelector("#support-create-form button");
    submit.focus();
    controller.showCreatedDialog({
      ticketNumber: "SUP-2026-33185BF8",
      accessToken: "secret",
      emailSent: true,
    }, "customer@example.com");
    const dialog = document.getElementById("support-created-dialog");
    const close = dialog.querySelector("[data-support-dialog-close]");
    const copy = dialog.querySelector("[data-support-copy-credentials]");
    const press = (key, shiftKey = false) => {
      const event = new KeyboardEvent("keydown", { key, shiftKey, bubbles: true, cancelable: true });
      document.activeElement.dispatchEvent(event);
      return event;
    };
    expect(document.activeElement).toBe(close);
    expect(press("Tab", true).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(copy);
    expect(press("Tab").defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(close);
    press("Escape");
    expect(dialog.hidden).toBe(true);
    expect(document.activeElement).toBe(submit);
    expect(document.getElementById("support-created-access-token").textContent).toBe("");
  });

  it("copies the ticket number and secret access token with one action", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    const controller = new SupportController();
    controller.showCreatedDialog(
      {
        ticketNumber: "SUP-2026-33185BF8",
        accessToken: "SNe3alUnUM1FC5OkooHYOWSV75N5FeZHm93bRAv1Iy8",
        emailSent: true,
      },
      "customer@example.com",
    );

    document.querySelector("[data-support-copy-credentials]").click();
    await vi.waitFor(() => expect(writeText).toHaveBeenCalledOnce());
    expect(writeText).toHaveBeenCalledWith(
      "Mã phiếu: SUP-2026-33185BF8\nMã truy cập bí mật: SNe3alUnUM1FC5OkooHYOWSV75N5FeZHm93bRAv1Iy8",
    );
  });

  it("clears the one-time secret from the dialog after it is closed", () => {
    const controller = new SupportController();
    controller.showCreatedDialog(
      {
        ticketNumber: "SUP-2026-33185BF8",
        accessToken: "SNe3alUnUM1FC5OkooHYOWSV75N5FeZHm93bRAv1Iy8",
        emailSent: true,
      },
      "customer@example.com",
    );

    document.querySelector("[data-support-dialog-close]").click();

    expect(document.getElementById("support-created-dialog").hidden).toBe(true);
    expect(document.getElementById("support-created-access-token").textContent).toBe("");
  });
  it("fills both lookup fields when the combined credentials are pasted into either field", () => {
    const controller = new SupportController();
    const form = document.getElementById("support-lookup-form");
    const clipboardData = {
      getData: () =>
        "Mã phiếu: SUP-2026-33185BF8\nMã truy cập bí mật: SNe3alUnUM1FC5OkooHYOWSV75N5FeZHm93bRAv1Iy8",
    };
    const event = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "clipboardData", { value: clipboardData });

    controller.handleCredentialPaste({
      currentTarget: form,
      clipboardData,
      preventDefault: () => event.preventDefault(),
    });

    expect(event.defaultPrevented).toBe(true);
    expect(form.elements.namedItem("ticketNumber").value).toBe(
      "SUP-2026-33185BF8",
    );
    expect(form.elements.namedItem("accessToken").value).toBe(
      "SNe3alUnUM1FC5OkooHYOWSV75N5FeZHm93bRAv1Iy8",
    );
  });

  it("prevents concurrent submissions from creating duplicate ticket replies", async () => {
    let resolveReply;
    const reply = vi.fn(
      () =>
        new Promise((resolve) => {
          resolveReply = resolve;
        }),
    );
    const controller = new SupportController({ reply });
    const form = document.createElement("form");
    form.innerHTML = `
      <input name="ticketNumber" value="SUP-2026-33185BF8">
      <input name="accessToken" value="SNe3alUnUM1FC5OkooHYOWSV75N5FeZHm93bRAv1Iy8">
      <textarea name="body">Additional details</textarea>
      <button type="submit">Send reply</button>
    `;
    form.id = "support-reply-form";
    document.body.append(form);
    document.getElementById("support-lookup-form").requestSubmit = vi.fn();
    const event = {
      preventDefault: vi.fn(),
      currentTarget: form,
    };

    const firstSubmission = controller.reply(event);
    const secondSubmission = controller.reply(event);

    expect(reply).toHaveBeenCalledOnce();
    expect(form.querySelector("button").disabled).toBe(true);

    resolveReply();
    await Promise.all([firstSubmission, secondSubmission]);

    expect(form.querySelector("button").disabled).toBe(false);
    expect(document.getElementById("support-lookup-form").requestSubmit).toHaveBeenCalledOnce();
  });

  it("ignores an older lookup response when a newer ticket lookup finishes first", async () => {
    const pending = new Map();
    const lookup = vi.fn((ticketNumber) => new Promise((resolve, reject) => {
      pending.set(ticketNumber, { resolve, reject });
    }));
    const controller = new SupportController({ lookup });
    const form = document.getElementById("support-lookup-form");
    const ticketNumber = form.elements.namedItem("ticketNumber");
    const accessToken = form.elements.namedItem("accessToken");
    const event = { preventDefault: vi.fn(), currentTarget: form };

    ticketNumber.value = "SUP-2026-11111111";
    accessToken.value = "first-token";
    const olderRequest = controller.lookup(event);

    ticketNumber.value = "SUP-2026-22222222";
    accessToken.value = "second-token";
    const newerRequest = controller.lookup(event);

    pending.get("SUP-2026-22222222").resolve({
      ticketNumber: "SUP-2026-22222222",
      status: "OPEN",
      subject: "Newest ticket",
      type: "OTHER",
      messages: [],
    });
    await newerRequest;

    pending.get("SUP-2026-11111111").resolve({
      ticketNumber: "SUP-2026-11111111",
      status: "OPEN",
      subject: "Stale ticket",
      type: "OTHER",
      messages: [],
    });
    await olderRequest;

    const result = document.getElementById("support-ticket-result");
    expect(result.textContent).toContain("Newest ticket");
    expect(result.textContent).not.toContain("Stale ticket");
    expect(lookup).toHaveBeenCalledTimes(2);
  });

  it("does not let a stale lookup failure replace a newer successful result", async () => {
    const pending = new Map();
    const lookup = vi.fn((ticketNumber) => new Promise((resolve, reject) => {
      pending.set(ticketNumber, { resolve, reject });
    }));
    const controller = new SupportController({ lookup });
    const form = document.getElementById("support-lookup-form");
    const ticketNumber = form.elements.namedItem("ticketNumber");
    const event = { preventDefault: vi.fn(), currentTarget: form };

    ticketNumber.value = "SUP-2026-33333333";
    const olderRequest = controller.lookup(event);

    ticketNumber.value = "SUP-2026-44444444";
    const newerRequest = controller.lookup(event);
    pending.get("SUP-2026-44444444").resolve({
      ticketNumber: "SUP-2026-44444444",
      status: "OPEN",
      subject: "Current result",
      type: "OTHER",
      messages: [],
    });
    await newerRequest;

    pending.get("SUP-2026-33333333").reject(new Error("Network failure"));
    await olderRequest;

    const result = document.getElementById("support-ticket-result");
    expect(result.textContent).toContain("Current result");
    expect(result.textContent).not.toContain("Không tìm thấy phiếu");
  });

  it.each([
    [0, "Không thể kết nối hoặc máy chủ đang gặp sự cố"],
    [503, "Không thể kết nối hoặc máy chủ đang gặp sự cố"],
    [429, "Bạn đã thử tra cứu quá nhiều lần"],
    [404, "Không tìm thấy phiếu hoặc mã truy cập không chính xác"],
  ])("shows a safe lookup message for status %i", async (status, expected) => {
    const lookup = vi.fn().mockRejectedValue({ status });
    const controller = new SupportController({ lookup });
    const form = document.getElementById("support-lookup-form");
    await controller.lookup({ preventDefault: vi.fn(), currentTarget: form });
    expect(document.getElementById("support-ticket-result").textContent).toContain(expected);
  });

  it("prevents concurrent ticket creation even when no submit button is present", async () => {
    let resolveCreate;
    const create = vi.fn(() => new Promise((resolve) => { resolveCreate = resolve; }));
    const controller = new SupportController({ create });
    const form = document.createElement("form");
    form.innerHTML = '<input name="email" value="test@example.com">';
    const event = { preventDefault: vi.fn(), currentTarget: form };
    const first = controller.submit(event);
    await controller.submit(event);
    expect(create).toHaveBeenCalledTimes(1);
    resolveCreate({ ticketNumber: "SUP-1", accessToken: "token", emailSent: true });
    await first;
    expect(controller.isCreatingTicket).toBe(false);
  });

  it("does not refresh a newer ticket when an older reply finishes", async () => {
    let resolveReply;
    const reply = vi.fn(() => new Promise((resolve) => { resolveReply = resolve; }));
    const controller = new SupportController({ reply });
    const form = document.createElement("form");
    form.id = "support-reply-form";
    form.innerHTML = '<input name="ticketNumber" value="SUP-2026-11111111"><input name="accessToken" value="old-token"><textarea name="body">Old ticket reply</textarea><button type="submit">Send</button>';
    document.getElementById("support-ticket-result").append(form);
    const lookupForm = document.getElementById("support-lookup-form");
    lookupForm.requestSubmit = vi.fn();
    const submission = controller.reply({ preventDefault: vi.fn(), currentTarget: form });
    controller.lookupRequestSequence++;
    form.remove();
    resolveReply();
    await submission;
    expect(lookupForm.requestSubmit).not.toHaveBeenCalled();
    expect(window.toast.success).toHaveBeenCalled();
  });

});
