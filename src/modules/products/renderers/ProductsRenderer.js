import { BaseRenderer } from "../../../core/base/BaseRenderer.js";
import { formatPrice } from "../../../shared/utils/helpers.js";
import { Logger } from "../../../core/services/Logger.js";
import { getSafeImageUrl } from "../../../shared/utils/media.js";

const HTML_ESCAPES = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

function escapeHTML(value) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (character) => HTML_ESCAPES[character],
  );
}

function imageAttribute(value) {
  const safeUrl = getSafeImageUrl(value, { allowAttributeCharacters: true });
  return safeUrl ? 'src="' + escapeHTML(safeUrl) + '"' : "";
}

export class ProductsRenderer extends BaseRenderer {
  constructor() {
    super("product-grid");
    this.countElement = document.getElementById("product-count");
    this.loadMoreContainer = document.getElementById("load-more-container");
    this.searchInput = document.getElementById("search-input");
    this.sortSelect = document.getElementById("sort-select");
    this.priceSlider = document.getElementById("price-slider");
    this.priceValue = document.getElementById("price-value");
    this.resetButton = document.getElementById("reset-filter");
    this.findContainer();
  }

  render(products, totalCount = null) {
    if (!this.findContainer()) {
      Logger.debug("Product grid not found");
      return;
    }

    if (products.length === 0) {
      this.renderEmpty();
      this.updateCount(0);
      this.updateLoadMore(false);
      return;
    }

    this.container.innerHTML = "";
    products.forEach((product) => {
      const card = this.createProductCard(product);
      if (card) {
        this.container.appendChild(card);
      }
    });

    this.updateCount(totalCount ?? products.length);
    this.updateLoadMore(products.length < (totalCount ?? products.length));
  }

  append(products) {
    if (!this.findContainer()) return;
    if (products.length === 0) return;

    products.forEach((product) => {
      const card = this.createProductCard(product);
      if (card) {
        this.container.appendChild(card);
      }
    });

    const total = parseInt(this.countElement?.dataset.total || "0", 10);
    const current = this.container.querySelectorAll(".product-card").length;
    this.updateLoadMore(current < total);
  }

  createProductCard(product) {
    if (typeof document === "undefined") {
      return null;
    }

    const div = document.createElement("div");
    div.className =
      "product-card group bg-white rounded-3xl shadow-sm hover:shadow-xl transition-all duration-300 overflow-hidden";
    div.dataset.productId = product.id;

    div.innerHTML = `
      <div class="cursor-pointer" data-action="open-modal" data-id="${escapeHTML(product.id)}">
        <div class="bg-gray-50 p-8 relative overflow-hidden rounded-2xl shadow-inner">
          <img ${imageAttribute(product.image)} 
               alt="${escapeHTML(product.name)}" 
               width="288"
               height="288"
               decoding="async"
               class="product-image w-full h-72 object-contain transition-transform duration-500 rounded-2xl group-hover:scale-150 ${escapeHTML(product.filter || "")}"
               style="background: white; box-shadow: 0 2px 8px rgba(0,0,0,0.06);"
               loading="lazy">
        </div>
        <div class="p-6">
          <h3 class="text-xl font-semibold">${escapeHTML(product.name)}</h3>
          <p class="text-gray-500 mt-1 text-sm">${escapeHTML(product.color)}</p>
          <div class="flex justify-between items-center mt-6">
            <span class="text-2xl font-bold">${formatPrice(product.price)}</span>
            <button type="button"
                    data-action="add-to-cart"
                    data-id="${escapeHTML(product.id)}"
                    aria-label="Thêm ${escapeHTML(product.name)} vào giỏ hàng"
                    class="add-to-cart-btn bg-black text-white px-4 py-3 rounded-full hover:bg-gray-800"
                    ${product.inStock ? "" : "disabled"}>
              <i class="ph ph-shopping-cart" aria-hidden="true"></i>
              <span class="text-sm font-semibold">Thêm</span>
            </button>
          </div>
        </div>
      </div>
    `;
    return div;
  }

