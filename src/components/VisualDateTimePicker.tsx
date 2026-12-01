import React, { useMemo, useState } from 'react';
import { Calendar, Clock, SlidersHorizontal, Sparkles } from 'lucide-react';
import { DirectShareBookingPublic, DirectShareSpotPublic, Language } from '../types/parkshare';
import { t } from '../i18n/translations';

interface VisualDateTimePickerProps {
  lang: Language;
  spot: DirectShareSpotPublic;
  spotBookings: DirectShareBookingPublic[];
  startLocal: string;
  endLocal: string;
  onChangeRange: (nextStartLocal: string, nextEndLocal: string) => void;
  liveTimeCheck: {
    ok: boolean;
    hours: number;
    durationText: string;
    message: string;
  } | null;
  hideLiveCheck?: boolean;
}

const TIME_SLOTS_30M: string[] = Array.from({ length: 48 }, (_, i) => {
  const hh = String(Math.floor(i / 2)).padStart(2, '0');
  const mm = i % 2 === 0 ? '00' : '30';
  return `${hh}:${mm}`;
});

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function toYmd(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function toLocalDateTime(d: Date): string {
  return `${toYmd(d)}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function getLocale(lang: Language): string {
  if (lang === 'fa') return 'fa-IR';
  if (lang === 'ar') return 'ar-EG';
  if (lang === 'tr') return 'tr-TR';
  if (lang === 'es') return 'es-ES';
  if (lang === 'nl') return 'nl-NL';
  return 'en-GB';
}

function parseLocalParts(val: string): { ymd: string; hm: string; date: Date } {
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) {
    const now = new Date();
    now.setMinutes(0, 0, 0);
    return { ymd: toYmd(now), hm: `${pad2(now.getHours())}:00`, date: now };
  }
  return {
    ymd: toYmd(d),
    hm: `${pad2(d.getHours())}:${pad2(d.getMinutes())}`,
    date: d,
  };
}

export const VisualDateTimePicker: React.FC<VisualDateTimePickerProps> = ({
  lang,
  spot,
  spotBookings,
  startLocal,
  endLocal,
  onChangeRange,
  liveTimeCheck,
  hideLiveCheck = false,
}) => {
  const [showCustomEnd, setShowCustomEnd] = useState(false);
  const isRtl = lang === 'fa' || lang === 'ar';
  const dirArrow = isRtl ? '←' : '→';
  const locale = getLocale(lang);

  const startParts = useMemo(() => parseLocalParts(startLocal), [startLocal]);
  const endParts = useMemo(() => parseLocalParts(endLocal), [endLocal]);

  const currentDurationHours = useMemo(() => {
    const diff = (endParts.date.getTime() - startParts.date.getTime()) / 3600e3;
    return Number.isFinite(diff) && diff > 0 ? Math.round(diff * 10) / 10 : 4;
  }, [startParts.date, endParts.date]);

  const isOneTime =
    spot.availabilityMode === 'one_time' &&
    Boolean(spot.availableFromIso) &&
    Boolean(spot.availableUntilIso);

  // Build 7 upcoming days for the visual day strip
  const upcomingDays = useMemo(() => {
    const days: { ymd: string; weekday: string; dayNum: string; monthShort: string; relLabel: string | null }[] = [];
    const base = new Date();
    base.setHours(0, 0, 0, 0);
    for (let i = 0; i < 7; i++) {
      const d = new Date(base);
      d.setDate(base.getDate() + i);
      const ymd = toYmd(d);
      const weekday = d.toLocaleDateString(locale, { weekday: 'short' });
      const dayNum = d.toLocaleDateString(locale, { day: 'numeric' });
      const monthShort = d.toLocaleDateString(locale, { month: 'short' });
      const relLabel =
        i === 0
          ? t(lang, 'امروز', 'Today', 'Vandaag')
          : i === 1
            ? t(lang, 'فردا', 'Tomorrow', 'Morgen')
            : null;
      days.push({ ymd, weekday, dayNum, monthShort, relLabel });
    }
    return days;
  }, [lang, locale]);

  // Duration options capped to spot's maxHoursPerBooking
  const maxHrs = spot.fairUse?.maxHoursPerBooking || 24;
  const durationOptions = useMemo(() => {
    const candidates = [2, 3, 4, 6, 8, 12, 24].filter((h) => h <= maxHrs);
    if (candidates.length === 0) return [maxHrs];
    return candidates;
  }, [maxHrs]);

  // Ensure start time option exists in select even if it's e.g. :15 or :45
  const startTimeOptions = useMemo(() => {
    if (TIME_SLOTS_30M.includes(startParts.hm)) return TIME_SLOTS_30M;
    return [...TIME_SLOTS_30M, startParts.hm].sort();
  }, [startParts.hm]);

  const endTimeOptions = useMemo(() => {
    if (TIME_SLOTS_30M.includes(endParts.hm)) return TIME_SLOTS_30M;
    return [...TIME_SLOTS_30M, endParts.hm].sort();
  }, [endParts.hm]);

  const applyStartYmd = (newYmd: string) => {
    const nextStart = new Date(`${newYmd}T${startParts.hm}:00`);
    if (Number.isNaN(nextStart.getTime())) return;
    const durMs = Math.max(1, currentDurationHours) * 3600e3;
    const nextEnd = new Date(nextStart.getTime() + durMs);
    onChangeRange(toLocalDateTime(nextStart), toLocalDateTime(nextEnd));
  };

  const applyStartTime = (newHm: string) => {
    const nextStart = new Date(`${startParts.ymd}T${newHm}:00`);
    if (Number.isNaN(nextStart.getTime())) return;
    const durMs = Math.max(1, currentDurationHours) * 3600e3;
    const nextEnd = new Date(nextStart.getTime() + durMs);
    onChangeRange(toLocalDateTime(nextStart), toLocalDateTime(nextEnd));
  };

  const applyDuration = (hours: number) => {
    const nextEnd = new Date(startParts.date.getTime() + hours * 3600e3);
    onChangeRange(startLocal, toLocalDateTime(nextEnd));
  };

  const applyCustomEnd = (newEndYmd: string, newEndHm: string) => {
    const nextEnd = new Date(`${newEndYmd}T${newEndHm}:00`);
    if (Number.isNaN(nextEnd.getTime())) return;
    onChangeRange(startLocal, toLocalDateTime(nextEnd));
  };

  const applyQuickPreset = (dayOffset: number, startHour: number, durHours: number) => {
    const start = new Date();
    start.setDate(start.getDate() + dayOffset);
    start.setHours(startHour, 0, 0, 0);
    const end = new Date(start.getTime() + durHours * 3600e3);
    onChangeRange(toLocalDateTime(start), toLocalDateTime(end));
  };

  // Compute 24-hour visual timeline segments for the selected start day
  const timelineSegments = useMemo(() => {
    const dayStartMs = new Date(`${startParts.ymd}T00:00:00`).getTime();
    const dayEndMs = dayStartMs + 24 * 3600e3;
    const span = dayEndMs - dayStartMs;

    const toSegment = (sMs: number, eMs: number) => {
      const clampedS = Math.max(dayStartMs, sMs);
      const clampedE = Math.min(dayEndMs, eMs);
      if (clampedE <= clampedS) return null;
      const leftPct = ((clampedS - dayStartMs) / span) * 100;
      const widthPct = Math.max(1.5, ((clampedE - clampedS) / span) * 100);
      return { leftPct, widthPct };
    };

    const booked = spotBookings
      .map((b) => toSegment(Date.parse(b.startIso), Date.parse(b.endIso)))
      .filter((seg): seg is { leftPct: number; widthPct: number } => Boolean(seg));

    const selected = toSegment(startParts.date.getTime(), endParts.date.getTime());

    const oneTimeWindow =
      isOneTime && spot.availableFromIso && spot.availableUntilIso
        ? toSegment(Date.parse(spot.availableFromIso), Date.parse(spot.availableUntilIso))
        : null;

    return { booked, selected, oneTimeWindow };
  }, [startParts.ymd, startParts.date, endParts.date, spotBookings, isOneTime, spot.availableFromIso, spot.availableUntilIso]);

  const formattedSummary = useMemo(() => {
    const sameDay = startParts.ymd === endParts.ymd;
    const startDateLabel = startParts.date.toLocaleDateString(locale, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    });
    const endDateLabel = endParts.date.toLocaleDateString(locale, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    });
    if (sameDay) {
      return `${startDateLabel} · ${startParts.hm} ${dirArrow} ${endParts.hm}`;
    }
    return `${startDateLabel} ${startParts.hm} ${dirArrow} ${endDateLabel} ${endParts.hm}`;
  }, [startParts, endParts, locale, dirArrow]);

  const isCustomDateOutsideStrip = !upcomingDays.some((d) => d.ymd === startParts.ymd);

  return (
    <div className="space-y-4">
      {/* One-time spot quick select OR Always-open smart shortcuts */}
      {isOneTime && spot.availableFromIso && spot.availableUntilIso ? (
        <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-2xl bg-amber-50/90 border border-amber-200/80">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-950">
            <Sparkles className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              {t(lang, 'بازه آزاد یک‌باره:', 'One-time window:', 'Eenmalig tijdvak:')}{' '}
              {new Date(spot.availableFromIso).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' })}{' '}
              {pad2(new Date(spot.availableFromIso).getHours())}:{pad2(new Date(spot.availableFromIso).getMinutes())}{' '}
              {dirArrow}{' '}
              {pad2(new Date(spot.availableUntilIso).getHours())}:{pad2(new Date(spot.availableUntilIso).getMinutes())}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              const fromMs = Date.parse(spot.availableFromIso!);
              const untilMs = Date.parse(spot.availableUntilIso!);
              const safeEndMs = Math.min(untilMs, fromMs + maxHrs * 3600e3);
              onChangeRange(toLocalDateTime(new Date(fromMs)), toLocalDateTime(new Date(safeEndMs)));
            }}
            className="px-3 py-1.5 text-xs font-bold rounded-xl bg-amber-500 hover:bg-amber-600 text-white shadow-xs transition-colors"
          >
            {t(lang, 'انتخاب کل بازه', 'Pick full window', 'Hele tijdvak kiezen')}
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-bold text-slate-400 me-1">
            {t(lang, 'سریع:', 'Quick:', 'Snel:')}
          </span>
          <button
            type="button"
            onClick={() => applyQuickPreset(0, Math.max(14, new Date().getHours() + 1), Math.min(4, maxHrs))}
            className="px-2.5 py-1 text-[11px] font-semibold rounded-full bg-[#F5F1FD] hover:bg-[#EAE1FB] text-[#5A2FA8] transition-colors"
          >
            {t(lang, 'امروز عصر (۴ ساعت)', 'This afternoon (4h)', 'Vanmiddag (4u)')}
          </button>
          <button
            type="button"
            onClick={() => applyQuickPreset(0, 18, Math.min(5, maxHrs))}
            className="px-2.5 py-1 text-[11px] font-semibold rounded-full bg-[#F5F1FD] hover:bg-[#EAE1FB] text-[#5A2FA8] transition-colors"
          >
            {t(lang, 'امشب ۱۸:۰۰–۲۳:۰۰', 'Tonight 18:00–23:00', 'Vanavond 18:00–23:00')}
          </button>
          <button
            type="button"
            onClick={() => applyQuickPreset(1, 10, Math.min(8, maxHrs))}
            className="px-2.5 py-1 text-[11px] font-semibold rounded-full bg-[#F5F1FD] hover:bg-[#EAE1FB] text-[#5A2FA8] transition-colors"
          >
            {t(lang, 'فردا ۱۰:۰۰–۱۸:۰۰', 'Tomorrow 10:00–18:00', 'Morgen 10:00–18:00')}
          </button>
        </div>
      )}

      {/* 1. Visual Day Picker Ribbon */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-700 inline-flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-[#6E41C4]" />
            {t(lang, 'انتخاب روز', 'Choose a day', 'Kies een dag')}
          </span>
          <label className="relative inline-flex items-center gap-1 text-[11px] font-bold text-[#5A2FA8] hover:underline cursor-pointer">
            <span>
              {isCustomDateOutsideStrip
                ? startParts.date.toLocaleDateString(locale, { day: 'numeric', month: 'short' })
                : t(lang, 'تاریخ دیگر...', 'Other date...', 'Andere datum...')}
            </span>
            <input
              type="date"
              aria-label={t(lang, 'انتخاب تاریخ دیگر', 'Pick another date', 'Kies een andere datum')}
              value={startParts.ymd}
              onChange={(e) => e.target.value && applyStartYmd(e.target.value)}
              className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
            />
          </label>
        </div>

        <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1 -mx-1 px-1">
          {upcomingDays.map((day) => {
            const active = startParts.ymd === day.ymd;
            return (
              <button
                key={day.ymd}
                type="button"
                onClick={() => applyStartYmd(day.ymd)}
                className={`shrink-0 min-w-[68px] px-2.5 py-2 rounded-2xl border text-center transition-all ${
                  active
                    ? 'ps-violet-btn text-white border-transparent scale-[1.02]'
                    : 'bg-white border-slate-200 text-slate-700 hover:border-[#6E41C4]/50 hover:bg-[#FAF8FE]'
                }`}
              >
                <div className={`text-[10px] font-bold uppercase tracking-wide ${active ? 'text-white/85' : 'text-slate-400'}`}>
                  {day.relLabel || day.weekday}
                </div>
                <div className="text-base font-extrabold leading-tight mt-0.5 tabular-nums">
                  {day.dayNum}
                </div>
                <div className={`text-[10px] font-semibold ${active ? 'text-white/85' : 'text-slate-500'}`}>
                  {day.monthShort}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Start Time + 1-Tap Duration Pills */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
        <div className="sm:col-span-5 space-y-1.5">
          <span className="text-xs font-bold text-slate-700 inline-flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-[#6E41C4]" />
            {t(lang, 'ساعت شروع', 'Start time', 'Begintijd')}
          </span>
          <select
            aria-label={t(lang, 'ساعت شروع', 'Start time', 'Begintijd')}
            value={startParts.hm}
            onChange={(e) => applyStartTime(e.target.value)}
            className="w-full h-11 px-3 rounded-xl bg-white border border-slate-200 hover:border-[#6E41C4]/50 text-sm font-bold text-slate-900 tabular-nums cursor-pointer transition-colors"
          >
            {startTimeOptions.map((slot) => (
              <option key={slot} value={slot}>
                {slot}
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-7 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-700">
              {t(lang, 'مدت زمان پارک', 'Duration', 'Hoe lang?')}
            </span>
            <button
              type="button"
              onClick={() => setShowCustomEnd((v) => !v)}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-[#5A2FA8]"
            >
              <SlidersHorizontal className="w-3 h-3" />
              {showCustomEnd
                ? t(lang, 'بستن زمان دقیق', 'Hide custom end', 'Sluiten')
                : t(lang, 'تنظیم دقیق پایان', 'Custom end', 'Eindtijd kiezen')}
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {durationOptions.map((hrs) => {
              const isSelected = Math.abs(currentDurationHours - hrs) < 0.05;
              const label =
                lang === 'fa'
                  ? `${hrs.toLocaleString('fa-IR')} ساعت`
                  : lang === 'nl'
                    ? `${hrs}u`
                    : `${hrs}h`;
              return (
                <button
                  key={hrs}
                  type="button"
                  onClick={() => applyDuration(hrs)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold border transition-all tabular-nums ${
                    isSelected
                      ? 'bg-[#6E41C4] text-white border-[#6E41C4] shadow-xs'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-[#6E41C4]/50 hover:bg-[#FAF8FE]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Optional Fine-Tuned Custom End Date & Time */}
      {showCustomEnd && (
        <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80 grid grid-cols-2 gap-2.5">
          <label className="space-y-1 block">
            <span className="text-[11px] font-bold text-slate-600">
              {t(lang, 'تاریخ پایان', 'End date', 'Einddatum')}
            </span>
            <input
              type="date"
              value={endParts.ymd}
              onChange={(e) => e.target.value && applyCustomEnd(e.target.value, endParts.hm)}
              className="w-full h-10 px-2.5 text-xs font-semibold bg-white border border-slate-200 rounded-xl text-slate-900"
            />
          </label>
          <label className="space-y-1 block">
            <span className="text-[11px] font-bold text-slate-600">
              {t(lang, 'ساعت پایان', 'End time', 'Eindtijd')}
            </span>
            <select
              value={endParts.hm}
              onChange={(e) => applyCustomEnd(endParts.ymd, e.target.value)}
              className="w-full h-10 px-2.5 text-xs font-bold bg-white border border-slate-200 rounded-xl text-slate-900 tabular-nums"
            >
              {endTimeOptions.map((slot) => (
                <option key={slot} value={slot}>
                  {slot}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      {/* 3. Visual 24-Hour Day Availability Bar + Live Summary */}
      <div className="p-3.5 rounded-2xl bg-[#FAF9FE] border border-[#E8E2F8] space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-extrabold text-slate-900 tabular-nums">{formattedSummary}</span>
          {liveTimeCheck?.durationText && (
            <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-lg bg-white border border-[#E4DCF7] text-[#5A2FA8]">
              {liveTimeCheck.durationText}
            </span>
          )}
        </div>

        {/* 24h bar (always LTR so 00:00 -> 24:00 reads naturally as a clock timeline) */}
        <div dir="ltr" className="space-y-1">
          <div className="relative h-3 rounded-full bg-slate-200/80 overflow-hidden">
            {/* One-time available window highlight */}
            {timelineSegments.oneTimeWindow && (
              <div
                style={{
                  left: `${timelineSegments.oneTimeWindow.leftPct}%`,
                  width: `${timelineSegments.oneTimeWindow.widthPct}%`,
                }}
                className="absolute inset-y-0 bg-amber-200/90"
              />
            )}
            {/* Existing booked slots */}
            {timelineSegments.booked.map((seg, idx) => (
              <div
                key={idx}
                style={{ left: `${seg.leftPct}%`, width: `${seg.widthPct}%` }}
                className="absolute inset-y-0 bg-rose-400/85"
                title={t(lang, 'رزرو شده', 'Booked', 'Bezet')}
              />
            ))}
            {/* User's selected window */}
            {timelineSegments.selected && (
              <div
                style={{
                  left: `${timelineSegments.selected.leftPct}%`,
                  width: `${timelineSegments.selected.widthPct}%`,
                }}
                className={`absolute inset-y-0 rounded-full transition-all duration-200 ${
                  liveTimeCheck?.ok ? 'bg-[#6E41C4]' : 'bg-rose-600'
                }`}
              />
            )}
          </div>
          <div className="flex justify-between text-[10px] font-mono text-slate-400 px-0.5">
            <span>00:00</span>
            <span>06:00</span>
            <span>12:00</span>
            <span>18:00</span>
            <span>24:00</span>
          </div>
        </div>

        {/* Live Availability Status */}
        {liveTimeCheck && !hideLiveCheck && (
          <div
            className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-2 border ${
              liveTimeCheck.ok
                ? 'bg-emerald-50 border-emerald-200/90 text-emerald-800'
                : 'bg-rose-50 border-rose-200/90 text-rose-800'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                liveTimeCheck.ok ? 'bg-emerald-500' : 'bg-rose-500'
              }`}
            />
            <span>{liveTimeCheck.message}</span>
          </div>
        )}
      </div>
    </div>
  );
};
