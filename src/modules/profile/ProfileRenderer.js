import { motionPreferences } from "./MotionPreferencesService.js";

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function formatDate(value) {
  if (!value) return "Chưa có thông tin";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Chưa có thông tin";
  return new Intl.DateTimeFormat("vi-VN", { dateStyle: "long" }).format(date);
}

function createOtpField({ name, label, className = "" }) {
  const wrapper = element("div", `auth-otp-control profile-otp-field ${className}`.trim());
  wrapper.setAttribute("aria-label", label);
  const cells = element("div", "auth-otp-cells");
  cells.setAttribute("aria-hidden", "true");
  for (let index = 0; index < 6; index += 1) {
    cells.append(element("span"));
  }

  const input = element("input", "auth-otp-input");
  Object.assign(input, {
    name,
    type: "text",
    inputMode: "numeric",
    autocomplete: "one-time-code",
    pattern: "[0-9]{6}",
    maxLength: 6,
    required: true,
  });
  input.setAttribute("aria-label", label);
  input.addEventListener("input", () => {
    input.value = input.value.replace(/\D/g, "").slice(0, 6);
    cells.querySelectorAll("span").forEach((cell, index) => {
      cell.textContent = input.value[index] || "";
    });
  });

  wrapper.append(cells, input);
  return { wrapper, input };
}

export class ProfileRenderer {
  constructor(container = document.getElementById("profile-content")) {
    this.container = container;
    this.container?.classList.add("profile-view");
  }

  setBusy(busy) {
    this.container?.setAttribute("aria-busy", String(busy));
  }

  renderLoading() {
    if (!this.container) return;
    this.setBusy(true);
    this.container.replaceChildren(
      element("div", "rounded-2xl border border-slate-200 bg-white px-6 py-16 text-center text-sm text-slate-500", "Đang tải hồ sơ của bạn..."),
    );
  }

  renderError(message, onRetry) {
    if (!this.container) return;
    this.setBusy(false);
    const panel = element("div", "rounded-2xl border border-red-100 bg-white p-8 text-center");
    panel.append(
      element("h2", "text-lg font-semibold text-slate-900", "Không thể tải hồ sơ"),
      element("p", "mt-2 text-sm text-slate-500", message),
    );
    if (onRetry) {
      const button = element("button", "mt-5 rounded-full bg-slate-900 px-6 py-3 text-sm font-medium text-white hover:bg-slate-700", "Thử lại");
      button.type = "button";
      button.addEventListener("click", onRetry);
      panel.append(button);
    }
    this.container.replaceChildren(panel);
  }

  renderLoginRequired(onLogin) {
    if (!this.container) return;
    this.setBusy(false);
    const panel = element("div", "rounded-2xl border border-slate-200 bg-white px-6 py-16 text-center");
    panel.append(
      element("div", "mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-2xl text-brand-accent", "♙"),
      element("h2", "mt-5 text-xl font-semibold text-slate-900", "Đăng nhập để xem hồ sơ"),
      element("p", "mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500", "Thông tin cá nhân và hoạt động mua sắm chỉ hiển thị khi bạn đã đăng nhập."),
    );
    const button = element("button", "mt-6 rounded-full bg-slate-900 px-6 py-3 text-sm font-medium text-white hover:bg-slate-700", "Đăng nhập");
    button.type = "button";
    button.addEventListener("click", onLogin);
    panel.append(button);
    this.container.replaceChildren(panel);
  }

