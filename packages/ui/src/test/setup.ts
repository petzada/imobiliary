import { cleanup } from '@testing-library/react';
import { afterEach, expect } from 'vitest';

declare module 'vitest' {
  interface Matchers {
    toHaveFocus: () => void;
  }
}

expect.extend({
  toHaveFocus(element: Element) {
    const active = document.activeElement;
    return {
      pass: active === element,
      message: () => `foco esperado em ${element.outerHTML}, mas está em ${active?.outerHTML}`,
    };
  },
});

// APIs de layout que o jsdom não tem e o Radix usa (Select, Tooltip).
if (typeof window !== 'undefined') {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  Object.assign(Element.prototype, {
    scrollIntoView: () => {},
    hasPointerCapture: () => false,
    setPointerCapture: () => {},
    releasePointerCapture: () => {},
  });
  afterEach(cleanup);
}
