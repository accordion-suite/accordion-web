import { render } from "preact";

import "./app.css";
import { App } from "./shell/app.tsx";
import {
  applyAppearance,
  applyColor,
  applyStyle,
  matchBrowserBar,
  savedAppearance,
  savedColor,
  savedStyle,
} from "./shell/appearance.ts";

applyAppearance(savedAppearance());
applyStyle(savedStyle());
applyColor(savedColor());
// In Auto, the device can switch between light and dark at any time.
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", matchBrowserBar);

const root = document.getElementById("app");
if (root) render(<App />, root);
