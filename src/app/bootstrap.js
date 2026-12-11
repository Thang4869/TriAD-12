import { loadComponents } from "../shared/utils/loader.js";
import { Logger } from "../core/services/Logger.js";
import { App } from "./app.js";
import { initHeaderNavigation } from "./HeaderNavigationService.js";
import { RouterService } from "./services/RouterService.js";
import { UIService } from "./services/UIService.js";
import { KeyboardService } from "./services/KeyboardService.js";
import { DialogAccessibilityService } from "./services/DialogAccessibilityService.js";
import { ErrorHandler } from "./services/ErrorHandler.js";
import { toast } from "../modules/toast/ToastService.js";
import { notificationController } from "../modules/notification/index.js";
import { Container } from "../core/di/container.js";
import { EventBus } from "../core/services/EventBus.js";
import { StorageService } from "../core/services/Storage.js";

import { CartController } from "../modules/cart/CartController.js";
import { ProductsController } from "../modules/products/controllers/ProductsController.js";
import { ModalController } from "../modules/modal/ModalController.js";
import { CheckoutController } from "../modules/checkout/CheckoutController.js";
import { BlogController } from "../modules/blog/BlogController.js";
import { ReviewsController } from "../modules/reviews/ReviewsController.js";
import { OrdersController } from "../modules/orders/OrdersController.js";
import { ProfileController } from "../modules/profile/ProfileController.js";

import { ProductsRepository } from "../modules/products/repositories/ProductsRepository.js";
import { ProductsService } from "../modules/products/services/ProductsService.js";
import { ProductsRenderer } from "../modules/products/renderers/ProductsRenderer.js";
import { authService } from "../modules/auth/AuthService.js";

function getCurrentPage() {
  const pathname = window.location.pathname;
  const filename = pathname.split("/").pop();
  if (!filename || filename === "index.html") return "home";
  const page = filename.replace(".html", "");
  const pageMap = {
    about: "about",
    products: "products",
    blog: "blog",
    "blog-detail": "blog-detail",
    reviews: "reviews",
    location: "location",
    contact: "contact",
    support: "support",
    "admin-dashboard": "admin-dashboard",
    "admin-products": "admin-products",
    "admin-management": "admin-management",
    "admin-support": "admin-support",
    "admin-agents": "admin-agents",
    "order-history": "order-history",
    profile: "profile",
    "order-detail": "order-detail",
  };
  return pageMap[page] || "home";
}

function getRootPath() {
  const pathname = window.location.pathname;
  if (pathname.includes("/pages/")) return "../";
  return "./";
}

function getComponentsForPage(page, router) {
  const root = getRootPath();
  const sharedComponents = [
    {
      elementId: "header-container",
      filePath: `${root}components/header.html`,
      callback: () => router.fixHeaderLinks(),
    },
    {
      elementId: "footer-container",
      filePath: `${root}components/footer.html`,
    },
    {
      elementId: "cart-drawer-container",
      filePath: `${root}pages/cart-drawer.html`,
      optional: true,
    },
    {
      elementId: "product-modal-container",
      filePath: `${root}pages/product-modal.html`,
      optional: true,
    },
    {
      elementId: "checkout-modal-container",
      filePath: `${root}pages/checkout-modal.html`,
      optional: true,
    },
    {
      elementId: "success-modal-container",
      filePath: `${root}pages/success-modal.html`,
      optional: true,
    },
    {
      elementId: "auth-modal-container",
      filePath: `${root}pages/auth-modal.html`,
    },
  ];

  const pageComponents = {
    home: [
      {
        elementId: "hero-container",
        filePath: `${root}pages/hero-content.html`,
        skipIfPresent: true,
      },
      {
        elementId: "about-container",
        filePath: `${root}pages/about-preview-content.html`,
      },
      {
        elementId: "features-container",
        filePath: `${root}pages/features-content.html`,
      },
    ],
    about: [
      {
        elementId: "about-content",
        filePath: `${root}pages/about-content.html`,
      },
    ],
    products: [
      {
        elementId: "products-container",
        filePath: `${root}pages/products-content.html`,
      },
    ],
    blog: [
      {
        elementId: "blog-container",
        filePath: `${root}pages/blog-content.html`,
      },
    ],
    "blog-detail": [
      {
        elementId: "blog-detail-container",
        filePath: `${root}pages/blog-detail-content.html`,
      },
    ],
    reviews: [
      {
        elementId: "reviews-container",
        filePath: `${root}pages/reviews-content.html`,
      },
    ],
    location: [
      {
        elementId: "location-container",
        filePath: `${root}pages/location-content.html`,
      },
    ],
    contact: [
      {
        elementId: "contact-content",
        filePath: `${root}pages/contact-content.html`,
      },
    ],
    support: [
      {
        elementId: "support-content",
        filePath: `${root}pages/support-content.html`,
      },
    ],
    "admin-dashboard": [
      {
        elementId: "admin-dashboard-container",
        filePath: `${root}pages/admin-dashboard-content.html`,
      },
    ],
    "admin-products": [
      {
        elementId: "admin-products-container",
        filePath: `${root}pages/admin-products-content.html`,
      },
    ],
    "admin-management": [
      {
        elementId: "admin-management-container",
        filePath: `${root}pages/admin-management-content.html`,
      },
    ],
    "admin-support": [
      {
        elementId: "admin-support-container",
        filePath: `${root}pages/admin-support-content.html`,
      },
    ],
    "admin-agents": [
      {
        elementId: "admin-agents-container",
        filePath: `${root}pages/admin-agents-content.html`,
      },
    ],
    profile: [
      {
        elementId: "profile-content",
        filePath: `${root}pages/profile-content.html`,
      },
    ],
    "order-history": [
      {
        elementId: "orders-content",
        filePath: `${root}pages/order-history-content.html`,
      },
    ],
    "order-detail": [
      {
        elementId: "orders-content",
        filePath: `${root}pages/order-detail-content.html`,
      },
    ],
  };

  const pageSpecific = pageComponents[page];
  return [...sharedComponents, ...pageSpecific];
}

