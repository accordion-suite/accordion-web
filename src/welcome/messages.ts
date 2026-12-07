// Adds the welcome's text to the app's messages, with Settings' for the
// appearance choices it shares. The welcome's entry module imports this
// first, and so does anything tests import on its own.

import "../settings/messages.ts";
import { addMessages } from "../i18n.ts";
import { welcomeEn } from "../messages/welcome.en.ts";

addMessages(welcomeEn);
