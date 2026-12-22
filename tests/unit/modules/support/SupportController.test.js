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
});
