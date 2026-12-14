// Adds Mail's text to the app's messages. Mail's entry module imports this
// first, and so does anything tests import on its own.

import { addMessages } from "../i18n.ts";
import { mailEn } from "../messages/mail.en.ts";

addMessages(mailEn);
