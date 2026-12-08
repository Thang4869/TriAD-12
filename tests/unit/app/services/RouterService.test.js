import { describe, it, expect, vi, beforeEach } from "vitest";
import { RouterService } from "../../../../src/app/services/RouterService.js";

describe("RouterService", () => {
  let router;

  describe("constructor and rootPath detection", () => {
    it("should detect root as './' when not in /pages/", () => {
      delete window.location;
      window.location = { pathname: "/" };
      router = new RouterService();
      expect(router.rootPath).toBe("./");
    });

    it("should detect root as '../' when in /pages/", () => {
      delete window.location;
      window.location = { pathname: "/pages/about.html" };
      router = new RouterService();
      expect(router.rootPath).toBe("../");
    });
  });

  describe("fixHeaderLinks", () => {
    beforeEach(() => {
      router = new RouterService();
      router.rootPath = "./";
    });

    it("should fix links based on root './'", () => {
      document.body.innerHTML = `
        <div id="header-container">
          <a href="./">Home</a>
          <a href="./pages/about.html">About</a>
          <a href="pages/contact.html">Contact</a>
          <a href="./products.html">Products</a>
        </div>
        <footer>
          <a href="./privacy.html">Privacy</a>
        </footer>
      `;
      router.fixHeaderLinks();
      const links = document.querySelectorAll("a");
      expect(links[0].getAttribute("href")).toBe("/");
      expect(links[1].getAttribute("href")).toBe("/pages/about.html");
      expect(links[2].getAttribute("href")).toBe("/pages/contact.html");
      expect(links[3].getAttribute("href")).toBe("/products.html");
      expect(links[4].getAttribute("href")).toBe("/privacy.html");
    });

    it("should fix links based on root '../'", () => {
      router.rootPath = "../";
      document.body.innerHTML = `
        <div id="header-container">
          <a href="./">Home</a>
          <a href="./pages/about.html">About</a>
          <a href="pages/contact.html">Contact</a>
        </div>
      `;
      router.fixHeaderLinks();
      const links = document.querySelectorAll("a");
      expect(links[0].getAttribute("href")).toBe("/");
      expect(links[1].getAttribute("href")).toBe("/pages/about.html");
      expect(links[2].getAttribute("href")).toBe("/pages/contact.html");
    });

    it("should handle links with missing href (no href attribute)", () => {
      document.body.innerHTML = `
        <div id="header-container">
          <a>No href</a>
          <a href="./">Home</a>
        </div>
      `;
      expect(() => router.fixHeaderLinks()).not.toThrow();
      const links = document.querySelectorAll("a");
      expect(links[0].getAttribute("href")).toBeNull();
      expect(links[1].getAttribute("href")).toBe("/");
    });
  });

  describe("fixContentLinks", () => {
    describe("with root './'", () => {
      beforeEach(() => {
        router = new RouterService();
        router.rootPath = "./";
      });

      it("should fix image src for images/ prefix", () => {
        document.body.innerHTML = `<div id="page-content"><img src="images/1.jpg"></div>`;
        router.fixContentLinks();
        const img = document.querySelector("img");
        expect(img.getAttribute("src")).toBe("./images/1.jpg");
      });

      it("should fix image src for ../images/ prefix", () => {
        document.body.innerHTML = `<div id="page-content"><img src="../images/2.jpg"></div>`;
        router.fixContentLinks();
        const img = document.querySelector("img");
        expect(img.getAttribute("src")).toBe("./images/2.jpg");
      });

      it("should fix image src for ./images/ prefix", () => {
        document.body.innerHTML = `<div id="page-content"><img src="./images/3.jpg"></div>`;
        router.fixContentLinks();
        const img = document.querySelector("img");
        expect(img.getAttribute("src")).toBe("./images/3.jpg");
      });

      it("should handle images with empty or missing src", () => {
        document.body.innerHTML = `
          <div id="page-content">
            <img src="">
            <img>
          </div>
        `;
        expect(() => router.fixContentLinks()).not.toThrow();
        const imgs = document.querySelectorAll("img");
        expect(imgs[0].getAttribute("src")).toBe("");
        expect(imgs[1].getAttribute("src")).toBeNull();
      });

      it("should fix links for pages/ prefix", () => {
        document.body.innerHTML = `<div id="page-content"><a href="pages/blog.html">Blog</a></div>`;
        router.fixContentLinks();
        const link = document.querySelector("a");
        expect(link.getAttribute("href")).toBe("pages/blog.html");
      });

      it("should fix links for ./pages/ prefix", () => {
        document.body.innerHTML = `<div id="page-content"><a href="./pages/about.html">About</a></div>`;
        router.fixContentLinks();
        const link = document.querySelector("a");
        expect(link.getAttribute("href")).toBe("pages/about.html");
      });

      it("should leave external, mailto, anchor links unchanged", () => {
        document.body.innerHTML = `
          <div id="page-content">
            <a href="https://external.com">External</a>
            <a href="mailto:test@example.com">Email</a>
            <a href="#section">Anchor</a>
            <a href="javascript:void(0)">JS</a>
            <a href="tel:123">Phone</a>
          </div>
        `;
        router.fixContentLinks();
        const links = document.querySelectorAll("a");
        expect(links[0].getAttribute("href")).toBe("https://external.com");
        expect(links[1].getAttribute("href")).toBe("mailto:test@example.com");
        expect(links[2].getAttribute("href")).toBe("#section");
        expect(links[3].getAttribute("href")).toBe("javascript:void(0)");
        expect(links[4].getAttribute("href")).toBe("tel:123");
      });

      it("should handle links with empty or missing href", () => {
        document.body.innerHTML = `
          <div id="page-content">
            <a href="">Empty</a>
            <a>Missing</a>
          </div>
        `;
        expect(() => router.fixContentLinks()).not.toThrow();
        const links = document.querySelectorAll("a");
        expect(links[0].getAttribute("href")).toBe("");
        expect(links[1].getAttribute("href")).toBeNull();
      });
    });

    describe("with root '../'", () => {
      beforeEach(() => {
        router = new RouterService();
        router.rootPath = "../";
      });

      it("should fix image src for images/ prefix", () => {
        document.body.innerHTML = `<div id="page-content"><img src="images/1.jpg"></div>`;
        router.fixContentLinks();
        const img = document.querySelector("img");
        expect(img.getAttribute("src")).toBe("../images/1.jpg");
      });

      it("should leave ../images/ prefix unchanged", () => {
        document.body.innerHTML = `<div id="page-content"><img src="../images/2.jpg"></div>`;
        router.fixContentLinks();
        const img = document.querySelector("img");
        expect(img.getAttribute("src")).toBe("../images/2.jpg");
      });

      it("should fix image src for ./images/ prefix to ../images/", () => {
        document.body.innerHTML = `<div id="page-content"><img src="./images/3.jpg"></div>`;
        router.fixContentLinks();
        const img = document.querySelector("img");
        expect(img.getAttribute("src")).toBe("../images/3.jpg");
      });

      it("should fix links for pages/ prefix by removing pages/", () => {
        document.body.innerHTML = `<div id="page-content"><a href="pages/blog.html">Blog</a></div>`;
        router.fixContentLinks();
        const link = document.querySelector("a");
        expect(link.getAttribute("href")).toBe("blog.html");
      });

      it("should fix links for ./pages/ prefix by removing ./pages/", () => {
        document.body.innerHTML = `<div id="page-content"><a href="./pages/about.html">About</a></div>`;
        router.fixContentLinks();
        const link = document.querySelector("a");
        expect(link.getAttribute("href")).toBe("about.html");
      });

      it("should leave other links unchanged (non-matching)", () => {
        document.body.innerHTML = `
          <div id="page-content">
            <a href="products.html">Products</a>
            <a href="./contact.html">Contact</a>
          </div>
        `;
        router.fixContentLinks();
        const links = document.querySelectorAll("a");
        expect(links[0].getAttribute("href")).toBe("products.html");
        expect(links[1].getAttribute("href")).toBe("./contact.html");
      });
    });
  });

  describe("resolve", () => {
    beforeEach(() => {
      router = new RouterService();
      router.rootPath = "./";
    });

    it("should return absolute path as is", () => {
      expect(router.resolve("/absolute/path")).toBe("/absolute/path");
    });

    it("should prepend rootPath to relative paths", () => {
      expect(router.resolve("test.js")).toBe("./test.js");
      router.rootPath = "../";
      expect(router.resolve("test.js")).toBe("../test.js");
    });
  });

  describe("branch coverage - fixHeaderLinks", () => {
    it("should handle href === './' when root is '../'", () => {
      router = new RouterService();
      router.rootPath = "../";
      document.body.innerHTML = `
        <div id="header-container">
          <a href="./">Home</a>
        </div>
      `;
      router.fixHeaderLinks();
      const link = document.querySelector("a");
      expect(link.getAttribute("href")).toBe("/");
    });

    it("should handle href starting with './pages/' when root is '../'", () => {
      router = new RouterService();
      router.rootPath = "../";
      document.body.innerHTML = `
        <div id="header-container">
          <a href="./pages/about.html">About</a>
        </div>
      `;
      router.fixHeaderLinks();
      const link = document.querySelector("a");
      expect(link.getAttribute("href")).toBe("/pages/about.html");
    });

    it("should handle href starting with 'pages/' when root is '../'", () => {
      router = new RouterService();
      router.rootPath = "../";
      document.body.innerHTML = `
        <div id="header-container">
          <a href="pages/contact.html">Contact</a>
        </div>
      `;
      router.fixHeaderLinks();
      const link = document.querySelector("a");
      expect(link.getAttribute("href")).toBe("/pages/contact.html");
    });

    it("should handle href starting with './' (other) when root is '../'", () => {
      router = new RouterService();
      router.rootPath = "../";
      document.body.innerHTML = `
        <div id="header-container">
          <a href="./products.html">Products</a>
        </div>
      `;
      router.fixHeaderLinks();
      const link = document.querySelector("a");
      expect(link.getAttribute("href")).toBe("/products.html");
    });
  });

  describe("branch coverage - fixContentLinks", () => {
    it("should handle image src with 'images/' prefix when root is '../'", () => {
      router = new RouterService();
      router.rootPath = "../";
      document.body.innerHTML = `<div id="page-content"><img src="images/1.jpg"></div>`;
      router.fixContentLinks();
      const img = document.querySelector("img");
      expect(img.getAttribute("src")).toBe("../images/1.jpg");
    });

    it("should handle image src with '../images/' prefix when root is './'", () => {
      router = new RouterService();
      router.rootPath = "./";
      document.body.innerHTML = `<div id="page-content"><img src="../images/2.jpg"></div>`;
      router.fixContentLinks();
      const img = document.querySelector("img");
      expect(img.getAttribute("src")).toBe("./images/2.jpg");
    });

    it("should handle image src with './images/' prefix when root is '../'", () => {
      router = new RouterService();
      router.rootPath = "../";
      document.body.innerHTML = `<div id="page-content"><img src="./images/3.jpg"></div>`;
      router.fixContentLinks();
      const img = document.querySelector("img");
      expect(img.getAttribute("src")).toBe("../images/3.jpg");
    });

    it("should handle link href with 'pages/' prefix when root is './'", () => {
      router = new RouterService();
      router.rootPath = "./";
      document.body.innerHTML = `<div id="page-content"><a href="pages/blog.html">Blog</a></div>`;
      router.fixContentLinks();
      const link = document.querySelector("a");
      expect(link.getAttribute("href")).toBe("pages/blog.html");
    });

    it("should handle link href with './pages/' prefix when root is '../'", () => {
      router = new RouterService();
      router.rootPath = "../";
      document.body.innerHTML = `<div id="page-content"><a href="./pages/about.html">About</a></div>`;
      router.fixContentLinks();
      const link = document.querySelector("a");
      expect(link.getAttribute("href")).toBe("about.html");
    });
  });
});

