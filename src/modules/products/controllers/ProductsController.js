import { DomUtils } from "../../../core/utils/DomUtils.js";
import { EVENTS } from "../../../shared/constants/Events.js";

export class ProductsController {
  /**
   * @param {ProductsService} service
   * @param {ProductsRenderer} renderer
   * @param {EventBus} eventBus
   */
  constructor(service, renderer, eventBus) {
    this.service = service;
    this.renderer = renderer;
    this.eventBus = eventBus;
    this.isLoading = false;

    this.setupEventListeners();
    // Không gọi service.load() ở đây nữa vì giờ nó là bất đồng bộ (gọi API
    // thật). Nơi khởi tạo controller (bootstrap.js) phải `await controller.init()`.
  }

  /** Gọi ngay sau khi khởi tạo controller, trước khi hiển thị trang. */
  async init() {
    try {
      await this.service.load();
    } catch (error) {
      console.error("Failed to load products:", error);
      this.renderer.renderError?.(error);
    }
  }

  setupEventListeners() {
    this.eventBus.on(EVENTS.PRODUCTS_FILTERED, (data) => {
      const items = this.service.getCurrentPage();
      this.renderer.render(items, data.total);
    });

    this.eventBus.on(EVENTS.PRODUCTS_LOADING, (data) => {
      this.renderer.setLoading?.(data.loading);
    });

    this.setupSearch();
    this.setupSort();
    this.setupPriceFilter();
    this.setupReset();
    this.setupLoadMore();
    this.setupProductActions();
  }

