import { useState } from "react";
import { LANGUAGES, setLanguage, t, useLanguage, type Language } from "./language";
import { SettingsSection } from "./SettingsWindow";

export function LanguageSetting() {
  const language = useLanguage();
  const [failed, setFailed] = useState(false);

  const choose = async (id: Language) => {
    setFailed(false);
    setFailed(!(await setLanguage(id)));
  };

  return (
    <>
      {failed ? <p className="mb-3 px-1 text-[14px] text-rose-600">{t("The language could not be loaded. Please check your connection.")}</p> : null}
      <SettingsSection>
        {LANGUAGES.map(({ id, name, code }) => (
          <button
            key={id}
            type="button"
            lang={code}
            aria-pressed={language === id}
            className={`flex min-h-[48px] w-full items-center justify-between border-t border-slate-100 px-4 text-left text-[15px] transition first:border-t-0 hover:bg-slate-50 ${language === id ? "font-bold text-slate-900" : "text-slate-700"}`}
            onClick={() => void choose(id)}
          >
            {name}
            {language === id ? (
              <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5 text-[var(--accent-700)]" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12.5l4.5 4.5L19 7.5" />
              </svg>
            ) : null}
          </button>
        ))}
      </SettingsSection>
    </>
  );
}
