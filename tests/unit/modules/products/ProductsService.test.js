import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProductsService } from "../../../../src/modules/products/services/ProductsService.js";
import { EVENTS } from "../../../../src/shared/constants/Events.js";

describe("ProductsService", () => {
  let repository;
  let eventBus;
  let service;

  const products = [
    { id: 1, name: "Glass Container", price: 150000 },
    { id: 2, name: "Thermo Mug", price: 120000 },
    { id: 3, name: "Airtight Jar", price: 80000 },
  ];

  const pageResult = (overrides = {}) => ({
    products,
    page: 1,
    totalPages: 1,
    total: products.length,
    ...overrides,
  });

  beforeEach(() => {
    repository = {
      findPage: vi.fn().mockResolvedValue(pageResult()),
    };

    eventBus = {
      emit: vi.fn(),
    };

    service = new ProductsService(repository, eventBus);
  });

  describe("defaults", () => {
    it("initializes default state", () => {
      expect(service.products).toEqual([]);
      expect(service.page).toBe(1);
      expect(service.totalPages).toBe(1);
      expect(service.total).toBe(0);
      expect(service.pageSize).toBe(12);
      expect(service.filters).toEqual({
        keyword: "",
        minPrice: 0,
        maxPrice: 10000000,
        sort: "default",
      });
    });
  });

  describe("load", () => {
    it("loads first page from repository", async () => {
      const result = await service.load();

      expect(repository.findPage).toHaveBeenCalledWith({
        page: 1,
        limit: 12,
        keyword: undefined,
        minPrice: undefined,
        maxPrice: 10000000,
        sortBy: "createdAt",
        sortOrder: "desc",
      });

      expect(result).toEqual(products);
      expect(service.products).toEqual(products);
      expect(service.page).toBe(1);
      expect(service.totalPages).toBe(1);
      expect(service.total).toBe(3);
    });

    it("emits loading, loaded and filtered events", async () => {
      await service.load();

      expect(eventBus.emit).toHaveBeenCalledWith(EVENTS.PRODUCTS_LOADING, {
        loading: true,
      });

      expect(eventBus.emit).toHaveBeenCalledWith(EVENTS.PRODUCTS_LOADED, {
        count: 3,
      });

      expect(eventBus.emit).toHaveBeenCalledWith(EVENTS.PRODUCTS_FILTERED, {
        total: 3,
        filters: service.filters,
      });

      expect(eventBus.emit).toHaveBeenCalledWith(EVENTS.PRODUCTS_LOADING, {
        loading: false,
      });
    });

    it("always stops loading when repository fails", async () => {
      repository.findPage.mockRejectedValue(new Error("API failure"));

      await expect(service.load()).rejects.toThrow("API failure");

      expect(eventBus.emit).toHaveBeenLastCalledWith(EVENTS.PRODUCTS_LOADING, {
        loading: false,
      });
    });
  });

  describe("sorting query", () => {
    it.each([
      ["price-asc", "price", "asc"],
      ["price-desc", "price", "desc"],
      ["name-asc", "name", "asc"],
      ["name-desc", "name", "desc"],
      ["default", "createdAt", "desc"],
    ])(
      "maps %s to backend sort parameters",
      async (sort, sortBy, sortOrder) => {
        await service.updateFilters({ sort });

        expect(repository.findPage).toHaveBeenCalledWith(
          expect.objectContaining({
            page: 1,
            sortBy,
            sortOrder,
          }),
        );
      },
    );
  });

  describe("filters", () => {
    it("sends filters to backend", async () => {
      await service.updateFilters({
        keyword: "glass",
        minPrice: 50000,
        maxPrice: 200000,
      });

      expect(repository.findPage).toHaveBeenCalledWith(
        expect.objectContaining({
          page: 1,
          keyword: "glass",
          minPrice: 50000,
          maxPrice: 200000,
        }),
      );

      expect(service.filters).toEqual(
        expect.objectContaining({
          keyword: "glass",
          minPrice: 50000,
          maxPrice: 200000,
        }),
      );
    });

    it("merges new filters with existing filters", async () => {
      await service.updateFilters({ keyword: "mug" });
      await service.updateFilters({ minPrice: 100000 });

      expect(service.filters).toEqual({
        keyword: "mug",
        minPrice: 100000,
        maxPrice: 10000000,
        sort: "default",
      });
    });

    it("resets filters and reloads page one", async () => {
      await service.updateFilters({
        keyword: "glass",
        minPrice: 50000,
        sort: "price-asc",
      });

      repository.findPage.mockClear();

      await service.resetFilters();

      expect(service.filters).toEqual(service.getDefaultFilters());

      expect(repository.findPage).toHaveBeenCalledWith({
        page: 1,
        limit: 12,
        keyword: undefined,
        minPrice: undefined,
        maxPrice: 10000000,
        sortBy: "createdAt",
        sortOrder: "desc",
      });
    });
  });

  describe("pagination", () => {
    it("returns currently loaded products", async () => {
      await service.load();

      expect(service.getCurrentPage()).toBe(service.products);
      expect(service.getCurrentPage()).toEqual(products);
    });

    it("reports hasMore when another page exists", async () => {
      repository.findPage.mockResolvedValue(
        pageResult({
          page: 1,
          totalPages: 2,
          total: 4,
        }),
      );

      await service.load();

      expect(service.hasMore).toBe(true);
    });

    it("reports hasMore false on last page", async () => {
      repository.findPage.mockResolvedValue(
        pageResult({
          page: 2,
          totalPages: 2,
        }),
      );

      await service.load();

      expect(service.hasMore).toBe(false);
    });

    it("loads next page and appends new products", async () => {
      const firstPage = products.slice(0, 2);
      const secondPage = [{ id: 3, name: "Airtight Jar", price: 80000 }];

      repository.findPage
        .mockResolvedValueOnce(
          pageResult({
            products: firstPage,
            page: 1,
            totalPages: 2,
            total: 3,
          }),
        )
        .mockResolvedValueOnce(
          pageResult({
            products: secondPage,
            page: 2,
            totalPages: 2,
            total: 3,
          }),
        );

      await service.load();
      const result = await service.loadMore();

      expect(repository.findPage).toHaveBeenLastCalledWith(
        expect.objectContaining({
          page: 2,
        }),
      );

      expect(result).toEqual(secondPage);
      expect(service.products).toEqual([...firstPage, ...secondPage]);
      expect(service.page).toBe(2);
      expect(service.hasMore).toBe(false);
    });

    it("does not call repository when there are no more pages", async () => {
      await service.load();
      repository.findPage.mockClear();

      const result = await service.loadMore();

      expect(result).toEqual([]);
      expect(repository.findPage).not.toHaveBeenCalled();
    });
  });

  describe("totalCount", () => {
    it("returns backend total", async () => {
      repository.findPage.mockResolvedValue(
        pageResult({
          total: 25,
          totalPages: 3,
        }),
      );

      await service.load();

      expect(service.totalCount).toBe(25);
    });
  });

  describe("getProductById", () => {
    it("finds product from already loaded products", async () => {
      await service.load();

      expect(service.getProductById(2)).toEqual(products[1]);
    });

    it("returns null when product is not loaded", async () => {
      await service.load();

      expect(service.getProductById(999)).toBeNull();
    });

    it("does not make another repository request", async () => {
      await service.load();
      repository.findPage.mockClear();

      service.getProductById(1);

      expect(repository.findPage).not.toHaveBeenCalled();
    });
  });
});