  setupSearch() {
    const input = this.renderer.searchInput;
    if (!input) return;

    this._debouncedSearch = DomUtils.debounce((value) => {
      this.service.updateFilters({ keyword: value.trim() }).catch((error) => {
        console.error("Search failed:", error);
      });
    }, 300);

    input.addEventListener("input", (e) => {
      const keyword = e.target.value.trim();
      input.removeAttribute("aria-activedescendant");
      this._debouncedSearch(keyword);

      const results = this.service.products
        .filter((p) => p.matchesKeyword(keyword))
        .sort((a, b) => {
          const nameA = String(a.name ?? "").toLowerCase();
          const nameB = String(b.name ?? "").toLowerCase();
          const kw = String(keyword ?? "").toLowerCase();
          if (nameA.startsWith(kw) && !nameB.startsWith(kw)) return -1;
          if (!nameA.startsWith(kw) && nameB.startsWith(kw)) return 1;
          return 0;
        })
        .slice(0, 5);

      this.renderer.renderSuggestions(keyword, results, (id) => {
        const product = this.service.getProductById(id);
        if (product) {
          this.service.updateFilters({ keyword: product.name }).catch(() => {});
          if (this.renderer.searchInput) {
            this.renderer.searchInput.value = product.name;
            this.renderer.searchInput.setAttribute("aria-expanded", "false");
            this.renderer.searchInput.removeAttribute("aria-activedescendant");
          }
          document.getElementById("search-suggestion")?.classList.add("hidden");
        }
      });
    });

    input.addEventListener("keydown", (event) => {
      const container = document.getElementById("search-suggestion");
      const options = Array.from(
        container?.querySelectorAll('[role="option"]') ?? [],
      );

      if (event.key === "Escape") {
        if (!container || container.classList.contains("hidden")) return;
        event.preventDefault();
        container.classList.add("hidden");
        input.setAttribute("aria-expanded", "false");
        input.removeAttribute("aria-activedescendant");
        options.forEach((option) =>
          option.setAttribute("aria-selected", "false"),
        );
        return;
      }

      if (
        options.length === 0 ||
        !container ||
        container.classList.contains("hidden")
      ) {
        return;
      }

      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const currentIndex = options.findIndex(
          (option) => option.getAttribute("aria-selected") === "true",
        );
        const direction = event.key === "ArrowDown" ? 1 : -1;
        const nextIndex =
          currentIndex === -1
            ? direction === 1
              ? 0
              : options.length - 1
            : (currentIndex + direction + options.length) % options.length;

        options.forEach((option, index) => {
          const isActive = index === nextIndex;
          option.setAttribute("aria-selected", String(isActive));
          if (isActive) {
            input.setAttribute("aria-activedescendant", option.id);
            option.scrollIntoView?.({ block: "nearest" });
          }
        });
        return;
      }

      if (event.key === "Enter") {
        const activeOption = options.find(
          (option) => option.getAttribute("aria-selected") === "true",
        );
        if (activeOption) {
          event.preventDefault();
          activeOption.click();
        }
      }
    });
  }

  setupSort() {
    const select = this.renderer.sortSelect;
    if (!select) return;
    select.addEventListener("change", (e) => {
      this.service.updateFilters({ sort: e.target.value }).catch((error) => {
        console.error("Sort failed:", error);
      });
    });
  }

  setupPriceFilter() {
    const slider = this.renderer.priceSlider;
    if (!slider) return;
    this._debouncedPriceFilter = DomUtils.debounce((value) => {
      this.service.updateFilters({ maxPrice: value }).catch((error) => {
        console.error("Filter failed:", error);
      });
    }, 300);

    slider.addEventListener("input", (e) => {
      const value = Number(e.target.value);
      this.renderer.updatePriceDisplay(value);
      this._debouncedPriceFilter(value);
    });
  }

  setupReset() {
    const button = this.renderer.resetButton;
    if (!button) return;
    button.addEventListener("click", () => {
      this.resetFilters();
    });
  }

  setupLoadMore() {
    const container = this.renderer.loadMoreContainer;
    if (!container) return;

    if ("IntersectionObserver" in window) {
      const observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (
              entry.isIntersecting &&
              !container.classList.contains("hidden")
            ) {
              this.loadMore();
            }
          });
        },
        { threshold: 0.1 },
      );
      observer.observe(container);
    }

    const button = container.querySelector("#load-more-btn");
    if (button) {
      button.addEventListener("click", () => this.loadMore());
    }
  }

  setupProductActions() {
    document.addEventListener("click", (e) => {
      const target = e.target.closest("[data-action]");
      if (!target) return;

      const action = target.dataset.action;
      // Backend dùng UUID (string) làm product id, KHÔNG được ép Number() nữa.
      const id = target.dataset.id;

      if (action === "add-to-cart") {
        e.stopPropagation();
        const product = this.service.getProductById(id);
        if (product && window.cartController) {
          const img = target.closest(".product-card")?.querySelector("img");
          window.cartController.addToCart(product, 1, img);
        }
      } else if (action === "open-modal") {
        if (window.modalController) {
          window.modalController.open(id);
        }
      }
    });
  }

  async loadMore() {
    if (this.isLoading) return;
    if (!this.service.hasMore) return;
    this.isLoading = true;
    try {
      const newItems = await this.service.loadMore();
      this.renderer.append(newItems);
    } catch (error) {
      console.error("Load more failed:", error);
    } finally {
      this.isLoading = false;
    }
  }

  async resetFilters() {
    this._debouncedSearch?.cancel();
    this._debouncedPriceFilter?.cancel();

    if (this.renderer.searchInput) this.renderer.searchInput.value = "";
    if (this.renderer.sortSelect) this.renderer.sortSelect.value = "default";
    if (this.renderer.priceSlider) {
      this.renderer.priceSlider.value = 10_000_000;
      this.renderer.updatePriceDisplay(10_000_000);
    }
    const container = document.getElementById("search-suggestion");
    if (container) {
      container.classList.add("hidden");
      container.innerHTML = "";
    }
    try {
      await this.service.resetFilters();
    } catch (error) {
      console.error("Reset filters failed:", error);
    }
  }

  getProduct(id) {
    return this.service.getProductById(id);
  }
}
