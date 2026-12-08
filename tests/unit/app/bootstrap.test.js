import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { bootstrap } from "../../../src/app/bootstrap.js";
import { App } from "../../../src/app/app.js";

vi.mock("../../../src/shared/utils/loader.js", () => ({
  loadComponents: vi.fn().mockResolvedValue([{ success: true }]),
}));

vi.mock("../../../src/app/HeaderNavigationService.js", () => ({
  initHeaderNavigation: vi.fn(),
}));

vi.mock("../../../src/app/HeaderService.js", () => ({
  initHeaderScroll: vi.fn(),
}));

vi.mock("../../../src/app/services/ScrollRevealService.js", () => ({
  initScrollReveal: vi.fn(),
}));

vi.mock("../../../src/core/services/Logger.js", () => ({
  Logger: {
    info: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
  },
}));

vi.mock("../../../src/modules/toast/ToastService.js", () => ({
  toast: { info: vi.fn(), error: vi.fn() },
}));

vi.mock("../../../src/modules/notification/index.js", () => ({
  notificationController: { reinit: vi.fn() },
}));

vi.mock("../../../src/modules/auth/AuthService.js", () => ({
  authService: { restoreCsrfToken: vi.fn().mockResolvedValue(undefined) },
}));

vi.mock("../../../src/core/di/container.js", () => ({
  Container: vi.fn().mockImplementation(function () {
    this.register = vi.fn();
    this.get = vi.fn((key) =>
      key === "adminController"
        ? { init: vi.fn().mockResolvedValue(undefined) }
        : {},
    );
  }),
}));

vi.mock("../../../src/core/services/EventBus.js", () => ({
  EventBus: vi.fn(),
  eventBus: { on: vi.fn(), emit: vi.fn() },
}));

vi.mock("../../../src/core/services/Storage.js", () => ({
  StorageService: vi.fn(),
}));

vi.mock("../../../src/modules/cart/CartController.js", () => ({
  CartController: vi.fn(),
}));
const { productInitMock } = vi.hoisted(() => ({
  productInitMock: vi.fn(),
}));

vi.mock(
  "../../../src/modules/products/controllers/ProductsController.js",
  () => ({
    ProductsController: vi.fn().mockImplementation(function () {
      this.init = productInitMock;
    }),
  }),
);
vi.mock("../../../src/modules/modal/ModalController.js", () => ({
  ModalController: vi.fn(),
}));
vi.mock("../../../src/modules/checkout/CheckoutController.js", () => ({
  CheckoutController: vi.fn(),
}));
vi.mock("../../../src/modules/blog/BlogController.js", () => ({
  BlogController: vi.fn(),
}));
vi.mock("../../../src/modules/reviews/ReviewsController.js", () => ({
  ReviewsController: vi.fn(),
}));

vi.mock("../../../src/modules/admin/AdminController.js", () => ({
  AdminController: vi.fn(),
}));

vi.mock("../../../src/modules/admin/AdminProductController.js", () => ({
  AdminProductController: vi.fn().mockImplementation(function () {
    this.init = vi.fn().mockResolvedValue(undefined);
  }),
}));
vi.mock("../../../src/modules/admin/AdminManagementController.js", () => ({
  AdminManagementController: vi.fn().mockImplementation(function () {
    this.init = vi.fn().mockResolvedValue(undefined);
  }),
}));
vi.mock(
  "../../../src/modules/products/repositories/ProductsRepository.js",
  () => ({
    ProductsRepository: vi.fn(),
  }),
);
vi.mock("../../../src/modules/products/services/ProductsService.js", () => ({
  ProductsService: vi.fn(),
}));
vi.mock("../../../src/modules/products/renderers/ProductsRenderer.js", () => ({
  ProductsRenderer: vi.fn(),
}));

vi.mock("../../../src/modules/fly-to-cart/FlyToCartService.js", () => ({
  flyToCart: { fly: vi.fn() },
}));

vi.mock("../../../src/app/services/RouterService.js", () => ({
  RouterService: vi.fn().mockImplementation(function () {
    this.fixHeaderLinks = vi.fn();
    this.fixContentLinks = vi.fn();
  }),
}));

