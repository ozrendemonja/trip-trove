import { FluentProvider } from "@fluentui/react-components";
import type { Preview } from "@storybook/react";
import { createElement } from "react";
import { configure } from "storybook/test";
import { appTheme } from "../src/shared/fluent/AppTheme";
import "./preview.css";

let focusPrototypeReadGuarded = false;

const guardInstrumentedFocusPrototypeRead = (): void => {
  if (focusPrototypeReadGuarded || typeof HTMLElement === "undefined") return;

  const prototype = HTMLElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(prototype, "focus");
  if (!descriptor?.get || !descriptor.set || typeof document === "undefined") {
    return;
  }

  const instrumentedGet = descriptor.get;
  const instrumentedSet = descriptor.set;
  let currentFocus = instrumentedGet.call(document.body) as HTMLElement["focus"];

  // Storybook 10.5's accessor throws when keyborg reads focus from the
  // prototype. This mirrors the merged upstream fix until it is published.
  Object.defineProperty(prototype, "focus", {
    configurable: descriptor.configurable,
    enumerable: descriptor.enumerable,
    get() {
      if (this === prototype) return currentFocus;
      try {
        return instrumentedGet.call(this);
      } catch {
        return currentFocus;
      }
    },
    set(newFocus: HTMLElement["focus"]) {
      currentFocus = newFocus;
      instrumentedSet.call(this, newFocus);
    }
  });
  focusPrototypeReadGuarded = true;
};

const preview: Preview = {
  beforeAll: () => {
    // Let async queries cover mocked network latency and browser rendering in CI.
    configure({ asyncUtilTimeout: 3000 });
  },
  decorators: [
    (Story) => {
      guardInstrumentedFocusPrototypeRead();
      return createElement(
        FluentProvider,
        { theme: appTheme, className: "storybook-provider" },
        createElement(Story)
      );
    }
  ],
  parameters: {
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i
      }
    }
  }
};

export default preview;
