export class StarRatingRenderer {
  constructor(containerSelector, displaySelector) {
    this.container = document.querySelector(containerSelector);
    this.display = document.querySelector(displaySelector);
    this.selectedRating = 0;
    this._init();
  }

  _init() {
    if (!this.container) return;

    this.container.setAttribute("role", "radiogroup");
    this.container.setAttribute("aria-label", "Product rating");

    const stars = this.container.querySelectorAll(".star-rating");
    stars.forEach((star, index) => {
      star.addEventListener("click", () => this._selectRating(index));
      star.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          this._selectRating(index);
          return;
        }

        if (
          event.key === "ArrowRight" ||
          event.key === "ArrowDown" ||
          event.key === "ArrowLeft" ||
          event.key === "ArrowUp"
        ) {
          event.preventDefault();
          const direction =
            event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : -1;
          this._focusRating(index + direction);
        }
      });
      star.addEventListener("mouseenter", () => {
        this._updateStars(index);
      });
      star.addEventListener("mouseleave", () => {
        this._updateStars(this.selectedRating - 1);
      });
    });

    this._syncAccessibility(-1);
  }

  _selectRating(index) {
    this.selectedRating = index + 1;
    this._updateStars(index);
    this._syncAccessibility(index);
    if (this.display) this.display.textContent = `${this.selectedRating}/5`;
  }

  _focusRating(index) {
    const stars = this.container.querySelectorAll(".star-rating");
    const boundedIndex = Math.max(0, Math.min(stars.length - 1, index));
    this._selectRating(boundedIndex);
    stars[boundedIndex]?.focus();
  }

  _syncAccessibility(selectedIndex) {
    const stars = this.container.querySelectorAll(".star-rating");
    const focusIndex = selectedIndex >= 0 ? selectedIndex : 0;

    stars.forEach((star, index) => {
      star.setAttribute("role", "radio");
      star.setAttribute(
        "aria-label",
        `${index + 1} out of ${stars.length} stars`,
      );
      star.setAttribute("aria-checked", String(index === selectedIndex));
      star.setAttribute("tabindex", index === focusIndex ? "0" : "-1");
    });
  }

  _updateStars(index) {
    const stars = this.container.querySelectorAll(".star-rating");
    stars.forEach((s, i) => {
      s.className =
        i <= index
          ? "star-rating ph-fill ph-star text-xl text-yellow-400 cursor-pointer"
          : "star-rating ph ph-star text-xl text-gray-300 cursor-pointer hover:text-yellow-400 transition-colors";
    });
  }

  reset() {
    this.selectedRating = 0;
    this._updateStars(-1);
    this._syncAccessibility(-1);
    if (this.display) this.display.textContent = "0/5";
  }

  getRating() {
    return this.selectedRating;
  }
}
