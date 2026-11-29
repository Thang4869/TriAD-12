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
    this._mutationQueue = Promise.resolve();
    this._mutationInFlight = false;
  }

  _enqueueProductMutation(_productId, mutation) {
    const startMutation = () => {
      try {
        return Promise.resolve(mutation());
      } catch (error) {
        return Promise.reject(error);
      }
    };

    // Start the first operation synchronously. This preserves the service's
    // immediate invocation contract while later operations wait in FIFO order.
    const pending = this._mutationInFlight
      ? this._mutationQueue.catch(() => undefined).then(startMutation)
      : startMutation();

    this._mutationInFlight = true;
    this._mutationQueue = pending;

    const releaseQueue = () => {
      if (this._mutationQueue === pending) {
        this._mutationInFlight = false;
      }
    };
    pending.then(releaseQueue, releaseQueue);

    return pending;
  }

  async _executeMutation(version, mutation) {
    if (version !== this._sessionVersion) throw new Error(SESSION_CHANGED);

    const mutationVersion = ++this._mutationVersion;
    try {
      const items = await mutation();
      if (version !== this._sessionVersion) throw new Error(SESSION_CHANGED);

      if (mutationVersion !== this._mutationVersion) return this.items;

      ++this._mutationVersion;
      this._apply(items, version);
      return this.items;
    } catch (error) {
      if (
        version === this._sessionVersion &&
        mutationVersion === this._mutationVersion
      ) {
        ++this._mutationVersion;
        try {
          const latestItems = await this.repository.getCart();
          if (version === this._sessionVersion) {
            ++this._mutationVersion;
            this._apply(latestItems, version);
          }
        } catch {
          // Keep the last known cart if reconciliation is unavailable.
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
    return this._enqueueProductMutation(null, async () => {
      if (version !== this._sessionVersion) throw new Error(SESSION_CHANGED);

      ++this._mutationVersion;
      await this.repository.clear();

      if (version !== this._sessionVersion) throw new Error(SESSION_CHANGED);

      ++this._mutationVersion;
      this._apply([], version);
      eventBus.emit(EVENTS.CART_CLEARED);
      return this.items;
    });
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
