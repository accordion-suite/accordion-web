import { render } from "preact";

import "./app.css";
import { App } from "./shell/app.tsx";
import {
  applyAppearance,
  applyColor,
  applyStyle,
  applyVision,
  matchBrowserBar,
  savedAppearance,
  savedColor,
  savedStyle,
  savedVision,
} from "./shell/appearance.ts";
import { applySidebarCollapsed, followOtherTabs, savedSidebarCollapsed } from "./shell/sidebar.ts";

applyAppearance(savedAppearance());
applyStyle(savedStyle());
applyColor(savedColor());
applyVision(savedVision());
applySidebarCollapsed(savedSidebarCollapsed());
followOtherTabs();
// In Auto, the device can switch between light and dark at any time.
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", matchBrowserBar);

const root = document.getElementById("app");
if (root) render(<App />, root);
