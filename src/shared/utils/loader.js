export async function loadComponent(elementId, filePath, callback = null) {
  const element = document.getElementById(elementId);
  const hadLoadingClass = element?.classList.contains("is-loading") ?? false;
  const previousAriaBusy = element?.getAttribute("aria-busy");
  let loadingTimer;

  if (element) {
    element.setAttribute("aria-busy", "true");
    loadingTimer = setTimeout(() => {
      element.classList.add("is-loading");
    }, 160);
  }

  try {
    const url = new URL(filePath, document.baseURI).href;
    console.log(`Loading: ${url}`);

    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }
    const html = await response.text();
    if (element) {
      element.innerHTML = html;
      console.log(`Loaded: ${filePath}`);
      if (callback) callback();
      return html;
    }

    console.warn(`Element #${elementId} not found`);
    return null;
  } catch (error) {
    console.error(`Error loading ${filePath}:`, error);
    return null;
  } finally {
    clearTimeout(loadingTimer);
    if (element) {
      if (!hadLoadingClass) element.classList.remove("is-loading");
      if (previousAriaBusy === null) {
        element.removeAttribute("aria-busy");
      } else {
        element.setAttribute("aria-busy", previousAriaBusy);
      }
    }
  }
}

export async function loadComponents(components) {
  return Promise.all(
    components.map(async (config) => {
      const existingElement = document.getElementById(config.elementId);
      if (!existingElement && config.optional) {
        return { ...config, success: true, skipped: true };
      }
      if (config.skipIfPresent && existingElement?.innerHTML.trim()) {
        return { ...config, success: true };
      }

      const result = await loadComponent(
        config.elementId,
        config.filePath,
        config.callback,
      );

      return { ...config, success: !!result };
    }),
  );
}

export function injectComponent(selector, filePath, position = "afterbegin") {
  const basePath = window.location.pathname.substring(
    0,
    window.location.pathname.lastIndexOf("/") + 1,
  );
  const url = basePath + filePath.replace(/^\.\//, "");

  fetch(url)
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.text();
    })
    .then((html) => {
      const target = document.querySelector(selector);
      if (target) {
        target.insertAdjacentHTML(position, html);
        console.log(`Injected: ${filePath}`);
      } else {
        console.warn(`Selector not found: ${selector}`);
      }
    })
    .catch((err) => console.error("Error injecting component:", err));
}
