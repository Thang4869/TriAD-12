const STORAGE_KEY = "triad_motion_preferences";
const DEFAULT_PREFERENCES = Object.freeze({
  pageTransitions: true,
  navigationProgress: true,
  microInteractions: true,
  loadingEffects: true,
  revealAnimations: true,
  overlayTransitions: true,
  chartAnimations: true,
  dragDropAnimations: true,
});

export class MotionPreferencesService {
  constructor(storage, root = globalThis.document?.documentElement) {
    try {
      this.storage = storage ?? globalThis.localStorage;
    } catch {
      this.storage = storage ?? null;
    }
    this.root = root;
    this.systemMotionQuery = globalThis.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    );
    this.systemMotionQuery?.addEventListener?.("change", () => this.apply());
    this.preferences = this.load();
    this.apply();
  }

  load() {
    try {
      const stored = this.storage?.getItem(STORAGE_KEY);
      if (!stored) return { ...DEFAULT_PREFERENCES };
      const parsed = JSON.parse(stored);
      return Object.fromEntries(
        Object.entries(DEFAULT_PREFERENCES).map(([key, fallback]) => [
          key,
          typeof parsed?.[key] === "boolean" ? parsed[key] : fallback,
        ]),
      );
    } catch {
      return { ...DEFAULT_PREFERENCES };
    }
  }

  getAll() {
    return { ...this.preferences };
  }

  setPreference(key, enabled) {
    if (!Object.hasOwn(DEFAULT_PREFERENCES, key) || typeof enabled !== "boolean") {
      throw new TypeError("Unsupported motion preference");
    }
    this.preferences = { ...this.preferences, [key]: enabled };
    try {
      this.storage?.setItem(STORAGE_KEY, JSON.stringify(this.preferences));
    } catch {
      // Preferences remain active for this page when storage is unavailable.
    }
    this.apply();
    return this.getAll();
  }

  apply() {
    if (!this.root) return;
    const reducedBySystem = this.systemMotionQuery?.matches === true;
    const settings = reducedBySystem
      ? Object.fromEntries(Object.keys(DEFAULT_PREFERENCES).map((key) => [key, false]))
      : this.preferences;

    this.root.dataset.motionPageTransitions = String(settings.pageTransitions);
    this.root.dataset.motionNavigationProgress = String(settings.navigationProgress);
    this.root.dataset.motionMicroInteractions = String(settings.microInteractions);
    this.root.dataset.motionLoadingEffects = String(settings.loadingEffects);
    this.root.dataset.motionRevealAnimations = String(settings.revealAnimations);
    this.root.dataset.motionOverlayTransitions = String(settings.overlayTransitions);
    this.root.dataset.motionChartAnimations = String(settings.chartAnimations);
    this.root.dataset.motionDragDropAnimations = String(settings.dragDropAnimations);
    this.root.dataset.motionSystemReduced = String(reducedBySystem);
  }
}

export const motionPreferences = new MotionPreferencesService();