vi.mock("../../../src/app/services/UIService.js", () => ({
  UIService: vi.fn(),
}));

vi.mock("../../../src/app/services/KeyboardService.js", () => ({
  KeyboardService: vi.fn(),
}));

vi.mock("../../../src/app/services/ErrorHandler.js", () => ({
  ErrorHandler: vi.fn(),
}));

describe("bootstrap", () => {
  let loadComponentsMock;
  let initHeaderNavigationMock;
  let initHeaderScrollMock;
  let initScrollRevealMock;
  let LoggerMock;
  let RouterServiceMock;
  let UIServiceMock;
  let KeyboardServiceMock;
  let ErrorHandlerMock;

  beforeEach(async () => {
    const { loadComponents } =
      await import("../../../src/shared/utils/loader.js");
    loadComponentsMock = loadComponents;
    const { initHeaderNavigation } =
      await import("../../../src/app/HeaderNavigationService.js");
    initHeaderNavigationMock = initHeaderNavigation;
    const { initHeaderScroll } =
      await import("../../../src/app/HeaderService.js");
    initHeaderScrollMock = initHeaderScroll;
    const { initScrollReveal } =
      await import("../../../src/app/services/ScrollRevealService.js");
    initScrollRevealMock = initScrollReveal;
    const { Logger } = await import("../../../src/core/services/Logger.js");
    LoggerMock = Logger;
    const { RouterService } =
      await import("../../../src/app/services/RouterService.js");
    RouterServiceMock = RouterService;
    const { UIService } =
      await import("../../../src/app/services/UIService.js");
    UIServiceMock = UIService;
    const { KeyboardService } =
      await import("../../../src/app/services/KeyboardService.js");
    KeyboardServiceMock = KeyboardService;
    const { ErrorHandler } =
      await import("../../../src/app/services/ErrorHandler.js");
    ErrorHandlerMock = ErrorHandler;

    document.body.innerHTML = `
      <div id="header-container"></div>
      <div id="page-content"></div>
      <div id="footer-container"></div>
      <div id="toast-container"></div>
      <div id="cart-drawer-container"></div>
      <div id="product-modal-container"></div>
      <div id="checkout-modal-container"></div>
      <div id="success-modal-container"></div>
      <div id="cart-overlay"></div>
      <span id="cart-badge"></span>
      <button id="cart-icon-btn"></button>
      <button id="checkout-btn"></button>
      <input id="search-input">
      <div id="search-suggestion" class="hidden"></div>
      <div id="product-grid"></div>
    `;

    loadComponentsMock.mockReset();
    loadComponentsMock.mockResolvedValue([{ success: true }]);
    productInitMock.mockReset().mockResolvedValue(undefined);
    initHeaderNavigationMock.mockClear();
    initHeaderScrollMock.mockClear();
    initScrollRevealMock.mockClear();
    LoggerMock.info.mockClear();
    LoggerMock.error.mockClear();
    RouterServiceMock.mockClear();
    UIServiceMock.mockClear();
    KeyboardServiceMock.mockClear();
    ErrorHandlerMock.mockClear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it("should call loadComponents with correct components for home page", async () => {
    Object.defineProperty(window, "location", {
      value: { pathname: "/" },
      writable: true,
      configurable: true,
    });

    await bootstrap();

    expect(loadComponentsMock).toHaveBeenCalled();
    const componentsArg = loadComponentsMock.mock.calls[0][0];
    expect(componentsArg).toContainEqual(
      expect.objectContaining({ elementId: "header-container" }),
    );
    expect(componentsArg).toContainEqual(
      expect.objectContaining({ elementId: "hero-container" }),
    );
    expect(componentsArg).toContainEqual(
      expect.objectContaining({ elementId: "about-container" }),
    );
    expect(componentsArg).toContainEqual(
      expect.objectContaining({ elementId: "features-container" }),
    );
  });

  it("normalizes header links immediately when the header component is inserted", async () => {
    loadComponentsMock.mockImplementation(async (components) => {
      const header = components.find(({ elementId }) => elementId === "header-container");
      expect(header).toEqual(expect.objectContaining({ callback: expect.any(Function) }));

      header.callback();

      expect(RouterServiceMock.mock.instances[0].fixHeaderLinks).toHaveBeenCalledTimes(1);
      return [{ success: true }];
    });

    await bootstrap();
  });
  it("creates the shared auth modal mount point on pages that omit it", async () => {
    Object.defineProperty(window, "location", {
      value: { pathname: "/pages/contact.html" },
      writable: true,
      configurable: true,
    });

    expect(document.getElementById("auth-modal-container")).toBeNull();

    await bootstrap();

    expect(document.getElementById("auth-modal-container")).not.toBeNull();
    expect(loadComponentsMock).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          elementId: "auth-modal-container",
          filePath: "../pages/auth-modal.html",
        }),
      ]),
    );
  });

  it("should handle index.html pathname correctly", async () => {
    Object.defineProperty(window, "location", {
      value: { pathname: "/index.html" },
      writable: true,
      configurable: true,
    });

    await bootstrap();

    expect(initHeaderNavigationMock).toHaveBeenCalledWith("home");
  });

  it("should fallback to home page when pathname is unknown", async () => {
    Object.defineProperty(window, "location", {
      value: { pathname: "/pages/unknown-page.html" },
      writable: true,
      configurable: true,
    });

    await bootstrap();

    expect(initHeaderNavigationMock).toHaveBeenCalledWith("home");
  });

  it("should call initHeaderNavigation with correct page for about page", async () => {
    Object.defineProperty(window, "location", {
      value: { pathname: "/pages/about.html" },
      writable: true,
      configurable: true,
    });

    await bootstrap();

    expect(initHeaderNavigationMock).toHaveBeenCalledWith("about");
  });

  it("should call initHeaderScroll and initScrollReveal", async () => {
    await bootstrap();
    expect(initHeaderScrollMock).toHaveBeenCalled();
    expect(initScrollRevealMock).toHaveBeenCalled();
  });

  it("should log info on success", async () => {
    await bootstrap();
    expect(LoggerMock.info).toHaveBeenCalledWith(
      "Bootstrapping TriAD Application...",
    );
    expect(LoggerMock.info).toHaveBeenCalledWith("Bootstrap complete!");
  });

  it("should stop bootstrap and show an error when a component fails to load", async () => {
    loadComponentsMock.mockResolvedValue([
      { success: true, filePath: "../components/header.html" },
      { success: false, filePath: "../components/footer.html" },
    ]);
    const { toast } = await import("../../../src/modules/toast/ToastService.js");
    const { ProductsController } = await import(
      "../../../src/modules/products/controllers/ProductsController.js"
    );

    await bootstrap();

    expect(toast.error).toHaveBeenCalledWith(
      "Không thể tải ứng dụng",
      "Một số thành phần chưa tải được. Vui lòng tải lại trang.",
    );
    expect(ProductsController).not.toHaveBeenCalled();
    expect(LoggerMock.error).toHaveBeenCalledWith(
      "Bootstrap failed:",
      expect.objectContaining({
        message: "Failed to load components: ../components/footer.html",
      }),
    );
  });

  it("should handle errors and log error", async () => {
    loadComponentsMock.mockRejectedValue(new Error("Load error"));
    const { toast } = await import("../../../src/modules/toast/ToastService.js");

    await bootstrap();

    expect(LoggerMock.error).toHaveBeenCalledWith(
      "Bootstrap failed:",
      expect.any(Error),
    );
    expect(toast.error).toHaveBeenCalledWith(
      "Không thể tải ứng dụng",
      "Một số thành phần chưa tải được. Vui lòng tải lại trang.",
    );
  });

  it("initializes the app without waiting for the products API", async () => {
    let resolveProducts;
    productInitMock.mockReturnValue(
      new Promise((resolve) => {
        resolveProducts = resolve;
      }),
    );
    const appInitSpy = vi.spyOn(App.prototype, "init");

    await bootstrap();

    expect(productInitMock).toHaveBeenCalledOnce();
    expect(appInitSpy).toHaveBeenCalledOnce();
    expect(window.authController).toBeDefined();

    resolveProducts();
    await Promise.resolve();
  });

  it("keeps the app initialized if product controller initialization rejects", async () => {
    productInitMock.mockRejectedValue(
      new Error("Unexpected products initialization failure"),
    );

    await bootstrap();
    await Promise.resolve();

    expect(window.authController).toBeDefined();
    expect(LoggerMock.error).toHaveBeenCalledWith(
      "Failed to initialize products:",
      expect.any(Error),
    );
  });

  it("should instantiate services and app", async () => {
    await bootstrap();
    expect(window.cartController).toBeDefined();
    expect(window.productsController).toBeDefined();
    expect(window.modalController).toBeDefined();
    expect(window.checkoutController).toBeDefined();
  });

  it("does not load admin controllers on storefront pages", async () => {
    Object.defineProperty(window, "location", {
      value: { pathname: "/" },
      writable: true,
      configurable: true,
    });

    await bootstrap();

    const { AdminController } =
      await import("../../../src/modules/admin/AdminController.js");
    const { AdminProductController } =
      await import("../../../src/modules/admin/AdminProductController.js");
    const { AdminManagementController } =
      await import("../../../src/modules/admin/AdminManagementController.js");

    expect(AdminController).not.toHaveBeenCalled();
    expect(AdminProductController).not.toHaveBeenCalled();
    expect(AdminManagementController).not.toHaveBeenCalled();
  });

  it("initializes admin management only on its page", async () => {
    const { AdminManagementController } =
      await import("../../../src/modules/admin/AdminManagementController.js");
    Object.defineProperty(window, "location", {
      value: { pathname: "/pages/admin-management.html" },
      writable: true,
      configurable: true,
    });

    await bootstrap();

    const instance = AdminManagementController.mock.instances.at(-1);
    expect(instance.init).toHaveBeenCalledOnce();
  });

  it("initializes the admin dashboard controller on its page", async () => {
    const { Container } = await import("../../../src/core/di/container.js");
    Object.defineProperty(window, "location", {
      value: { pathname: "/pages/admin-dashboard.html" },
      writable: true,
      configurable: true,
    });

    await bootstrap();

    const container = Container.mock.instances.at(-1);
    expect(container.get).toHaveBeenCalledWith("adminController");
  });

  it("initializes the admin products controller on its page", async () => {
    const { AdminProductController } =
      await import("../../../src/modules/admin/AdminProductController.js");
    Object.defineProperty(window, "location", {
      value: { pathname: "/pages/admin-products.html" },
      writable: true,
      configurable: true,
    });

    await bootstrap();

    const instance = AdminProductController.mock.instances.at(-1);
    expect(instance.init).toHaveBeenCalledOnce();
  });

  it.each([
    ["/pages/admin-dashboard.html", "admin-dashboard-container", "../pages/admin-dashboard-content.html"],
    ["/pages/admin-products.html", "admin-products-container", "../pages/admin-products-content.html"],
    ["/pages/order-history.html", "orders-content", "../pages/order-history-content.html"],
    ["/pages/order-detail.html", "orders-content", "../pages/order-detail-content.html"],
  ])("loads the expected page partial for %s", async (pathname, elementId, filePath) => {
    Object.defineProperty(window, "location", {
      value: { pathname },
      writable: true,
      configurable: true,
    });

    await bootstrap();

    const componentsArg = loadComponentsMock.mock.calls[0][0];
    expect(componentsArg).toContainEqual(
      expect.objectContaining({ elementId, filePath }),
    );
  });
});

describe("bootstrap page-specific initialization", () => {
  it("initializes the admin dashboard only on its page", async () => {
    Object.defineProperty(window, "location", {
      value: { pathname: "/pages/admin-dashboard.html" },
      writable: true,
      configurable: true,
    });
    await bootstrap();
  });

  it("initializes admin products only on its page", async () => {
    Object.defineProperty(window, "location", {
      value: { pathname: "/pages/admin-products.html" },
      writable: true,
      configurable: true,
    });
    await bootstrap();
  });
});
