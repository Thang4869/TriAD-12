import { beforeEach, describe, expect, it, vi } from "vitest";
import { CartService } from "../../../../src/modules/cart/CartService.js";
import { eventBus } from "../../../../src/core/services/EventBus.js";
import { EVENTS } from "../../../../src/shared/constants/Events.js";

vi.mock("../../../../src/core/services/EventBus.js", () => ({
  eventBus: {
    emit: vi.fn(),
  },
}));

describe("CartService", () => {
  let service;
  let repository;

  const item = (overrides = {}) => ({
    id: 1,
    productId: 1,
    name: "Product A",
    price: 100000,
    quantity: 1,
    subtotal: 100000,
    ...overrides,
  });

  beforeEach(() => {
    vi.clearAllMocks();

    repository = {
      getCart: vi.fn().mockResolvedValue([]),
      addItem: vi.fn().mockResolvedValue([]),
      removeItem: vi.fn().mockResolvedValue([]),
      updateItem: vi.fn().mockResolvedValue([]),
      clear: vi.fn().mockResolvedValue(undefined),
    };

    service = new CartService(repository);
  });

  it("resets the view without clearing the persisted cart", () => {
    service.items = [item()];
    expect(service.reset()).toEqual([]);
    expect(repository.clear).not.toHaveBeenCalled();
    expect(eventBus.emit).not.toHaveBeenCalledWith(EVENTS.CART_CLEARED);
    expect(service.count).toBe(0);
  });

  it("ignores a cart load from an older login session", async () => {
    let finish;
    repository.getCart.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const oldLoad = service.load();
    service.reset();
    const currentItems = [item({ id: "new-session-item" })];
    repository.getCart.mockResolvedValue(currentItems);
    await service.load();
    finish([item({ id: "old-session-item" })]);
    await oldLoad;
    expect(service.items).toEqual(currentItems);
  });

  it("does not restore old items or announce an add after the session resets", async () => {
    let finish;
    repository.addItem.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const oldAdd = service.add(1);
    service.reset();
    finish([item()]);
    await expect(oldAdd).rejects.toThrow("Phiên đăng nhập đã thay đổi");
    expect(service.items).toEqual([]);
    expect(eventBus.emit).not.toHaveBeenCalledWith(
      EVENTS.CART_ITEM_ADDED,
      expect.anything(),
    );
  });

  it("does not announce a removal after the session resets", async () => {
    let finish;
    repository.removeItem.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );

    const oldRemove = service.remove(1);
    service.reset();
    finish([]);

    await expect(oldRemove).rejects.toThrow("Phiên đăng nhập đã thay đổi");
    expect(service.items).toEqual([]);
    expect(eventBus.emit).not.toHaveBeenCalledWith(EVENTS.CART_ITEM_REMOVED, {
      productId: 1,
    });
  });

  it("does not apply an increase after the session resets", async () => {
    service.items = [item()];
    let finish;
    repository.updateItem.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );

    const oldIncrease = service.increase(1);
    service.reset();
    finish([item({ quantity: 2, subtotal: 200000 })]);

    await expect(oldIncrease).rejects.toThrow("Phiên đăng nhập đã thay đổi");
    expect(service.items).toEqual([]);
  });

  it("does not apply a decrease after the session resets", async () => {
    service.items = [item({ quantity: 3, subtotal: 300000 })];
    let finish;
    repository.updateItem.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );

    const oldDecrease = service.decrease(1);
    service.reset();
    finish([item({ quantity: 2, subtotal: 200000 })]);

    await expect(oldDecrease).rejects.toThrow("Phiên đăng nhập đã thay đổi");
    expect(service.items).toEqual([]);
  });

  it("does not clear a newer session's view after an old clear completes", async () => {
    let finish;
    repository.clear.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const oldClear = service.clear();
    service.reset();
    const currentItems = [item({ id: "new-session-item" })];
    repository.getCart.mockResolvedValue(currentItems);
    await service.load();
    finish();
    await expect(oldClear).rejects.toThrow("Phiên đăng nhập đã thay đổi");
    expect(service.items).toEqual(currentItems);
  });

  describe("load", () => {
    it("loads cart from repository and notifies", async () => {
      const items = [item()];
      repository.getCart.mockResolvedValue(items);

      const result = await service.load();

      expect(repository.getCart).toHaveBeenCalledTimes(1);
      expect(result).toEqual(items);
      expect(service.items).toEqual(items);
      expect(eventBus.emit).toHaveBeenCalledWith(EVENTS.CART_UPDATED, {
        items,
        total: 100000,
        count: 1,
        isEmpty: false,
      });
    });

    it.each([
      ["expired session", 401],
      ["server failure", 500],
      ["network failure", 0],
    ])("preserves the current cart when loading fails with %s", async (_label, status) => {
      const currentItems = [item({ id: "existing-item" })];
      const error = Object.assign(new Error("Cart load failed"), { status });
      service.items = currentItems;
      repository.getCart.mockRejectedValue(error);

      await expect(service.load()).rejects.toBe(error);

      expect(service.items).toBe(currentItems);
      expect(service.isEmpty).toBe(false);
      expect(eventBus.emit).not.toHaveBeenCalledWith(
        EVENTS.CART_UPDATED,
        expect.anything(),
      );
    });

    it("ignores a failed cart load after the session has changed", async () => {
      let rejectLoad;
      repository.getCart.mockImplementationOnce(
        () =>
          new Promise((_resolve, reject) => {
            rejectLoad = reject;
          }),
      );
      const oldLoad = service.load();
      const currentItems = [item({ id: "new-session-item" })];
      service.reset();
      service.items = currentItems;

      rejectLoad(Object.assign(new Error("Old session failed"), { status: 500 }));

      await expect(oldLoad).resolves.toBe(currentItems);
      expect(service.items).toBe(currentItems);
    });
  });

  describe("add", () => {
    it("adds an item through repository", async () => {
      const items = [item({ quantity: 2, subtotal: 200000 })];
      repository.addItem.mockResolvedValue(items);

      const result = await service.add(1, 2);

      expect(repository.addItem).toHaveBeenCalledWith(1, 2);
      expect(result).toEqual(items);
      expect(service.items).toEqual(items);
      expect(eventBus.emit).toHaveBeenCalledWith(EVENTS.CART_ITEM_ADDED, {
        productId: 1,
        quantity: 2,
      });
    });

    it("uses quantity 1 by default", async () => {
      repository.addItem.mockResolvedValue([item()]);

      await service.add(1);

      expect(repository.addItem).toHaveBeenCalledWith(1, 1);
    });
  });

  describe("remove", () => {
    it("removes an item through repository", async () => {
      service.items = [item()];
      repository.removeItem.mockResolvedValue([]);

      const result = await service.remove(1);

      expect(repository.removeItem).toHaveBeenCalledWith(1);
      expect(result).toEqual([]);
      expect(service.items).toEqual([]);
      expect(eventBus.emit).toHaveBeenCalledWith(EVENTS.CART_ITEM_REMOVED, {
        productId: 1,
      });
    });
  });

  describe("increase", () => {
    it("increments the current quantity", async () => {
      service.items = [item({ quantity: 2, subtotal: 200000 })];
      const updated = [item({ quantity: 3, subtotal: 300000 })];
      repository.updateItem.mockResolvedValue(updated);

      const result = await service.increase(1);

      expect(repository.updateItem).toHaveBeenCalledWith(1, 3);
      expect(result).toEqual(updated);
      expect(service.count).toBe(3);
    });

    it("uses quantity 1 when item is not currently loaded", async () => {
      repository.updateItem.mockResolvedValue([item()]);

      await service.increase(99);

      expect(repository.updateItem).toHaveBeenCalledWith(99, 1);
    });

    it("serializes concurrent increases for the same product", async () => {
      service.items = [item({ quantity: 1 })];
      repository.updateItem.mockImplementation(async (productId, quantity) => [
        item({ quantity, subtotal: quantity * 100000 }),
      ]);

      await Promise.all([service.increase(1), service.increase(1)]);

      expect(repository.updateItem.mock.calls).toEqual([
        [1, 2],
        [1, 3],
      ]);
      expect(service.items[0].quantity).toBe(3);
    });
  });

  describe("decrease", () => {
    it("decrements quantity when quantity is greater than 1", async () => {
      service.items = [item({ quantity: 3, subtotal: 300000 })];
      const updated = [item({ quantity: 2, subtotal: 200000 })];
      repository.updateItem.mockResolvedValue(updated);

      const result = await service.decrease(1);

      expect(repository.updateItem).toHaveBeenCalledWith(1, 2);
      expect(repository.removeItem).not.toHaveBeenCalled();
      expect(result).toEqual(updated);
    });

    it("removes item when quantity reaches zero", async () => {
      service.items = [item({ quantity: 1 })];
      repository.removeItem.mockResolvedValue([]);

      const result = await service.decrease(1);

      expect(repository.removeItem).toHaveBeenCalledWith(1);
      expect(repository.updateItem).not.toHaveBeenCalled();
      expect(result).toEqual([]);
    });

    it("does nothing when item does not exist", async () => {
      service.items = [item()];

      const result = await service.decrease(999);

      expect(result).toBe(service.items);
      expect(repository.removeItem).not.toHaveBeenCalled();
      expect(repository.updateItem).not.toHaveBeenCalled();
    });

    it("serializes concurrent decreases for the same product", async () => {
      service.items = [item({ quantity: 3, subtotal: 300000 })];
      repository.updateItem.mockImplementation(async (productId, quantity) => [
        item({ quantity, subtotal: quantity * 100000 }),
      ]);

      await Promise.all([service.decrease(1), service.decrease(1)]);

      expect(repository.updateItem.mock.calls).toEqual([
        [1, 2],
        [1, 1],
      ]);
      expect(service.items[0].quantity).toBe(1);
      expect(repository.removeItem).not.toHaveBeenCalled();
    });
  });

  describe("clear", () => {
    it("clears repository and local cart", async () => {
      service.items = [item()];

      const result = await service.clear();

      expect(repository.clear).toHaveBeenCalledTimes(1);
      expect(result).toEqual([]);
      expect(service.items).toEqual([]);
      expect(eventBus.emit).toHaveBeenCalledWith(EVENTS.CART_CLEARED);
    });
  });

  describe("mutation ordering", () => {
    it("serializes add followed by remove for the same product", async () => {
      let finishAdd;
      repository.addItem.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finishAdd = resolve;
          }),
      );
      repository.removeItem.mockResolvedValue([]);

      const adding = service.add(1);
      const removing = service.remove(1);

      await Promise.resolve();
      expect(repository.addItem).toHaveBeenCalledWith(1, 1);
      expect(repository.removeItem).not.toHaveBeenCalled();

      finishAdd([item()]);
      await Promise.all([adding, removing]);

      expect(repository.removeItem).toHaveBeenCalledWith(1);
      expect(service.items).toEqual([]);
    });

    it("serializes increase followed by remove for the same product", async () => {
      service.items = [item({ quantity: 1 })];
      let finishIncrease;
      repository.updateItem.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finishIncrease = resolve;
          }),
      );
      repository.removeItem.mockResolvedValue([]);

      const increasing = service.increase(1);
      const removing = service.remove(1);

      await Promise.resolve();
      expect(repository.updateItem).toHaveBeenCalledWith(1, 2);
      expect(repository.removeItem).not.toHaveBeenCalled();

      finishIncrease([item({ quantity: 2, subtotal: 200000 })]);
      await Promise.all([increasing, removing]);

      expect(repository.removeItem).toHaveBeenCalledWith(1);
      expect(service.items).toEqual([]);
    });

    it("waits for pending mutations before clearing the cart", async () => {
      service.items = [item({ quantity: 1 })];
      let finishIncrease;
      repository.updateItem.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finishIncrease = resolve;
          }),
      );

      const increasing = service.increase(1);
      const clearing = service.clear();

      await Promise.resolve();
      expect(repository.clear).not.toHaveBeenCalled();

      finishIncrease([item({ quantity: 2, subtotal: 200000 })]);
      await Promise.all([increasing, clearing]);

      expect(repository.clear).toHaveBeenCalledTimes(1);
      expect(service.items).toEqual([]);
      expect(eventBus.emit).toHaveBeenCalledWith(EVENTS.CART_CLEARED);
    });

    it("does not let a mutation submitted after clear overtake the clear", async () => {
      service.items = [item()];
      let finishClear;
      repository.clear.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finishClear = resolve;
          }),
      );
      repository.addItem.mockResolvedValue([item({ id: 2, productId: 2 })]);

      const clearing = service.clear();
      const adding = service.add(2);

      await vi.waitFor(() => {
        expect(repository.clear).toHaveBeenCalledTimes(1);
      });
      expect(repository.addItem).not.toHaveBeenCalled();

      finishClear();
      await Promise.all([clearing, adding]);

      expect(repository.addItem).toHaveBeenCalledWith(2, 1);
      expect(service.items).toEqual([item({ id: 2, productId: 2 })]);
    });

    it("ignores a cart snapshot requested before a mutation", async () => {
      let finishLoad;
      repository.getCart.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finishLoad = resolve;
          }),
      );
      const staleLoad = service.load();

      const latestItems = [item({ id: "latest-item" })];
      repository.addItem.mockResolvedValue(latestItems);
      await service.add(1);

      finishLoad([item({ id: "stale-item" })]);
      await staleLoad;

      expect(service.items).toEqual(latestItems);
    });
  });

  describe("derived state", () => {
    it("calculates total, count and isEmpty", () => {
      service.items = [
        item({ id: 1, quantity: 2, subtotal: 200000 }),
        item({ id: 2, productId: 2, quantity: 3, subtotal: 150000 }),
      ];

      expect(service.total).toBe(350000);
      expect(service.count).toBe(5);
      expect(service.isEmpty).toBe(false);

      service.items = [];

      expect(service.total).toBe(0);
      expect(service.count).toBe(0);
      expect(service.isEmpty).toBe(true);
    });
  });

  describe("notify", () => {
    it("emits current cart state", () => {
      service.items = [item({ quantity: 2, subtotal: 200000 })];

      service.notify();

      expect(eventBus.emit).toHaveBeenCalledWith(EVENTS.CART_UPDATED, {
        items: service.items,
        total: 200000,
        count: 2,
        isEmpty: false,
      });
    });
  });
});
