import "../../styles/components/admin-dashboard.css";
import "../../styles/components/admin-operations.css";
import { AdminService } from "./AdminService.js";
import { authService } from "../auth/AuthService.js";

const FALLBACK_IMAGE = "https://via.placeholder.com/40";

function escapeHtml(value) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character],
  );
}

function sanitizeImageUrl(value) {
  const candidate = String(value ?? "").trim();
  if (!candidate) return FALLBACK_IMAGE;

  try {
    const url = new URL(candidate, window.location.origin);
    return ["http:", "https:"].includes(url.protocol)
      ? candidate
      : FALLBACK_IMAGE;
  } catch {
    return FALLBACK_IMAGE;
  }
}

export class AdminProductController {
  constructor() {
    this.service = new AdminService();
    this.products = [];
    this.searchQuery = "";
    this._bindEvents();
  }

  async init() {
    if (!document.getElementById("admin-products-board")) return;
    if (
      !authService.isAuthenticated ||
      authService.getCurrentUser()?.role !== "ADMIN"
    ) {
      window.location.href = "./admin-dashboard.html";
      return;
    }
    await this.loadProducts();
  }

  async loadProducts() {
    const board = document.getElementById("admin-products-board");
    if (!board) return;
    board.innerHTML =
      '<div class="admin-loading p-8 text-center">Đang tải dữ liệu sản phẩm...</div>';

    try {
      const res = await this.service.getProducts({}, 1, 50);
      this.products = res.products || [];
      this.renderBoard();
    } catch (error) {
      board.textContent =
        "Không thể tải sản phẩm: " + (error?.message || "Vui lòng thử lại.");
      board.classList.add("admin-products-error");
    }
  }

  renderBoard() {
    const board = document.getElementById("admin-products-board");
    if (!board) return;
    const query = this.searchQuery.toLocaleLowerCase("vi");
    const products = this.products.filter((product) =>
      [product.name, product.category, product.slug].some((value) =>
        String(value || "")
          .toLocaleLowerCase("vi")
          .includes(query),
      ),
    );
    const lanes = [
      { active: true, title: "Đang kinh doanh", icon: "ph-storefront" },
      { active: false, title: "Đã ẩn", icon: "ph-eye-slash" },
    ];
    if (!products.length) {
      board.innerHTML =
        '<div class="admin-products-empty">Không tìm thấy sản phẩm phù hợp.</div>';
      return;
    }
    board.innerHTML = lanes
      .map((lane) => {
        const items = products.filter(
          (product) => Boolean(product.isActive) === lane.active,
        );
        const cards = items.length
          ? items
              .map((product) => {
                const image = escapeHtml(sanitizeImageUrl(product.images?.[0]));
                const id = escapeHtml(product.id);
                const name = escapeHtml(product.name);
                const category = escapeHtml(
                  product.category || "Chưa phân loại",
                );
                const price = Number(product.price || 0).toLocaleString(
                  "vi-VN",
                );
                const stock = Number(product.stock || 0);
                const lowStock = lane.active && stock <= 5;
                const action = lane.active ? "delete" : "restore";
                const actionLabel = lane.active
                  ? "Ẩn sản phẩm"
                  : "Hiển thị lại";
                return (
                  '<article class="admin-product-card" draggable="true" data-product-id="' +
                  id +
                  '">' +
                  '<div class="admin-product-card-image"><img src="' +
                  image +
                  '" alt="" loading="lazy"></div>' +
                  '<div class="admin-product-card-content"><div class="admin-product-card-tags"><span>' +
                  category +
                  "</span>" +
                  (lowStock
                    ? '<span class="is-low-stock">Sắp hết hàng</span>'
                    : "") +
                  "</div>" +
                  "<h3>" +
                  name +
                  '</h3><p class="admin-product-price">' +
                  price +
                  " ₫</p>" +
                  '<div class="admin-product-card-meta"><span><i class="ph ph-package"></i> ' +
                  stock +
                  " trong kho</span>" +
                  '<span class="admin-product-card-actions"><button type="button" data-action="edit" data-id="' +
                  id +
                  '">Sửa</button>' +
                  '<button type="button" data-action="' +
                  action +
                  '" data-id="' +
                  id +
                  '">' +
                  actionLabel +
                  "</button></span></div></div></article>"
                );
              })
              .join("")
          : '<div class="admin-products-lane-empty">Chưa có sản phẩm</div>';
        return (
          '<section class="admin-products-lane" data-product-lane="' +
          (lane.active ? "active" : "hidden") +
          '">' +
          '<header><span><i class="ph ' +
          lane.icon +
          '"></i>' +
          lane.title +
          "</span><strong>" +
          items.length +
          "</strong></header>" +
          '<div class="admin-products-lane-cards">' +
          cards +
          "</div></section>"
        );
      })
      .join("");
  }

