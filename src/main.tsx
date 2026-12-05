import { render } from "preact";

import "./app.css";
import { App } from "./shell/app.tsx";
import { applyAppearance, applyStyle, savedAppearance, savedStyle } from "./shell/appearance.ts";

applyAppearance(savedAppearance());
applyStyle(savedStyle());

const root = document.getElementById("app");
if (root) render(<App />, root);
