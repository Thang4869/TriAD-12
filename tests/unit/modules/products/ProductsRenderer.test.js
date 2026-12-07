import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { ProductsRenderer } from "../../../../src/modules/products/renderers/ProductsRenderer.js";
import { ProductModel } from "../../../../src/shared/models/ProductModel.js";
import { Logger } from "../../../../src/core/services/Logger.js";

describe("ProductsRenderer", () => {
  let renderer;
  let mockProducts;

  beforeEach(() => {
    document.body.innerHTML = `
      <div id="product-grid"></div>
      <div id="product-count">Loading...</div>
      <div id="load-more-container" class="hidden"></div>
      <input id="search-input" value="">
      <select id="sort-select">
        <option value="default">Featured</option>
      </select>
      <input
        id="price-slider"
        type="range"
        min="110000"
        max="350000"
        value="350000"
      >
      <span id="price-value">350.000 ₫</span>
      <button id="reset-filter">Reset</button>
      <div id="search-suggestion" class="hidden"></div>
    `;

    mockProducts = [
      new ProductModel({
        id: 1,
        name: "Container 1000ml",
        color: "White",
        price: 150000,
        image: "images/21.jpg",
        filter: "",
      }),
      new ProductModel({
        id: 2,
        name: "Container 400ml",
        color: "Black",
        price: 110000,
        image: "images/22.jpg",
        filter: "grayscale",
      }),
    ];

    renderer = new ProductsRenderer();
  });

  afterEach(() => {
    document.body.innerHTML = "";
    vi.clearAllMocks();
    vi.useRealTimers();

    delete window.productsController;
  });

  describe("constructor", () => {
    it("should initialize with correct elements", () => {
      expect(renderer.container).toBe(document.getElementById("product-grid"));
      expect(renderer.countElement).toBe(
        document.getElementById("product-count"),
      );
      expect(renderer.loadMoreContainer).toBe(
        document.getElementById("load-more-container"),
      );
      expect(renderer.searchInput).toBe(
        document.getElementById("search-input"),
      );
      expect(renderer.sortSelect).toBe(document.getElementById("sort-select"));
      expect(renderer.priceSlider).toBe(
        document.getElementById("price-slider"),
      );
      expect(renderer.priceValue).toBe(document.getElementById("price-value"));
      expect(renderer.resetButton).toBe(
        document.getElementById("reset-filter"),
      );
    });

    it("should retry finding container and eventually give up after max retries", () => {
      document.body.innerHTML = "";

      vi.useFakeTimers();

      const renderer2 = new ProductsRenderer();

      expect(renderer2.container).toBeNull();

      vi.advanceTimersByTime(100);
      expect(renderer2.container).toBeNull();

      vi.advanceTimersByTime(100);
      expect(renderer2.container).toBeNull();

      vi.advanceTimersByTime(200);
      expect(renderer2.container).toBeNull();

      vi.useRealTimers();
    });

    it("should stop retrying after max retries", () => {
      document.body.innerHTML = "";

      vi.useFakeTimers();

      const consoleWarnSpy = vi
        .spyOn(console, "warn")
        .mockImplementation(() => {});

      const renderer2 = new ProductsRenderer();

      for (let i = 0; i < 3; i++) {
        vi.advanceTimersByTime(100);
      }

      expect(renderer2.container).toBeNull();

      consoleWarnSpy.mockRestore();

      vi.useRealTimers();
    });
  });

  describe("render", () => {
    it("should render products and update count", () => {
      renderer.render(mockProducts, 2);

      const grid = document.getElementById("product-grid");

      expect(grid.children.length).toBe(2);
      expect(grid.querySelector(".product-card")).toBeTruthy();
      expect(renderer.countElement.textContent).toBe("2 products");
      expect(renderer.loadMoreContainer.classList.contains("hidden")).toBe(
        true,
      );
    });

    it("should render empty state when products empty", () => {
      renderer.render([], 0);

      const grid = document.getElementById("product-grid");

      expect(grid.innerHTML).toContain("No products found");
      expect(renderer.countElement.textContent).toBe("0 products");
      expect(renderer.loadMoreContainer.classList.contains("hidden")).toBe(
        true,
      );
    });

    it("should handle missing container gracefully", () => {
      document.body.innerHTML = "";

      const renderer2 = new ProductsRenderer();

      const debugSpy = vi.spyOn(Logger, "debug").mockImplementation(() => {});

      renderer2.render(mockProducts);

      expect(debugSpy).toHaveBeenCalledWith(
        expect.stringContaining("Product grid not found"),
      );

      debugSpy.mockRestore();
    });

    it("should show load more when totalCount greater than products length", () => {
      renderer.render(mockProducts, 10);

      const container = document.getElementById("load-more-container");

      expect(container.classList.contains("hidden")).toBe(false);
    });

    it("should hide load more when totalCount equals products length", () => {
      renderer.render(mockProducts, 2);

      const container = document.getElementById("load-more-container");

      expect(container.classList.contains("hidden")).toBe(true);
    });

    it("should handle totalCount as null/undefined (fallback to products length)", () => {
      renderer.render(mockProducts);

      const container = document.getElementById("load-more-container");

      expect(container.classList.contains("hidden")).toBe(true);
      expect(renderer.countElement.textContent).toBe("2 products");
    });

    it("should handle totalCount as 0 (falsy value)", () => {
      renderer.render(mockProducts, 0);

      const container = document.getElementById("load-more-container");

      expect(container.classList.contains("hidden")).toBe(true);
      expect(renderer.countElement.textContent).toBe("0 products");
    });
  });

  describe("append", () => {
    it("should handle missing countElement when updating load more", () => {
      document.body.innerHTML = `
        <div id="product-grid"></div>
        <div id="load-more-container" class="hidden"></div>
      `;

      const renderer2 = new ProductsRenderer();

      expect(renderer2.countElement).toBeNull();

      const grid = document.getElementById("product-grid");

      grid.innerHTML = `
        <div class="product-card"></div>
        <div class="product-card"></div>
        <div class="product-card"></div>
      `;

      renderer2.append([mockProducts[0]]);

      const container = document.getElementById("load-more-container");

      expect(container.classList.contains("hidden")).toBe(true);
    });

    it("should append products to existing grid", () => {
      renderer.render([mockProducts[0]], 2);

      renderer.append([mockProducts[1]]);

      const grid = document.getElementById("product-grid");

      expect(grid.children.length).toBe(2);
      expect(renderer.loadMoreContainer.classList.contains("hidden")).toBe(
        true,
      );
    });

    it("should do nothing when products empty", () => {
      renderer.render(mockProducts, 2);

      const initialCount =
        document.getElementById("product-grid").children.length;

      renderer.append([]);

      expect(document.getElementById("product-grid").children.length).toBe(
        initialCount,
      );
    });

    it("should update load more based on dataset total", () => {
      renderer.countElement.dataset.total = "5";

      renderer.render([mockProducts[0]], 5);
      renderer.append([mockProducts[1]]);

      const container = document.getElementById("load-more-container");

      expect(container.classList.contains("hidden")).toBe(false);
    });

    it("should handle missing container in append gracefully", () => {
      document.body.innerHTML = "";

      const renderer2 = new ProductsRenderer();

      renderer2.container = null;

      expect(() => renderer2.append(mockProducts)).not.toThrow();
    });

    it("should handle missing dataset.total when updating load more", () => {
      renderer.render([mockProducts[0]], 5);

      renderer.countElement.dataset.total = undefined;

      renderer.append([mockProducts[1]]);

      const container = document.getElementById("load-more-container");

      expect(container.classList.contains("hidden")).toBe(true);
    });

    it("should handle dataset.total undefined when countElement exists", () => {
      renderer.render([mockProducts[0]], 5);

      renderer.countElement.dataset.total = undefined;

      renderer.append([mockProducts[1]]);

      const container = document.getElementById("load-more-container");

      expect(container.classList.contains("hidden")).toBe(true);
    });
  });

  describe("createProductCard", () => {
    it("should create a product card element with correct data", () => {
      const product = mockProducts[0];

      const card = renderer.createProductCard(product);

      expect(card).toBeInstanceOf(HTMLElement);
      expect(card.classList.contains("product-card")).toBe(true);
      expect(card.dataset.productId).toBe(String(product.id));
      expect(card.querySelector("h3").textContent).toBe(product.name);
      expect(card.querySelector(".text-2xl").textContent).toBe("150.000 ₫");
      const image = card.querySelector("img");
      expect(image.src).toContain("21.jpg");
      expect(image.getAttribute("width")).toBe("288");
      expect(image.getAttribute("height")).toBe("288");
      expect(image.getAttribute("decoding")).toBe("async");
      expect(image.getAttribute("loading")).toBe("lazy");
      const addToCartButton = card.querySelector('[data-action="add-to-cart"]');
      expect(addToCartButton).toBeTruthy();
      expect(addToCartButton.getAttribute("aria-label")).toBe("Thêm Container 1000ml vào giỏ hàng");
      expect(addToCartButton.dataset.id).toBe(String(product.id));
      expect(addToCartButton.className).toContain("add-to-cart-btn");
      expect(addToCartButton.textContent).toContain("Thêm");
      expect(addToCartButton.hasAttribute("disabled")).toBe(true);
      expect(addToCartButton.querySelector("i").getAttribute("aria-hidden")).toBe("true");
      expect(card.querySelector('[data-action="open-modal"]')).toBeTruthy();
    });

    it("should apply filter class if present", () => {
      const product = mockProducts[1];

      const card = renderer.createProductCard(product);
      const img = card.querySelector("img");

      expect(img.className).toContain("grayscale");
    });

    it("should handle product without filter (undefined)", () => {
      const product = new ProductModel({
        id: 3,
        name: "No Filter",
        color: "Red",
        price: 100000,
        image: "test.jpg",
      });

      const card = renderer.createProductCard(product);
      const img = card.querySelector("img");

      expect(img.className).not.toContain("undefined");
      expect(img.className).toContain("product-image");
    });

    it("should return null if document is undefined (SSR safeguard)", () => {
      const originalDoc = global.document;

      delete global.document;

      const card = renderer.createProductCard(mockProducts[0]);

      expect(card).toBeNull();

      global.document = originalDoc;
    });
  });

  describe("renderEmpty", () => {
    it("should render empty state with clear filters button", () => {
      renderer.renderEmpty();

      const grid = document.getElementById("product-grid");
      const clearBtn = document.getElementById("clear-search-btn");

      expect(grid.innerHTML).toContain("No products found");
      expect(clearBtn).toBeTruthy();
    });

    it("should handle clear filters click if productsController exists", () => {
      const mockReset = vi.fn();

      window.productsController = {
        resetFilters: mockReset,
      };

      renderer.renderEmpty();

      const clearBtn = document.getElementById("clear-search-btn");

      clearBtn.click();

      expect(mockReset).toHaveBeenCalled();

      delete window.productsController;
    });

    it("should handle clear filters click safely when productsController missing", () => {
      const original = window.productsController;

      delete window.productsController;

      renderer.renderEmpty();

      const clearBtn = document.getElementById("clear-search-btn");

      expect(() => clearBtn.click()).not.toThrow();

      window.productsController = original;
    });

    it("should do nothing when container is missing", () => {
      renderer.container = null;

      expect(() => renderer.renderEmpty()).not.toThrow();
    });
  });

  describe("UI updates", () => {
    it("should update count element and dataset", () => {
      renderer.updateCount(10);

      expect(renderer.countElement.textContent).toBe("10 products");
      expect(renderer.countElement.dataset.total).toBe("10");
    });

    it("should show/hide load more", () => {
      renderer.updateLoadMore(true);

      expect(renderer.loadMoreContainer.classList.contains("hidden")).toBe(
        false,
      );

      renderer.updateLoadMore(false);

      expect(renderer.loadMoreContainer.classList.contains("hidden")).toBe(
        true,
      );
    });

    it("should update price display", () => {
      renderer.updatePriceDisplay(250000);

      expect(renderer.priceValue.textContent).toBe("250.000 ₫");
    });

    it("should return current UI state", () => {
      const select = document.getElementById("sort-select");

      select.innerHTML = `
        <option value="default">Default</option>
        <option value="price-asc">Price Asc</option>
      `;

      document.getElementById("search-input").value = "glass";
      select.value = "price-asc";
      document.getElementById("price-slider").value = "200000";

      const state = renderer.getUIState();

      expect(state).toEqual({
        keyword: "glass",
        sort: "price-asc",
        maxPrice: 200000,
      });
    });

    it("should return default UI state when inputs are empty", () => {
      document.getElementById("search-input").value = "";
      document.getElementById("sort-select").value = "default";
      document.getElementById("price-slider").value = "350000";

      const state = renderer.getUIState();

      expect(state).toEqual({
        keyword: "",
        sort: "default",
        maxPrice: 350000,
      });
    });

    it("should return default state when sortSelect and priceSlider are missing", () => {
      renderer.sortSelect = null;
      renderer.priceSlider = null;

      const state = renderer.getUIState();

      expect(state).toEqual({
        keyword: "",
        sort: "default",
        maxPrice: 10000000,
      });
    });

    it("should fallback to default sort when sort value is empty", () => {
      renderer.sortSelect = {
        value: "",
      };

      const state = renderer.getUIState();

      expect(state.sort).toBe("default");
    });

    it("should fallback to default maxPrice when price value is empty", () => {
      renderer.priceSlider = {
        value: "",
      };

      const state = renderer.getUIState();

      expect(state.maxPrice).toBe(10000000);
    });
  });

  describe("renderSuggestions", () => {
    it("should render suggestions and handle click", () => {
      const container = document.getElementById("search-suggestion");
      const onSuggestionClick = vi.fn();

      renderer.renderSuggestions("glass", mockProducts, onSuggestionClick);

      expect(container.classList.contains("hidden")).toBe(false);
      expect(container.getAttribute("role")).toBe("listbox");
      expect(renderer.searchInput.getAttribute("aria-expanded")).toBe("true");
      expect(container.children.length).toBe(2);

      const firstSuggestion = container.querySelector('[data-id="1"]');

      expect(firstSuggestion.getAttribute("role")).toBe("option");
      expect(firstSuggestion.getAttribute("aria-selected")).toBe("false");
      expect(firstSuggestion.id).toBe("search-suggestion-0");
      expect(firstSuggestion.textContent).toContain("Container 1000ml");

      firstSuggestion.click();

      expect(onSuggestionClick).toHaveBeenCalledWith("1");
    });

    it("should hide suggestions when keyword empty", () => {
      const container = document.getElementById("search-suggestion");

      renderer.renderSuggestions("", mockProducts, vi.fn());

      expect(container.classList.contains("hidden")).toBe(true);
      expect(container.innerHTML).toBe("");
      expect(renderer.searchInput.getAttribute("aria-expanded")).toBe("false");
    });

    it("should hide suggestions when products empty", () => {
      const container = document.getElementById("search-suggestion");

      renderer.renderSuggestions("glass", [], vi.fn());

      expect(container.classList.contains("hidden")).toBe(true);
    });

    it("should hide suggestions when keyword length < 1 (edge case)", () => {
      const container = document.getElementById("search-suggestion");

      renderer.renderSuggestions("", mockProducts, vi.fn());

      expect(container.classList.contains("hidden")).toBe(true);
    });

    it("should do nothing if suggestion container not found", () => {
      document.getElementById("search-suggestion")?.remove();

      const debugSpy = vi.spyOn(Logger, "debug").mockImplementation(() => {});

      renderer.renderSuggestions("glass", mockProducts, vi.fn());

      debugSpy.mockRestore();
    });

    it("should call onSuggestionClick when a suggestion is clicked", () => {
      const onSuggestionClick = vi.fn();
      const container = document.getElementById("search-suggestion");

      renderer.renderSuggestions("glass", mockProducts, onSuggestionClick);

      const firstItem = container.querySelector('[data-id="1"]');

      firstItem.click();

      expect(onSuggestionClick).toHaveBeenCalledWith("1");
    });

    it("should handle missing onSuggestionClick gracefully", () => {
      const container = document.getElementById("search-suggestion");

      renderer.renderSuggestions("glass", mockProducts, null);

      const firstItem = container.querySelector('[data-id="1"]');

      expect(() => firstItem.click()).not.toThrow();
    });

    it("should hide suggestions when keyword is null", () => {
      const container = document.getElementById("search-suggestion");

      container.classList.remove("hidden");
      container.innerHTML = "<div>fake</div>";

      renderer.renderSuggestions(null, mockProducts, vi.fn());

      expect(container.classList.contains("hidden")).toBe(true);
      expect(container.innerHTML).toBe("");
    });

    it("should hide suggestions when keyword is undefined", () => {
      const container = document.getElementById("search-suggestion");

      container.classList.remove("hidden");
      container.innerHTML = "<div>fake</div>";

      renderer.renderSuggestions(undefined, mockProducts, vi.fn());

      expect(container.classList.contains("hidden")).toBe(true);
      expect(container.innerHTML).toBe("");
    });

    it("should hide suggestions when keyword is null", () => {
      const container = document.getElementById("search-suggestion");

      container.classList.remove("hidden");
      container.innerHTML = "old content";

      renderer.renderSuggestions(null, mockProducts, vi.fn());

      expect(container.classList.contains("hidden")).toBe(true);
      expect(container.innerHTML).toBe("");
    });
  });
});