describe("RouterService ignored links", () => {
  it("leaves empty and external content links unchanged", () => {
    const router = new RouterService();
    router.rootPath = "../";
    document.body.innerHTML =
      '<div id="page-content"><a id="empty"></a><a id="external" href="https://example.com">External</a><a id="anchor" href="#section">Anchor</a></div>';
    router.fixContentLinks();
    expect(document.getElementById("empty").getAttribute("href")).toBeNull();
    expect(document.getElementById("external").getAttribute("href")).toBe(
      "https://example.com",
    );
    expect(document.getElementById("anchor").getAttribute("href")).toBe(
      "#section",
    );
  });

  it("leaves header links without href unchanged", () => {
    const router = new RouterService();
    document.body.innerHTML =
      '<div id="header-container"><a id="missing">No href</a></div>';
    router.fixHeaderLinks();
    expect(document.getElementById("missing").hasAttribute("href")).toBe(false);
  });
});

describe("RouterService unsupported content URLs", () => {
  it("leaves non-rewritable relative links and images unchanged", () => {
    const router = new RouterService();
    router.rootPath = "../";
    document.body.innerHTML =
      '<div id="page-content"><a id="relative" href="catalog">Catalog</a><img id="external-image" src="https://example.com/image.png"></div>';
    router.fixContentLinks();
    router.fixContentLinks();
    expect(document.getElementById("relative").getAttribute("href")).toBe(
      "catalog",
    );
    expect(document.getElementById("external-image").getAttribute("src")).toBe(
      "https://example.com/image.png",
    );
  });
});

