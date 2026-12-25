import React, { useEffect, useState } from 'react';
import { CheckCircle2, LogIn, LogOut, Undo2 } from 'lucide-react';
import { DirectShareBookingPublic, Language } from '../types/parkshare';
import { t } from '../i18n/translations';

export interface PresenceTimes {
  arrivedAtIso?: string | null;
  leftAtIso?: string | null;
}

export type PresenceAction = 'arrived' | 'left' | 'undo';

interface Props {
  lang: Language;
  bayNumber: string;
  floorOrZone: string;
  booking: DirectShareBookingPublic;
  times: PresenceTimes;
  onMark: (action: PresenceAction) => Promise<string | null>;
}

// Same limits as the server: arrive at most 15 minutes early, undo within 10 minutes.
export const ARRIVE_EARLY_MS = 15 * 60_000;
const UNDO_MS = 10 * 60_000;

export function formatClock(iso: string, lang: Language): string {
  const locale = lang === 'fa' ? 'fa-IR' : lang === 'ar' ? 'ar-EG' : 'nl-NL';
  return new Date(iso).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
}

// The guest's own booking, with one large button for the next step: arrived, then left.
export const MyBookingCard: React.FC<Props> = ({ lang, bayNumber, floorOrZone, booking, times, onMark }) => {
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);

  const mark = async (action: PresenceAction) => {
    setBusy(true);
    setError(await onMark(action));
    setNow(Date.now());
    setBusy(false);
  };

  const startMs = Date.parse(booking.startIso);
  const endMs = Date.parse(booking.endIso);
  const { arrivedAtIso, leftAtIso } = times;
  const step = leftAtIso ? 'gone' : arrivedAtIso ? 'inside' : now < startMs - ARRIVE_EARLY_MS ? 'early' : now < endMs ? 'ready' : 'over';
  const lastIso = leftAtIso ?? arrivedAtIso;
  const canUndo = Boolean(lastIso) && now - Date.parse(lastIso!) < UNDO_MS;
  const sameDay = new Date(startMs).toDateString() === new Date(now).toDateString();
  const arriveFrom = new Date(startMs - ARRIVE_EARLY_MS).toISOString();

  const bigButton =
    'w-full min-h-[56px] px-5 py-3 rounded-2xl text-white text-base font-extrabold inline-flex items-center justify-center gap-2.5 transition-colors disabled:opacity-60';

  return (
    <section
      aria-label={t(lang, 'رزرو من', 'My booking', 'Mijn reservering')}
      className="bg-white border-2 border-[#6E41C4] rounded-3xl p-4 sm:p-5 ps-card-shadow space-y-3"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className="text-base font-extrabold text-slate-900">
          {t(lang, 'رزرو من', 'My booking', 'Mijn reservering')} · {t(lang, 'جای', 'Spot', 'Plek')} {bayNumber}{' '}
          <span className="text-slate-500 font-semibold">({floorOrZone})</span>
        </h2>
        <span className="text-sm font-semibold text-slate-700">
          {!sameDay &&
            `${new Date(startMs).toLocaleDateString(lang === 'fa' ? 'fa-IR' : lang === 'ar' ? 'ar-EG' : 'nl-NL', { weekday: 'short', day: 'numeric', month: 'short' })} · `}
          {formatClock(booking.startIso, lang)} – {formatClock(booking.endIso, lang)}
        </span>
      </div>

      <div aria-live="polite" className="space-y-3">
        {step === 'early' && (
          <p className="text-sm text-slate-700">
            {t(lang, 'دکمهٔ «رسیدم» از این ساعت روشن می‌شود:', 'You can tap “I’ve arrived” from:', 'U kunt op “Ik ben er” tikken vanaf:')}{' '}
            <strong>{formatClock(arriveFrom, lang)}</strong>
          </p>
        )}

        {step === 'ready' && (
          <button type="button" disabled={busy} onClick={() => mark('arrived')} className={`${bigButton} ps-violet-btn`}>
            <LogIn className="w-5 h-5 shrink-0" />
            {t(lang, 'رسیدم', 'I’ve arrived', 'Ik ben er')}
          </button>
        )}

        {(step === 'inside' || step === 'over') && (
          <>
            {arrivedAtIso && (
              <p className="text-sm font-semibold text-emerald-800 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                {t(lang, 'رسیدی، ساعت', 'Arrived at', 'Aangekomen om')} {formatClock(arrivedAtIso, lang)}
              </p>
            )}
            {now >= endMs && (
              <p className="text-sm font-semibold text-amber-900">
                {t(
                  lang,
                  'زمان رزرو تمام شده. اگر جا را خالی کرده‌ای، «رفتم» را بزن.',
                  'Your booking has ended. If the spot is empty, tap “I’ve left”.',
                  'Uw reservering is voorbij. Is de plek leeg? Tik op “Ik ben weg”.'
                )}
              </p>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => mark('left')}
              className={`${bigButton} bg-emerald-700 hover:bg-emerald-800`}
            >
              <LogOut className="w-5 h-5 shrink-0" />
              {t(lang, 'رفتم', 'I’ve left', 'Ik ben weg')}
            </button>
            {now < endMs && (
              <p className="text-xs text-slate-600 text-center">
                {t(
                  lang,
                  'با زدن آن، جا همان لحظه برای همسایه‌ها آزاد می‌شود.',
                  'This frees the spot for neighbors right away.',
                  'De plek komt dan meteen vrij voor buren.'
                )}
              </p>
            )}
          </>
        )}

        {step === 'gone' && (
          <p className="text-sm font-semibold text-emerald-800 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {t(lang, 'ممنون! جا آزاد شد. رفتی، ساعت', 'Thank you! The spot is free. Left at', 'Bedankt! De plek is vrij. Vertrokken om')}{' '}
            {formatClock(leftAtIso!, lang)}
          </p>
        )}

        {error && (
          <p role="alert" className="text-sm font-medium text-rose-700">
            {error}
          </p>
        )}
      </div>

      {canUndo && (
        <button
          type="button"
          disabled={busy}
          onClick={() => mark('undo')}
          className="min-h-[44px] px-3 inline-flex items-center gap-1.5 text-sm font-bold text-[#5A2FA8] hover:underline disabled:opacity-60"
        >
          <Undo2 className="w-4 h-4" />
          {t(lang, 'اشتباه زدم، برگردان', 'Tapped by mistake? Undo', 'Per ongeluk getikt? Herstel')}
        </button>
      )}
    </section>
  );
};