  _bindEvents() {
    document
      .getElementById("admin-products-search")
      ?.addEventListener("input", (event) => {
        this.searchQuery = event.currentTarget.value.trim();
        this.renderBoard();
      });
    const board = document.getElementById("admin-products-board");
    board?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-action]");
      if (!button) return;
      const id = button.dataset.id;
      if (button.dataset.action === "edit") this.handleEdit(id);
      if (button.dataset.action === "delete") this.handleDelete(id);
      if (button.dataset.action === "restore") this.handleRestore(id);
    });
    board?.addEventListener("dragstart", (event) => {
      const card = event.target.closest("[data-product-id]");
      if (!card) return;
      event.dataTransfer?.setData("text/plain", card.dataset.productId);
      if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
      card.classList.add("is-dragging");
    });
    board?.addEventListener("dragend", (event) => {
      event.target
        .closest("[data-product-id]")
        ?.classList.remove("is-dragging");
      board
        .querySelectorAll("[data-product-lane]")
        .forEach((lane) => lane.classList.remove("is-drop-target"));
    });
    board?.addEventListener("dragover", (event) => {
      const lane = event.target.closest("[data-product-lane]");
      if (!lane) return;
      event.preventDefault();
      lane.classList.add("is-drop-target");
    });
    board?.addEventListener("drop", (event) => {
      const lane = event.target.closest("[data-product-lane]");
      if (!lane) return;
      event.preventDefault();
      const id = event.dataTransfer?.getData("text/plain");
      const product = this.products.find((item) => item.id === id);
      if (
        !product ||
        product.isActive === (lane.dataset.productLane === "active")
      )
        return;
      if (lane.dataset.productLane === "hidden") void this.handleDelete(id);
      else void this.handleRestore(id);
    });

    // Nút mở modal Thêm
    document
      .getElementById("btn-add-product")
      ?.addEventListener("click", () => this.openModal());
    document
      .getElementById("close-product-modal")
      ?.addEventListener("click", () => this.closeModal());
    document
      .getElementById("cancel-product-btn")
      ?.addEventListener("click", () => this.closeModal());

    // Submit form
    document
      .getElementById("product-form")
      ?.addEventListener("submit", (e) => this.handleSubmit(e));
  }

  openModal(product = null) {
    const modal = document.getElementById("product-modal");
    const content = modal.querySelector(".bg-white");
    const form = document.getElementById("product-form");

    form.reset();
    document.getElementById("product-id").value = product ? product.id : "";
    document.getElementById("product-modal-title").textContent = product
      ? "Sửa Sản phẩm"
      : "Thêm Sản phẩm";

    if (product) {
      document.getElementById("product-name").value = product.name;
      document.getElementById("product-slug").value = product.slug;
      document.getElementById("product-desc").value = product.description || "";
      document.getElementById("product-price").value = product.price;
      document.getElementById("product-stock").value = product.stock;
      document.getElementById("product-category").value = product.category;
      document.getElementById("product-image").value =
        product.images?.[0] || "";
    }

    modal.classList.remove("hidden");
    requestAnimationFrame(() => {
      modal.classList.remove("opacity-0");
      content.classList.remove("scale-95");
    });
    document.body.style.overflow = "hidden";
  }

  closeModal() {
    const modal = document.getElementById("product-modal");
    const content = modal.querySelector(".bg-white");
    modal.classList.add("opacity-0");
    content.classList.add("scale-95");
    setTimeout(() => modal.classList.add("hidden"), 300);
    document.body.style.overflow = "";
  }

  async handleSubmit(e) {
    e.preventDefault();
    const id = document.getElementById("product-id").value;
    const isNewProduct = !id;

    const data = {
      name: document.getElementById("product-name").value.trim(),
      slug: document.getElementById("product-slug").value.trim(),
      description: document.getElementById("product-desc").value.trim(),
      price: Number(document.getElementById("product-price").value),
      stock: Number(document.getElementById("product-stock").value),
      category: document.getElementById("product-category").value.trim(),
      images: [document.getElementById("product-image").value.trim()],
      ...(isNewProduct && { isActive: true }),
    };

    const btn = e.target.querySelector('button[type="submit"]');
    btn.disabled = true;
    btn.textContent = "Đang lưu...";

    try {
      if (id) {
        await this.service.updateProduct(id, data);
        window.toast?.success("Thành công", "Đã cập nhật sản phẩm");
      } else {
        await this.service.createProduct(data);
        window.toast?.success("Thành công", "Đã thêm sản phẩm mới");
      }
      this.closeModal();
      await this.loadProducts();
    } catch (error) {
      window.toast?.error("Lỗi", error.message || "Không thể lưu sản phẩm");
    } finally {
      btn.disabled = false;
      btn.textContent = "Lưu sản phẩm";
    }
  }

  handleEdit(id) {
    const product = this.products.find((product) => product.id === id);
    if (product) this.openModal(product);
  }

  async handleDelete(id) {
    if (!confirm("Bạn có chắc chắn muốn ẩn/xoá sản phẩm này?")) return;
    try {
      await this.service.deleteProduct(id);
      window.toast?.success("Thành công", "Đã ẩn sản phẩm");
      await this.loadProducts();
    } catch (error) {
      window.toast?.error("Lỗi", error.message);
    }
  }

  async handleRestore(id) {
    try {
      await this.service.restoreProduct(id);
      window.toast?.success("Thành công", "Đã khôi phục sản phẩm");
      await this.loadProducts();
    } catch (error) {
      window.toast?.error("Lỗi", error.message);
    }
  }
}
