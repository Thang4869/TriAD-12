import { Logger } from "../../core/services/Logger.js";

export class RouterService {
  constructor() {
    this.rootPath = this._getRootPath();
    this._initNavigationFeedback();
    Logger.debug(`RouterService initialized with root: ${this.rootPath}`);
  }

  _initNavigationFeedback() {
    if (document.documentElement.dataset.navigationFeedback === "ready") return;

    document.documentElement.dataset.navigationFeedback = "ready";
    document.addEventListener("click", (event) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return;

      const link = event.target.closest("a[href]");
      if (
        !link ||
        (link.target && link.target !== "_self") ||
        link.hasAttribute("download")
      )
        return;

      const destination = new URL(link.href, window.location.href);
      if (
        destination.origin !== window.location.origin ||
        (destination.pathname === window.location.pathname &&
          destination.search === window.location.search)
      )
        return;

      document.documentElement.classList.add("is-navigating");
    });
  }

  _getRootPath() {
    const pathname = window.location.pathname;
    if (pathname.includes("/pages/")) {
      return "../";
    }
    return "./";
  }

  _getSiteRootPath() {
    const pathname = window.location.pathname || "/";
    const pagesIndex = pathname.indexOf("/pages/");

    if (pagesIndex >= 0) {
      return `${pathname.slice(0, pagesIndex)}/`;
    }

    if (pathname.endsWith("/")) {
      return pathname;
    }

    return pathname.slice(0, pathname.lastIndexOf("/") + 1) || "/";
  }

  fixHeaderLinks() {
    const siteRoot = this._getSiteRootPath();
    const allLinks = document.querySelectorAll("#header-container a, footer a");

    allLinks.forEach((link) => {
      const href = link.getAttribute("href");
      if (!href) return;

      if (
        href.startsWith("/") ||
        href.startsWith("#") ||
        /^(https?|mailto|javascript|tel):/i.test(href)
      ) {
        return;
      }

      let targetPath;
      if (href === "./") {
        targetPath = siteRoot;
      } else if (href.startsWith("./pages/")) {
        targetPath = new URL(href.slice(2), `http://localhost${siteRoot}`)
          .pathname;
      } else if (href.startsWith("pages/")) {
        targetPath = new URL(href, `http://localhost${siteRoot}`).pathname;
      } else if (href.startsWith("./")) {
        targetPath = new URL(href.slice(2), `http://localhost${siteRoot}`)
          .pathname;
      } else {
        return;
      }

      link.setAttribute(
        "href",
        `${targetPath}${new URL(href, `http://localhost${siteRoot}`).search}${new URL(href, `http://localhost${siteRoot}`).hash}`,
      );
    });

    Logger.debug("Header links fixed.");
  }

  fixContentLinks() {
    const root = this.rootPath;

    document.querySelectorAll("#page-content img").forEach((img) => {
      const src = img.getAttribute("src");
      if (!src) return;

      if (src.startsWith("images/")) {
        img.src = root === "./" ? `./${src}` : `../${src}`;
      } else if (src.startsWith("../images/")) {
        img.src = root === "./" ? src.replace("../", "./") : src;
      } else if (src.startsWith("./images/")) {
        img.src = root === "./" ? src : src.replace("./", "../");
      }
    });

    document.querySelectorAll("#page-content a").forEach((link) => {
      const href = link.getAttribute("href");
      if (!href) return;

      if (/^(https?|#|mailto|javascript|tel)/i.test(href)) return;

      if (href.startsWith("pages/")) {
        if (root === "./") {
          link.href = href;
        } else if (root === "../") {
          link.href = href.replace("pages/", "");
        }
      } else if (href.startsWith("./pages/")) {
        if (root === "./") {
          link.href = href.replace("./", "");
        } else if (root === "../") {
          link.href = href.replace("./pages/", "");
        }
      }
    });

    Logger.debug("Content links fixed.");
  }

  resolve(path) {
    if (path.startsWith("/")) return path;
    return this.rootPath + path;
  }
}