export async function bootstrap() {
  Logger.info("Bootstrapping TriAD Application...");
  try {
    await authService.restoreCsrfToken();
    const currentPage = getCurrentPage();
    const router = new RouterService();
    const components = getComponentsForPage(currentPage, router);

    // Auth modal is shared by every page, including legacy page shells that
    // do not declare its mount point in their HTML.
    if (!document.getElementById("auth-modal-container")) {
      const authModalContainer = document.createElement("div");
      authModalContainer.id = "auth-modal-container";
      document.body.append(authModalContainer);
    }

    const results = await loadComponents(components);
    const failed = results.filter(({ success }) => !success);

    if (failed.length > 0) {
      throw new Error(
        `Failed to load components: ${failed
          .map(({ filePath }) => filePath)
          .join(", ")}`,
      );
    }

    setTimeout(() => {
      notificationController.reinit();
    }, 100);

    const container = new Container();
    container.register(
      "dialogAccessibilityService",
      new DialogAccessibilityService(),
    );
    container.register("eventBus", new EventBus());
    container.register("storage", new StorageService());

    // ProductsRepository giờ gọi API thật (xem shared/services/api.service.js),
    // không còn cần Storage/localStorage nữa.
    const productsRepository = new ProductsRepository();
    const productsService = new ProductsService(
      productsRepository,
      container.get("eventBus"),
    );
    const productsRenderer = new ProductsRenderer();
    const productsController = new ProductsController(
      productsService,
      productsRenderer,
      container.get("eventBus"),
    );
    // Khởi chạy tải sản phẩm nền để API không chặn các chức năng còn lại.
    // Controller và event listeners đã sẵn sàng trước khi dữ liệu được tải.
    void productsController.init().catch((error) => {
      Logger.error("Failed to initialize products:", error);
    });

    container.register("productsRepository", productsRepository);
    container.register("productsService", productsService);
    container.register("productsRenderer", productsRenderer);
    container.register("productsController", productsController);

    container.register("cartController", new CartController());
    container.register("modalController", new ModalController());
    container.register("checkoutController", new CheckoutController());
    container.register("blogController", new BlogController());
    container.register("reviewsController", new ReviewsController());
    if (currentPage === "admin-dashboard") {
      const { AdminController } =
        await import("../modules/admin/AdminController.js");
      container.register("adminController", new AdminController());
    }

    const uiService = new UIService(container.get("cartController"));
    const keyboardService = new KeyboardService(
      container.get("cartController"),
      container.get("modalController"),
      container.get("checkoutController"),
    );
    const errorHandler = new ErrorHandler(toast);

    const app = new App({
      container,
      routerService: router,
      uiService,
      keyboardService,
      errorHandler,
    });
    await app.init();

    router.fixHeaderLinks();
    router.fixContentLinks();
    if (currentPage === "admin-dashboard") {
      await container.get("adminController").init();
    }
    if (currentPage === "admin-products") {
      const { AdminProductController } =
        await import("../modules/admin/AdminProductController.js");
      await new AdminProductController().init();
    }
    if (currentPage === "admin-support") {
      const { AdminSupportController } =
        await import("../modules/support/AdminSupportController.js");
      await new AdminSupportController().init();
    }
    if (currentPage === "admin-agents") {
      const { AdminSupportAgentController } =
        await import("../modules/support/AdminSupportAgentController.js");
      await new AdminSupportAgentController().init();
    }
    if (currentPage === "admin-management") {
      const { AdminManagementController } =
        await import("../modules/admin/AdminManagementController.js");
      await new AdminManagementController().init();
    }
    if (currentPage === "support") {
      const { SupportController } =
        await import("../modules/support/SupportController.js");
      new SupportController().init();
    }
    if (currentPage === "profile") {
      await new ProfileController().init();
    }
    if (currentPage === "order-history" || currentPage === "order-detail") {
      await new OrdersController().init();
    }
    initHeaderNavigation(currentPage);

    const { initScrollReveal } =
      await import("./services/ScrollRevealService.js");
    initScrollReveal();

    const { initHeaderScroll } = await import("./HeaderService.js");
    initHeaderScroll();

    Logger.info("Bootstrap complete!");
  } catch (error) {
    Logger.error("Bootstrap failed:", error);
    toast.error(
      "Không thể tải ứng dụng",
      "Một số thành phần chưa tải được. Vui lòng tải lại trang.",
    );
  }
}