describe("ProductsService default query branches", () => {
  const createService = () => {
    const repository = {
      findPage: vi
        .fn()
        .mockResolvedValue({ products: [], page: 1, totalPages: 1, total: 0 }),
    };
    const eventBus = { emit: vi.fn() };
    return { instance: new ProductsService(repository, eventBus), repository };
  };

  it("omits empty keyword and zero minimum price from repository parameters", async () => {
    const { instance, repository } = createService();
    await instance.load();
    const params = repository.findPage.mock.calls[0][0];
    expect(params.keyword).toBeUndefined();
    expect(params.minPrice).toBeUndefined();
    expect(params.maxPrice).toBe(10_000_000);
    expect(params.sortBy).toBe("createdAt");
    expect(params.sortOrder).toBe("desc");
  });

  it("returns an empty page without querying when there are no more pages", async () => {
    const { instance, repository } = createService();
    await instance.load();
    repository.findPage.mockClear();
    expect(await instance.loadMore()).toEqual([]);
    expect(repository.findPage).not.toHaveBeenCalled();
  });

  it.each([
    ["price-asc", "price", "asc"],
    ["price-desc", "price", "desc"],
    ["name-asc", "name", "asc"],
    ["name-desc", "name", "desc"],
  ])(
    "maps %s sorting to repository parameters",
    async (sort, sortBy, sortOrder) => {
      const { instance, repository } = createService();
      await instance.updateFilters({ sort });
      expect(repository.findPage.mock.calls.at(-1)[0]).toMatchObject({
        sortBy,
        sortOrder,
      });
    },
  );
});

