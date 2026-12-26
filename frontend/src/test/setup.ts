import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

if (typeof globalThis.ResizeObserver === "undefined") {
  class ResizeObserverStub implements ResizeObserver {
    observe(): void {
      // No-op in jsdom
    }

    unobserve(): void {
      // No-op in jsdom
    }

    disconnect(): void {
      // No-op in jsdom
    }
  }
  globalThis.ResizeObserver = ResizeObserverStub;
}

if (typeof Element.prototype.scrollIntoView !== "function") {
  Element.prototype.scrollIntoView = () => {
    // No-op in jsdom for cmdk
  };
}

afterEach(() => {
  cleanup();
});