describe("RouterService empty and non-routable values", () => {
  it("leaves content image sources and links absent or empty", () => {
    const router = new RouterService();
    router.rootPath = "./";
    document.body.innerHTML = `
      <div id="page-content">
        <img>
        <img src="">
        <a>missing</a>
        <a href="">empty</a>
        <a id="data-link" href="data:text/plain,hello">data</a>
      </div>
    `;
    expect(() => router.fixContentLinks()).not.toThrow();
    expect(
      document.querySelectorAll("#page-content img")[0].getAttribute("src"),
    ).toBeNull();
    expect(
      document.querySelectorAll("#page-content img")[1].getAttribute("src"),
    ).toBe("");
    expect(document.getElementById("data-link").getAttribute("href")).toBe(
      "data:text/plain,hello",
    );
  });
});

describe("RouterService navigation feedback", () => {
  beforeEach(() => {
    delete window.location;
    window.location = {
      pathname: "/current.html",
      href: "https://localhost/current.html",
      origin: "https://localhost",
    };
    delete document.documentElement.dataset.navigationFeedback;
    document.documentElement.classList.remove("is-navigating");
    document.body.innerHTML = "";
    new RouterService();
    document.addEventListener("click", (event) => event.preventDefault(), {
      once: true,
    });
  });

  it("shows navigation feedback for same-origin page links", () => {
    document.body.innerHTML =
      '<a id="next" href="https://localhost/pages/products.html">Products</a>';
    document
      .getElementById("next")
      .dispatchEvent(
        new MouseEvent("click", { bubbles: true, button: 0, cancelable: true }),
      );

    expect(document.documentElement.classList.contains("is-navigating")).toBe(
      true,
    );
  });

  it("does not show navigation feedback for external links", () => {
    document.body.innerHTML =
      '<a id="external" href="https://example.com">External</a>';
    document
      .getElementById("external")
      .dispatchEvent(
        new MouseEvent("click", { bubbles: true, button: 0, cancelable: true }),
      );

    expect(document.documentElement.classList.contains("is-navigating")).toBe(
      false,
    );
  });
});