  renderEmpty() {
    if (!this.container) return;
    this.container.innerHTML = `
      <div class="col-span-full text-center py-20">
        <i class="ph ph-magnifying-glass text-6xl text-gray-300"></i>
        <p class="mt-4 text-gray-500">No products found</p>
        <button id="clear-search-btn" class="mt-4 text-brand-accent hover:underline">Clear filters</button>
      </div>
    `;
    document
      .getElementById("clear-search-btn")
      ?.addEventListener("click", () => {
        if (window.productsController) {
          window.productsController.resetFilters();
        }
      });
  }

  /** Hiển thị khi gọi API sản phẩm bị lỗi (mất mạng, backend down...). */
  renderError(error) {
    if (!this.findContainer()) return;
    this.container.innerHTML = `
      <div class="col-span-full text-center py-20">
        <i class="ph ph-warning-circle text-6xl text-red-300"></i>
        <p class="mt-4 text-gray-500">Không tải được danh sách sản phẩm. Vui lòng thử lại sau.</p>
      </div>
    `;
    Logger.error("Products render error:", error);
  }

  /** Bật/tắt trạng thái loading nhẹ trên nút "Load more" khi đang gọi API. */
  setLoading(isLoading) {
    this.loadMoreContainer
      ?.querySelector("#load-more-btn")
      ?.toggleAttribute("disabled", isLoading);
  }

  updateCount(count) {
    if (this.countElement) {
      this.countElement.textContent = `${count} products`;
      this.countElement.dataset.total = count;
    }
  }

  updateLoadMore(hasMore) {
    if (this.loadMoreContainer) {
      this.loadMoreContainer.classList.toggle("hidden", !hasMore);
    }
  }

  updatePriceDisplay(value) {
    if (this.priceValue) {
      this.priceValue.textContent = formatPrice(value);
    }
  }

  getUIState() {
    return {
      keyword: this.searchInput?.value || "",
      sort: this.sortSelect?.value || "default",
      maxPrice: Number(this.priceSlider?.value) || 10_000_000,
    };
  }

  renderSuggestions(keyword, products, onSuggestionClick) {
    const container = document.getElementById("search-suggestion");
    if (!container) return;

    if (!keyword || keyword.length < 1 || products.length === 0) {
      container.classList.add("hidden");
      container.innerHTML = "";
      this.searchInput?.setAttribute("aria-expanded", "false");
      this.searchInput?.removeAttribute("aria-activedescendant");
      return;
    }

    container.setAttribute("role", "listbox");
    container.innerHTML = products
      .map(
        (p, index) => `
      <div
        id="search-suggestion-${index}"
        role="option"
        aria-selected="false"
        tabindex="-1"
        class="px-4 py-3 hover:bg-gray-100 cursor-pointer flex items-center gap-3"
        data-id="${escapeHTML(p.id)}"
      >
        <img ${imageAttribute(p.image)} alt="" width="40" height="40" decoding="async" class="w-10 h-10 object-contain rounded">
        <div>
          <div class="font-medium text-sm">${escapeHTML(p.name)}</div>
          <div class="text-xs text-gray-500">${escapeHTML(p.color)} - ${escapeHTML(p.formattedPrice)}</div>
        </div>
      </div>
    `,
      )
      .join("");

    this.searchInput?.setAttribute("aria-expanded", "true");
    this.searchInput?.removeAttribute("aria-activedescendant");

    container.querySelectorAll("[data-id]").forEach((el) => {
      el.addEventListener("click", () => {
        // Backend dùng UUID (string) làm product id, KHÔNG được ép Number() nữa.
        const id = el.dataset.id;
        if (typeof onSuggestionClick === "function") {
          onSuggestionClick(id);
        }
      });
    });
    container.classList.remove("hidden");
  }
}
