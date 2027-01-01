import { describe, it, expect, beforeEach, vi } from "vitest";
import { ReviewsService } from "../../../../src/modules/reviews/ReviewsService.js";

describe("ReviewsService", () => {
  let service;
  const mockLocalStorage = {
    getItem: vi.fn(),
    setItem: vi.fn(),
  };

  beforeEach(() => {
    global.localStorage = mockLocalStorage;
    mockLocalStorage.getItem.mockClear();
    mockLocalStorage.setItem.mockClear();
    mockLocalStorage.getItem.mockReturnValue(null);
    service = new ReviewsService();
  });

  describe("Constructor & Storage", () => {
    it("should load default empty array from storage if no data exists", () => {
      expect(service.getAll()).toEqual([]);
      expect(mockLocalStorage.getItem).toHaveBeenCalled();
    });

    it("should load reviews from storage if data exists", () => {
      const mockData = [{ id: "1", name: "John", content: "Great", rating: 5 }];
      mockLocalStorage.getItem.mockReturnValue(JSON.stringify(mockData));
      service = new ReviewsService();
      expect(service.getAll()).toEqual(mockData);
    });

    it("filters invalid stored entries while preserving valid legacy reviews", () => {
      const valid = { id: "1", name: "John", content: "Great", rating: 5 };
      mockLocalStorage.getItem.mockReturnValue(JSON.stringify([
        null, 42, [], {}, { ...valid, name: null }, { ...valid, content: " " },
        { ...valid, rating: "5" }, { ...valid, rating: 6 },
        { ...valid, rating: 2.5 }, { ...valid, createdAt: "invalid" }, valid,
      ]));
      service = new ReviewsService();
      expect(service.getAll()).toEqual([valid]);
      expect(service.getStats().average).toBe(5);
      expect(mockLocalStorage.setItem).not.toHaveBeenCalled();
    });

    it("rejects invalid writes without changing state or storage", () => {
      expect(service.save([null])).toBe(false);
      expect(service.getAll()).toEqual([]);
      expect(mockLocalStorage.setItem).not.toHaveBeenCalled();
      expect(() => service.add({ name: "A", content: "B", rating: 0 }))
        .toThrow("Unable to save review locally.");
    });

    it("handles missing or invalid dates", () => {
      expect(service.formatDate(undefined)).toBe("Date unavailable");
      expect(service.formatDate("invalid")).toBe("Date unavailable");
    });

    it("should handle localStorage errors gracefully during load", () => {
      mockLocalStorage.getItem.mockImplementation(() => {
        throw new Error("Quota exceeded");
      });
      service = new ReviewsService();
      expect(service.getAll()).toEqual([]);
    });

    it("should ignore non-array review data from storage", () => {
      mockLocalStorage.getItem.mockReturnValue(JSON.stringify({ invalid: true }));
      service = new ReviewsService();
      expect(service.getAll()).toEqual([]);
    });

    it("should save reviews to storage", () => {
      const reviews = [{ id: "1", name: "Test", content: "Hi", rating: 5 }];
      service.save(reviews);
      expect(mockLocalStorage.setItem).toHaveBeenCalledWith(
        "triad_reviews",
        JSON.stringify(reviews),
      );
      expect(service.getAll()).toEqual(reviews);
    });

    it("should keep the current state when storage persistence fails", () => {
      const existing = [{ id: "1", name: "Existing", content: "Saved", rating: 5 }];
      service.save(existing);
      mockLocalStorage.setItem.mockImplementationOnce(() => {
        throw new Error("Quota exceeded");
      });

      const result = service.save([
        { id: "2", name: "New", content: "Unsaved", rating: 4 },
      ]);

      expect(result).toBe(false);
      expect(service.getAll()).toEqual(existing);
    });
  });

  describe("CRUD Operations", () => {
    it("should add a new review", () => {
      const review = service.add({ name: "Alice", content: "Good", rating: 4 });
      expect(review.id).toBeDefined();
      expect(review.name).toBe("Alice");
      expect(service.getAll().length).toBe(1);
    });

    it("should reject the review when storage persistence fails", () => {
      mockLocalStorage.setItem.mockImplementationOnce(() => {
        throw new Error("Quota exceeded");
      });

      expect(() =>
        service.add({ name: "Alice", content: "Good", rating: 4 }),
      ).toThrow("Unable to save review locally.");
      expect(service.getAll()).toEqual([]);
    });

    it("should get all reviews", () => {
      service.add({ name: "A", content: "1", rating: 5 });
      service.add({ name: "B", content: "2", rating: 4 });
      expect(service.getAll().length).toBe(2);
    });

    it("should get latest reviews in correct order", () => {
      service.add({ name: "A", content: "1", rating: 5 });
      service.add({ name: "B", content: "2", rating: 4 });
      service.add({ name: "C", content: "3", rating: 3 });
      const latest = service.getLatest(2);
      expect(latest.length).toBe(2);
      expect(latest[0].name).toBe("C");
      expect(latest[1].name).toBe("B");
    });
  });

  describe("Statistics", () => {
    it("should return empty stats when no reviews", () => {
      expect(service.getStats()).toEqual({
        total: 0,
        average: 0,
        averageDisplay: "0/5",
      });
    });

    it("should calculate average rating correctly", () => {
      service.add({ name: "A", content: "1", rating: 5 });
      service.add({ name: "B", content: "2", rating: 4 });
      service.add({ name: "C", content: "3", rating: 3 });
      const stats = service.getStats();
      expect(stats.total).toBe(3);
      expect(stats.average).toBe(4);
      expect(stats.averageDisplay).toBe("4.0/5");
    });
  });

  describe("Utility Methods", () => {
    describe("formatDate", () => {
      it("should return 'Today' for today's date", () => {
        expect(service.formatDate(new Date().toISOString())).toBe("Today");
      });

      it("should return 'Yesterday' for yesterday's date", () => {
        const d = new Date();
        d.setDate(d.getDate() - 1);
        expect(service.formatDate(d.toISOString())).toBe("Yesterday");
      });

      it("should return 'X days ago' for 2-6 days ago", () => {
        const d = new Date();
        d.setDate(d.getDate() - 3);
        expect(service.formatDate(d.toISOString())).toBe("3 days ago");
      });

      it("should return weeks ago for dates older than 7 days", () => {
        const d = new Date();
        d.setDate(d.getDate() - 14);
        expect(service.formatDate(d.toISOString())).toBe("2 weeks ago");
      });

      it("should return months ago for dates older than 30 days", () => {
        const d = new Date();
        d.setDate(d.getDate() - 45);
        expect(service.formatDate(d.toISOString())).toBe("1 months ago");
      });

      it("should return years ago for dates older than 365 days", () => {
        const d = new Date();
        d.setFullYear(d.getFullYear() - 2);
        expect(service.formatDate(d.toISOString())).toBe("2 years ago");
      });
    });

    describe("getAvatarColor", () => {
      it("should return a consistent color from the predefined list", () => {
        const color = service.getAvatarColor("Alice");
        expect(color).toBe(service.getAvatarColor("Alice"));
        expect(service.getAvatarColor("")).toBeDefined();
      });
    });

    describe("getInitials", () => {
      it("should return correct initials", () => {
        expect(service.getInitials("")).toBe("");
        expect(service.getInitials("John Doe")).toBe("JD");
        expect(service.getInitials("Jane")).toBe("J");
      });
    });

    describe("escapeHtml", () => {
      it("should escape HTML entities", () => {
        expect(service.escapeHtml("<script>")).toBe("&lt;script&gt;");
        expect(service.escapeHtml(null)).toBe("");
      });
    });

    describe("generateId & renderStars", () => {
      it("should generate unique IDs", () => {
        expect(service.generateId()).not.toBe(service.generateId());
      });
      const countIcons = (stars, iconClass) =>
        stars.split(`class="${iconClass}`).length - 1;

      it.each([
        [0, 0],
        [3, 3],
        [5, 5],
      ])("should render %i filled stars for a rating of %i", (rating, expectedFilled) => {
        const stars = service.renderStars(rating);

        expect(countIcons(stars, "ph-fill ph-star")).toBe(expectedFilled);
        expect(countIcons(stars, "ph ph-star")).toBe(5 - expectedFilled);
        expect(stars.split('aria-hidden="true"')).toHaveLength(6);
      });

      it("should clamp ratings outside the supported range", () => {
        expect(countIcons(service.renderStars(9), "ph-fill ph-star")).toBe(5);
        expect(countIcons(service.renderStars(-1), "ph-fill ph-star")).toBe(0);
        expect(countIcons(service.renderStars("invalid"), "ph-fill ph-star")).toBe(0);
      });    });
  });
});