describe("ProductsRenderer empty append and optional controls", () => {
  it("does nothing when appending an empty page", () => {
    document.body.innerHTML = '<div id="product-grid"></div>';
    const instance = new ProductsRenderer();
    const grid = document.getElementById("product-grid");
    instance.append([]);
    expect(grid.children).toHaveLength(0);
  });

  it("returns default UI state when optional controls are absent", () => {
    document.body.innerHTML = '<div id="product-grid"></div>';
    const instance = new ProductsRenderer();
    instance.searchInput = null;
    instance.sortSelect = null;
    instance.priceSlider = null;
    expect(instance.getUIState()).toEqual({
      keyword: "",
      sort: "default",
      maxPrice: 10_000_000,
    });
  });
});

describe("ProductsRenderer missing container", () => {
  it("does not append products when the grid container is unavailable", () => {
    document.body.innerHTML = "";
    const instance = new ProductsRenderer();
    expect(() => instance.append([{ id: "missing-grid" }])).not.toThrow();
  });
});

describe("ProductsRenderer remaining branches", () => {
  let instance;
  const product = {
    id: "product-1",
    name: "Test product",
    color: "Blue",
    price: 100000,
    image: "test.jpg",
    inStock: true,
  };

  beforeEach(() => {
    document.body.innerHTML = `
      <div id="product-grid"></div>
      <div id="product-count"></div>
      <div id="load-more-container"><button id="load-more-btn"></button></div>
      <span id="price-value"></span>
    `;
    instance = new ProductsRenderer();
  });

  afterEach(() => {
    document.body.innerHTML = "";
    vi.restoreAllMocks();
  });

  it("does not append a card when the card factory returns null during render", () => {
    vi.spyOn(instance, "createProductCard").mockReturnValue(null);

    instance.render([product]);

    expect(instance.container.children).toHaveLength(0);
    expect(instance.countElement.textContent).toBe("1 products");
  });

  it("does not append a card when the card factory returns null during append", () => {
    instance.countElement.dataset.total = "1";
    vi.spyOn(instance, "createProductCard").mockReturnValue(null);

    instance.append([product]);

    expect(instance.container.children).toHaveLength(0);
    expect(instance.loadMoreContainer.classList.contains("hidden")).toBe(false);
  });

  it("renders the API error state and logs the original error", () => {
    const error = new Error("API unavailable");
    const errorSpy = vi.spyOn(Logger, "error").mockImplementation(() => {});

    instance.renderError(error);

    expect(instance.container.textContent).toContain(
      "Không tải được danh sách sản phẩm",
    );
    expect(errorSpy).toHaveBeenCalledWith("Products render error:", error);
  });

  it("toggles the load-more button disabled state", () => {
    const button = document.getElementById("load-more-btn");

    instance.setLoading(true);
    expect(button.hasAttribute("disabled")).toBe(true);

    instance.setLoading(false);
    expect(button.hasAttribute("disabled")).toBe(false);
  });

  it("uses safe defaults when optional filter controls are absent", () => {
    document.body.innerHTML = '<div id="product-grid"></div>';
    const rendererWithoutControls = new ProductsRenderer();

    rendererWithoutControls.updateCount(4);
    rendererWithoutControls.updateLoadMore(true);
    rendererWithoutControls.updatePriceDisplay(50000);

    expect(rendererWithoutControls.getUIState()).toEqual({
      keyword: "",
      sort: "default",
      maxPrice: 10_000_000,
    });
    expect(() => rendererWithoutControls.setLoading(true)).not.toThrow();
  });
});