describe("RouterService header links outside rewrite patterns", () => {
  it("leaves absolute, anchor, and ordinary relative header links unchanged", () => {
    const router = new RouterService();
    router.rootPath = "../";
    document.body.innerHTML = `
      <div id="header-container">
        <a id="absolute" href="https://example.com/path">External</a>
        <a id="anchor" href="#section">Section</a>
        <a id="relative" href="catalog">Catalog</a>
      </div>
    `;

    router.fixHeaderLinks();

    expect(document.getElementById("absolute").getAttribute("href")).toBe(
      "https://example.com/path",
    );
    expect(document.getElementById("anchor").getAttribute("href")).toBe(
      "#section",
    );
    expect(document.getElementById("relative").getAttribute("href")).toBe(
      "catalog",
    );
  });
});

describe("RouterService canonical header navigation", () => {
  it("keeps header links rooted when called repeatedly from nested pages", () => {
    delete window.location;
    window.location = { pathname: "/pages/products.html" };
    const router = new RouterService();
    document.body.innerHTML =
      '<div id="header-container"><a href="./pages/contact.html">Contact</a></div>';
    router.fixHeaderLinks();
    router.fixHeaderLinks();
    expect(
      document.querySelector("#header-container a").getAttribute("href"),
    ).toBe("/pages/contact.html");
  });
  it("preserves a project base path for hosted subpath deployments", () => {
    delete window.location;
    window.location = { pathname: "/TriAD-12/pages/products.html" };
    const router = new RouterService();
    document.body.innerHTML =
      '<div id="header-container"><a href="./pages/contact.html">Contact</a></div>';
    router.fixHeaderLinks();
    expect(
      document.querySelector("#header-container a").getAttribute("href"),
    ).toBe("/TriAD-12/pages/contact.html");
  });
});
