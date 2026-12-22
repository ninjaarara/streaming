import i18n from "i18next"
import { initReactI18next } from "react-i18next"
import HttpBackend from "i18next-http-backend"
import LanguageDetector from "i18next-browser-languagedetector"

// Avoid a translation request waterfall before React can paint the first screen.
declare const __HOME_TRANSLATIONS__: Record<string, Record<string, object>>
const resources = typeof __HOME_TRANSLATIONS__ === "undefined" ? {} : __HOME_TRANSLATIONS__

i18n.use(HttpBackend)
    .use(LanguageDetector)
    .use(initReactI18next)
    .init({
        fallbackLng: "en",
        resources,
        partialBundledLanguages: true,
        load: "languageOnly",
        debug: import.meta.env.NODE_ENV === "development",
        interpolation: {
            escapeValue: false,
        },
        backend: {
            loadPath: "/locales/{{lng}}/{{ns}}.json",
        },
        ns: ["common", "player", "settings", "footer", "header", "searchdialog", "watchhistory"],
        defaultNS: "common",
    })

// The user's language choice ("app.locale" persisted by Settings) must win over
// browser detection on every reload — otherwise headings revert to English
// while content language follows the setting (mixed-language UI).
try {
    const stored = localStorage.getItem("app.locale")
    const persisted = stored ? JSON.parse(stored) : undefined
    if (typeof persisted === "string" && persisted && persisted !== i18n.language) {
        void i18n.changeLanguage(persisted)
    }
} catch {
    // ignore malformed storage
}

export default i18n