describe("ProductsRenderer renderError", () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="product-grid"></div>';
  });

  it("renders an error state when the product grid exists", () => {
    const instance = new ProductsRenderer();
    const error = new Error("API unavailable");
    const log = vi.spyOn(Logger, "error").mockImplementation(() => {});
    instance.renderError(error);
    expect(document.getElementById("product-grid").textContent).toContain(
      "Không tải được danh sách sản phẩm",
    );
    expect(log).toHaveBeenCalledWith("Products render error:", error);
  });

  it("does not render an error state when the product grid is missing", () => {
    document.body.innerHTML = "";
    const instance = new ProductsRenderer();
    vi.spyOn(instance, "findContainer").mockReturnValue(null);
    expect(() => instance.renderError(new Error("missing"))).not.toThrow();
  });
});

describe("ProductsRenderer retry lifecycle", () => {
  it("does not access document when a pending retry fires after DOM teardown", () => {
    vi.useFakeTimers();
    document.body.innerHTML = "";
    const instance = new ProductsRenderer();
    const originalDocument = global.document;

    delete global.document;

    expect(() => vi.advanceTimersByTime(100)).not.toThrow();

    global.document = originalDocument;
    instance.destroy();
    vi.useRealTimers();
  });

  it("cancels pending container retries when destroyed", () => {
    vi.useFakeTimers();
    document.body.innerHTML = "";
    const instance = new ProductsRenderer();

    instance.destroy();

    expect(vi.getTimerCount()).toBe(0);
    vi.useRealTimers();
  });
});


