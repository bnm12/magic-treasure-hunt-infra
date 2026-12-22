import { createI18n } from "vue-i18n";
import en from "./locales/en.json";
import da from "./locales/da.json";
import { applyDocumentLang, detectLocale } from "./composables/useLocale";

const initialLocale = detectLocale();
applyDocumentLang(initialLocale);

export const i18n = createI18n({
  legacy: false,
  locale: initialLocale,
  fallbackLocale: "en",
  messages: { en, da },
});
