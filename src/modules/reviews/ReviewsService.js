const STORAGE_KEY = "triad_reviews";

export class ReviewsService {
  constructor() {
    this.reviews = [];
    this.load();
  }

  load() {
    try {
      const data = localStorage.getItem(STORAGE_KEY);
      const parsed = data ? JSON.parse(data) : [];
      this.reviews = Array.isArray(parsed) ? parsed.filter((review) => this.isValidReview(review)) : [];
    } catch {
      this.reviews = [];
    }
    return this.reviews;
  }

  isValidReview(review) {
    return (
      review !== null &&
      typeof review === "object" &&
      !Array.isArray(review) &&
      typeof review.name === "string" &&
      review.name.trim().length > 0 &&
      typeof review.content === "string" &&
      review.content.trim().length > 0 &&
      Number.isInteger(review.rating) &&
      review.rating >= 1 &&
      review.rating <= 5 &&
      (review.createdAt === undefined ||
        (typeof review.createdAt === "string" &&
          Number.isFinite(Date.parse(review.createdAt))))
    );
  }

  save(reviews) {
    if (!Array.isArray(reviews) || !reviews.every((review) => this.isValidReview(review))) return false;

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(reviews));
      this.reviews = reviews;
      return true;
    } catch {
      return false;
    }
  }

  getAll() {
    return [...this.reviews];
  }

  getLatest(limit = 3) {
    return [...this.reviews].reverse().slice(0, limit);
  }

  add(reviewData) {
    const newReview = {
      id: this.generateId(),
      ...reviewData,
      createdAt: new Date().toISOString(),
    };
    const nextReviews = [...this.reviews, newReview];
    if (!this.save(nextReviews)) {
      throw new Error("Unable to save review locally.");
    }
    return newReview;
  }

  getStats() {
    if (this.reviews.length === 0) {
      return { total: 0, average: 0, averageDisplay: "0/5" };
    }
    const total = this.reviews.length;
    const sum = this.reviews.reduce((acc, r) => acc + r.rating, 0);
    const average = sum / total;
    return {
      total,
      average,
      averageDisplay: `${average.toFixed(1)}/5`,
    };
  }

  generateId() {
    return Date.now().toString(36) + Math.random().toString(36).substr(2, 5);
  }

  formatDate(dateStr) {
    const date = new Date(dateStr);
    if (!dateStr || !Number.isFinite(date.getTime())) return "Date unavailable";
    const now = new Date();
    const diff = Math.floor((now - date) / (1000 * 60 * 60 * 24));

    if (diff < 0) return "Date unavailable";
    if (diff === 0) return "Today";
    if (diff === 1) return "Yesterday";
    if (diff < 7) return `${diff} days ago`;
    if (diff < 30) return `${Math.floor(diff / 7)} weeks ago`;
    if (diff < 365) return `${Math.floor(diff / 30)} months ago`;
    return `${Math.floor(diff / 365)} years ago`;
  }

  getAvatarColor(name) {
    const colors = [
      "bg-brand-accent",
      "bg-brand-orange",
      "bg-green-500",
      "bg-purple-500",
      "bg-pink-500",
      "bg-blue-500",
    ];
    let hash = 0;
    for (let i = 0; i < name.length; i++) {
      hash = name.charCodeAt(i) + ((hash << 5) - hash);
    }
    return colors[Math.abs(hash) % colors.length];
  }

  getInitials(name) {
    const parts = name.split(" ").filter((w) => w.length > 0);
    if (parts.length === 0) return "";
    if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
    return parts
      .map((w) => w[0])
      .join("")
      .toUpperCase()
      .slice(0, 2);
  }

  escapeHtml(text) {
    const div = document.createElement("div");
    div.textContent = text;
    return div.innerHTML;
  }

  renderStars(rating) {
    const normalizedRating = Math.max(0, Math.min(5, Number(rating) || 0));

    return Array.from({ length: 5 }, (_, index) => {
      const iconClass =
        index < normalizedRating ? "ph-fill ph-star" : "ph ph-star";
      return `<i class="${iconClass} text-yellow-400 text-sm" aria-hidden="true"></i>`;
    }).join("");
  }
}
