import React from 'react';
import type { Language } from '../types/parkshare';
import { t } from '../i18n/translations';
import { setAnalyticsConsent } from '../utils/analytics';

interface Props {
  lang: Language;
  onDone: () => void;
}

/** Shown only when Google Analytics is set up on this server and the visitor has not chosen yet. */
export const AnalyticsConsentBar: React.FC<Props> = ({ lang, onDone }) => {
  const choose = (consent: 'granted' | 'denied') => {
    setAnalyticsConsent(consent);
    onDone();
  };
  const buttonClass = 'min-h-[40px] px-4 rounded-xl border border-[#5A2FA8] text-[#5A2FA8] bg-white font-bold';

  return (
    <section
      aria-label={t(lang, 'اجازهٔ آمار بازدید', 'Visitor statistics consent', 'Toestemming voor bezoekstatistieken')}
      className="fixed inset-x-3 bottom-3 z-[60] mx-auto max-w-xl rounded-2xl border border-[#E6E0F7] bg-white p-4 shadow-lg text-xs text-slate-700 space-y-3"
    >
      <p>
        {t(
          lang,
          'اجازه می‌دهید آمار بازدید با Google Analytics ثبت شود؟ برای این کار کوکی ذخیره می‌شود و داده به گوگل می‌رود. برنامه بدون آن هم کامل کار می‌کند.',
          'May we measure visits with Google Analytics? This stores cookies and sends data to Google. The app works fully without it.',
          'Mogen we bezoeken meten met Google Analytics? Dit plaatst cookies en stuurt gegevens naar Google. De app werkt ook volledig zonder.'
        )}
      </p>
      <div className="flex gap-2">
        <button type="button" className={buttonClass} onClick={() => choose('denied')}>
          {t(lang, 'نه', 'No', 'Nee')}
        </button>
        <button type="button" className={buttonClass} onClick={() => choose('granted')}>
          {t(lang, 'بله', 'Yes', 'Ja')}
        </button>
      </div>
    </section>
  );
};
