import { useState } from "react";
import { LANGUAGES, setLanguage, t, useLanguage, type Language } from "./language";

/** The first thing in the settings, so that it is found without understanding the others. */
export function LanguageSetting() {
  const language = useLanguage();
  const [failed, setFailed] = useState(false);

  const choose = async (id: Language) => {
    setFailed(false);
    setFailed(!(await setLanguage(id)));
  };

  return (
    <div className="mb-4 border-b border-slate-100 pb-4">
      <div className="mb-2 text-[13px] font-bold uppercase tracking-[0.16em] text-slate-400">{t("Language")}</div>
      <div className="grid grid-cols-3 gap-2">
        {LANGUAGES.map(({ id, name, code }) => (
          <button
            key={id}
            type="button"
            lang={code}
            aria-pressed={language === id}
            className={`truncate rounded-xl border px-2 py-2 text-center text-[14px] font-semibold text-slate-700 transition ${language === id ? "border-slate-300 bg-slate-50 shadow-sm" : "border-slate-100 hover:bg-slate-50"}`}
            onClick={() => void choose(id)}
          >
            {name}
          </button>
        ))}
      </div>
      {failed ? <div className="mt-2 text-[13px] text-rose-500">{t("The language could not be loaded. Please check your connection.")}</div> : null}
    </div>
  );
}