describe("ProductsService default maximum price", () => {
  it("exposes the configured default maximum price", () => {
    const repository = { findPage: vi.fn() };
    const eventBus = { emit: vi.fn() };
    const instance = new ProductsService(repository, eventBus);
    expect(instance.defaultMaxPrice).toBe(10_000_000);
  });
});

describe("ProductsService zero-value query parameters", () => {
  it("omits a zero maxPrice from repository query parameters", async () => {
    const repository = {
      findPage: vi.fn().mockResolvedValue({
        products: [],
        page: 1,
        totalPages: 1,
        total: 0,
      }),
    };
    const eventBus = { emit: vi.fn() };
    const instance = new ProductsService(repository, eventBus);
    await instance.updateFilters({ maxPrice: 0 });
    expect(repository.findPage).toHaveBeenLastCalledWith(
      expect.objectContaining({ maxPrice: undefined }),
    );
  });
});


describe("ProductsService request concurrency", () => {
  const deferred = () => {
    let resolve;
    let reject;
    const promise = new Promise((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  };

  const resultFor = (items, page = 1, totalPages = 1) => ({
    products: items,
    page,
    totalPages,
    total: items.length,
  });

  it("keeps the newest replacement when responses resolve out of order", async () => {
    const first = deferred();
    const second = deferred();
    const repository = {
      findPage: vi.fn()
        .mockReturnValueOnce(first.promise)
        .mockReturnValueOnce(second.promise),
    };
    const eventBus = { emit: vi.fn() };
    const instance = new ProductsService(repository, eventBus);

    const olderRequest = instance.updateFilters({ keyword: "old" });
    const newerRequest = instance.updateFilters({ keyword: "new" });

    second.resolve(resultFor([{ id: "new", name: "Newest result" }]));
    await newerRequest;
    first.resolve(resultFor([{ id: "old", name: "Stale result" }]));
    await olderRequest;

    expect(instance.products).toEqual([
      { id: "new", name: "Newest result" },
    ]);
    expect(instance.filters.keyword).toBe("new");
  });

  it("discards pagination started before a replacement request", async () => {
    const pagination = deferred();
    const replacement = deferred();
    const initialProducts = [{ id: "initial", name: "Initial" }];
    const repository = {
      findPage: vi.fn()
        .mockResolvedValueOnce(resultFor(initialProducts, 1, 2))
        .mockReturnValueOnce(pagination.promise)
        .mockReturnValueOnce(replacement.promise),
    };
    const eventBus = { emit: vi.fn() };
    const instance = new ProductsService(repository, eventBus);

    await instance.load();
    const stalePagination = instance.loadMore();
    const newFilterRequest = instance.updateFilters({ keyword: "filtered" });

    pagination.resolve(resultFor([{ id: "stale", name: "Stale page" }], 2, 2));
    expect(await stalePagination).toEqual([]);

    replacement.resolve(resultFor([{ id: "filtered", name: "Filtered" }]));
    await newFilterRequest;

    expect(instance.products).toEqual([
      { id: "filtered", name: "Filtered" },
    ]);
    expect(instance.page).toBe(1);
  });

  it("does not start pagination while the first-page replacement is pending", async () => {
    const replacement = deferred();
    const repository = {
      findPage: vi.fn()
        .mockResolvedValueOnce(resultFor([{ id: "initial" }], 1, 2))
        .mockReturnValueOnce(replacement.promise),
    };
    const eventBus = { emit: vi.fn() };
    const instance = new ProductsService(repository, eventBus);

    await instance.load();
    const pendingReplacement = instance.updateFilters({ keyword: "new" });

    await expect(instance.loadMore()).resolves.toEqual([]);
    expect(repository.findPage).toHaveBeenCalledTimes(2);

    replacement.resolve(resultFor([{ id: "new" }]));
    await pendingReplacement;
  });

  it("lets only the latest replacement finish the loading state", async () => {
    const first = deferred();
    const second = deferred();
    const repository = {
      findPage: vi.fn()
        .mockReturnValueOnce(first.promise)
        .mockReturnValueOnce(second.promise),
    };
    const eventBus = { emit: vi.fn() };
    const instance = new ProductsService(repository, eventBus);

    const olderRequest = instance.updateFilters({ keyword: "old" });
    const newerRequest = instance.updateFilters({ keyword: "new" });

    first.resolve(resultFor([{ id: "old" }]));
    await olderRequest;

    expect(eventBus.emit).not.toHaveBeenCalledWith(
      EVENTS.PRODUCTS_LOADING,
      { loading: false },
    );

    second.resolve(resultFor([{ id: "new" }]));
    await newerRequest;

    expect(eventBus.emit).toHaveBeenLastCalledWith(
      EVENTS.PRODUCTS_LOADING,
      { loading: false },
    );
  });
});
