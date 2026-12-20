import { FluentProvider } from "@fluentui/react-components";
import type { Preview } from "@storybook/react";
import { createElement } from "react";
import { configure } from "storybook/test";
import { appTheme } from "../src/shared/fluent/AppTheme";
import "./preview.css";

const preview: Preview = {
  beforeAll: () => {
    // Let async queries cover mocked network latency and browser rendering in CI.
    configure({ asyncUtilTimeout: 3000 });
  },
  decorators: [
    (Story) =>
      createElement(
        FluentProvider,
        { theme: appTheme, className: "storybook-provider" },
        createElement(Story)
      )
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
