import { afterEach, describe, expect, it, vi } from "vitest";
import { MotionPreferencesService } from "../../../../src/modules/profile/MotionPreferencesService.js";

function createStorage(initial = null) {
  const values = new Map(initial ? [["triad_motion_preferences", initial]] : []);
  return {
    getItem: vi.fn((key) => values.get(key) ?? null),
    setItem: vi.fn((key, value) => values.set(key, value)),
  };
}

describe("MotionPreferencesService", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("loads safe defaults when no saved preferences exist", () => {
    const service = new MotionPreferencesService(createStorage(), document.documentElement);
    expect(service.getAll()).toEqual({
      pageTransitions: true,
      navigationProgress: true,
      microInteractions: true,
      loadingEffects: true,
      revealAnimations: true,
      overlayTransitions: true,
      chartAnimations: true,
      dragDropAnimations: true,
    });
  });

  it("persists individual preferences and applies them to the document", () => {
    const storage = createStorage();
    const service = new MotionPreferencesService(storage, document.documentElement);

    service.setPreference("pageTransitions", false);

    expect(storage.setItem).toHaveBeenCalledOnce();
    expect(JSON.parse(storage.setItem.mock.calls[0][1]).pageTransitions).toBe(false);
    expect(document.documentElement.dataset.motionPageTransitions).toBe("false");
  });

  it("ignores malformed saved values and retains defaults for unknown keys", () => {
    const storage = createStorage(JSON.stringify({
      pageTransitions: "false",
      microInteractions: false,
      unexpected: true,
    }));
    const service = new MotionPreferencesService(storage, document.documentElement);

    expect(service.getAll()).toMatchObject({
      pageTransitions: true,
      microInteractions: false,
      navigationProgress: true,
    });
  });

  it("rejects unknown preference names and non-boolean values", () => {
    const service = new MotionPreferencesService(createStorage(), document.documentElement);
    expect(() => service.setPreference("unknown", false)).toThrow(TypeError);
    expect(() => service.setPreference("loadingEffects", "off")).toThrow(TypeError);
  });

  it("honors the operating system reduced-motion preference", () => {
    vi.stubGlobal("matchMedia", vi.fn().mockReturnValue({ matches: true }));
    const service = new MotionPreferencesService(createStorage(), document.documentElement);

    expect(document.documentElement.dataset.motionPageTransitions).toBe("false");
    expect(document.documentElement.dataset.motionMicroInteractions).toBe("false");
    expect(document.documentElement.dataset.motionChartAnimations).toBe("false");
    expect(document.documentElement.dataset.motionDragDropAnimations).toBe("false");
    expect(document.documentElement.dataset.motionSystemReduced).toBe("true");
    service.setPreference("pageTransitions", true);
    expect(document.documentElement.dataset.motionPageTransitions).toBe("false");
  });

  it("reacts when the operating system reduced-motion preference changes", () => {
    let onChange;
    const mediaQuery = {
      matches: false,
      addEventListener: vi.fn((event, listener) => {
        onChange = listener;
      }),
    };
    vi.stubGlobal("matchMedia", vi.fn(() => mediaQuery));

    new MotionPreferencesService(createStorage(), document.documentElement);
    expect(document.documentElement.dataset.motionChartAnimations).toBe("true");

    mediaQuery.matches = true;
    onChange();

    expect(document.documentElement.dataset.motionChartAnimations).toBe("false");
    expect(document.documentElement.dataset.motionSystemReduced).toBe("true");
  });
});