  renderProfile(profile, onSave, twoFactorActions = {}) {
    if (!this.container) return;
    this.setBusy(false);
    const firstName = profile.firstName || "";
    const lastName = profile.lastName || "";
    const fullName = [firstName, lastName].filter(Boolean).join(" ") || "Khách hàng TriAD";
    const initials = [firstName, lastName].filter(Boolean).map((part) => part.charAt(0)).join("").slice(0, 2).toUpperCase() || "T";
    const layout = element("div", "grid grid-cols-1 gap-6 lg:grid-cols-12");

    const sidebar = element("aside", "space-y-5 lg:col-span-4");
    const identity = element("section", "rounded-3xl border border-slate-200 bg-white p-6 shadow-sm");
    const avatar = element("div", "flex h-20 w-20 items-center justify-center rounded-3xl bg-gradient-to-br from-blue-500 to-indigo-600 text-2xl font-semibold text-white shadow-sm", initials);
    const identityName = element("h2", "mt-4 text-xl font-semibold text-slate-900", fullName);
    const identityEmail = element("p", "mt-1 break-all text-sm text-slate-500", profile.email || "");
    const role = element("span", "mt-4 inline-flex rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700", profile.role === "ADMIN" ? "Quản trị viên" : "Thành viên");
    identity.append(avatar, identityName, identityEmail, role);

    const shortcuts = element("section", "rounded-3xl border border-slate-200 bg-white p-5 shadow-sm");
    shortcuts.append(element("h3", "text-sm font-semibold text-slate-900", "Truy cập nhanh"));
    const links = [
      ["Lịch sử đơn hàng", "order-history.html", "ph-receipt"],
      ["Tiếp tục mua sắm", "products.html", "ph-shopping-bag"],
    ];
    links.forEach(([label, href, icon]) => {
      const link = element("a", "mt-4 flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3 text-sm font-medium text-slate-700 transition hover:bg-blue-50 hover:text-blue-700", label);
      link.href = href;
      const glyph = element("span", "ml-3 text-lg");
      glyph.innerHTML = `<i class="ph ${icon}" aria-hidden="true"></i>`;
      link.append(glyph);
      shortcuts.append(link);
    });
    const sectionNav = element("nav", "profile-section-nav rounded-2xl border border-slate-200 bg-white p-3 shadow-sm");
    sectionNav.setAttribute("aria-label", "Các mục hồ sơ");
    sectionNav.append(element("h3", "px-3 pb-2 text-xs font-semibold uppercase tracking-wide text-slate-400", "Không gian cá nhân"));
    const sectionTabList = element("div", "profile-section-tabs");
    sectionTabList.setAttribute("role", "tablist");
    sectionTabList.setAttribute("aria-orientation", "vertical");
    sectionTabList.setAttribute("aria-label", "Chọn khu vực hồ sơ");
    [
      ["Thông tin cá nhân", "profile-personal", "ph-user"],
      ["Tài khoản", "profile-account", "ph-identification-card"],
      ["Bảo mật", "profile-security", "ph-shield-check"],
      ["Giao diện & chuyển động", "profile-preferences", "ph-sparkle"],
    ].forEach(([label, panelId, icon]) => {
      const link = element("a", "profile-section-link", label);
      link.href = `#${panelId}`;
      link.id = `profile-tab-${panelId.replace("profile-", "")}`;
      link.setAttribute("role", "tab");
      link.setAttribute("aria-controls", panelId);
      link.setAttribute("aria-selected", "false");
      link.tabIndex = -1;
      const glyph = element("span", "text-lg");
      glyph.innerHTML = `<i class="ph ${icon}" aria-hidden="true"></i>`;
      link.prepend(glyph);
      sectionTabList.append(link);
    });
    sectionNav.append(sectionTabList);
    sidebar.append(identity, shortcuts, sectionNav);

    const main = element("div", "profile-section-content min-w-0 lg:col-span-8");
    const formCard = element("section", "rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8");
    formCard.id = "profile-personal";
    const header = element("div", "mb-6 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between");
    const heading = element("div");
    heading.append(
      element("h2", "text-xl font-semibold text-slate-900", "Thông tin cá nhân"),
      element("p", "mt-1 text-sm leading-6 text-slate-500", "Cập nhật thông tin liên hệ để TriAD hỗ trợ bạn tốt hơn."),
    );
    const editLabel = element("span", "inline-flex w-fit items-center gap-2 rounded-full bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700", "Hồ sơ khách hàng");
    header.append(heading, editLabel);

    const form = element("form", "space-y-5");
    form.noValidate = true;
    const fields = [
      ["firstName", "Tên", firstName, "text"],
      ["lastName", "Họ", lastName, "text"],
      ["phone", "Số điện thoại", profile.phone || "", "tel"],
    ];
    fields.forEach(([name, label, value, type]) => {
      const wrapper = element("label", "block");
      wrapper.append(element("span", "mb-2 block text-sm font-medium text-slate-700", label));
      const input = element("input", "w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10");
      input.name = name;
      input.type = type;
      input.value = value;
      input.autocomplete = name === "phone" ? "tel" : "given-name";
      input.required = name !== "phone";
      wrapper.append(input);
      form.append(wrapper);
    });

    const emailField = element("div", "block");
    emailField.append(element("span", "mb-2 block text-sm font-medium text-slate-700", "Email"));
    const email = element("div", "rounded-xl border border-slate-100 bg-slate-50 px-4 py-3 text-sm text-slate-500");
    email.textContent = profile.email || "Chưa có email";
    emailField.append(email, element("p", "mt-2 text-xs text-slate-400", "Email đăng nhập hiện chưa thể thay đổi tại đây."));
    form.append(emailField);

    const feedback = element("p", "hidden text-sm");
    feedback.id = "profile-feedback";
    const actions = element("div", "flex flex-col-reverse gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:items-center sm:justify-between");
    actions.append(element("p", "text-xs text-slate-400", "Thông tin được lưu an toàn trong tài khoản của bạn."));
    const submit = element("button", "inline-flex items-center justify-center rounded-full bg-slate-900 px-6 py-3 text-sm font-semibold text-white transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-60", "Lưu thay đổi");
    submit.type = "submit";
    actions.append(submit);
    form.append(feedback, actions);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const data = Object.fromEntries(new FormData(form).entries());
      submit.disabled = true;
      feedback.className = "text-sm text-slate-500";
      feedback.textContent = "Đang lưu thay đổi...";
      try {
        const updated = await onSave(data);
        this.renderProfile(updated, onSave, twoFactorActions);
        window.toast?.success("Đã cập nhật", "Thông tin hồ sơ đã được lưu.");
      } catch (error) {
        feedback.className = "text-sm text-red-600";
        feedback.textContent = error?.message || "Không thể lưu thông tin. Vui lòng thử lại.";
        submit.disabled = false;
      }
    });
    formCard.append(header, form);

    const accountCard = element("section", "rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8");
    accountCard.id = "profile-account";
    accountCard.append(
      element("h2", "text-lg font-semibold text-slate-900", "Thông tin tài khoản"),
      element("p", "mt-1 text-sm text-slate-500", "Thông tin hệ thống liên quan đến tài khoản TriAD của bạn."),
    );
    const details = element("div", "mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2");
    [
      ["Trạng thái email", profile.isVerified ? "Đã xác minh" : "Chưa xác minh"],
      ["Ngày tham gia", formatDate(profile.createdAt)],
      ["Vai trò", profile.role === "ADMIN" ? "Quản trị viên" : "Khách hàng"],
    ].forEach(([label, value]) => {
      const item = element("div", "rounded-2xl bg-slate-50 p-4");
      item.append(element("p", "text-xs font-medium text-slate-500", label), element("p", "mt-2 text-sm font-semibold text-slate-900", value));
      details.append(item);
    });
    accountCard.append(details);

    const securityCard = element("section", "profile-security-card rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8");
    securityCard.id = "profile-security";
    const securityHeader = element("div", "flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between");
    const securityIntro = element("div", "flex items-start gap-4");
    const securityIcon = element("span", "flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-blue-50 text-2xl text-blue-700");
    securityIcon.innerHTML = '<i class="ph ph-shield-check" aria-hidden="true"></i>';
    const securityCopy = element("div");
    securityIntro.append(securityIcon, securityCopy);
    securityCopy.append(
      element("h2", "text-lg font-semibold text-slate-900", "Bảo mật tài khoản"),
      element("p", "mt-1 max-w-xl text-sm leading-6 text-slate-500", "Tăng cường bảo vệ tài khoản bằng mã xác thực dùng một lần từ ứng dụng trên điện thoại."),
    );
    const securityStatus = element("span", profile.is2FAEnabled
      ? "inline-flex w-fit shrink-0 items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700"
      : "inline-flex w-fit shrink-0 items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-700",
      profile.is2FAEnabled ? "Đang bật" : "Chưa bật");
    const statusDot = element("span", profile.is2FAEnabled
      ? "h-2 w-2 rounded-full bg-emerald-500"
      : "h-2 w-2 rounded-full bg-amber-500");
    securityStatus.prepend(statusDot);
    securityHeader.append(securityIntro, securityStatus);
    securityCard.append(securityHeader);

    if (!profile.is2FAEnabled && typeof twoFactorActions.onEnableTwoFactor === "function") {
      const setup = element("div", "profile-security-setup mt-6 rounded-2xl border border-blue-100 bg-blue-50/60 p-5 sm:p-6");
      setup.append(
        element("h3", "text-sm font-semibold text-slate-900", "Bảo vệ tài khoản bằng xác thực hai lớp"),
        element("p", "mt-1 text-sm leading-6 text-slate-600", "Dùng Google Authenticator, Microsoft Authenticator hoặc ứng dụng TOTP tương thích để tạo mã đăng nhập."),
      );

      const setupFeedback = element("p", "mt-3 hidden text-sm");
      const setupButton = element("button", "mt-4 inline-flex min-h-11 items-center justify-center rounded-full bg-slate-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-60", "Thiết lập 2FA");
      setupButton.type = "button";
      setup.append(setupButton, setupFeedback);

      setupButton.addEventListener("click", async () => {
        setupButton.disabled = true;
        setupButton.textContent = "Đang tạo thông tin thiết lập...";
        setupFeedback.className = "mt-3 text-sm text-slate-600";
        setupFeedback.textContent = "Đang khởi tạo khóa xác thực an toàn...";

        try {
          const result = await twoFactorActions.onEnableTwoFactor();
          if (!result?.secret || !result?.otpauthUrl) {
            throw new Error("Máy chủ không trả về thông tin thiết lập 2FA hợp lệ.");
          }

          const instructions = element("div", "mt-4 space-y-3");
          const qrPanel = element("div", "flex flex-col items-center gap-2 rounded-xl border border-slate-200 bg-white p-4");
          const qrImage = element("img", "h-52 w-52 object-contain");
          qrImage.alt = "Mã QR thiết lập xác thực hai lớp";
          try {
            const { createTotpQrDataUrl } = await import("./TwoFactorQrCode.js");
            qrImage.src = await createTotpQrDataUrl(result.otpauthUrl);
            qrPanel.append(qrImage);
          } catch {
            qrPanel.append(element("p", "text-sm text-slate-600", "Không tải được bộ tạo QR. Bạn vẫn có thể nhập khóa thiết lập thủ công bên dưới."));
          }
          qrPanel.append(element("p", "text-xs text-slate-500", "Quét mã bằng ứng dụng xác thực trên điện thoại."));
          instructions.append(qrPanel);

          const secretPanel = element("div", "rounded-xl border border-slate-200 bg-white p-4");
          secretPanel.append(
            element("p", "text-xs font-semibold uppercase tracking-wide text-slate-500", "Khóa thiết lập thủ công"),
            element("p", "mt-2 break-all font-mono text-sm font-semibold tracking-wider text-slate-900", result.secret),
            element("p", "mt-2 text-xs leading-5 text-amber-700", "Không chia sẻ khóa này. TriAD sẽ không yêu cầu bạn gửi mã xác thực qua email hoặc tin nhắn."),
          );
          instructions.append(secretPanel);

          const verifyForm = element("form", "space-y-3 rounded-xl border border-slate-200 bg-white p-4");
          const codeLabel = element("label", "block text-sm font-medium text-slate-700", "Nhập mã 6 chữ số từ ứng dụng");
          const { wrapper: codeField, input: codeInput } = createOtpField({
            name: "totp",
            label: "Mã xác thực 6 chữ số",
          });
          codeLabel.append(codeField);
          const verifyButton = element("button", "inline-flex min-h-11 w-full items-center justify-center rounded-full bg-blue-700 px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60", "Xác nhận và bật 2FA");
          verifyButton.type = "submit";
          const verifyFeedback = element("p", "hidden text-sm");
          verifyForm.append(codeLabel, verifyButton, verifyFeedback);
          verifyForm.addEventListener("submit", async (event) => {
            event.preventDefault();
            const token = codeInput.value.trim();
            if (!/^\d{6}$/.test(token)) {
              verifyFeedback.className = "text-sm text-red-600";
              verifyFeedback.textContent = "Vui lòng nhập đúng mã gồm 6 chữ số.";
              return;
            }

            verifyButton.disabled = true;
            verifyFeedback.className = "text-sm text-slate-500";
            verifyFeedback.textContent = "Đang xác minh mã...";
            try {
              await twoFactorActions.onVerifyTwoFactor?.(token);
            } catch (error) {
              verifyFeedback.className = "text-sm text-red-600";
              verifyFeedback.textContent = error?.message || "Không thể xác minh mã. Vui lòng thử lại.";
              verifyButton.disabled = false;
            }
          });
          instructions.append(verifyForm);
          setup.append(instructions);
          setupFeedback.className = "mt-3 text-sm text-green-700";
          setupFeedback.textContent = "Đã tạo khóa. Hãy liên kết ứng dụng xác thực và xác minh mã để hoàn tất.";
          setupButton.remove();
        } catch (error) {
          setupFeedback.className = "mt-3 text-sm text-red-600";
          setupFeedback.textContent = error?.message || "Không thể khởi tạo 2FA. Vui lòng thử lại.";
          setupButton.disabled = false;
          setupButton.textContent = "Thử thiết lập lại";
        }
      });

      securityCard.append(setup);
    } else if (profile.is2FAEnabled) {
      const enabled = element("div", "profile-security-enabled mt-6 flex items-start gap-3 rounded-2xl border border-emerald-100 bg-emerald-50 p-5");
      const enabledIcon = element("span", "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-xl text-emerald-700");
      enabledIcon.innerHTML = '<i class="ph ph-check-circle" aria-hidden="true"></i>';
      const enabledCopy = element("div");
      enabledCopy.append(
        element("p", "text-sm font-semibold text-emerald-900", "Xác thực hai lớp đang hoạt động"),
        element("p", "mt-1 text-sm leading-6 text-emerald-800", "Tài khoản sẽ yêu cầu mã từ ứng dụng xác thực mỗi khi đăng nhập bằng mật khẩu."),
      );
      enabled.append(enabledIcon, enabledCopy);
      const disableButton = element("button", "profile-security-disable mt-1 inline-flex min-h-10 shrink-0 items-center justify-center rounded-xl border border-rose-200 bg-white px-4 py-2 text-sm font-semibold text-rose-700 transition hover:border-rose-300 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-60", "Tắt 2FA");
      disableButton.type = "button";
      enabled.append(disableButton);

      const disableForm = element("form", "profile-security-disable-form hidden");
      const disableHeading = element("div", "profile-disable-heading");
      const disableIcon = element("span", "profile-disable-icon");
      disableIcon.innerHTML = '<i class="ph ph-shield-warning" aria-hidden="true"></i>';
      const disableCopy = element("div");
      disableCopy.append(
        element("p", "profile-disable-title", "Xác nhận tắt xác thực hai lớp"),
        element("p", "profile-disable-description", "Nhập mã 6 chữ số hiện tại từ ứng dụng xác thực. Khóa 2FA đã liên kết sẽ bị xóa sau khi xác minh thành công."),
      );
      disableHeading.append(disableIcon, disableCopy);
      disableForm.append(disableHeading);
      const disableLabel = element("label", "profile-otp-label", "Mã xác thực hiện tại");
      const { wrapper: disableField, input: disableInput } = createOtpField({
        name: "disable-totp",
        label: "Mã xác thực gồm sáu chữ số để tắt xác thực hai lớp",
      });
      disableLabel.append(disableField);
      disableForm.append(disableLabel);
      const disableFeedback = element("p", "hidden text-sm");
      disableFeedback.id = "disable-2fa-feedback";
      const disableActions = element("div", "profile-disable-actions");
      const confirmDisable = element("button", "profile-disable-confirm inline-flex min-h-11 items-center justify-center px-5 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60", "Xác nhận tắt 2FA");
      confirmDisable.type = "submit";
      const cancelDisable = element("button", "profile-disable-cancel inline-flex min-h-11 items-center justify-center px-5 py-3 text-sm font-semibold", "Hủy");
      cancelDisable.type = "button";
      cancelDisable.addEventListener("click", () => {
        disableForm.classList.add("hidden");
        disableInput.value = "";
        disableInput.dispatchEvent(new Event("input"));
        disableFeedback.className = "hidden text-sm";
      });
      disableActions.append(confirmDisable, cancelDisable);
      disableForm.append(disableFeedback, disableActions);
      disableButton.addEventListener("click", () => {
        disableForm.classList.toggle("hidden");
        if (!disableForm.classList.contains("hidden")) disableInput.focus();
      });
      disableForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        const token = disableInput.value.trim();
        if (!/^\d{6}$/.test(token)) {
          disableFeedback.className = "text-sm text-rose-700";
          disableFeedback.textContent = "Vui lòng nhập đúng mã gồm 6 chữ số.";
          return;
        }
        confirmDisable.disabled = true;
        disableButton.disabled = true;
        disableFeedback.className = "text-sm text-slate-600";
        disableFeedback.textContent = "Đang xác minh và tắt 2FA...";
        try {
          await twoFactorActions.onDisableTwoFactor?.(token);
          window.toast?.success("Đã tắt 2FA", "Xác thực hai lớp đã được tắt.");
        } catch (error) {
          disableFeedback.className = "text-sm text-rose-700";
          disableFeedback.textContent = error?.status === 429
            ? "Bạn đã thử quá nhiều lần. Hãy đợi hết thời gian giới hạn rồi thử lại để bảo vệ tài khoản."
            : error?.message || "Không thể tắt 2FA. Vui lòng thử lại.";
          confirmDisable.disabled = false;
          disableButton.disabled = false;
        }
      });
      securityCard.append(enabled, disableForm);
    }

    const preferencesCard = element("section", "profile-preferences-card rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8");
    preferencesCard.id = "profile-preferences";
    preferencesCard.append(
      element("h2", "text-lg font-semibold text-slate-900", "Giao diện & chuyển động"),
      element("p", "mt-1 text-sm leading-6 text-slate-500", "Tùy chỉnh từng nhóm hiệu ứng. Thiết lập được lưu trên thiết bị này."),
    );
    const motionOptions = [
      ["pageTransitions", "Chuyển cảnh giữa các trang", "Hiệu ứng chuyển trang dạng cross-fade và shared transition."],
      ["navigationProgress", "Thanh tiến trình điều hướng", "Thanh tiến trình mảnh khi mở trang hoặc chuyển khu vực."],
      ["microInteractions", "Tương tác vi mô", "Hover, press, focus và phản hồi nút bấm."],
      ["loadingEffects", "Hiệu ứng tải dữ liệu", "Skeleton shimmer và trạng thái loading mềm."],
      ["revealAnimations", "Hiệu ứng xuất hiện nội dung", "Reveal và stagger nhẹ cho thẻ, danh sách và bảng."],
      ["overlayTransitions", "Hộp thoại & ngăn kéo", "Chuyển động mở/đóng modal, drawer và bảng chi tiết."],
      ["chartAnimations", "Biểu đồ & số liệu", "Hiệu ứng tăng trưởng cột biểu đồ và xuất hiện chỉ số."],
      ["dragDropAnimations", "Kéo thả & sắp xếp", "Phản hồi chuyển động khi kéo thẻ, đổi cột và thả mục."],
    ];
    const motionList = element("div", "profile-motion-options mt-5");
    const currentMotion = motionPreferences.getAll();
    motionOptions.forEach(([key, label, description]) => {
      const row = element("label", "profile-motion-option");
      const copy = element("span", "min-w-0");
      copy.append(
        element("span", "block text-sm font-semibold text-slate-800", label),
        element("span", "mt-1 block text-xs leading-5 text-slate-500", description),
      );
      const input = element("input", "profile-motion-toggle");
      input.type = "checkbox";
      input.name = key;
      input.checked = currentMotion[key];
      input.setAttribute("aria-label", label);
      input.addEventListener("change", () => {
        motionPreferences.setPreference(key, input.checked);
      });
      row.append(copy, input);
      motionList.append(row);
    });
    preferencesCard.append(motionList);
    preferencesCard.append(
      element("p", "mt-4 rounded-xl bg-slate-50 px-4 py-3 text-xs leading-5 text-slate-500", "TriAD vẫn ưu tiên cài đặt Giảm chuyển động (Reduce Motion) của hệ điều hành. Khi tùy chọn này bật, hiệu ứng chuyển động sẽ được tắt tự động."),
    );

    const panels = [formCard, accountCard, securityCard, preferencesCard];
    const tabs = [...sectionTabList.querySelectorAll('[role="tab"]')];
    panels.forEach((panel) => {
      panel.setAttribute("role", "tabpanel");
      panel.tabIndex = 0;
      panel.setAttribute(
        "aria-labelledby",
        `profile-tab-${panel.id.replace("profile-", "")}`,
      );
    });

    const activateSection = (panelId, focus = false) => {
      if (!panels.some((panel) => panel.id === panelId)) return;

      panels.forEach((panel) => {
        panel.hidden = panel.id !== panelId;
      });
      tabs.forEach((tab) => {
        const selected = tab.getAttribute("aria-controls") === panelId;
        tab.setAttribute("aria-selected", String(selected));
        tab.tabIndex = selected ? 0 : -1;
        tab.classList.toggle("is-active", selected);
        if (selected && focus) tab.focus();
      });
    };

    tabs.forEach((tab) => {
      tab.addEventListener("click", (event) => {
        event.preventDefault();
        const panelId = tab.getAttribute("aria-controls");
        activateSection(panelId);
        window.history.replaceState(null, "", `#${panelId}`);
      });
    });

    sectionTabList.addEventListener("keydown", (event) => {
      const currentIndex = tabs.indexOf(
        event.target?.closest?.('[role="tab"]'),
      );
      if (currentIndex < 0) return;

      let nextIndex = currentIndex;
      if (event.key === "ArrowDown" || event.key === "ArrowRight") {
        nextIndex = (currentIndex + 1) % tabs.length;
      } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
        nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
      } else if (event.key === "Home") {
        nextIndex = 0;
      } else if (event.key === "End") {
        nextIndex = tabs.length - 1;
      } else {
        return;
      }

      event.preventDefault();
      const nextTab = tabs[nextIndex];
      activateSection(nextTab.getAttribute("aria-controls"), true);
      window.history.replaceState(
        null,
        "",
        `#${nextTab.getAttribute("aria-controls")}`,
      );
    });

    main.append(...panels);
    layout.append(sidebar, main);
    this.container.replaceChildren(layout);

    const requestedSection = window.location.hash.slice(1);
    activateSection(
      panels.some((panel) => panel.id === requestedSection)
        ? requestedSection
        : "profile-personal",
    );
  }
}