describe("ProductsRenderer stored XSS protection", () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <div id="product-grid"></div>
      <div id="product-count"></div>
      <div id="load-more-container" class="hidden"></div>
      <div id="search-suggestion" class="hidden"></div>
    `;
  });

  it("renders untrusted product fields as text and safe attributes", () => {
    const instance = new ProductsRenderer();
    const product = {
      id: 'product-" onmouseover="alert(1)',
      name: '<img src=x onerror="alert(1)">',
      color: 'Red" onmouseover="alert(1)',
      price: 100000,
      image: 'photo.jpg" onerror="alert(1)',
      filter: 'grayscale" onmouseover="alert(1)',
      inStock: true,
    };

    const card = instance.createProductCard(product);

    expect(card.querySelector("h3").textContent).toBe(product.name);
    expect(card.querySelector("h3 img")).toBeNull();
    expect(card.querySelector(".text-gray-500").textContent).toBe(product.color);
    expect(card.querySelector("img").getAttribute("src")).toBe(product.image);
    expect(card.querySelector("[data-action='open-modal']").dataset.id).toBe(product.id);
    expect(card.querySelector("[data-action='add-to-cart']").dataset.id).toBe(product.id);
    expect(card.querySelector("[onerror], [onmouseover]")).toBeNull();
  });

  it("renders untrusted suggestion fields as text and safe attributes", () => {
    const instance = new ProductsRenderer();
    const product = {
      id: 'suggestion-" onmouseover="alert(1)',
      name: '<img src=x onerror="alert(1)">',
      color: 'Blue" onmouseover="alert(1)',
      image: 'photo.jpg" onerror="alert(1)',
      formattedPrice: '100.000 ₫" onmouseover="alert(1)',
    };
    const container = document.getElementById("search-suggestion");

    instance.renderSuggestions("test", [product], vi.fn());

    const suggestion = container.querySelector("[data-id]");
    expect(suggestion.dataset.id).toBe(product.id);
    expect(suggestion.querySelector("img").getAttribute("src")).toBe(product.image);
    expect(suggestion.querySelector("img").getAttribute("onerror")).toBeNull();
    expect(suggestion.querySelector("[onerror], [onmouseover]")).toBeNull();
    expect(suggestion.textContent).toContain(product.name);
    expect(suggestion.querySelector("img")).toBeTruthy();
    expect(suggestion.querySelector(".font-medium.text-sm").textContent).toBe(product.name);
  });
});
