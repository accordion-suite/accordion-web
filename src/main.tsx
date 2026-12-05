import { render } from "preact";

import "./app.css";
import { App } from "./shell/app.tsx";
import { applyAppearance, applyColor, applyStyle, savedAppearance, savedColor, savedStyle } from "./shell/appearance.ts";

applyAppearance(savedAppearance());
applyStyle(savedStyle());
applyColor(savedColor());

const root = document.getElementById("app");
if (root) render(<App />, root);
