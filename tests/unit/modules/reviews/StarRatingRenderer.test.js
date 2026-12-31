import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { StarRatingRenderer } from "../../../../src/modules/reviews/StarRatingRenderer.js";

describe("StarRatingRenderer", () => {
  let renderer;

  beforeEach(() => {
    document.body.innerHTML = `
      <div id="star-rating">
        <i class="star-rating" data-value="1"></i>
        <i class="star-rating" data-value="2"></i>
        <i class="star-rating" data-value="3"></i>
        <i class="star-rating" data-value="4"></i>
        <i class="star-rating" data-value="5"></i>
      </div>
      <span id="selected-rating">0/5</span>
    `;
    renderer = new StarRatingRenderer("#star-rating", "#selected-rating");
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("should initialize with no rating and expose an accessible radio group", () => {
    expect(renderer.getRating()).toBe(0);
    expect(document.getElementById("selected-rating").textContent).toBe("0/5");

    const container = document.getElementById("star-rating");
    const stars = document.querySelectorAll(".star-rating");
    expect(container.getAttribute("role")).toBe("radiogroup");
    expect(container.getAttribute("aria-label")).toBe("Product rating");
    expect(stars[0].getAttribute("role")).toBe("radio");
    expect(stars[0].getAttribute("aria-label")).toBe("1 out of 5 stars");
    expect(stars[0].getAttribute("aria-checked")).toBe("false");
    expect(stars[0].tabIndex).toBe(0);
    expect(stars[1].tabIndex).toBe(-1);
  });

  it("should select rating on click", () => {
    const stars = document.querySelectorAll(".star-rating");
    stars[3].click();
    expect(renderer.getRating()).toBe(4);
    expect(document.getElementById("selected-rating").textContent).toBe("4/5");
  });

  it("should select and move between ratings with keyboard controls", () => {
    const stars = document.querySelectorAll(".star-rating");

    stars[0].dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
    );
    expect(renderer.getRating()).toBe(2);
    expect(document.activeElement).toBe(stars[1]);
    expect(stars[1].getAttribute("aria-checked")).toBe("true");

    stars[1].dispatchEvent(
      new KeyboardEvent("keydown", { key: " ", bubbles: true }),
    );
    expect(renderer.getRating()).toBe(2);
    expect(document.getElementById("selected-rating").textContent).toBe("2/5");
  });

  it("should reset rating", () => {
    const stars = document.querySelectorAll(".star-rating");
    stars[2].click();
    renderer.reset();
    expect(renderer.getRating()).toBe(0);
    expect(document.getElementById("selected-rating").textContent).toBe("0/5");
    expect(document.querySelector(".star-rating").getAttribute("aria-checked")).toBe("false");
    expect(document.querySelector(".star-rating").tabIndex).toBe(0);
  });

  it("should return early if container is not found", () => {
    document.getElementById("star-rating")?.remove();
    expect(() => {
      const newRenderer = new StarRatingRenderer(
        "#star-rating",
        "#selected-rating",
      );
      expect(newRenderer.container).toBeNull();
    }).not.toThrow();
  });

  it("should handle missing display element", () => {
    document.getElementById("selected-rating")?.remove();
    const newRenderer = new StarRatingRenderer(
      "#star-rating",
      "#selected-rating",
    );
    const stars = document.querySelectorAll(".star-rating");
    stars[0].click();
    expect(newRenderer.getRating()).toBe(1);
    expect(document.getElementById("selected-rating")).toBeNull();
  });

  it("should reset rating when display element is missing", () => {
    document.getElementById("selected-rating")?.remove();
    const newRenderer = new StarRatingRenderer(
      "#star-rating",
      "#selected-rating",
    );
    document.querySelectorAll(".star-rating")[2].click();

    expect(() => newRenderer.reset()).not.toThrow();
    expect(newRenderer.getRating()).toBe(0);
    expect(document.getElementById("selected-rating")).toBeNull();
  });

  it("should call _updateStars on mouseenter and mouseleave", () => {
    const stars = document.querySelectorAll(".star-rating");
    const updateSpy = vi.spyOn(renderer, "_updateStars");

    stars[0].dispatchEvent(new MouseEvent("mouseenter"));
    expect(updateSpy).toHaveBeenCalledWith(0);

    stars[0].dispatchEvent(new MouseEvent("mouseleave"));
    expect(updateSpy).toHaveBeenCalledWith(-1);

    stars[3].click();
    stars[3].dispatchEvent(new MouseEvent("mouseleave"));
    expect(updateSpy).toHaveBeenCalledWith(3);
  });
});
