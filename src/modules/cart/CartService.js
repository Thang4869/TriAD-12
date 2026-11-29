import { EVENTS } from "../../shared/constants/Events.js";
import { eventBus } from "../../core/services/EventBus.js";
import { CartRepository } from "./CartRepository.js";

const SESSION_CHANGED =
  "Phiên đăng nhập đã thay đổi. Vui lòng thử lại thao tác.";

export class CartService {
  constructor(repository = new CartRepository()) {
    this.repository = repository;
    this.items = [];
    this._sessionVersion = 0;
    this._mutationVersion = 0;
    this._productMutationQueues = new Map();
    this._mutationQueue = Promise.resolve();
    this._pendingMutations = new Set();
    this._clearBarrier = Promise.resolve();
  }

  _enqueueProductMutation(productId, mutation) {
    const previousProductMutation = this._productMutationQueues.get(productId);
    const previousMutation = this._mutationQueue;
    const clearBarrier = this._clearBarrier;

    // Repository mutations return a full-cart snapshot. Serialize writes globally
    // as well as per product so a later snapshot cannot omit an earlier write.
    const pending = Promise.all([
      previousProductMutation?.catch(() => undefined) ?? Promise.resolve(),
      previousMutation.catch(() => undefined),
      clearBarrier.catch(() => undefined),
    ]).then(mutation);

    this._productMutationQueues.set(productId, pending);
    this._mutationQueue = pending;
    this._pendingMutations.add(pending);

    const cleanup = () => {
      this._pendingMutations.delete(pending);
      if (this._productMutationQueues.get(productId) === pending) {
        this._productMutationQueues.delete(productId);
      }
    };
    pending.then(cleanup, cleanup);

    return pending;
  }

  async _executeMutation(version, mutation) {
    if (version !== this._sessionVersion) throw new Error(SESSION_CHANGED);

    const mutationVersion = ++this._mutationVersion;
    try {
      const items = await mutation();
      if (version !== this._sessionVersion) throw new Error(SESSION_CHANGED);

      // A newer mutation or clear owns the cart snapshot now.
      if (mutationVersion !== this._mutationVersion) return this.items;

      this._mutationVersion += 1;
      this._apply(items, version);
      return this.items;
    } catch (error) {
      // If this was the latest failed write, reconcile the view with the server.
      // A later mutation will perform its own reconciliation if it fails instead.
      if (
        version === this._sessionVersion &&
        mutationVersion === this._mutationVersion
      ) {
        this._mutationVersion += 1;
        try {
          const latestItems = await this.repository.getCart();
          if (version === this._sessionVersion) {
            this._mutationVersion += 1;
            this._apply(latestItems, version);
          }
        } catch {
          // Preserve the last known cart when reconciliation is unavailable.
        }
      }
      throw error;
    }
  }

  async load() {
    const version = this._sessionVersion;
    const mutationVersion = this._mutationVersion;
    let items;
    try {
      items = await this.repository.getCart();
    } catch (error) {
      // Ignore requests made obsolete by a session or cart mutation.
      if (
        version !== this._sessionVersion ||
        mutationVersion !== this._mutationVersion
      ) {
        return this.items;
      }
      throw error;
    }

    if (
      version === this._sessionVersion &&
      mutationVersion === this._mutationVersion
    ) {
      this._apply(items, version);
    }
    return this.items;
  }

  async add(productId, quantity = 1) {
    const version = this._sessionVersion;
    return this._enqueueProductMutation(productId, async () => {
      await this._executeMutation(version, () =>
        this.repository.addItem(productId, quantity),
      );
      eventBus.emit(EVENTS.CART_ITEM_ADDED, { productId, quantity });
      return this.items;
    });
  }

  async remove(productId) {
    const version = this._sessionVersion;
    return this._enqueueProductMutation(productId, async () => {
      await this._executeMutation(version, () =>
        this.repository.removeItem(productId),
      );
      eventBus.emit(EVENTS.CART_ITEM_REMOVED, { productId });
      return this.items;
    });
  }

  async increase(productId) {
    const version = this._sessionVersion;

    return this._enqueueProductMutation(productId, async () => {
      await this._executeMutation(version, async () => {
        const current = this.items.find((item) => item.id === productId);
        const newQuantity = (current?.quantity || 0) + 1;
        return this.repository.updateItem(productId, newQuantity);
      });
      return this.items;
    });
  }

  async decrease(productId) {
    const version = this._sessionVersion;

    return this._enqueueProductMutation(productId, async () => {
      if (version !== this._sessionVersion) throw new Error(SESSION_CHANGED);

      const current = this.items.find((item) => item.id === productId);
      if (!current) return this.items;

      await this._executeMutation(version, () => {
        const newQuantity = current.quantity - 1;
        return newQuantity <= 0
          ? this.repository.removeItem(productId)
          : this.repository.updateItem(productId, newQuantity);
      });
      return this.items;
    });
  }

  async clear() {
    const version = this._sessionVersion;
    const pendingMutations = [...this._pendingMutations];
    const previousClear = this._clearBarrier;

    // Publish the barrier synchronously: mutations submitted after this point
    // wait until every earlier mutation and this clear have completed.
    const clearTask = previousClear
      .catch(() => undefined)
      .then(() => Promise.allSettled(pendingMutations))
      .then(async () => {
        if (version !== this._sessionVersion) throw new Error(SESSION_CHANGED);

        ++this._mutationVersion;
        await this.repository.clear();

        if (version !== this._sessionVersion) throw new Error(SESSION_CHANGED);

        ++this._mutationVersion;
        this._apply([], version);
        eventBus.emit(EVENTS.CART_CLEARED);
        return this.items;
      });

    this._clearBarrier = clearTask.catch(() => undefined);
    return clearTask;
  }

  // Authentication changes clear only this view; the server cart is retained.
  reset() {
    this._sessionVersion += 1;
    this._mutationVersion += 1;
    this.items = [];
    this.notify();
    return this.items;
  }

  _apply(items, version) {
    if (version !== this._sessionVersion) return false;
    this.items = items;
    this.notify();
    return true;
  }

  get total() {
    return this.items.reduce((sum, item) => sum + item.subtotal, 0);
  }
  get count() {
    return this.items.reduce((sum, item) => sum + item.quantity, 0);
  }
  get isEmpty() {
    return this.items.length === 0;
  }

  notify() {
    eventBus.emit(EVENTS.CART_UPDATED, {
      items: this.items,
      total: this.total,
      count: this.count,
      isEmpty: this.isEmpty,
    });
  }
}
