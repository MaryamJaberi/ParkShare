import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CalendarClock,
  Car,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  Heart,
  KeyRound,
  Lock,
  MessageCircle,
  PauseCircle,
  Phone,
  PlayCircle,
  Plus,
  Search,
  Share2,
  ShieldCheck,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import {
  DirectShareAccessModel,
  DirectShareBookingOwnerView,
  DirectShareBookingPublic,
  DirectShareSpotPublic,
  Language,
} from '../types/parkshare';
import { t } from '../i18n/translations';
import { trackEvent } from '../utils/analytics';
import { forgetGuest, readGuest, Residency, SavedGuest, saveGuest } from '../utils/guestProfile';
import { ARRIVE_EARLY_MS, formatClock, MyBookingCard, PresenceAction, PresenceTimes } from './MyBookingCard';
import { VisualDateTimePicker } from './VisualDateTimePicker';

interface Props {
  lang: Language;
  initialSpotSlug?: string | null;
  initialBuildingSlug?: string | null;
  onBackToMain: () => void;
}

function readStored<T extends object>(key: string): Partial<T> {
  try {
    return JSON.parse(localStorage.getItem(key) || '{}') ?? {};
  } catch {
    return {};
  }
}

const isProfileComplete = (g: SavedGuest): boolean => Boolean(g.name && g.phone && g.unit && g.residency);

function toLocalDateTimeInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatDateTime(iso: string, lang: Language): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const locale =
    lang === 'fa'
      ? 'fa-IR'
      : lang === 'ar'
        ? 'ar-EG'
        : lang === 'tr'
          ? 'tr-TR'
          : lang === 'es'
            ? 'es-ES'
            : lang === 'nl'
              ? 'nl-NL'
              : 'en-GB';
  return d.toLocaleString(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function isSpotExpired(spot: DirectShareSpotPublic): boolean {
  if (spot.availabilityMode !== 'one_time' || !spot.availableUntilIso) return false;
  const endMs = Date.parse(spot.availableUntilIso);
  return Number.isFinite(endMs) && endMs < Date.now();
}

function isSpotAvailableOnDay(spot: DirectShareSpotPublic, dayIsoYmd: string): boolean {
  if (!spot.active || isSpotExpired(spot)) return false;
  if (spot.availabilityMode !== 'one_time') return true;
  if (!spot.availableFromIso || !spot.availableUntilIso) return true;
  const dayStart = Date.parse(`${dayIsoYmd}T00:00:00`);
  const dayEnd = Date.parse(`${dayIsoYmd}T23:59:59`);
  const sStart = Date.parse(spot.availableFromIso);
  const sEnd = Date.parse(spot.availableUntilIso);
  return sStart <= dayEnd && sEnd >= dayStart;
}

function getOffsetYmd(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function pickLocalizedError(data: Record<string, unknown> | null, lang: Language, fallback: string): string {
  if (!data) return fallback;
  if (lang === 'fa' && typeof data.errorFa === 'string') return data.errorFa;
  if (lang === 'nl' && typeof data.errorNl === 'string') return data.errorNl;
  if (typeof data.errorEn === 'string') return data.errorEn;
  if (typeof data.error === 'string') return data.error;
  return fallback;
}

export const DirectNeighborShareView: React.FC<Props> = ({
  lang,
  initialSpotSlug,
  initialBuildingSlug,
  onBackToMain,
}) => {
  const isRtl = lang === 'fa' || lang === 'ar';
  const dirArrow = isRtl ? '←' : '→';
  const ownerPanelRef = useRef<HTMLDivElement | null>(null);

  const [spots, setSpots] = useState<DirectShareSpotPublic[]>([]);
  const [bookings, setBookings] = useState<DirectShareBookingPublic[]>([]);
  const [communityStats, setCommunityStats] = useState<{ totalConfirmedBookings: number; totalThanks: number }>({
    totalConfirmedBookings: 0,
    totalThanks: 0,
  });
  const [finderDay, setFinderDay] = useState<'all' | 'today' | 'tomorrow' | 'day2' | 'custom'>('all');
  const [customFinderDate, setCustomFinderDate] = useState(() => getOffsetYmd(1));
  const [thankedSlugs, setThankedSlugs] = useState<Record<string, boolean>>({});
  const [showPinText, setShowPinText] = useState(false);
  const [selectedSlug, setSelectedSlug] = useState<string>(initialSpotSlug || 'boston-177');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Booking form state
  const defaultStart = useMemo(() => {
    const d = new Date();
    d.setMinutes(0, 0, 0);
    d.setHours(d.getHours() + 1);
    return toLocalDateTimeInputValue(d);
  }, []);
  const defaultEnd = useMemo(() => {
    const d = new Date();
    d.setMinutes(0, 0, 0);
    d.setHours(d.getHours() + 5);
    return toLocalDateTimeInputValue(d);
  }, []);

  const [startLocal, setStartLocal] = useState(defaultStart);
  const [endLocal, setEndLocal] = useState(defaultEnd);
  const [purposeTag, setPurposeTag] = useState<'visite' | 'temporary' | 'delivery'>('visite');
  // The neighbour's own details, kept in this browser only, so the next booking is quick.
  const [savedGuest] = useState<SavedGuest>(readGuest);
  const [guestName, setGuestName] = useState(savedGuest.name ?? '');
  const [guestPhone, setGuestPhone] = useState(savedGuest.phone ?? '');
  const [guestUnit, setGuestUnit] = useState(savedGuest.unit ?? '');
  const [guestPlate, setGuestPlate] = useState(savedGuest.plate ?? '');
  const [guestResidency, setGuestResidency] = useState<Residency | null>(savedGuest.residency ?? null);
  const [editingProfile, setEditingProfile] = useState(!isProfileComplete(savedGuest));
  // Someone who has said that they live here is not asked again, unless they want to change it.
  const [askResidency, setAskResidency] = useState(savedGuest.residency !== 'resident');
  // Arrived/left times of this browser's own bookings; other neighbours never get them.
  const [presence, setPresence] = useState<Record<string, PresenceTimes>>(
    () => readStored<Record<string, PresenceTimes>>('parkshare_presence_v1') as Record<string, PresenceTimes>
  );
  const [savedCancelCodes, setSavedCancelCodes] = useState<Record<string, string>>(() => {
    try { return JSON.parse(localStorage.getItem('parkshare_cancel_codes_v1') || '{}'); } catch { return {}; }
  });
  const [note, setNote] = useState('');
  const [acceptNonSharerFee, setAcceptNonSharerFee] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [bookError, setBookError] = useState<string | null>(null);
  const [bookSuccess, setBookSuccess] = useState<{
    bookingId: string;
    cancelCode: string;
    ownerWhatsAppUrl: string | null;
    startIso?: string;
    endIso?: string;
    billingMode?: string;
    estimatedEur?: number;
  } | null>(null);

  // Share & copy feedback
  const [copiedMode, setCopiedMode] = useState<'link' | 'wa' | null>(null);

  // Step-by-step guide accordion
  const [showGuide, setShowGuide] = useState(false);

  // Guest self-cancel, early-release & edit-time state
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [editingBookingId, setEditingBookingId] = useState<string | null>(null);
  const [editEndLocal, setEditEndLocal] = useState('');
  const [updatingBooking, setUpdatingBooking] = useState(false);
  const [guestCancelCode, setGuestCancelCode] = useState('');
  const [cancelFeedback, setCancelFeedback] = useState<string | null>(null);
  const [cancelSuccessMsg, setCancelSuccessMsg] = useState<string | null>(null);

  // Add My Spot modal state
  const [showAddSpot, setShowAddSpot] = useState(false);
  const [newBay, setNewBay] = useState('');
  const [newFloor, setNewFloor] = useState('P5');
  const [newBuilding, setNewBuilding] = useState('Boston Residence');
  const [newOwnerName, setNewOwnerName] = useState('');
  const [newOwnerPhone, setNewOwnerPhone] = useState('');
  const [newOwnerPin, setNewOwnerPin] = useState('');
  const [newAvailMode, setNewAvailMode] = useState<'paused' | 'one_time' | 'always'>('paused');
  const [newAvailFrom, setNewAvailFrom] = useState(defaultStart);
  const [newAvailUntil, setNewAvailUntil] = useState(defaultEnd);
  const [newAvailNote, setNewAvailNote] = useState('');
  const [newAccessModel, setNewAccessModel] = useState<DirectShareAccessModel>('open_free');
  const [newHourlyEur, setNewHourlyEur] = useState(2);
  const [newMaxHours, setNewMaxHours] = useState(24);
  const [newMaxDays, setNewMaxDays] = useState(8);
  const [addingSpot, setAddingSpot] = useState(false);
  const [addSpotError, setAddSpotError] = useState<string | null>(null);

  // Owner Private Drawer (Claim PIN / Unlock Guest Contacts / Edit / Delete)
  const [showOwnerPanel, setShowOwnerPanel] = useState(false);
  const [ownerPinInput, setOwnerPinInput] = useState('');
  const [claimName, setClaimName] = useState('');
  const [claimPhone, setClaimPhone] = useState('');
  const [ownerLoading, setOwnerLoading] = useState(false);
  const [ownerError, setOwnerError] = useState<string | null>(null);
  const [confirmDeleteSpot, setConfirmDeleteSpot] = useState(false);
  const [ownerEditBay, setOwnerEditBay] = useState('');
  const [ownerEditFloor, setOwnerEditFloor] = useState('');
  const [ownerEditOwnerName, setOwnerEditOwnerName] = useState('');
  const [ownerEditOwnerPhone, setOwnerEditOwnerPhone] = useState('');
  const [ownerEditNote, setOwnerEditNote] = useState('');
  const [ownerEditMaxHours, setOwnerEditMaxHours] = useState(24);
  const [ownerEditMaxDays, setOwnerEditMaxDays] = useState(8);
  const [ownerEditNewPin, setOwnerEditNewPin] = useState('');
  const [ownerEditMode, setOwnerEditMode] = useState<'always' | 'one_time'>('always');
  const [ownerEditAccessModel, setOwnerEditAccessModel] = useState<DirectShareAccessModel>('open_free');
  const [ownerEditHourlyEur, setOwnerEditHourlyEur] = useState(2);
  const [ownerEditFrom, setOwnerEditFrom] = useState(defaultStart);
  const [ownerEditUntil, setOwnerEditUntil] = useState(defaultEnd);
  const [ownerSaving, setOwnerSaving] = useState(false);
  const [ownerSavedMsg, setOwnerSavedMsg] = useState<string | null>(null);
  const [ownerUnlocked, setOwnerUnlocked] = useState<{
    pin: string;
    ownerPhone: string;
    bookings: DirectShareBookingOwnerView[];
  } | null>(null);

  const loadDirectData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setLoadError(null);
    try {
      const params = new URLSearchParams();
      if (initialBuildingSlug) params.set('building', initialBuildingSlug);
      if (initialSpotSlug) params.set('spot', initialSpotSlug);
      const res = await fetch(`/api/direct/spots${params.toString() ? `?${params.toString()}` : ''}`);
      const data = await res.json();
      if (!res.ok) throw new Error('Failed to load');
      const fetchedSpots: DirectShareSpotPublic[] = Array.isArray(data.spots) ? data.spots : [];
      setSpots(fetchedSpots);
      setBookings(Array.isArray(data.bookings) ? data.bookings : []);
      if (data.stats) {
        setCommunityStats({
          totalConfirmedBookings: Number(data.stats.totalConfirmedBookings || 0),
          totalThanks: Number(data.stats.totalThanks || 0),
        });
      }
      if (fetchedSpots.length > 0) {
        setSelectedSlug((prev) =>
          fetchedSpots.some((s) => s.slug === prev)
            ? prev
            : initialSpotSlug && fetchedSpots.some((s) => s.slug === initialSpotSlug)
              ? initialSpotSlug
              : fetchedSpots[0].slug
        );
      }
    } catch {
      setLoadError(
        t(
          lang,
          'خطا در بارگذاری پارکینگ‌های اشتراکی.',
          'Failed to load shared neighbor spots.',
          'Kan gedeelde parkeerplekken niet laden.'
        )
      );
    } finally {
      if (!silent) setLoading(false);
    }
  }, [initialBuildingSlug, initialSpotSlug, lang]);

  useEffect(() => {
    loadDirectData();
  }, [loadDirectData]);

  // People come back to an open tab when they arrive or leave, so show the current state then.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') loadDirectData(true);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [loadDirectData]);

  const activeSpot = useMemo(
    () => spots.find((s) => s.slug === selectedSlug) ?? spots[0] ?? null,
    [spots, selectedSlug]
  );

  // Auto-align booking start/end pickers to a one-time spot's exact available window (clamped to maxHoursPerBooking!)
  useEffect(() => {
    if (
      activeSpot?.availabilityMode === 'one_time' &&
      activeSpot.availableFromIso &&
      activeSpot.availableUntilIso
    ) {
      const fromMs = Date.parse(activeSpot.availableFromIso);
      const untilMs = Date.parse(activeSpot.availableUntilIso);
      const maxMs = (activeSpot.fairUse?.maxHoursPerBooking || 24) * 3600e3;
      const safeEndMs = Math.min(untilMs, fromMs + maxMs);
      setStartLocal(toLocalDateTimeInputValue(new Date(fromMs)));
      setEndLocal(toLocalDateTimeInputValue(new Date(safeEndMs)));
    }
  }, [
    activeSpot?.id,
    activeSpot?.availabilityMode,
    activeSpot?.availableFromIso,
    activeSpot?.availableUntilIso,
    activeSpot?.fairUse?.maxHoursPerBooking,
  ]);

  const activeFinderYmd = useMemo(() => {
    if (finderDay === 'today') return getOffsetYmd(0);
    if (finderDay === 'tomorrow') return getOffsetYmd(1);
    if (finderDay === 'day2') return getOffsetYmd(2);
    if (finderDay === 'custom') return customFinderDate;
    return null;
  }, [finderDay, customFinderDate]);

  const filteredFinderSpots = useMemo(() => {
    if (!activeFinderYmd) {
      // Show active non-expired spots first, paused/expired after
      return [...spots].sort((a, b) => {
        const aOk = a.active && !isSpotExpired(a) ? 0 : 1;
        const bOk = b.active && !isSpotExpired(b) ? 0 : 1;
        return aOk - bOk;
      });
    }
    return spots.filter((s) => isSpotAvailableOnDay(s, activeFinderYmd));
  }, [spots, activeFinderYmd]);

  const handleThankSpot = async (slug: string) => {
    if (thankedSlugs[slug]) return;
    setThankedSlugs((prev) => ({ ...prev, [slug]: true }));
    try {
      await fetch(`/api/direct/spots/${encodeURIComponent(slug)}/thank`, { method: 'POST' });
      await loadDirectData(true);
    } catch {
      // ignore
    }
  };

  const handleSelectSpotFromFinder = (s: DirectShareSpotPublic, scrollToForm = false) => {
    setSelectedSlug(s.slug);
    setBookSuccess(null);
    setBookError(null);
    setOwnerUnlocked(null);
    setOwnerPinInput('');
    setOwnerError(null);
    if (activeFinderYmd && s.availabilityMode !== 'one_time') {
      const start = new Date(`${activeFinderYmd}T11:00:00`);
      const end = new Date(`${activeFinderYmd}T17:00:00`);
      if (start.getTime() < Date.now()) {
        const now = new Date();
        now.setMinutes(0, 0, 0);
        now.setHours(now.getHours() + 1);
        const later = new Date(now.getTime() + 4 * 3600e3);
        setStartLocal(toLocalDateTimeInputValue(now));
        setEndLocal(toLocalDateTimeInputValue(later));
      } else {
        setStartLocal(toLocalDateTimeInputValue(start));
        setEndLocal(toLocalDateTimeInputValue(end));
      }
    }
    if (scrollToForm) {
      setTimeout(() => {
        document.getElementById('direct-booking-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    }
  };

  const activeSpotBookings = useMemo(
    () =>
      activeSpot
        ? bookings.filter((b) => b.spotId === activeSpot.id && b.status === 'Confirmed')
        : [],
    [bookings, activeSpot]
  );

  // This browser's own bookings: today's and coming ones, and ended ones until "left" is tapped.
  const myBookings = useMemo(
    () =>
      bookings
        .filter((b) => savedCancelCodes[b.id] && b.status === 'Confirmed')
        .filter((b) => {
          const times = presence[b.id];
          if (times?.leftAtIso) return Date.now() - Date.parse(times.leftAtIso) < 10 * 60_000;
          return Date.parse(b.endIso) > Date.now() || Boolean(times?.arrivedAtIso);
        })
        .slice(0, 2),
    [bookings, savedCancelCodes, presence]
  );

  // Instant client-side availability & duration check (gives live feedback before submitting!)
  const liveTimeCheck = useMemo(() => {
    if (!activeSpot) return null;
    if (!activeSpot.active) {
      return {
        ok: false,
        hours: 0,
        durationText: '',
        message: t(
          lang,
          'این پارکینگ فعلاً توسط مالک متوقف شده است و قابل رزرو نیست.',
          'This spot is temporarily paused by the owner and cannot be booked right now.',
          'Deze plek is tijdelijk gepauzeerd door de eigenaar en kan nu niet worden gereserveerd.'
        ),
      };
    }
    if (isSpotExpired(activeSpot)) {
      return {
        ok: false,
        hours: 0,
        durationText: '',
        message: t(
          lang,
          'بازه یک‌باره این پارکینگ به پایان رسیده است.',
          'This spot’s one-time availability window has expired.',
          'Het eenmalige tijdvak van deze plek is verlopen.'
        ),
      };
    }
    const sMs = Date.parse(startLocal);
    const eMs = Date.parse(endLocal);
    if (!Number.isFinite(sMs) || !Number.isFinite(eMs) || eMs <= sMs) {
      return {
        ok: false,
        hours: 0,
        durationText: '',
        message: t(lang, 'ساعت پایان باید بعد از شروع باشد.', 'End time must be after start time.', 'Eindtijd moet na de begintijd liggen.'),
      };
    }
    const hrs = Math.round(((eMs - sMs) / 3600e3) * 10) / 10;
    const durationText = lang === 'fa' ? `${hrs} ساعت` : lang === 'nl' ? `${hrs}u` : `${hrs}h`;

    if (
      activeSpot.availabilityMode === 'one_time' &&
      activeSpot.availableFromIso &&
      activeSpot.availableUntilIso
    ) {
      const wStart = Date.parse(activeSpot.availableFromIso);
      const wEnd = Date.parse(activeSpot.availableUntilIso);
      if (sMs < wStart || eMs > wEnd) {
        return {
          ok: false,
          hours: hrs,
          durationText,
          message: t(
            lang,
            'زمان انتخابی خارج از بازه یک‌باره این پارکینگ است.',
            'Selected time is outside this spot’s one-time window.',
            'Gekozen tijd valt buiten het eenmalige tijdvak van deze plek.'
          ),
        };
      }
    }

    if (hrs > activeSpot.fairUse.maxHoursPerBooking) {
      return {
        ok: false,
        hours: hrs,
        durationText,
        message: t(
          lang,
          `بیش از سقف ${activeSpot.fairUse.maxHoursPerBooking} ساعت است — برای مدت بیشتر با مالک هماهنگ کنید.`,
          `Exceeds ${activeSpot.fairUse.maxHoursPerBooking}h instant limit — coordinate with owner for longer stays.`,
          `Langer dan ${activeSpot.fairUse.maxHoursPerBooking}u — stem dit eerst even af met de eigenaar.`
        ),
      };
    }

    const hasConflict = activeSpotBookings.some(
      (b) => sMs < Date.parse(b.endIso) && eMs > Date.parse(b.startIso)
    );
    if (hasConflict) {
      return {
        ok: false,
        hours: hrs,
        durationText,
        message: t(
          lang,
          'این بازه با یک رزرو دیگر تداخل دارد.',
          'Overlaps with an existing booking on this spot.',
          'Overlapt met een bestaande reservering op deze plek.'
        ),
      };
    }

    return {
      ok: true,
      hours: hrs,
      durationText,
      message: t(lang, 'این بازه آزاد و آماده رزرو است', 'Available for instant booking', 'Vrij en direct te reserveren'),
    };
  }, [activeSpot, activeSpotBookings, startLocal, endLocal, lang]);

  const shareUrl = useMemo(() => {
    if (typeof window === 'undefined' || !activeSpot) return '';
    return `${window.location.origin}/?spot=${encodeURIComponent(activeSpot.slug)}`;
  }, [activeSpot]);

  const setQuickWindow = (dayOffset: number, startHour: number, endHour: number, overnight = false) => {
    const start = new Date();
    start.setDate(start.getDate() + dayOffset);
    start.setHours(startHour, 0, 0, 0);
    const end = new Date(start);
    if (overnight) {
      end.setDate(end.getDate() + 1);
    }
    end.setHours(endHour, 0, 0, 0);
    setStartLocal(toLocalDateTimeInputValue(start));
    setEndLocal(toLocalDateTimeInputValue(end));
  };

  const handleCopyLink = async () => {
    if (!shareUrl) return;
    await navigator.clipboard.writeText(shareUrl);
    setCopiedMode('link');
    setTimeout(() => setCopiedMode(null), 2500);
  };

  const handleCopyWhatsAppMessage = async () => {
    if (!activeSpot || !shareUrl) return;
    const msg =
      lang === 'fa'
        ? `سلام همسایه‌های عزیز 🌿\nپارکینگ من (شماره ${activeSpot.bayNumber} در ${activeSpot.buildingName}) کاملاً آزاد است و برای استفاده موقت / مهمان (رایگان) در اختیار شماست.\n\nبرای رزرو بدون نیاز به پیام دادن در گروه، از این لینک استفاده کنید:\n${shareUrl}\n\nبقیه همسایه‌ها هم اگر جای پارک خالی دارند می‌توانند روی همین لینک پارکینگ خودشان را اضافه کنند.`
        : lang === 'en'
          ? `Hi neighbors! 🚗\nMy parking spot (Bay ${activeSpot.bayNumber} at ${activeSpot.buildingName}) is free for temporary / guest use (free of charge, fair-use limits apply).\n\nBook directly here without messaging the group:\n${shareUrl}\n\nOther neighbors can also add their own spot on the same link!`
          : `Hallo buren! 🚗\nMijn parkeerplek (Plek ${activeSpot.bayNumber} in ${activeSpot.buildingName}) is vrij voor tijdelijk gebruik / visite (gratis, alleen tijdelijk gebruik).\n\nReserveer direct via deze link zonder telkens in de groep te vragen:\n${shareUrl}\n\nAndere buren met een vrije plek kunnen hun plek ook direct via dezelfde link toevoegen!`;
    await navigator.clipboard.writeText(msg);
    setCopiedMode('wa');
    setTimeout(() => setCopiedMode(null), 2500);
  };

  const handleBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSpot) return;
    setBookError(null);
    setBookSuccess(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/direct/spots/${encodeURIComponent(activeSpot.slug)}/book`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          startIso: new Date(startLocal).toISOString(),
          endIso: new Date(endLocal).toISOString(),
          guestName,
          guestPhone,
          guestUnit,
          guestPlate,
          guestResidency,
          purposeTag,
          note,
          acceptNonSharerFee,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        trackEvent('booking_blocked', { spot: activeSpot.slug, code: String(data?.code || res.status) });
        setBookError(
          pickLocalizedError(
            data,
            lang,
            t(lang, 'ثبت رزرو انجام نشد.', 'Booking failed.', 'Reservering mislukt.')
          )
        );
        return;
      }
      trackEvent('booking_completed', {
        spot: activeSpot.slug,
        billing_mode: String(data.booking?.billingMode || 'free'),
        estimated_eur: Number(data.booking?.estimatedEur || 0),
      });
      setBookSuccess({
        bookingId: data.booking?.id,
        cancelCode: data.cancelCode,
        ownerWhatsAppUrl: data.ownerWhatsAppUrl ?? null,
        startIso: data.booking?.startIso,
        endIso: data.booking?.endIso,
        billingMode: data.booking?.billingMode,
        estimatedEur: Number(data.booking?.estimatedEur || 0),
      });
      // Save guest details & cancel code locally in their own browser for 1-tap future bookings/cancellations
      saveGuest({
        name: guestName,
        phone: guestPhone,
        unit: guestUnit,
        plate: guestPlate,
        residency: guestResidency ?? undefined,
      });
      if (guestResidency === 'resident') setAskResidency(false);
      try {
        if (data.booking?.id && data.cancelCode) {
          const nextCodes = { ...savedCancelCodes, [data.booking.id]: data.cancelCode };
          setSavedCancelCodes(nextCodes);
          localStorage.setItem('parkshare_cancel_codes_v1', JSON.stringify(nextCodes));
        }
      } catch {
        // Ignore storage errors in private browsing
      }
      setEditingProfile(false);
      setNote('');
      await loadDirectData(true);
    } catch {
      setBookError(t(lang, 'خطای شبکه.', 'Network error.', 'Netwerkfout.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddSpot = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddSpotError(null);
    setAddingSpot(true);
    try {
      const bayNumbers = newBay
        .split(/[,،;\n]+/)
        .map((b) => b.trim())
        .filter(Boolean);
      if (bayNumbers.length === 0) {
        setAddSpotError(t(lang, 'شماره پارکینگ را وارد کنید.', 'Please enter at least one bay number.', 'Vul minimaal één pleknummer in.'));
        return;
      }

      let lastSlug: string | null = null;
      for (const singleBay of bayNumbers) {
        const res = await fetch('/api/direct/spots', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            buildingName: newBuilding,
            bayNumber: singleBay,
            floorOrZone: newFloor,
            ownerDisplayName: newOwnerName,
            ownerPhone: newOwnerPhone,
            ownerPin: newOwnerPin,
            availabilityMode: newAvailMode === 'always' ? 'always' : 'one_time',
            startPaused: newAvailMode === 'paused',
            availableFromIso: newAvailMode === 'one_time' ? new Date(newAvailFrom).toISOString() : undefined,
            availableUntilIso: newAvailMode === 'one_time' ? new Date(newAvailUntil).toISOString() : undefined,
            availabilityNote: newAvailNote,
            accessModel: newAccessModel,
            nonSharerHourlyEur: newHourlyEur,
            maxHoursPerBooking: newMaxHours,
            maxDaysPerMonthPerGuest: newMaxDays,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setAddSpotError(
            pickLocalizedError(
              data,
              lang,
              t(lang, 'خطا در ثبت پارکینگ.', 'Could not add spot.', 'Kan plek niet toevoegen.')
            )
          );
          await loadDirectData();
          return;
        }
        if (data.spot?.slug) {
          lastSlug = data.spot.slug;
        }
      }

      setShowAddSpot(false);
      setNewBay('');
      setNewOwnerName('');
      setNewOwnerPhone('');
      setNewOwnerPin('');
      setNewAvailNote('');
      setNewAvailFrom(defaultStart);
      setNewAvailUntil(defaultEnd);
      await loadDirectData(true);
      if (lastSlug) {
        setSelectedSlug(lastSlug);
      }
    } catch {
      setAddSpotError(t(lang, 'خطای شبکه.', 'Network error.', 'Netwerkfout.'));
    } finally {
      setAddingSpot(false);
    }
  };

  const handleClaimOwner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSpot) return;
    setOwnerError(null);
    setOwnerLoading(true);
    try {
      const res = await fetch(`/api/direct/spots/${encodeURIComponent(activeSpot.slug)}/claim-owner`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ownerPin: ownerPinInput,
          ownerDisplayName: claimName,
          ownerPhone: claimPhone,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setOwnerError(pickLocalizedError(data, lang, 'Error'));
        return;
      }
      await loadDirectData(true);
      // Immediately unlock owner view
      const unlockRes = await fetch(`/api/direct/spots/${encodeURIComponent(activeSpot.slug)}/owner-panel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ownerPin: ownerPinInput }),
      });
      const unlockData = await unlockRes.json();
      if (unlockRes.ok) {
        setOwnerUnlocked({
          pin: ownerPinInput,
          ownerPhone: unlockData.spot?.ownerPhone || '',
          bookings: unlockData.bookings || [],
        });
        hydrateOwnerEditFields(unlockData.spot);
      }
    } catch {
      setOwnerError(t(lang, 'خطای شبکه.', 'Network error.', 'Netwerkfout.'));
    } finally {
      setOwnerLoading(false);
    }
  };

  const hydrateOwnerEditFields = (spotData: any) => {
    if (!spotData) return;
    setOwnerEditBay(String(spotData.bayNumber || ''));
    setOwnerEditFloor(String(spotData.floorOrZone || ''));
    setOwnerEditOwnerName(String(spotData.ownerDisplayName || ''));
    setOwnerEditOwnerPhone(String(spotData.ownerPhone || ''));
    setOwnerEditNote(String(spotData.availabilityNote || ''));
    setOwnerEditMaxHours(Number(spotData.fairUse?.maxHoursPerBooking || 24));
    setOwnerEditMaxDays(Number(spotData.fairUse?.maxDaysPerMonthPerGuest || 8));
    setOwnerEditNewPin('');
    setOwnerEditMode(spotData.availabilityMode === 'one_time' ? 'one_time' : 'always');
    setOwnerEditAccessModel(
      spotData.accessModel === 'sharers_free_others_paid' ? 'sharers_free_others_paid' : 'open_free'
    );
    setOwnerEditHourlyEur(Number(spotData.nonSharerHourlyEur || 2));
    if (spotData.availableFromIso) {
      setOwnerEditFrom(toLocalDateTimeInputValue(new Date(spotData.availableFromIso)));
    }
    if (spotData.availableUntilIso) {
      setOwnerEditUntil(toLocalDateTimeInputValue(new Date(spotData.availableUntilIso)));
    }
  };

  const handleUnlockOwner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSpot) return;
    setOwnerError(null);
    setOwnerLoading(true);
    try {
      const res = await fetch(`/api/direct/spots/${encodeURIComponent(activeSpot.slug)}/owner-panel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ownerPin: ownerPinInput }),
      });
      const data = await res.json();
      if (!res.ok) {
        setOwnerError(pickLocalizedError(data, lang, 'Invalid PIN'));
        return;
      }
      setOwnerUnlocked({
        pin: ownerPinInput,
        ownerPhone: data.spot?.ownerPhone || '',
        bookings: data.bookings || [],
      });
      hydrateOwnerEditFields(data.spot);
      setConfirmDeleteSpot(false);
      setOwnerSavedMsg(null);
    } catch {
      setOwnerError(t(lang, 'خطای شبکه.', 'Network error.', 'Netwerkfout.'));
    } finally {
      setOwnerLoading(false);
    }
  };

  const handleSaveOwnerAvailability = async () => {
    if (!activeSpot || !ownerUnlocked) return;
    setOwnerSavedMsg(null);
    setOwnerError(null);
    setOwnerSaving(true);
    try {
      const trimmedNewPin = ownerEditNewPin.trim();
      const res = await fetch(`/api/direct/spots/${encodeURIComponent(activeSpot.slug)}/owner-settings`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ownerPin: ownerUnlocked.pin,
          bayNumber: ownerEditBay,
          floorOrZone: ownerEditFloor,
          ownerDisplayName: ownerEditOwnerName,
          ownerPhone: ownerEditOwnerPhone,
          availabilityNote: ownerEditNote,
          fairUse: {
            maxHoursPerBooking: ownerEditMaxHours,
            maxDaysPerMonthPerGuest: ownerEditMaxDays,
          },
          newOwnerPin: trimmedNewPin || undefined,
          availabilityMode: ownerEditMode,
          availableFromIso: ownerEditMode === 'one_time' ? new Date(ownerEditFrom).toISOString() : undefined,
          availableUntilIso: ownerEditMode === 'one_time' ? new Date(ownerEditUntil).toISOString() : undefined,
          accessModel: ownerEditAccessModel,
          nonSharerHourlyEur: ownerEditHourlyEur,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setOwnerError(pickLocalizedError(data, lang, t(lang, 'خطا در ذخیره تغییرات.', 'Could not save changes.', 'Kan wijzigingen niet opslaan.')));
        return;
      }
      if (trimmedNewPin.length >= 4) {
        setOwnerUnlocked((prev) => (prev ? { ...prev, pin: trimmedNewPin, ownerPhone: ownerEditOwnerPhone } : prev));
        setOwnerEditNewPin('');
      }
      await loadDirectData(true);
      setOwnerSavedMsg(t(lang, 'تغییرات پارکینگ با موفقیت ذخیره شد ✓', 'Spot details saved ✓', 'Wijzigingen opgeslagen ✓'));
    } catch {
      setOwnerError(t(lang, 'خطای شبکه.', 'Network error.', 'Netwerkfout.'));
    } finally {
      setOwnerSaving(false);
    }
  };

  const handleDeleteSpot = async () => {
    if (!activeSpot || !ownerUnlocked) return;
    setOwnerError(null);
    const res = await fetch(`/api/direct/spots/${encodeURIComponent(activeSpot.slug)}/delete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ownerPin: ownerUnlocked.pin }),
    });
    const data = await res.json();
    if (!res.ok) {
      setOwnerError(pickLocalizedError(data, lang, 'Delete failed'));
      return;
    }
    setOwnerUnlocked(null);
    setOwnerPinInput('');
    setConfirmDeleteSpot(false);
    setShowOwnerPanel(false);
    await loadDirectData(true);
  };

  const handleToggleSpotActive = async () => {
    if (!activeSpot || !ownerUnlocked) return;
    const res = await fetch(`/api/direct/spots/${encodeURIComponent(activeSpot.slug)}/owner-settings`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ownerPin: ownerUnlocked.pin, active: !activeSpot.active }),
    });
    if (res.ok) {
      await loadDirectData(true);
    }
  };

  const refreshOwnerPanel = async () => {
    if (!ownerUnlocked || !activeSpot) return;
    const res = await fetch(`/api/direct/spots/${encodeURIComponent(activeSpot.slug)}/owner-panel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ownerPin: ownerUnlocked.pin }),
    });
    if (!res.ok) return;
    const data = await res.json();
    setOwnerUnlocked({
      pin: ownerUnlocked.pin,
      ownerPhone: data.spot?.ownerPhone || '',
      bookings: data.bookings || [],
    });
  };

  // Returns an error text, or null when it worked.
  const handlePresence = async (
    bookingId: string,
    action: PresenceAction,
    auth: { cancelCode?: string; ownerPin?: string }
  ): Promise<string | null> => {
    try {
      const res = await fetch(`/api/direct/bookings/${encodeURIComponent(bookingId)}/presence`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...auth }),
      });
      const data = await res.json();
      if (!res.ok) {
        return pickLocalizedError(data, lang, t(lang, 'ثبت نشد.', 'Could not save.', 'Opslaan mislukt.'));
      }
      if (auth.cancelCode) {
        const next = { ...presence, [bookingId]: { arrivedAtIso: data.arrivedAtIso, leftAtIso: data.leftAtIso } };
        setPresence(next);
        try {
          localStorage.setItem('parkshare_presence_v1', JSON.stringify(next));
        } catch {
          // Ignore storage errors in private browsing
        }
      }
      trackEvent(`booking_${action}`, {});
      await loadDirectData(true);
      await refreshOwnerPanel();
      return null;
    } catch {
      return t(lang, 'خطای شبکه.', 'Network error.', 'Netwerkfout.');
    }
  };

  const handleOwnerPresence = async (bookingId: string, action: PresenceAction) => {
    if (!ownerUnlocked) return;
    setUpdatingBooking(true);
    setOwnerError(await handlePresence(bookingId, action, { ownerPin: ownerUnlocked.pin }));
    setUpdatingBooking(false);
  };

  const handleForgetProfile = () => {
    forgetGuest();
    setGuestName('');
    setGuestPhone('');
    setGuestUnit('');
    setGuestPlate('');
    setGuestResidency(null);
    setAskResidency(true);
    setEditingProfile(true);
  };

  const handleCancelBooking = async (bookingId: string, opts: { cancelCode?: string; ownerPin?: string }) => {
    setCancelFeedback(null);
    setCancelSuccessMsg(null);
    const res = await fetch(`/api/direct/bookings/${encodeURIComponent(bookingId)}/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(opts),
    });
    const data = await res.json();
    if (!res.ok) {
      setCancelFeedback(pickLocalizedError(data, lang, 'Cancel failed'));
      return;
    }
    setCancellingId(null);
    setGuestCancelCode('');
    setCancelSuccessMsg(
      t(lang, 'رزرو با موفقیت لغو شد ✓', 'Booking cancelled ✓', 'Reservering geannuleerd ✓')
    );
    if (bookSuccess?.bookingId === bookingId) {
      setBookSuccess(null);
    }
    await loadDirectData(true);
    if (ownerUnlocked && activeSpot) {
      const refreshRes = await fetch(`/api/direct/spots/${encodeURIComponent(activeSpot.slug)}/owner-panel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ownerPin: ownerUnlocked.pin }),
      });
      if (refreshRes.ok) {
        const refreshData = await refreshRes.json();
        setOwnerUnlocked({
          pin: ownerUnlocked.pin,
          ownerPhone: refreshData.spot?.ownerPhone || '',
          bookings: refreshData.bookings || [],
        });
      }
    }
  };

  const handleModifyBooking = async (
    bookingId: string,
    payload: { cancelCode?: string; ownerPin?: string; releaseNow?: boolean; newEndIso?: string }
  ) => {
    setCancelFeedback(null);
    setCancelSuccessMsg(null);
    setUpdatingBooking(true);
    try {
      const res = await fetch(`/api/direct/bookings/${encodeURIComponent(bookingId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setCancelFeedback(
          pickLocalizedError(
            data,
            lang,
            t(lang, 'ویرایش رزرو انجام نشد.', 'Could not update booking.', 'Kan reservering niet wijzigen.')
          )
        );
        return;
      }
      trackEvent(payload.releaseNow ? 'booking_released_early' : 'booking_time_updated', {
        spot: activeSpot?.slug || '',
      });
      setEditingBookingId(null);
      setCancellingId(null);
      setGuestCancelCode('');
      if (payload.releaseNow && bookSuccess?.bookingId === bookingId) {
        setBookSuccess(null);
      }
      setCancelSuccessMsg(
        payload.releaseNow
          ? t(
              lang,
              'سپاس! پارکینگ همین الان دوباره برای همسایه‌ها آزاد شد 🌿',
              'Thank you! The spot is immediately free for neighbors again 🌿',
              'Bedankt! De plek is direct weer vrijgegeven voor andere buren 🌿'
            )
          : t(
              lang,
              'ساعت پایان رزرو با موفقیت ویرایش شد ✓',
              'End time updated ✓',
              'Eindtijd aangepast ✓'
            )
      );
      await loadDirectData(true);
      if (ownerUnlocked && activeSpot) {
        const refreshRes = await fetch(`/api/direct/spots/${encodeURIComponent(activeSpot.slug)}/owner-panel`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ownerPin: ownerUnlocked.pin }),
        });
        if (refreshRes.ok) {
          const refreshData = await refreshRes.json();
          setOwnerUnlocked({
            pin: ownerUnlocked.pin,
            ownerPhone: refreshData.spot?.ownerPhone || '',
            bookings: refreshData.bookings || [],
          });
        }
      }
    } catch {
      setCancelFeedback(t(lang, 'خطای شبکه.', 'Network error.', 'Netwerkfout.'));
    } finally {
      setUpdatingBooking(false);
    }
  };

  if (loading) {
    return (
      <div className="w-full max-w-[1120px] mx-auto py-12 text-center text-sm text-slate-500">
        {t(lang, 'در حال بارگذاری پارکینگ‌های همسایگان...', 'Loading shared neighbor spots...', 'Gedeelde parkeerplekken laden...')}
      </div>
    );
  }

  return (
    <div className="w-full min-w-0 max-w-[1120px] mx-auto space-y-6 pb-10">
      {/* Top Action Bar (Guide + Add My Spot — no confusing Back button!) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setShowGuide((v) => !v)}
          className={`inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 text-xs font-bold rounded-xl border transition-colors ${
            showGuide
              ? 'bg-[#F5F1FD] border-[#6E41C4] text-[#5A2FA8]'
              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          <CalendarClock className="w-4 h-4" />
          {t(lang, 'راهنمای قدم‌به‌قدم (رزرو و لغو)', 'Step-by-Step Guide (Book & Cancel)', 'Stappenplan (Boeken & Annuleren)')}
        </button>

        <button
          type="button"
          onClick={() => setShowAddSpot(true)}
          className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 text-xs font-bold text-white ps-violet-btn rounded-xl"
        >
          <Plus className="w-4 h-4" />
          {t(lang, 'من هم پارکینگم را اضافه می‌کنم', 'Share My Spot Too', 'Mijn plek ook delen')}
        </button>
      </div>

      {/* Step-by-Step Guide (How to Book, How to Cancel as Guest vs Owner, Fair-Use & Adding Your Spot) */}
      {showGuide && (
        <section className="bg-white border border-[#E4DCF7] rounded-3xl p-5 sm:p-6 ps-card-shadow space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
              {t(
                lang,
                'راهنمای قدم‌به‌قدم رزرو، لغو و اشتراک‌گذاری پارکینگ',
                'Step-by-Step Guide: Booking, Cancelling & Sharing',
                'Stappenplan: Reserveren, Annuleren & Delen'
              )}
            </h2>
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              aria-label={t(lang, 'بستن', 'Close', 'Sluiten')}
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            <div className="p-4 rounded-2xl bg-[#F8F6FD] border border-[#E6E0F7] space-y-2">
              <div className="font-extrabold text-[#5A2FA8]">
                {t(lang, '۱. چطور پارکینگ رزرو کنم؟', '1. How to Reserve a Spot', '1. Hoe reserveer ik een plek?')}
              </div>
              <ol className="list-decimal ps-4 space-y-1.5 text-slate-700 leading-relaxed">
                <li>{t(lang, 'تاریخ و ساعت شروع و پایان را انتخاب کنید (تا ۲۴ ساعت).', 'Pick start & end date/time (up to 24 hours).', 'Kies begin- en einddatum/tijd (tot max. 24 uur).')}</li>
                <li>{t(lang, 'نام، شماره تماس/واتساپ و شماره واحد خود را وارد کنید (فقط برای مالک قابل مشاهده است).', 'Enter your name, phone/WhatsApp, and unit (visible only to the owner).', 'Vul uw naam, telefoon/WhatsApp en huisnummer in (alleen zichtbaar voor de eigenaar).')}</li>
                <li>{t(lang, 'دکمه تأیید رزرو را بزنید و کد ۶ کاراکتری لغو را نگه دارید.', 'Confirm booking and save the 6-character cancel code shown in the green box.', 'Bevestig en bewaar de 6-tekens annuleringscode uit het groene vak.')}</li>
              </ol>
            </div>

            <div className="p-4 rounded-2xl bg-rose-50/70 border border-rose-200/80 space-y-2">
              <div className="font-extrabold text-rose-800">
                {t(lang, '۲. چطور رزرو را ویرایش، زودتر آزاد یا لغو کنم؟', '2. Edit, Release Early or Cancel', '2. Wijzigen, eerder vrijgeven of annuleren')}
              </div>
              <ul className="space-y-2 text-slate-700 leading-relaxed">
                <li>
                  <strong className="text-slate-900">{t(lang, 'مهمان زودتر رفت؟', 'Left early?', 'Bezoek eerder weg?')}</strong>{' '}
                  {t(
                    lang,
                    'بالای صفحه «رفتم» را بزنید تا پارکینگ همان لحظه برای بقیه همسایه‌ها آزاد شود.',
                    'Tap “I’ve left” at the top of the page to free the spot for neighbors right away.',
                    'Tik bovenaan op “Ik ben weg” om de plek direct weer vrij te geven.'
                  )}
                </li>
                <li>
                  <strong className="text-slate-900">{t(lang, 'لغو رزرو:', 'To cancel:', 'Annuleren:')}</strong>{' '}
                  {t(
                    lang,
                    'روی «لغو با کد» بزنید و کد ۶ کاراکتری خود را وارد کنید (مالک با پین بدون کد لغو می‌کند).',
                    'Click "Cancel with code" and enter your 6-char code (owners can cancel with their PIN).',
                    'Klik op "Annuleren" en vul uw 6-tekenscode in (eigenaar kan zonder code via het Eigenaar-paneel).'
                  )}
                </li>
              </ul>
            </div>

            <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200/80 space-y-2">
              <div className="font-extrabold text-amber-900">
                {t(lang, '۳. اشتراک یک‌باره یا حذف پارکینگ من', '3. One-Time Offer, Pause or Delete Spot', '3. Eenmalig aanbieden, pauzeren of verwijderen')}
              </div>
              <ul className="space-y-1.5 text-slate-700 leading-relaxed">
                <li>{t(lang, '• در «من هم پارکینگم را اضافه می‌کنم» می‌توانید حالت «یک‌باره (تاریخ و ساعت مشخص)» انتخاب کنید تا دائمی نشود.', '• When adding your spot, choose "One-Time (specific date & time)" so it is never shared permanently.', '• Kies bij het toevoegen voor "Eenmalig (specifieke datum & tijd)" zodat uw plek niet structureel open staat.')}</li>
                <li>{t(lang, '• هر لحظه می‌توانید با پین مالک، پارکینگ را «متوقف»، «ویرایش» یا «کاملاً حذف» کنید.', '• Anytime, open the Owner Panel with your PIN to edit, pause, or permanently delete your spot.', '• Via "Eigenaar: Beheren / Verwijderen" kunt u met uw pincode op elk moment pauzeren, aanpassen of uw plek direct verwijderen.')}</li>
              </ul>
            </div>

            <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200/80 space-y-2">
              <div className="font-extrabold text-emerald-900">
                {t(lang, '۴. قوانین عادلانه (ضد استفاده دائمی)', '4. Fair-Use Rules (Anti-Permanent)', '4. Spelregels (Geen vast gebruik)')}
              </div>
              <ul className="space-y-1.5 text-slate-700 leading-relaxed">
                <li>{t(lang, '• حداکثر ۲۴ ساعت در هر رزرو مستقیم.', '• Max 24 hours per instant booking.', '• Max. 24 uur per directe reservering.')}</li>
                <li>{t(lang, '• برای ۲ روز پشت سر هم (فاصله کمتر از ۲۴ ساعت) ابتدا با مالک هماهنگ کنید.', '• Need 2 consecutive days? Coordinate with the owner first (24h gap rule).', '• 2 dagen achter elkaar nodig? Stem dit eerst af met de eigenaar (24u pauze).')}</li>
                <li>{t(lang, '• حداکثر ۸ روز در ماه برای هر همسایه.', '• Max 8 temporary days per month per neighbor.', '• Max. 8 dagen per maand per bewoner.')}</li>
              </ul>
            </div>
          </div>
        </section>
      )}

      {loadError && (
        <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-xs font-medium">
          {loadError}
        </div>
      )}

      {myBookings.map((b) => {
        const spot = spots.find((s) => s.id === b.spotId);
        return spot ? (
          <MyBookingCard
            key={b.id}
            lang={lang}
            bayNumber={spot.bayNumber}
            floorOrZone={spot.floorOrZone}
            booking={b}
            times={presence[b.id] ?? {}}
            onMark={(action) => handlePresence(b.id, action, { cancelCode: savedCancelCodes[b.id] })}
          />
        ) : null;
      })}

      {/* INSTANT SPOT FINDER: Reach a free parking spot in 2 taps! */}
      <section className="bg-white border border-[#E4DCF7] rounded-3xl p-4 sm:p-5 ps-card-shadow space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-[#F3EFFC] text-[#5A2FA8] flex items-center justify-center shrink-0">
              <Search className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
                {t(lang, 'سریع پارکینگ آزاد پیدا کنید', 'Find a Free Spot Instantly', 'Snel een vrije plek vinden')}
              </h2>
              <p className="text-[11px] text-slate-500">
                {(() => {
                  const activeCount = spots.filter((s) => s.active && !isSpotExpired(s)).length;
                  const helped = communityStats.totalConfirmedBookings;
                  return t(
                    lang,
                    `بوستون · ${activeCount} پارکینگ فعال · ${helped} همسایه کمک گرفته\u00A0🌿`,
                    `Boston · ${activeCount} active ${activeCount === 1 ? 'spot' : 'spots'} · ${helped} ${helped === 1 ? 'neighbor' : 'neighbors'} helped\u00A0🌿`,
                    `Boston · ${activeCount} ${activeCount === 1 ? 'actieve plek' : 'actieve plekken'} · ${helped} ${helped === 1 ? 'buur' : 'buren'} geholpen\u00A0🌿`
                  );
                })()}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', fa: 'همه', en: 'All', nl: 'Alle' },
                { id: 'today', fa: 'امروز', en: 'Today', nl: 'Vandaag' },
                { id: 'tomorrow', fa: 'فردا', en: 'Tomorrow', nl: 'Morgen' },
                { id: 'day2', fa: 'پس‌فردا', en: '+2 days', nl: 'Overmorgen' },
              ] as const
            ).map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => setFinderDay(d.id)}
                className={`min-h-[34px] px-3 py-1 rounded-xl text-xs font-bold border transition-colors ${
                  finderDay === d.id
                    ? 'bg-[#6E41C4] text-white border-[#6E41C4]'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {t(lang, d.fa, d.en, d.nl)}
              </button>
            ))}
            <input
              type="date"
              aria-label={t(lang, 'انتخاب تاریخ', 'Pick date', 'Kies datum')}
              value={customFinderDate}
              onChange={(e) => {
                setCustomFinderDate(e.target.value);
                setFinderDay('custom');
              }}
              className={`h-[34px] px-2.5 text-xs font-semibold rounded-xl border ${
                finderDay === 'custom'
                  ? 'border-[#6E41C4] bg-[#F5F1FD] text-[#5A2FA8]'
                  : 'border-slate-200 bg-white text-slate-700'
              }`}
            />
          </div>
        </div>

        {/* Instant Matching Spot Cards */}
        {filteredFinderSpots.length === 0 ? (
          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
            <span>
              {t(
                lang,
                'برای این تاریخ هنوز پارکینگی ثبت نشده است.',
                'No spots listed for this date yet.',
                'Nog geen vrije plek op deze datum.'
              )}
            </span>
            <button
              type="button"
              onClick={() => setFinderDay('all')}
              className="text-[#5A2FA8] font-bold hover:underline"
            >
              {t(lang, 'نمایش همه پارکینگ‌ها', 'Show all spots', 'Toon alle plekken')}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {filteredFinderSpots.map((s) => {
              const expired = isSpotExpired(s);
              const usable = s.active && !expired;
              const isSelected = activeSpot?.slug === s.slug;
              const timeSummary = !s.active
                ? t(lang, 'فعلاً توسط مالک متوقف شده است', 'Temporarily paused by owner', 'Tijdelijk gepauzeerd door eigenaar')
                : s.availabilityMode === 'one_time' && s.availableFromIso && s.availableUntilIso
                  ? `${formatDateTime(s.availableFromIso, lang)} ${dirArrow} ${new Date(s.availableUntilIso).toLocaleTimeString(
                      lang === 'fa' ? 'fa-IR' : lang === 'nl' ? 'nl-NL' : 'en-GB',
                      { hour: '2-digit', minute: '2-digit' }
                    )}`
                  : t(lang, `همیشه آزاد · سقف ${s.fairUse.maxHoursPerBooking} ساعت`, `Always open · Max ${s.fairUse.maxHoursPerBooking}h`, `Doorlopend vrij · Max ${s.fairUse.maxHoursPerBooking}u`);

              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => handleSelectSpotFromFinder(s, usable)}
                  className={`text-start p-3.5 rounded-2xl border transition-all duration-150 space-y-1.5 ${
                    isSelected
                      ? 'bg-[#F5F1FD] border-[#6E41C4] ring-2 ring-[#6E41C4]/20 shadow-xs'
                      : usable
                        ? 'bg-white border-slate-200/90 hover:border-[#6E41C4]/50 hover:bg-[#FAF8FE] hover:-translate-y-0.5 hover:shadow-xs'
                        : 'bg-slate-50 border-slate-200/70 opacity-65'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-900">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          usable ? 'bg-emerald-500' : 'bg-slate-300'
                        }`}
                      />
                      {t(lang, `پلاک ${s.bayNumber}`, `Spot ${s.bayNumber}`, `Plek ${s.bayNumber}`)} · {s.floorOrZone}
                    </span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        isSelected && usable
                          ? 'bg-[#6E41C4] text-white'
                          : usable
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {expired
                        ? t(lang, 'منقضی', 'Expired', 'Verlopen')
                        : !s.active
                          ? t(lang, 'متوقف', 'Paused', 'Gepauzeerd')
                          : isSelected
                            ? t(lang, 'انتخاب‌شده ✓', 'Selected ✓', 'Gekozen ✓')
                            : t(lang, `رزرو ${dirArrow}`, `Book ${dirArrow}`, `Kies ${dirArrow}`)}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-600 truncate">{timeSummary}</div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Hero Banner */}
      {activeSpot && (
        <section className="relative overflow-hidden rounded-[28px] ps-hero-gradient text-white p-6 sm:p-8 shadow-[0_20px_48px_rgba(90,47,168,0.22)]">
          <div className="pointer-events-none absolute -top-20 -end-16 w-64 h-64 rounded-full bg-white/15 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-24 -start-12 w-56 h-56 rounded-full bg-[#F46A46]/20 blur-3xl" />
          <div className="relative flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
            <div className="space-y-2.5 max-w-2xl">
              <div className="inline-flex flex-wrap items-center gap-2 text-xs font-semibold text-white/90">
                <span className="px-2.5 py-1 rounded-full bg-white/15 border border-white/20">
                  {activeSpot.buildingName}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-emerald-400/20 border border-emerald-200/30 text-emerald-100">
                  {!activeSpot.active
                    ? t(lang, 'موقتاً متوقف‌شده', 'Temporarily Paused', 'Tijdelijk gepauzeerd')
                    : activeSpot.accessModel === 'sharers_free_others_paid'
                      ? t(
                          lang,
                          `رایگان برای اشتراک‌گذاران · بقیه €${activeSpot.nonSharerHourlyEur}/ساعت`,
                          `Free for sharers · €${activeSpot.nonSharerHourlyEur}/h others`,
                          `Gratis voor delers · €${activeSpot.nonSharerHourlyEur}/u`
                        )
                      : t(lang, 'آزاد و آماده رزرو موقت (رایگان)', 'Open for Temporary Use (Free)', 'Vrij voor tijdelijk gebruik (Gratis)')}
                </span>
              </div>

              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                {t(
                  lang,
                  `پارکینگ ${activeSpot.bayNumber} · ${activeSpot.floorOrZone}`,
                  `Parking Spot ${activeSpot.bayNumber} · ${activeSpot.floorOrZone}`,
                  `Parkeerplek ${activeSpot.bayNumber} · ${activeSpot.floorOrZone}`
                )}
              </h1>

              <p className="text-xs sm:text-sm text-white/90 leading-relaxed">
                {activeSpot.availabilityNote}
              </p>

              {activeSpot.availabilityMode === 'one_time' &&
                activeSpot.availableFromIso &&
                activeSpot.availableUntilIso && (
                  <div className="inline-flex flex-wrap items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-300/20 border border-amber-200/40 text-amber-100 text-xs font-bold">
                    <CalendarClock className="w-3.5 h-3.5" />
                    <span>
                      {t(lang, 'فقط یک‌باره:', 'One-time window:', 'Eenmalig beschikbaar:')}{' '}
                      {formatDateTime(activeSpot.availableFromIso, lang)} {dirArrow}{' '}
                      {formatDateTime(activeSpot.availableUntilIso, lang)}
                    </span>
                  </div>
                )}

              <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-white/90">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {t(
                    lang,
                    `حداکثر ${activeSpot.fairUse.maxHoursPerBooking} ساعت در هر رزرو`,
                    `Max ${activeSpot.fairUse.maxHoursPerBooking}h per stay`,
                    `Max. ${activeSpot.fairUse.maxHoursPerBooking}u per reservering`
                  )}
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10">
                  <CalendarClock className="w-3.5 h-3.5" />
                  {t(
                    lang,
                    `حداکثر ${activeSpot.fairUse.maxDaysPerMonthPerGuest} روز در ماه (ضد استفاده دائمی)`,
                    `Max ${activeSpot.fairUse.maxDaysPerMonthPerGuest} days/month (anti-permanent)`,
                    `Max. ${activeSpot.fairUse.maxDaysPerMonthPerGuest} dagen/maand (geen vast gebruik)`
                  )}
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10">
                  <Lock className="w-3.5 h-3.5" />
                  {t(
                    lang,
                    'شماره تماس فقط برای مالک نمایش داده می‌شود',
                    'Contact shared privately with owner only',
                    'Contactgegevens alleen zichtbaar voor eigenaar'
                  )}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={handleCopyWhatsAppMessage}
                className="min-h-[42px] px-4 py-2 rounded-2xl bg-[#F46A46] hover:bg-[#E25A36] text-white text-xs font-bold inline-flex items-center gap-2 shadow-sm transition-colors"
              >
                {copiedMode === 'wa' ? <Check className="w-4 h-4" /> : <MessageCircle className="w-4 h-4" />}
                {copiedMode === 'wa'
                  ? t(lang, 'پیام واتساپ کپی شد!', 'WhatsApp Message Copied!', 'WhatsApp-bericht gekopieerd!')
                  : t(lang, 'کپی پیام برای گروه واتساپ', 'Copy Group WhatsApp Msg', 'Kopieer groepsbericht')}
              </button>
              <button
                type="button"
                onClick={handleCopyLink}
                className="min-h-[42px] px-4 py-2 rounded-2xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors"
              >
                {copiedMode === 'link' ? <Check className="w-4 h-4" /> : <Share2 className="w-4 h-4" />}
                {copiedMode === 'link'
                  ? t(lang, 'لینک کپی شد!', 'Link Copied!', 'Link gekopieerd!')
                  : t(lang, 'کپی لینک مستقیم', 'Copy Direct Link', 'Kopieer directe link')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowOwnerPanel(true);
                  setTimeout(() => {
                    ownerPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }, 100);
                }}
                className="min-h-[42px] px-4 py-2 rounded-2xl bg-white text-[#5A2FA8] hover:bg-[#F5F1FD] text-xs font-bold inline-flex items-center gap-2 transition-colors"
              >
                <KeyRound className="w-4 h-4" />
                {t(lang, 'مالک: ویرایش / حذف', 'Owner: Edit / Delete', 'Eigenaar: Beheren / Verwijderen')}
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Main 2-Column Workspace */}
      {activeSpot && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT: Instant Temporary Booking Form */}
          <form
            id="direct-booking-form"
            onSubmit={handleBook}
            className="lg:col-span-7 bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 ps-card-shadow space-y-5 overflow-hidden scroll-mt-20 [&_input]:text-base sm:[&_input]:text-sm [&_input]:max-w-full [&_input]:min-w-0 [&_input]:box-border"
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                  {t(
                    lang,
                    `رزرو موقت پارکینگ ${activeSpot.bayNumber}`,
                    `Reserve Spot ${activeSpot.bayNumber} Temporarily`,
                    `Plek ${activeSpot.bayNumber} tijdelijk reserveren`
                  )}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {t(
                    lang,
                    'بدون نیاز به تأیید مدیر ساختمان — اطلاعات تماس شما فقط برای مالک پارکینگ ارسال می‌شود.',
                    'No manager approval needed — your contact details are shared privately with the spot owner only.',
                    'Geen goedkeuring van beheerder nodig — uw contactgegevens worden alleen gedeeld met de eigenaar.'
                  )}
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-bold shrink-0">
                {activeSpot.accessModel === 'sharers_free_others_paid'
                  ? t(
                      lang,
                      `رایگان برای اشتراک‌گذاران · بقیه €${activeSpot.nonSharerHourlyEur}/ساعت`,
                      `Free for sharers · €${activeSpot.nonSharerHourlyEur}/h others`,
                      `Gratis voor delers · €${activeSpot.nonSharerHourlyEur}/u`
                    )
                  : t(lang, 'رایگان', 'Free', 'Gratis')}
              </span>
            </div>

            {/* Step 1: Visual Date, Time & Duration Picker */}
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-[#F3EFFC] text-[#5A2FA8] text-xs font-extrabold flex items-center justify-center shrink-0">
                  1
                </span>
                <span className="text-xs font-extrabold text-slate-900">
                  {t(lang, 'چه زمانی به پارکینگ نیاز دارید؟', 'When do you need the spot?', 'Wanneer heeft u de plek nodig?')}
                </span>
              </div>

              <VisualDateTimePicker
                lang={lang}
                spot={activeSpot}
                spotBookings={activeSpotBookings}
                startLocal={startLocal}
                endLocal={endLocal}
                onChangeRange={(nextS, nextE) => {
                  setStartLocal(nextS);
                  setEndLocal(nextE);
                }}
                liveTimeCheck={liveTimeCheck}
                hideLiveCheck={Boolean(bookSuccess)}
              />
            </div>

            {/* Purpose */}
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'visite', fa: 'مهمان (Visite)', en: 'Guest / Visit', nl: 'Visite / Bezoek' },
                  { id: 'temporary', fa: 'استفاده موقت', en: 'Temporary Need', nl: 'Tijdelijk gebruik' },
                  { id: 'delivery', fa: 'بارگیری / تعمیرکار', en: 'Delivery / Service', nl: 'Bezorging / Klusser' },
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPurposeTag(p.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                    purposeTag === p.id
                      ? 'bg-[#F5F1FD] border-[#6E41C4] text-[#5A2FA8]'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {t(lang, p.fa, p.en, p.nl)}
                </button>
              ))}
            </div>

            {/* Step 2: Mandatory Contact Info for Spot Owner */}
            <div className="p-4 sm:p-5 rounded-2xl bg-[#F8F6FD] border border-[#E6E0F7] space-y-3.5">
              <div className="flex items-start gap-2.5">
                <span className="w-6 h-6 rounded-full bg-[#6E41C4] text-white text-xs font-extrabold flex items-center justify-center shrink-0 mt-0.5">
                  2
                </span>
                <div>
                  <div className="text-xs font-extrabold text-slate-900">
                    {t(
                      lang,
                      'اطلاعات تماس شما (فقط برای اشتراک با مالک پارکینگ)',
                      'Your Contact Details (Shared Privately with Owner Only)',
                      'Uw contactgegevens (Alleen gedeeld met de eigenaar)'
                    )}
                  </div>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    {t(
                      lang,
                      'سایر همسایه‌ها در تقویم عمومی هیچ نام یا شماره‌ای از شما نمی‌بینند.',
                      'Other neighbors only see that the spot is booked — never your name, phone, or apartment.',
                      'Andere buren zien alleen dat de plek bezet is — nooit uw naam, telefoon of huisnummer.'
                    )}
                    {' '}
                    {t(
                      lang,
                      'ساکن بودن و زمان «رسیدم» و «رفتم» را هم فقط مالک می‌بیند. مدیر سایت برای نسخهٔ پشتیبان به داده‌ها دسترسی دارد. مشخصات شما ۳۰ روز بعد از پایان رزرو خودکار از سایت پاک می‌شود.',
                      'The owner also sees whether you live here and when you tap “arrived” or “left”. The site administrator can access the data for backups. Your details are erased from this site automatically 30 days after the booking ends.',
                      'De eigenaar ziet ook of u hier woont en wanneer u op “Ik ben er” of “Ik ben weg” tikt. De sitebeheerder kan voor back-ups bij de gegevens. Uw gegevens worden 30 dagen na het einde van de reservering automatisch van deze site gewist.'
                    )}
                  </p>
                </div>
              </div>

              {!editingProfile && (
                <div className="p-3 rounded-xl bg-white border border-slate-200 space-y-1">
                  <div className="text-sm font-bold text-slate-900">
                    {guestName} · {t(lang, 'واحد', 'Unit', 'Woning')} {guestUnit} ·{' '}
                    {guestResidency === 'resident'
                      ? t(lang, 'ساکن', 'Resident', 'Bewoner')
                      : t(lang, 'مهمان', 'Visitor', 'Bezoeker')}
                  </div>
                  <div className="text-xs text-slate-600">
                    <bdi>{guestPhone}</bdi>
                    {guestPlate && <> · <bdi>{guestPlate}</bdi></>}
                  </div>
                  <div className="flex flex-wrap gap-x-4">
                    <button
                      type="button"
                      onClick={() => setEditingProfile(true)}
                      className="min-h-[44px] text-sm font-bold text-[#5A2FA8] hover:underline"
                    >
                      {t(lang, 'تغییر مشخصات', 'Edit my details', 'Gegevens wijzigen')}
                    </button>
                    <button
                      type="button"
                      onClick={handleForgetProfile}
                      className="min-h-[44px] text-sm font-semibold text-slate-600 hover:underline"
                    >
                      {t(lang, 'پاک کردن از این گوشی', 'Remove from this device', 'Van dit apparaat wissen')}
                    </button>
                  </div>
                </div>
              )}

              {editingProfile && !askResidency && (
                <p className="text-sm text-slate-700">
                  <Check className="w-4 h-4 inline-block me-1 text-emerald-700" aria-hidden="true" />
                  {t(lang, 'ساکن همین ساختمان هستی.', 'You live in this building.', 'U woont in dit gebouw.')}{' '}
                  <button
                    type="button"
                    onClick={() => setAskResidency(true)}
                    className="min-h-[44px] px-1 font-bold text-[#5A2FA8] hover:underline"
                  >
                    {t(lang, 'تغییر', 'Change', 'Wijzigen')}
                  </button>
                </p>
              )}

              {editingProfile && askResidency && (
              <fieldset className="space-y-1.5">
                <legend className="text-xs font-semibold text-slate-700">
                  {t(lang, 'ساکن همین ساختمان هستی؟ *', 'Do you live in this building? *', 'Woont u in dit gebouw? *')}
                </legend>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'resident', label: t(lang, 'بله، ساکنم', 'Yes, I live here', 'Ja, ik woon hier') },
                      { id: 'visitor', label: t(lang, 'نه، مهمانم', 'No, I’m visiting', 'Nee, op bezoek') },
                    ] as const
                  ).map((option) => (
                    <label
                      key={option.id}
                      className={`min-h-[44px] px-3 rounded-xl border text-sm font-semibold flex items-center gap-2 cursor-pointer ${
                        guestResidency === option.id
                          ? 'bg-[#F5F1FD] border-[#6E41C4] text-[#5A2FA8]'
                          : 'bg-white border-slate-200 text-slate-700'
                      }`}
                    >
                      <input
                        type="radio"
                        name="guest-residency"
                        required
                        checked={guestResidency === option.id}
                        onChange={() => {
                          setGuestResidency(option.id);
                          saveGuest({ residency: option.id });
                        }}
                        className="accent-[#6E41C4]"
                      />
                      {option.label}
                    </label>
                  ))}
                </div>
                {guestResidency === 'visitor' && (
                  <p className="text-xs text-slate-600">
                    {t(lang, 'شمارهٔ واحد میزبانت را بنویس.', 'Enter your host’s unit number.', 'Vul het huisnummer van uw gastheer in.')}
                  </p>
                )}
              </fieldset>
              )}

              {editingProfile && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1 block">
                  <span className="text-xs font-semibold text-slate-700">
                    {t(lang, 'نام شما *', 'Your Name *', 'Uw naam *')}
                  </span>
                  <input
                    type="text"
                    required
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    placeholder={t(lang, 'مثلاً: سارا', 'e.g. Menno', 'bijv. Menno')}
                    className="w-full h-11 px-3 text-sm bg-white border border-slate-200 rounded-xl"
                  />
                </label>

                <label className="space-y-1 block">
                  <span className="text-xs font-semibold text-slate-700">
                    {t(lang, 'شماره موبایل / واتساپ *', 'Phone / WhatsApp *', 'Telefoon / WhatsApp *')}
                  </span>
                  <input
                    type="tel"
                    required
                    value={guestPhone}
                    onChange={(e) => setGuestPhone(e.target.value)}
                    placeholder="+31 6 12345678"
                    className="w-full h-11 px-3 text-sm bg-white border border-slate-200 rounded-xl"
                  />
                </label>

                <label className="space-y-1 block">
                  <span className="text-xs font-semibold text-slate-700">
                    {t(lang, 'شماره واحد / آپارتمان *', 'Apartment / Unit *', 'Huisnummer / Appartement *')}
                  </span>
                  <input
                    type="text"
                    required
                    value={guestUnit}
                    onChange={(e) => setGuestUnit(e.target.value)}
                    placeholder={t(lang, 'مثلاً: 12B', 'e.g. 12B', 'bijv. 12B')}
                    className="w-full h-11 px-3 text-sm bg-white border border-slate-200 rounded-xl"
                  />
                </label>

                <label className="space-y-1 block">
                  <span className="text-xs font-semibold text-slate-700">
                    {t(lang, 'پلاک خودرو (اختیاری)', 'License Plate (Optional)', 'Kenteken (Optioneel)')}
                  </span>
                  <input
                    type="text"
                    value={guestPlate}
                    onChange={(e) => setGuestPlate(e.target.value)}
                    placeholder="XX-123-X"
                    className="w-full h-11 px-3 text-sm bg-white border border-slate-200 rounded-xl uppercase"
                  />
                </label>
              </div>
              )}

              <label className="space-y-1 block">
                <span className="text-xs font-semibold text-slate-700">
                  {t(lang, 'یادداشت کوتاه (اختیاری)', 'Short Note (Optional)', 'Korte notitie (Optioneel)')}
                </span>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={t(lang, 'مثلاً: مهمان آخر هفته', 'e.g. Weekend guest', 'bijv. Visite van ouders')}
                  className="w-full h-11 px-3 text-sm bg-white border border-slate-200 rounded-xl"
                />
              </label>
            </div>

            {/* Reciprocity / Share-or-Pay Notice & Fee Consent (only when owner enabled sharers_free_others_paid) */}
            {activeSpot.accessModel === 'sharers_free_others_paid' && (() => {
              const estHours = liveTimeCheck?.hours && liveTimeCheck.hours > 0 ? liveTimeCheck.hours : 0;
              const estTotal = Math.round(estHours * (activeSpot.nonSharerHourlyEur || 2) * 100) / 100;
              return (
                <div className="p-4 rounded-2xl bg-amber-50/80 border border-amber-200 space-y-2.5 text-xs text-amber-950">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold">
                      {t(
                        lang,
                        `قانون اشتراک متقابل: برای اشتراک‌گذاران رایگان؛ بقیه €${activeSpot.nonSharerHourlyEur}/ساعت`,
                        `Share-to-Borrow: Free for sharers · €${activeSpot.nonSharerHourlyEur}/h for others`,
                        `Deel-regel: Gratis voor delers · €${activeSpot.nonSharerHourlyEur}/u voor niet-delers`
                      )}
                    </span>
                    {estHours > 0 && (
                      <span className="px-2 py-0.5 rounded-md bg-white border border-amber-200 font-mono font-bold text-amber-900">
                        {t(
                          lang,
                          `تخمین: €${estTotal} (${estHours} ساعت)`,
                          `Est. €${estTotal} (${estHours}h)`,
                          `Schatting: €${estTotal} (${estHours}u)`
                        )}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-amber-900/80">
                    {t(
                      lang,
                      'در صورت شمول هزینه، تسویه مستقیم با مالک پارکینگ انجام می‌شود (پرداخت آنلاین در سایت وجود ندارد).',
                      'If applicable, contribution is settled directly with the spot owner (no online payment charged here).',
                      'Indien van toepassing wordt de bijdrage direct met de eigenaar verrekend (geen online betaling hier).'
                    )}
                  </p>
                  <label className="flex items-start gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={acceptNonSharerFee}
                      onChange={(e) => setAcceptNonSharerFee(e.target.checked)}
                      className="mt-0.5 rounded border-amber-300"
                    />
                    <span>
                      {t(
                        lang,
                        `اگر پارکینگی به اشتراک نگذاشته‌ام، پرداخت هزینه €${activeSpot.nonSharerHourlyEur}/ساعت${estHours > 0 ? ` (حدود €${estTotal})` : ''} را می‌پذیرم.`,
                        `If I don’t share a spot yet, I agree to the €${activeSpot.nonSharerHourlyEur}/h contribution${estHours > 0 ? ` (~€${estTotal})` : ''}.`,
                        `Als ik zelf geen plek deel, ga ik akkoord met de bijdrage van €${activeSpot.nonSharerHourlyEur}/uur${estHours > 0 ? ` (~€${estTotal})` : ''}.`
                      )}
                    </span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowAddSpot(true)}
                    className="inline-flex items-center gap-1 text-[#5A2FA8] font-bold hover:underline"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {t(lang, 'پارکینگ خود را اضافه کنید تا رایگان رزرو کنید', 'Share your own spot to book for free', 'Deel eerst uw eigen plek om gratis te boeken')}
                  </button>
                </div>
              );
            })()}

            {bookError && (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-medium">
                {bookError}
              </div>
            )}

            {bookSuccess && (
              <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2.5 text-emerald-950">
                <div className="flex items-center gap-2 font-bold text-sm">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                  {t(
                    lang,
                    `رزرو شما روی پارکینگ ${activeSpot.bayNumber} ثبت شد!`,
                    `Confirmed on Spot ${activeSpot.bayNumber}!`,
                    `Reservering op plek ${activeSpot.bayNumber} bevestigd!`
                  )}
                </div>
                {bookSuccess.startIso && bookSuccess.endIso && (
                  <div className="text-xs font-semibold text-emerald-900">
                    {formatDateTime(bookSuccess.startIso, lang)} {dirArrow} {formatDateTime(bookSuccess.endIso, lang)}
                    {bookSuccess.billingMode === 'paid_non_sharer' && (bookSuccess.estimatedEur ?? 0) > 0 && (
                      <span className="ms-2 px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-mono">
                        €{bookSuccess.estimatedEur}
                      </span>
                    )}
                  </div>
                )}
                <p className="text-sm">
                  {t(
                    lang,
                    'وقتی رسیدی، همین صفحه را با همین گوشی باز کن و بالای صفحه «رسیدم» را بزن. موقع رفتن هم «رفتم».',
                    'When you get there, open this page on this phone and tap “I’ve arrived” at the top. Tap “I’ve left” when you go.',
                    'Open deze pagina op deze telefoon als u er bent en tik bovenaan op “Ik ben er”. Tik bij vertrek op “Ik ben weg”.'
                  )}
                </p>
                <div className="text-xs flex flex-wrap items-center gap-1.5">
                  <span>{t(lang, 'کد لغو اختصاصی شما (نگه دارید):', 'Your personal cancel code (save this):', 'Uw persoonlijke annuleringscode (bewaar deze):')}</span>
                  <span className="font-mono font-extrabold px-2 py-0.5 rounded bg-white border border-emerald-200 inline-block">
                    {bookSuccess.cancelCode}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {bookSuccess.ownerWhatsAppUrl && (
                    <a
                      href={bookSuccess.ownerWhatsAppUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                    >
                      <MessageCircle className="w-4 h-4" />
                      {t(
                        lang,
                        'ارسال پیام تأیید به واتساپ مالک',
                        'Send WhatsApp Confirmation to Owner',
                        'Stuur bevestiging naar eigenaar via WhatsApp'
                      )}
                    </a>
                  )}
                  <button
                    type="button"
                    disabled={Boolean(thankedSlugs[activeSpot.slug])}
                    onClick={() => handleThankSpot(activeSpot.slug)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-emerald-200 text-emerald-800 hover:bg-emerald-100/60 text-xs font-bold disabled:opacity-60"
                  >
                    <Heart className={`w-3.5 h-3.5 ${thankedSlugs[activeSpot.slug] ? 'fill-rose-500 text-rose-500' : ''}`} />
                    {thankedSlugs[activeSpot.slug]
                      ? t(lang, 'تشکر ارسال شد 🙏', 'Thanks sent 🙏', 'Bedankje gestuurd 🙏')
                      : t(lang, 'ارسال تشکر 🙏', 'Say Thanks 🙏', 'Bedankje sturen 🙏')}
                    {(activeSpot.thanksCount ?? 0) > 0 && (
                      <span className="font-mono text-[11px]">({activeSpot.thanksCount})</span>
                    )}
                  </button>
                </div>
              </div>
            )}

            {bookSuccess ? (
              <button
                key="reset-booking-btn"
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setBookSuccess(null);
                  setBookError(null);
                }}
                className="w-full min-h-[46px] px-5 py-3 rounded-2xl bg-[#F3EFFC] hover:bg-[#E7DFFA] border border-[#DFD5F7] text-[#5A2FA8] text-sm font-bold transition-all"
              >
                {t(lang, 'ثبت یک رزرو جدید دیگر', 'Make Another Booking', 'Nog een reservering maken')}
              </button>
            ) : (
              <button
                key="submit-booking-btn"
                type="submit"
                disabled={submitting || !activeSpot.active}
                className="w-full min-h-[48px] px-5 py-3 rounded-2xl ps-violet-btn text-white text-sm font-bold disabled:opacity-50 transition-all"
              >
                {submitting
                  ? t(lang, 'در حال ثبت رزرو...', 'Reserving...', 'Bezig met reserveren...')
                  : t(
                      lang,
                      `تأیید و رزرو پارکینگ ${activeSpot.bayNumber}`,
                      `Confirm Booking for Spot ${activeSpot.bayNumber}`,
                      `Reservering bevestigen voor plek ${activeSpot.bayNumber}`
                    )}
              </button>
            )}
          </form>

          {/* RIGHT: Live Schedule (Anonymized) + Owner Private Panel */}
          <div className="lg:col-span-5 space-y-5">
            {/* Public Anonymized Bookings */}
            <div className="bg-white border border-slate-200 rounded-3xl p-5 ps-card-shadow space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-extrabold text-slate-900">
                  {t(
                    lang,
                    `رزروهای ثبت‌شده روی پارکینگ ${activeSpot.bayNumber}`,
                    `Booked Windows on Spot ${activeSpot.bayNumber}`,
                    `Gereserveerde tijden op plek ${activeSpot.bayNumber}`
                  )}
                </h3>
                <span className="text-[11px] font-mono font-semibold text-slate-500">
                  {activeSpotBookings.length}
                </span>
              </div>

              {activeSpotBookings.length === 0 ? (
                <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200/80 text-xs text-emerald-900 font-medium">
                  {t(
                    lang,
                    'در حال حاضر هیچ رزروی ثبت نشده — این پارکینگ کاملاً آزاد است!',
                    'No bookings yet — this spot is completely open!',
                    'Nog geen reserveringen — deze plek is volledig vrij!'
                  )}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {activeSpotBookings.map((b) => {
                    const nowMs = Date.now();
                    const isOngoing = Date.parse(b.startIso) <= nowMs && nowMs < Date.parse(b.endIso);
                    const hasSavedCode = Boolean(savedCancelCodes[b.id]);
                    return (
                      <div
                        key={b.id}
                        className={`p-3.5 rounded-2xl border space-y-2 ${
                          isOngoing
                            ? 'bg-emerald-50/40 border-emerald-200'
                            : 'bg-slate-50 border-slate-200/80'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="text-xs font-bold text-slate-900">
                            {formatDateTime(b.startIso, lang)} {dirArrow} {formatDateTime(b.endIso, lang)}
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {isOngoing && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                {t(lang, 'در حال استفاده', 'Active now', 'Nu bezig')}
                              </span>
                            )}
                            <span className="px-2 py-0.5 rounded-md bg-violet-100 text-violet-800 text-[10px] font-bold uppercase">
                              {b.purposeTag}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                          <span>
                            {t(lang, 'رزرو شده (اطلاعات تماس محفوظ)', 'Booked (contact private)', 'Gereserveerd (contact privé)')}
                          </span>
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => {
                                const opening = editingBookingId !== b.id;
                                setEditingBookingId(opening ? b.id : null);
                                setCancellingId(null);
                                if (opening) {
                                  setEditEndLocal(toLocalDateTimeInputValue(new Date(b.endIso)));
                                  if (savedCancelCodes[b.id]) {
                                    setGuestCancelCode(savedCancelCodes[b.id]);
                                  }
                                }
                                setCancelFeedback(null);
                                setCancelSuccessMsg(null);
                              }}
                              className="text-[#5A2FA8] hover:underline font-semibold"
                            >
                              {isOngoing
                                ? t(lang, 'آزادسازی زودتر / ویرایش', 'Release early / Edit', 'Eerder vrijgeven / Wijzigen')
                                : t(lang, 'تغییر ساعت', 'Edit time', 'Tijd wijzigen')}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const opening = cancellingId !== b.id;
                                setCancellingId(opening ? b.id : null);
                                setEditingBookingId(null);
                                if (opening && savedCancelCodes[b.id]) {
                                  setGuestCancelCode(savedCancelCodes[b.id]);
                                }
                                setCancelFeedback(null);
                                setCancelSuccessMsg(null);
                              }}
                              className="text-rose-600 hover:underline font-semibold"
                            >
                              {hasSavedCode
                                ? t(lang, 'لغو رزرو من', 'Cancel my booking', 'Annuleren')
                                : t(lang, 'لغو با کد', 'Cancel with code', 'Annuleren')}
                            </button>
                          </div>
                        </div>

                        {editingBookingId === b.id && (
                          <div className="p-3 rounded-xl bg-white border border-[#E4DCF7] space-y-2.5 pt-2.5">
                            {isOngoing && (
                              <button
                                type="button"
                                disabled={updatingBooking || !guestCancelCode.trim()}
                                onClick={() =>
                                  handleModifyBooking(b.id, {
                                    cancelCode: guestCancelCode,
                                    releaseNow: true,
                                  })
                                }
                                className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                {t(lang, 'آزادسازی فوری پارکینگ (همین الان)', 'Release spot right now', 'Plek nu direct vrijgeven')}
                              </button>
                            )}
                            <div className="space-y-1.5">
                              <label className="text-[11px] font-bold text-slate-700 block">
                                {t(lang, 'ساعت پایان جدید:', 'New end date & time:', 'Nieuwe eindtijd:')}
                              </label>
                              <input
                                type="datetime-local"
                                value={editEndLocal}
                                onChange={(e) => setEditEndLocal(e.target.value)}
                                className="w-full h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg"
                              />
                            </div>
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                value={guestCancelCode}
                                onChange={(e) => setGuestCancelCode(e.target.value)}
                                placeholder={t(lang, 'کد ۶ کاراکتری رزرو', '6-char booking code', '6-tekenscode')}
                                className="flex-1 h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg font-mono uppercase"
                              />
                              <button
                                type="button"
                                disabled={updatingBooking || !editEndLocal}
                                onClick={() =>
                                  handleModifyBooking(b.id, {
                                    cancelCode: guestCancelCode,
                                    newEndIso: new Date(editEndLocal).toISOString(),
                                  })
                                }
                                className="h-9 px-3 text-xs font-bold ps-violet-btn text-white rounded-lg disabled:opacity-50"
                              >
                                {t(lang, 'ذخیره', 'Save', 'Opslaan')}
                              </button>
                            </div>
                          </div>
                        )}

                        {cancellingId === b.id && (
                          <div className="space-y-1.5 pt-1">
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                value={guestCancelCode}
                                onChange={(e) => setGuestCancelCode(e.target.value)}
                                placeholder={t(lang, 'کد ۶ کاراکتری لغو', '6-char cancel code', '6-tekenscode')}
                                className="flex-1 h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg font-mono uppercase"
                              />
                              <button
                                type="button"
                                onClick={() => handleCancelBooking(b.id, { cancelCode: guestCancelCode })}
                                className="h-9 px-3 text-xs font-bold bg-rose-600 text-white rounded-lg"
                              >
                                {t(lang, 'لغو', 'Cancel', 'Annuleer')}
                              </button>
                            </div>
                            <p className="text-[10px] text-slate-500">
                              {t(
                                lang,
                                'کد ۶ کاراکتری پس از ثبت رزرو نمایش داده شده است. اگر مالک پارکینگ هستید از «پنل خصوصی مالک» پایین صفحه بدون کد لغو کنید.',
                                'Enter the 6-char code shown when you booked. Spot owners can cancel directly from the Owner Panel below without this code.',
                                'Vul de 6-tekenscode in die u na het boeken kreeg. De eigenaar kan zonder code annuleren via het Eigenaar-paneel hieronder.'
                              )}
                            </p>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {cancelSuccessMsg && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-bold">
                  {cancelSuccessMsg}
                </div>
              )}
              {cancelFeedback && (
                <div className="text-xs text-rose-700 font-medium">{cancelFeedback}</div>
              )}
            </div>

            {/* Owner Private Panel (PIN Claim / View Guest Contact Info / Edit / Delete) */}
            <div ref={ownerPanelRef} id="direct-owner-panel" className="bg-white border border-slate-200 rounded-3xl p-5 ps-card-shadow space-y-4 scroll-mt-20">
              <button
                type="button"
                onClick={() => setShowOwnerPanel((v) => !v)}
                className="w-full flex items-center justify-between gap-2 text-start"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-violet-100 text-[#5A2FA8] flex items-center justify-center shrink-0">
                    <KeyRound className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-sm font-extrabold text-slate-900">
                      {t(
                        lang,
                        `پنل خصوصی مالک پارکینگ ${activeSpot.bayNumber}`,
                        `Owner Panel for Spot ${activeSpot.bayNumber}`,
                        `Eigenaar-paneel plek ${activeSpot.bayNumber}`
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {activeSpot.ownerPinClaimed
                        ? t(lang, 'مشاهده اطلاعات تماس رزروکنندگان و مدیریت پارکینگ', 'View guest contacts & manage spot', 'Bekijk contactgegevens & beheer plek')
                        : t(lang, 'مالک این پارکینگ هستید؟ پین خصوصی خود را تنظیم کنید', 'Are you the owner? Set your private PIN', 'Bent u de eigenaar? Stel uw pincode in')}
                    </div>
                  </div>
                </div>
                <span className="text-xs font-bold text-[#5A2FA8]">
                  {showOwnerPanel ? t(lang, 'بستن', 'Hide', 'Verberg') : t(lang, 'باز کردن', 'Open', 'Openen')}
                </span>
              </button>

              {showOwnerPanel && (
                <div className="pt-2 border-t border-slate-100 space-y-4">
                  {!activeSpot.ownerPinClaimed ? (
                    <form onSubmit={handleClaimOwner} className="space-y-3">
                      <p className="text-xs text-slate-600">
                        {t(
                          lang,
                          'یک پین خصوصی (حداقل ۴ کاراکتر) و شماره واتساپ خود را ثبت کنید تا فقط شما بتوانید اطلاعات تماس همسایه‌های رزروکننده را ببینید.',
                          'Set a private PIN (min 4 chars) and optional WhatsApp number so only you can view guest contact details.',
                          'Stel een eigen pincode (min. 4 tekens) en optioneel WhatsApp-nummer in zodat alleen u de contactgegevens van buren kunt zien.'
                        )}
                      </p>
                      <input
                        type="text"
                        required
                        value={claimName}
                        onChange={(e) => setClaimName(e.target.value)}
                        placeholder={t(lang, 'نام نمایشی مالک', 'Owner display name', 'Uw weergavenaam')}
                        className="w-full h-10 px-3 text-xs bg-white border border-slate-200 rounded-xl"
                      />
                      <input
                        type="tel"
                        value={claimPhone}
                        onChange={(e) => setClaimPhone(e.target.value)}
                        placeholder={t(lang, 'شماره واتساپ شما (اختیاری، مثلاً +316...)', 'Your WhatsApp number (optional, +316...)', 'Uw WhatsApp-nummer (optioneel, +316...)')}
                        className="w-full h-10 px-3 text-xs bg-white border border-slate-200 rounded-xl"
                      />
                      <input
                        type="password"
                        required
                        minLength={4}
                        value={ownerPinInput}
                        onChange={(e) => setOwnerPinInput(e.target.value)}
                        placeholder={t(lang, 'پین خصوصی مالک (حداقل ۴ کاراکتر)', 'Private Owner PIN (min 4 chars)', 'Eigenaar-pincode (min. 4 tekens)')}
                        className="w-full h-10 px-3 text-xs bg-white border border-slate-200 rounded-xl"
                      />
                      {ownerError && <div className="text-xs text-rose-700 font-medium">{ownerError}</div>}
                      <button
                        type="submit"
                        disabled={ownerLoading}
                        className="w-full h-10 rounded-xl ps-violet-btn text-white text-xs font-bold"
                      >
                        {t(lang, 'ثبت پین مالک و باز کردن پنل', 'Set Owner PIN & Unlock', 'Pincode opslaan & openen')}
                      </button>
                    </form>
                  ) : !ownerUnlocked ? (
                    <form onSubmit={handleUnlockOwner} className="space-y-3">
                      <div className="relative">
                        <input
                          type={showPinText ? 'text' : 'password'}
                          autoComplete="one-time-code"
                          required
                          value={ownerPinInput}
                          onChange={(e) => setOwnerPinInput(e.target.value)}
                          placeholder={t(lang, 'پین مالک را وارد کنید', 'Enter Owner PIN', 'Voer eigenaar-pincode in')}
                          className="w-full h-11 ps-3 pe-10 text-base sm:text-xs bg-white border border-slate-200 rounded-xl"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPinText((v) => !v)}
                          aria-label={t(lang, 'نمایش پین', 'Toggle PIN visibility', 'Pincode tonen/verbergen')}
                          className="absolute inset-y-0 end-0 px-3 flex items-center text-slate-400 hover:text-slate-700"
                        >
                          {showPinText ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                      {ownerError && <div className="text-xs text-rose-700 font-medium">{ownerError}</div>}
                      <button
                        type="submit"
                        disabled={ownerLoading}
                        className="w-full min-h-[42px] rounded-xl ps-violet-btn text-white text-xs font-bold"
                      >
                        {t(lang, 'باز کردن پنل مالک', 'Unlock Owner Panel', 'Eigenaar-paneel openen')}
                      </button>
                    </form>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-emerald-700">
                          {t(lang, 'پنل مالک باز شد', 'Owner Unlocked', 'Eigenaar ontgrendeld')}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={handleToggleSpotActive}
                            className={`inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold border ${
                              activeSpot.active
                                ? 'bg-amber-50 border-amber-200 text-amber-800'
                                : 'bg-emerald-600 border-emerald-600 text-white'
                            }`}
                          >
                            {activeSpot.active ? <PauseCircle className="w-3.5 h-3.5" /> : <PlayCircle className="w-3.5 h-3.5" />}
                            {activeSpot.active
                              ? t(lang, 'توقف موقت', 'Pause Spot', 'Pauzeren')
                              : t(lang, 'فعال‌سازی', 'Resume Spot', 'Activeren')}
                          </button>
                          {!confirmDeleteSpot ? (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteSpot(true)}
                              className="inline-flex items-center gap-1 min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              {t(lang, 'حذف پارکینگ', 'Delete Spot', 'Plek verwijderen')}
                            </button>
                          ) : (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={handleDeleteSpot}
                                className="min-h-[40px] px-3 py-2 rounded-xl text-xs font-bold bg-rose-600 text-white"
                              >
                                {t(lang, 'تأیید حذف', 'Confirm Delete', 'Bevestig verwijderen')}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteSpot(false)}
                                className="min-h-[40px] px-3 py-2 rounded-xl text-xs font-semibold bg-slate-100 text-slate-700"
                              >
                                {t(lang, 'انصراف', 'Cancel', 'Annuleer')}
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Owner Full Spot Editor (Details + Availability + Fair-Use + Policy) */}
                      <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3 text-xs">
                        <div className="font-extrabold text-slate-900">
                          {t(lang, 'ویرایش مشخصات پارکینگ من:', 'Edit my spot details:', 'Mijn plekgegevens aanpassen:')}
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <label className="space-y-1 block">
                            <span className="text-[11px] font-semibold text-slate-600">
                              {t(lang, 'شماره پارکینگ', 'Bay number', 'Pleknummer')}
                            </span>
                            <input
                              type="text"
                              value={ownerEditBay}
                              onChange={(e) => setOwnerEditBay(e.target.value)}
                              className="w-full h-9 px-2.5 bg-white border border-slate-200 rounded-lg text-xs"
                            />
                          </label>
                          <label className="space-y-1 block">
                            <span className="text-[11px] font-semibold text-slate-600">
                              {t(lang, 'طبقه', 'Floor', 'Verdieping')}
                            </span>
                            <input
                              type="text"
                              value={ownerEditFloor}
                              onChange={(e) => setOwnerEditFloor(e.target.value)}
                              className="w-full h-9 px-2.5 bg-white border border-slate-200 rounded-lg text-xs"
                            />
                          </label>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <label className="space-y-1 block">
                            <span className="text-[11px] font-semibold text-slate-600">
                              {t(lang, 'نام نمایشی مالک', 'Owner name', 'Uw naam')}
                            </span>
                            <input
                              type="text"
                              value={ownerEditOwnerName}
                              onChange={(e) => setOwnerEditOwnerName(e.target.value)}
                              className="w-full h-9 px-2.5 bg-white border border-slate-200 rounded-lg text-xs"
                            />
                          </label>
                          <label className="space-y-1 block">
                            <span className="text-[11px] font-semibold text-slate-600">
                              {t(lang, 'شماره واتساپ (اختیاری)', 'WhatsApp (optional)', 'WhatsApp (optioneel)')}
                            </span>
                            <input
                              type="tel"
                              value={ownerEditOwnerPhone}
                              onChange={(e) => setOwnerEditOwnerPhone(e.target.value)}
                              placeholder="+31 6 ..."
                              className="w-full h-9 px-2.5 bg-white border border-slate-200 rounded-lg text-xs"
                            />
                          </label>
                        </div>

                        <label className="space-y-1 block">
                          <span className="text-[11px] font-semibold text-slate-600">
                            {t(lang, 'توضیحات / یادداشت پارکینگ', 'Availability note', 'Toelichting / beschrijving')}
                          </span>
                          <input
                            type="text"
                            value={ownerEditNote}
                            onChange={(e) => setOwnerEditNote(e.target.value)}
                            className="w-full h-9 px-2.5 bg-white border border-slate-200 rounded-lg text-xs"
                          />
                        </label>

                        <div className="grid grid-cols-2 gap-2">
                          <label className="space-y-1 block">
                            <span className="text-[11px] font-semibold text-slate-600">
                              {t(lang, 'سقف ساعت / رزرو', 'Max hours / stay', 'Max. uren / keer')}
                            </span>
                            <input
                              type="number"
                              min={2}
                              max={72}
                              value={ownerEditMaxHours}
                              onChange={(e) => setOwnerEditMaxHours(Number(e.target.value))}
                              className="w-full h-9 px-2.5 bg-white border border-slate-200 rounded-lg text-xs"
                            />
                          </label>
                          <label className="space-y-1 block">
                            <span className="text-[11px] font-semibold text-slate-600">
                              {t(lang, 'سقف روز / ماه', 'Max days / month', 'Max. dagen / maand')}
                            </span>
                            <input
                              type="number"
                              min={2}
                              max={15}
                              value={ownerEditMaxDays}
                              onChange={(e) => setOwnerEditMaxDays(Number(e.target.value))}
                              className="w-full h-9 px-2.5 bg-white border border-slate-200 rounded-lg text-xs"
                            />
                          </label>
                        </div>

                        <div className="pt-2 border-t border-slate-200/80 space-y-2">
                          <div className="font-bold text-slate-800">
                            {t(lang, 'نوع دسترس‌پذیری پارکینگ:', 'Spot availability mode:', 'Beschikbaarheid aanpassen:')}
                          </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => setOwnerEditMode('one_time')}
                            className={`min-h-[38px] py-1.5 px-2.5 rounded-xl font-bold border ${
                              ownerEditMode === 'one_time'
                                ? 'bg-[#6E41C4] text-white border-[#6E41C4]'
                                : 'bg-white text-slate-700 border-slate-200'
                            }`}
                          >
                            {t(lang, 'فقط یک‌باره (بازه مشخص)', 'One-time window', 'Eenmalig (datum/tijd)')}
                          </button>
                          <button
                            type="button"
                            onClick={() => setOwnerEditMode('always')}
                            className={`min-h-[38px] py-1.5 px-2.5 rounded-xl font-bold border ${
                              ownerEditMode === 'always'
                                ? 'bg-[#6E41C4] text-white border-[#6E41C4]'
                                : 'bg-white text-slate-700 border-slate-200'
                            }`}
                          >
                            {t(lang, 'همیشه آزاد (موقت)', 'Always open', 'Doorlopend vrij')}
                          </button>
                        </div>
                        {ownerEditMode === 'one_time' && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <label className="space-y-1 block">
                              <span className="text-[11px] font-semibold text-slate-600">{t(lang, 'از:', 'From:', 'Van:')}</span>
                              <input
                                type="datetime-local"
                                value={ownerEditFrom}
                                onChange={(e) => setOwnerEditFrom(e.target.value)}
                                className="w-full h-10 px-2 bg-white border border-slate-200 rounded-lg text-xs"
                              />
                            </label>
                            <label className="space-y-1 block">
                              <span className="text-[11px] font-semibold text-slate-600">{t(lang, 'تا:', 'Until:', 'Tot:')}</span>
                              <input
                                type="datetime-local"
                                value={ownerEditUntil}
                                onChange={(e) => setOwnerEditUntil(e.target.value)}
                                className="w-full h-10 px-2 bg-white border border-slate-200 rounded-lg text-xs"
                              />
                            </label>
                          </div>
                        )}
                        <div className="pt-2 border-t border-slate-200/80 space-y-2">
                          <div className="font-bold text-slate-800">
                            {t(lang, 'مدل اشتراک‌گذاری این پارکینگ:', 'Sharing policy for this spot:', 'Deelregel voor deze plek:')}
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={() => setOwnerEditAccessModel('open_free')}
                              className={`py-1.5 px-2.5 rounded-xl font-bold border ${
                                ownerEditAccessModel === 'open_free'
                                  ? 'bg-[#6E41C4] text-white border-[#6E41C4]'
                                  : 'bg-white text-slate-700 border-slate-200'
                              }`}
                            >
                              {t(lang, 'رایگان برای همه', 'Free for everyone', 'Gratis voor iedereen')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setOwnerEditAccessModel('sharers_free_others_paid')}
                              className={`py-1.5 px-2.5 rounded-xl font-bold border ${
                                ownerEditAccessModel === 'sharers_free_others_paid'
                                  ? 'bg-[#6E41C4] text-white border-[#6E41C4]'
                                  : 'bg-white text-slate-700 border-slate-200'
                              }`}
                            >
                              {t(lang, 'رایگان فقط برای اشتراک‌گذاران', 'Sharers free · others pay', 'Alleen delers gratis')}
                            </button>
                          </div>
                          {ownerEditAccessModel === 'sharers_free_others_paid' && (
                            <label className="flex items-center justify-between gap-2">
                              <span className="text-[11px] text-slate-700 font-semibold">
                                {t(lang, 'تعرفه ساعتی برای غیرعضو (€):', 'Hourly fee for non-sharers (€):', 'Uurtarief niet-delers (€):')}
                              </span>
                              <input
                                type="number"
                                step="0.5"
                                min={0.5}
                                max={15}
                                value={ownerEditHourlyEur}
                                onChange={(e) => setOwnerEditHourlyEur(Number(e.target.value))}
                                className="w-24 h-8 px-2 bg-white border border-slate-200 rounded-lg text-xs"
                              />
                            </label>
                          )}
                        </div>
                        <div className="pt-2 border-t border-slate-200/80 space-y-1">
                          <label className="space-y-1 block">
                            <span className="text-[11px] font-semibold text-slate-600">
                              {t(lang, 'تغییر پین مالک (اختیاری — خالی بگذارید اگر تغییر نمی‌دهید)', 'Change Owner PIN (optional — leave blank to keep)', 'Nieuwe pincode (optioneel — laat leeg om te behouden)')}
                            </span>
                            <input
                              type="password"
                              value={ownerEditNewPin}
                              onChange={(e) => setOwnerEditNewPin(e.target.value)}
                              placeholder="••••"
                              className="w-full h-9 px-2.5 bg-white border border-slate-200 rounded-lg text-xs"
                            />
                          </label>
                        </div>
                        {ownerError && <div className="text-[11px] text-rose-700 font-semibold">{ownerError}</div>}
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <button
                            type="button"
                            disabled={ownerSaving}
                            onClick={handleSaveOwnerAvailability}
                            className="min-h-[38px] px-4 py-1.5 rounded-xl ps-violet-btn text-white text-xs font-bold disabled:opacity-50"
                          >
                            {ownerSaving
                              ? t(lang, 'در حال ذخیره...', 'Saving...', 'Opslaan...')
                              : t(lang, 'ذخیره تغییرات پارکینگ', 'Save Spot Changes', 'Wijzigingen opslaan')}
                          </button>
                          {ownerSavedMsg && <span className="text-[11px] font-bold text-emerald-700">{ownerSavedMsg}</span>}
                        </div>
                        </div>
                      </div>

                      {ownerUnlocked.bookings.length === 0 ? (
                        <div className="text-xs text-slate-500">
                          {t(lang, 'هنوز رزروی ثبت نشده است.', 'No bookings recorded yet.', 'Nog geen reserveringen.')}
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          <h4 className="text-sm font-extrabold text-slate-900">
                            {t(lang, 'کی آمده، کی رفته', 'Who arrived, who left', 'Wie is er, wie is weg')}
                          </h4>
                          <p className="text-xs text-slate-600">
                            {t(
                              lang,
                              'این ساعت‌ها وقتی ثبت می‌شوند که مهمان یا خودت دکمه را بزنید.',
                              'These times are recorded when the guest or you tap a button.',
                              'Deze tijden worden vastgelegd als de gast of u op een knop tikt.'
                            )}
                          </p>
                        <div className="space-y-2.5 max-h-[420px] overflow-y-auto">
                          {ownerUnlocked.bookings.map((b) => {
                            const waDigits = b.guestPhone.replace(/[^\d]/g, '');
                            const startMs = Date.parse(b.startIso);
                            const endMs = Date.parse(b.endIso);
                            const canArrive =
                              !b.arrivedAtIso && !b.leftAtIso && Date.now() >= startMs - ARRIVE_EARLY_MS && Date.now() < endMs;
                            const canLeave = Boolean(b.arrivedAtIso) && !b.leftAtIso && Date.now() < endMs + 24 * 3600e3;
                            return (
                              <div
                                key={b.id}
                                className={`p-3.5 rounded-2xl border text-xs space-y-1.5 ${
                                  b.status === 'Cancelled'
                                    ? 'bg-slate-50 border-slate-200 opacity-60'
                                    : 'bg-[#F8F6FD] border-[#E4DCF7]'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-bold text-slate-900">
                                    {b.contactErased
                                      ? t(lang, 'مشخصات بعد از ۳۰ روز پاک شد', 'Details erased after 30 days', 'Gegevens na 30 dagen gewist')
                                      : `${b.guestName} · ${t(lang, 'واحد', 'Unit', 'Woning')} ${b.guestUnit}`}
                                    {b.guestResidency && (
                                      <span className="font-semibold text-slate-600">
                                        {' '}·{' '}
                                        {b.guestResidency === 'resident'
                                          ? t(lang, 'ساکن', 'Resident', 'Bewoner')
                                          : t(lang, 'مهمان', 'Visitor', 'Bezoeker')}
                                      </span>
                                    )}
                                  </span>
                                  {b.status === 'Cancelled' && (
                                    <span className="text-xs font-bold text-slate-600">
                                      {t(lang, 'لغوشده', 'Cancelled', 'Geannuleerd')}
                                    </span>
                                  )}
                                </div>
                                {b.status === 'Confirmed' && (
                                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm font-semibold">
                                    <span className={b.arrivedAtIso ? 'text-emerald-800' : 'text-slate-500'}>
                                      {t(lang, 'آمد:', 'Arrived:', 'Aangekomen:')}{' '}
                                      {b.arrivedAtIso ? formatClock(b.arrivedAtIso, lang) : t(lang, 'ثبت نشده', 'not recorded', 'niet vastgelegd')}
                                    </span>
                                    <span className={b.leftAtIso ? 'text-emerald-800' : 'text-slate-500'}>
                                      {t(lang, 'رفت:', 'Left:', 'Vertrokken:')}{' '}
                                      {b.leftAtIso ? formatClock(b.leftAtIso, lang) : t(lang, 'ثبت نشده', 'not recorded', 'niet vastgelegd')}
                                    </span>
                                  </div>
                                )}
                                <div className="text-[11px] text-slate-700">
                                  {formatDateTime(b.startIso, lang)} {dirArrow} {formatDateTime(b.endIso, lang)}
                                </div>
                                {!b.contactErased && (
                                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                                  <a
                                    href={`tel:${b.guestPhone}`}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-slate-200 text-slate-800 font-mono"
                                  >
                                    <Phone className="w-3 h-3" />
                                    {b.guestPhone}
                                  </a>
                                  {waDigits && (
                                    <a
                                      href={`https://wa.me/${waDigits}`}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-600 text-white font-semibold"
                                    >
                                      <MessageCircle className="w-3 h-3" />
                                      WhatsApp
                                    </a>
                                  )}
                                  {b.guestPlate && (
                                    <span className="px-2 py-1 rounded-lg bg-white border border-slate-200 font-mono">
                                      {b.guestPlate}
                                    </span>
                                  )}
                                </div>
                                )}
                                {b.note && <div className="text-[11px] text-slate-600 italic">“{b.note}”</div>}
                                {b.status === 'Confirmed' && (
                                  <div className="flex flex-wrap items-center gap-3 pt-1">
                                    {(canArrive || canLeave) && (
                                      <button
                                        type="button"
                                        disabled={updatingBooking}
                                        onClick={() => handleOwnerPresence(b.id, canArrive ? 'arrived' : 'left')}
                                        className="min-h-[44px] px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold disabled:opacity-60"
                                      >
                                        {canArrive
                                          ? t(lang, 'ثبت: آمد', 'Mark arrived', 'Aangekomen')
                                          : t(lang, 'ثبت: رفت', 'Mark left', 'Vertrokken')}
                                      </button>
                                    )}
                                    {!b.arrivedAtIso && startMs <= Date.now() && Date.now() < endMs && (
                                      <button
                                        type="button"
                                        disabled={updatingBooking}
                                        onClick={() =>
                                          handleModifyBooking(b.id, {
                                            ownerPin: ownerUnlocked.pin,
                                            releaseNow: true,
                                          })
                                        }
                                        className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:underline"
                                      >
                                        <CheckCircle2 className="w-3 h-3" />
                                        {t(lang, 'آزادسازی فوری (مالک)', 'Release now (Owner)', 'Nu vrijgeven (Eigenaar)')}
                                      </button>
                                    )}
                                    {!b.leftAtIso && !b.contactErased && (
                                      <button
                                        type="button"
                                        onClick={() => handleCancelBooking(b.id, { ownerPin: ownerUnlocked.pin })}
                                        className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600 hover:underline"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                        {t(lang, 'لغو رزرو توسط مالک', 'Cancel booking (Owner)', 'Annuleren (Eigenaar)')}
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Any Neighbor Can Add Their Own Spot */}
      {showAddSpot && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-slate-900/50 backdrop-blur-xs overflow-y-auto">
          <div className="w-full max-w-lg bg-white rounded-t-3xl sm:rounded-3xl border border-slate-200 p-5 sm:p-6 space-y-4 max-h-[88dvh] overflow-y-auto overflow-x-hidden">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-extrabold text-slate-900">
                {t(lang, 'پارکینگ خود را به اشتراک بگذارید', 'Add Your Parking Spot to Share', 'Uw eigen parkeerplek toevoegen')}
              </h3>
              <button
                type="button"
                onClick={() => setShowAddSpot(false)}
                className="p-2 rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddSpot} className="space-y-3.5 text-xs [&_input]:text-base sm:[&_input]:text-sm [&_input]:max-w-full [&_input]:min-w-0 [&_input]:box-border">
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1 block">
                  <span className="font-semibold text-slate-700">{t(lang, 'شماره پارکینگ (یا چند شماره با کاما) *', 'Bay Number(s) *', 'Pleknummer(s) *')}</span>
                  <input
                    type="text"
                    required
                    value={newBay}
                    onChange={(e) => setNewBay(e.target.value)}
                    placeholder={t(lang, 'مثلاً: 204, 205', 'e.g. 204, 205', 'bijv. 204, 205')}
                    className="w-full h-10 px-3 bg-white border border-slate-200 rounded-xl"
                  />
                  <span className="text-[10px] text-slate-500 block">
                    {t(lang, 'چند پارکینگ دارید؟ با کاما جدا کنید (مثلاً 204, 205)', 'Multiple spots? Separate with commas (e.g. 204, 205)', 'Meerdere plekken? Scheid met een komma (bijv. 204, 205)')}
                  </span>
                </label>
                <label className="space-y-1 block">
                  <span className="font-semibold text-slate-700">{t(lang, 'طبقه *', 'Floor *', 'Verdieping *')}</span>
                  <input
                    type="text"
                    required
                    value={newFloor}
                    onChange={(e) => setNewFloor(e.target.value)}
                    placeholder="P1 / P5 / P6"
                    className="w-full h-10 px-3 bg-white border border-slate-200 rounded-xl"
                  />
                </label>
              </div>

              <label className="space-y-1 block">
                <span className="font-semibold text-slate-700">{t(lang, 'نام ساختمان', 'Building Name', 'Gebouw')}</span>
                <input
                  type="text"
                  required
                  value={newBuilding}
                  onChange={(e) => setNewBuilding(e.target.value)}
                  className="w-full h-10 px-3 bg-white border border-slate-200 rounded-xl"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1 block">
                  <span className="font-semibold text-slate-700">{t(lang, 'نام شما *', 'Your Name *', 'Uw naam *')}</span>
                  <input
                    type="text"
                    required
                    value={newOwnerName}
                    onChange={(e) => setNewOwnerName(e.target.value)}
                    placeholder={t(lang, 'مثلاً: سارا', 'e.g. Lenneke', 'bijv. Lenneke')}
                    className="w-full h-10 px-3 bg-white border border-slate-200 rounded-xl"
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="font-semibold text-slate-700">{t(lang, 'واتساپ (اختیاری؛ رزروکننده آن را می‌بیند)', 'WhatsApp (optional; shown to people who book)', 'WhatsApp (optioneel; zichtbaar voor wie reserveert)')}</span>
                  <input
                    type="tel"
                    value={newOwnerPhone}
                    onChange={(e) => setNewOwnerPhone(e.target.value)}
                    placeholder="+31 6 ..."
                    className="w-full h-10 px-3 bg-white border border-slate-200 rounded-xl"
                  />
                </label>
              </div>

              {/* Paused-first vs One-Time vs Structural Choice */}
              <div className="p-3.5 rounded-2xl bg-[#F8F6FD] border border-[#E6E0F7] space-y-2.5">
                <div className="font-bold text-slate-900">
                  {t(lang, 'چگونه می‌خواهید پارکینگتان را ثبت کنید؟', 'How do you want to register your spot?', 'Hoe wilt u uw plek instellen?')}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setNewAvailMode('paused')}
                    className={`py-2 px-2.5 rounded-xl font-bold border text-center ${
                      newAvailMode === 'paused'
                        ? 'bg-[#6E41C4] text-white border-[#6E41C4]'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    {t(lang, 'فقط ثبت شود (فعلاً متوقف)', 'Register paused (share later)', 'Alleen registreren (later vrijgeven)')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewAvailMode('one_time')}
                    className={`py-2 px-2.5 rounded-xl font-bold border text-center ${
                      newAvailMode === 'one_time'
                        ? 'bg-[#6E41C4] text-white border-[#6E41C4]'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    {t(lang, 'یک‌باره (تاریخ و ساعت مشخص)', 'One-time (specific date)', 'Eenmalig (specifieke datum)')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewAvailMode('always')}
                    className={`py-2 px-2.5 rounded-xl font-bold border text-center ${
                      newAvailMode === 'always'
                        ? 'bg-[#6E41C4] text-white border-[#6E41C4]'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    {t(lang, 'همیشه آزاد (موقت)', 'Always open (temporary)', 'Doorlopend beschikbaar')}
                  </button>
                </div>
                {newAvailMode === 'paused' && (
                  <p className="text-[11px] text-slate-600">
                    {t(
                      lang,
                      'پارکینگ شما ذخیره می‌شود اما تا وقتی خودتان آن را آزاد نکنید هیچ‌کس نمی‌تواند رزرو کند.',
                      'Your spot is saved paused — nobody can book it until you choose a date/time and activate it.',
                      'Uw plek wordt gepauzeerd opgeslagen — niemand kan reserveren totdat u zelf een datum/tijd kiest en activeert.'
                    )}
                  </p>
                )}
                {newAvailMode === 'one_time' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    <label className="space-y-1 block">
                      <span className="font-semibold text-slate-700">{t(lang, 'آزاد از:', 'Available from:', 'Vrij vanaf:')}</span>
                      <input
                        type="datetime-local"
                        required
                        value={newAvailFrom}
                        onChange={(e) => setNewAvailFrom(e.target.value)}
                        className="w-full h-10 px-2.5 bg-white border border-slate-200 rounded-xl"
                      />
                    </label>
                    <label className="space-y-1 block">
                      <span className="font-semibold text-slate-700">{t(lang, 'آزاد تا:', 'Available until:', 'Vrij tot:')}</span>
                      <input
                        type="datetime-local"
                        required
                        value={newAvailUntil}
                        onChange={(e) => setNewAvailUntil(e.target.value)}
                        className="w-full h-10 px-2.5 bg-white border border-slate-200 rounded-xl"
                      />
                    </label>
                  </div>
                )}
              </div>

              {/* Per-Spot Reciprocity / Share-or-Pay Model */}
              <div className="p-3.5 rounded-2xl bg-amber-50/70 border border-amber-200/80 space-y-2.5">
                <div className="font-bold text-slate-900">
                  {t(lang, 'شرط استفاده برای این پارکینگ:', 'Access rule for this spot:', 'Deelregel voor deze plek:')}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setNewAccessModel('open_free')}
                    className={`py-2 px-3 rounded-xl font-bold border text-center ${
                      newAccessModel === 'open_free'
                        ? 'bg-[#6E41C4] text-white border-[#6E41C4]'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    {t(lang, 'رایگان برای همه همسایه‌ها', 'Free for all neighbors', 'Gratis voor alle buren')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewAccessModel('sharers_free_others_paid')}
                    className={`py-2 px-3 rounded-xl font-bold border text-center ${
                      newAccessModel === 'sharers_free_others_paid'
                        ? 'bg-[#6E41C4] text-white border-[#6E41C4]'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    {t(lang, 'رایگان فقط برای اشتراک‌گذاران (بقیه پولی)', 'Free for sharers · others pay', 'Gratis voor delers · anders betaald')}
                  </button>
                </div>
                {newAccessModel === 'sharers_free_others_paid' && (
                  <label className="flex items-center justify-between gap-2 pt-1">
                    <span className="font-semibold text-slate-700">
                      {t(lang, 'مبلغ ساعتی برای غیر اشتراک‌گذاران (€):', 'Hourly rate for non-sharers (€):', 'Uurtarief voor niet-delers (€):')}
                    </span>
                    <input
                      type="number"
                      step="0.5"
                      min={0.5}
                      max={15}
                      value={newHourlyEur}
                      onChange={(e) => setNewHourlyEur(Number(e.target.value))}
                      className="w-24 h-9 px-2.5 bg-white border border-slate-200 rounded-xl"
                    />
                  </label>
                )}
              </div>

              <label className="space-y-1 block">
                <span className="font-semibold text-slate-700">
                  {t(lang, 'پین خصوصی مدیریت (حداقل ۴ کاراکتر — برای ویرایش/حذف) *', 'Private Owner PIN (min 4 chars — to edit/delete) *', 'Eigenaar-pincode (min. 4 tekens — voor aanpassen/verwijderen) *')}
                </span>
                <input
                  type="password"
                  required
                  minLength={4}
                  value={newOwnerPin}
                  onChange={(e) => setNewOwnerPin(e.target.value)}
                  className="w-full h-10 px-3 bg-white border border-slate-200 rounded-xl"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1 block">
                  <span className="font-semibold text-slate-700">{t(lang, 'سقف ساعت هر رزرو', 'Max hours / stay', 'Max. uren / keer')}</span>
                  <input
                    type="number"
                    min={2}
                    max={72}
                    value={newMaxHours}
                    onChange={(e) => setNewMaxHours(Number(e.target.value))}
                    className="w-full h-10 px-3 bg-white border border-slate-200 rounded-xl"
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="font-semibold text-slate-700">{t(lang, 'سقف روز در ماه', 'Max days / month', 'Max. dagen / maand')}</span>
                  <input
                    type="number"
                    min={2}
                    max={15}
                    value={newMaxDays}
                    onChange={(e) => setNewMaxDays(Number(e.target.value))}
                    className="w-full h-10 px-3 bg-white border border-slate-200 rounded-xl"
                  />
                </label>
              </div>

              <label className="space-y-1 block">
                <span className="font-semibold text-slate-700">{t(lang, 'توضیح زمان آزادی', 'Availability note', 'Beschikbaarheid')}</span>
                <input
                  type="text"
                  value={newAvailNote}
                  onChange={(e) => setNewAvailNote(e.target.value)}
                  placeholder={t(lang, 'مثلاً: همیشه آزاد برای مهمان', 'e.g. Open anytime for temporary use', 'bijv. Altijd vrij voor visite')}
                  className="w-full h-10 px-3 bg-white border border-slate-200 rounded-xl"
                />
              </label>

              {addSpotError && <div className="text-rose-700 font-medium">{addSpotError}</div>}

              <button
                type="submit"
                disabled={addingSpot}
                className="w-full min-h-[44px] rounded-xl ps-violet-btn text-white text-sm font-bold"
              >
                {addingSpot
                  ? t(lang, 'در حال ثبت...', 'Adding...', 'Toevoegen...')
                  : newAvailMode === 'paused'
                    ? t(lang, 'ذخیره پارکینگ (فعلاً متوقف)', 'Save Spot (Paused)', 'Plek gepauzeerd opslaan')
                    : t(lang, 'ثبت پارکینگ و ساخت لینک اشتراک', 'Publish Spot & Get Share Link', 'Plek publiceren & deellink maken')}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
