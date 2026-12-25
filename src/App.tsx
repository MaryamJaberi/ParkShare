import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Building2,
  CalendarClock,
  Car,
  ChevronDown,
  Globe2,
  HelpCircle,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  MessageCircle,
  ShieldCheck,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  AccessPolicyLevel,
  AdminOverviewPayload,
  BlockedAccessAttempt,
  BuildingInviteLink,
  BuildingRosterEntry,
  BuildingWhatsAppGroupConfig,
  Community,
  ExtendedParkingRequest,
  FairUsePolicy,
  Language,
  NotificationEvent,
  OptimizedScheduleOption,
  ParkingReview,
  PrivacyAuditEvent,
  Reservation,
  ReservationStatus,
  Resource,
  UserProfile,
} from './types/parkshare';
import { createAtomicBooking } from './engines/coreEngine';
import { isRtlLanguage, SUPPORTED_LANGUAGES, t } from './i18n/translations';
import { initAnalytics, trackEvent } from './utils/analytics';
import { pseudonymizeUser } from './utils/privacy';
import { AnalyticsConsentBar } from './components/AnalyticsConsentBar';
import { AuthAccount, AuthView } from './components/AuthView';
import { ResidentAppView } from './components/ResidentAppView';
import { BuildingManagerView } from './components/BuildingManagerView';
import { AvailabilityBookingsView } from './components/AvailabilityBookingsView';
import { FederationPrivacyView } from './components/FederationPrivacyView';
import { AdminSection, SuperAdminView } from './components/SuperAdminView';
import { WhatsAppBotPanel } from './components/WhatsAppBotPanel';
import { HelpInfographicGuide } from './components/HelpInfographicGuide';
import { DirectNeighborShareView } from './components/DirectNeighborShareView';
import {
  GuidedTourOverlay,
  PARKSHARE_TOUR_STORAGE_KEY,
  TourTargetTab,
} from './components/GuidedTourOverlay';
import { rememberResident } from './utils/guestProfile';
import { WhatsAppBotReply } from './engines/whatsappBotEngine';

type ActiveTab =
  | 'resident'
  | 'whatsapp'
  | 'manager'
  | 'bookings'
  | 'federation'
  | 'admin_overview'
  | 'admin_managers'
  | 'admin_buildings'
  | 'admin_activity';

interface ServerStatePayload {
  communities: Community[];
  users: UserProfile[];
  resources: Resource[];
  reservations: Reservation[];
  inviteLinks: BuildingInviteLink[];
  rosterEntries: BuildingRosterEntry[];
  blockedAttempts: BlockedAccessAttempt[];
  reviews: ParkingReview[];
  extendedRequests: ExtendedParkingRequest[];
  privacyAudits: PrivacyAuditEvent[];
  notifications: NotificationEvent[];
}

export default function App() {
  const [lang, setLang] = useState<Language>('nl');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [showHelpGuide, setShowHelpGuide] = useState(false);
  const [tourDismissed, setTourDismissed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(PARKSHARE_TOUR_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const handleDismissTourForever = useCallback(() => {
    setTourDismissed(true);
    try {
      window.localStorage.setItem(PARKSHARE_TOUR_STORAGE_KEY, 'true');
    } catch {
      // Ignore storage errors in restricted iframes
    }
  }, []);

  const handleRestartTour = useCallback(() => {
    setShowHelpGuide(false);
    setTourDismissed(false);
    try {
      window.localStorage.removeItem(PARKSHARE_TOUR_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }, []);

  // Auth state kept strictly in JS memory (never localStorage/sessionStorage)
  const [authReady, setAuthReady] = useState(false);
  const [hasManager, setHasManager] = useState(false);
  const [hasSuperAdmin, setHasSuperAdmin] = useState(false);
  const [envAdminConfigured, setEnvAdminConfigured] = useState(false);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authAccount, setAuthAccount] = useState<AuthAccount | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('manager');
  const [loadingState, setLoadingState] = useState(false);
  const [adminOverview, setAdminOverview] = useState<AdminOverviewPayload | null>(null);

  // Private admin route detection (/admin or ?admin=1) — completely invisible on normal /
  const [isAdminRoute, setIsAdminRoute] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const p = window.location.pathname.replace(/\/+$/, '');
    const params = new URLSearchParams(window.location.search);
    return p === '/admin' || params.get('admin') === '1';
  });

  // Direct Neighbor Share is the default landing page on / (unless /admin, ?invite=..., or ?login=1)
  const [directShareRoute, setDirectShareRoute] = useState<{
    active: boolean;
    spotSlug: string | null;
    buildingSlug: string | null;
  }>(() => {
    if (typeof window === 'undefined') return { active: true, spotSlug: 'boston-177', buildingSlug: 'boston' };
    const p = window.location.pathname.replace(/\/+$/, '');
    const params = new URLSearchParams(window.location.search);
    const isAdmin = p === '/admin' || params.get('admin') === '1';
    const hasInvite = Boolean(params.get('invite'));
    const wantsLogin = params.get('login') === '1';
    if (isAdmin || hasInvite || wantsLogin) {
      return { active: false, spotSlug: null, buildingSlug: null };
    }
    const spot = params.get('spot');
    const direct = params.get('direct');
    return {
      active: true,
      spotSlug: spot ? spot.trim().toLowerCase() : 'boston-177',
      buildingSlug: direct ? direct.trim().toLowerCase() : 'boston',
    };
  });

  // Invite token from URL (?invite=...) or when manager previews the neighbor signup link
  const [inviteToken, setInviteToken] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    return params.get('invite');
  });
  const [previewInviteToken, setPreviewInviteToken] = useState<string | null>(null);

  // Clean-slate state hydrated exclusively from authenticated backend API
  const [communities, setCommunities] = useState<Community[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [resources, setResources] = useState<Resource[]>([]);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [inviteLinks, setInviteLinks] = useState<BuildingInviteLink[]>([]);
  const [rosterEntries, setRosterEntries] = useState<BuildingRosterEntry[]>([]);
  const [blockedAttempts, setBlockedAttempts] = useState<BlockedAccessAttempt[]>([]);
  const [reviews, setReviews] = useState<ParkingReview[]>([]);
  const [extendedRequests, setExtendedRequests] = useState<ExtendedParkingRequest[]>([]);
  const [privacyAudits, setPrivacyAudits] = useState<PrivacyAuditEvent[]>([]);
  const [notifications, setNotifications] = useState<NotificationEvent[]>([]);
  const [networkOffline, setNetworkOffline] = useState<boolean>(false);

  const [askAnalyticsConsent, setAskAnalyticsConsent] = useState(false);
  useEffect(() => {
    initAnalytics().then(setAskAnalyticsConsent);
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = isRtlLanguage(lang) ? 'rtl' : 'ltr';
    trackEvent('language_changed', { language: lang });
  }, [lang]);

  // Check initial bootstrap status on mount
  const refreshAuthStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/status');
      if (res.ok) {
        const data = await res.json();
        setHasManager(Boolean(data.hasManager));
        setHasSuperAdmin(Boolean(data.hasSuperAdmin));
        setEnvAdminConfigured(Boolean(data.envAdminConfigured));
      }
    } catch {
      // Network error handled gracefully
    } finally {
      setAuthReady(true);
    }
  }, []);

  useEffect(() => {
    refreshAuthStatus();
  }, [refreshAuthStatus]);

  const applyServerState = useCallback((data: ServerStatePayload) => {
    setCommunities(data.communities ?? []);
    setUsers(data.users ?? []);
    setResources(data.resources ?? []);
    setReservations(data.reservations ?? []);
    setInviteLinks(data.inviteLinks ?? []);
    setRosterEntries(data.rosterEntries ?? []);
    setBlockedAttempts(data.blockedAttempts ?? []);
    setReviews(data.reviews ?? []);
    setExtendedRequests(data.extendedRequests ?? []);
    setPrivacyAudits(data.privacyAudits ?? []);
    setNotifications(data.notifications ?? []);
  }, []);

  const clearSessionState = useCallback(() => {
    setAuthToken(null);
    setAuthAccount(null);
    setAdminOverview(null);
    setPreviewInviteToken(null);
    setCommunities([]);
    setUsers([]);
    setResources([]);
    setReservations([]);
    setInviteLinks([]);
    setRosterEntries([]);
    setBlockedAttempts([]);
    setReviews([]);
    setExtendedRequests([]);
    setPrivacyAudits([]);
    setNotifications([]);
  }, []);

  const apiFetch = useCallback(
    async (url: string, options: RequestInit = {}) => {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(options.headers as Record<string, string> | undefined),
      };
      if (authToken) {
        headers.Authorization = `Bearer ${authToken}`;
      }
      const res = await fetch(url, { ...options, headers });
      if (res.status === 401) {
        clearSessionState();
        refreshAuthStatus();
        throw new Error('Unauthorized');
      }
      return res;
    },
    [authToken, clearSessionState, refreshAuthStatus]
  );

  const loadAdminOverview = useCallback(async () => {
    if (!authToken || authAccount?.role !== 'super_admin') return;
    setLoadingState(true);
    try {
      const res = await apiFetch('/api/admin/overview');
      if (res.ok) {
        setAdminOverview((await res.json()) as AdminOverviewPayload);
      }
    } catch {
      // Handled by apiFetch
    } finally {
      setLoadingState(false);
    }
  }, [authToken, authAccount?.role, apiFetch]);

  // Load role-scoped data after authentication
  useEffect(() => {
    if (!authToken || !authAccount) return;
    if (authAccount.role === 'super_admin') {
      loadAdminOverview();
      return;
    }
    let cancelled = false;
    setLoadingState(true);
    apiFetch('/api/state')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: ServerStatePayload | null) => {
        if (!cancelled && data) {
          applyServerState(data);
          // The public booking page is for Boston: a signed-in Boston resident is not asked there again.
          const me = data.users?.find((u) => u.id === authAccount.userId);
          const home = data.communities?.find((c) => c.id === authAccount.communityId);
          if (authAccount.role === 'resident' && me && home && /^boston\b/i.test(home.name)) {
            rememberResident({
              name: authAccount.displayName,
              phone: me.phone,
              unit: me.unitNumber && me.unitNumber !== '-' ? me.unitNumber : undefined,
            });
          }
        }
      })
      .catch(() => {
        // Handled by apiFetch
      })
      .finally(() => {
        if (!cancelled) setLoadingState(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authToken, authAccount, apiFetch, applyServerState, loadAdminOverview]);

  const clearUrlInviteParam = () => {
    setInviteToken(null);
    setPreviewInviteToken(null);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('invite');
      window.history.replaceState({}, '', url.toString());
    }
  };

  const handleExitAdminRoute = () => {
    setIsAdminRoute(false);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.pathname = '/';
      url.searchParams.delete('admin');
      window.history.replaceState({}, '', url.toString());
    }
  };

  const handleAuthenticated = (token: string, account: AuthAccount) => {
    setAuthToken(token);
    setAuthAccount(account);
    if (account.role === 'manager') setHasManager(true);
    if (account.role === 'super_admin') setHasSuperAdmin(true);
    setActiveTab(
      account.role === 'super_admin'
        ? 'admin_overview'
        : account.role === 'manager'
          ? 'manager'
          : 'resident'
    );
    clearUrlInviteParam();
  };

  const handleLogout = async () => {
    try {
      if (authToken) {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${authToken}` },
        });
      }
    } catch {
      // Ignore network errors on logout
    }
    clearSessionState();
    refreshAuthStatus();
  };

  const handleOpenInvitePreview = (token: string) => {
    setPreviewInviteToken(token);
  };

  // --- Platform Owner (Super Admin) API Handlers ---
  const handleAdminDownloadBackup = async (): Promise<boolean> => {
    try {
      const res = await apiFetch('/api/admin/backup');
      if (!res.ok) return false;
      const url = URL.createObjectURL(await res.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = `parkshare-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      return true;
    } catch {
      return false;
    }
  };

  const handleAdminCreateManager = async (payload: {
    displayName: string;
    username: string;
    password: string;
  }): Promise<{ ok: boolean; error?: string }> => {
    const res = await apiFetch('/api/admin/managers', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        error: lang === 'fa' ? data.errorFa || data.error : data.errorEn || data.error,
      };
    }
    setAdminOverview(data as AdminOverviewPayload);
    setHasManager(true);
    return { ok: true };
  };

  const handleAdminToggleManagerSuspend = async (managerId: string) => {
    const res = await apiFetch(`/api/admin/managers/${encodeURIComponent(managerId)}/toggle-suspend`, {
      method: 'PATCH',
    });
    if (res.ok) {
      setAdminOverview((await res.json()) as AdminOverviewPayload);
    }
  };

  const handleAdminResetManagerPassword = async (
    managerId: string,
    password: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const res = await apiFetch(`/api/admin/managers/${encodeURIComponent(managerId)}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        error: lang === 'fa' ? data.errorFa || data.error : data.errorEn || data.error,
      };
    }
    setAdminOverview(data as AdminOverviewPayload);
    return { ok: true };
  };

  const handleAdminDeleteManager = async (managerId: string) => {
    const res = await apiFetch(`/api/admin/managers/${encodeURIComponent(managerId)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      setAdminOverview((await res.json()) as AdminOverviewPayload);
    }
  };

  const handleAdminToggleResidentSuspend = async (residentAccountId: string) => {
    const res = await apiFetch(
      `/api/admin/residents/${encodeURIComponent(residentAccountId)}/toggle-suspend`,
      { method: 'PATCH' }
    );
    if (res.ok) {
      setAdminOverview((await res.json()) as AdminOverviewPayload);
    }
  };

  const handleAdminToggleBuildingFederation = async (communityId: string) => {
    const res = await apiFetch(
      `/api/admin/buildings/${encodeURIComponent(communityId)}/toggle-federation`,
      { method: 'PATCH' }
    );
    if (res.ok) {
      setAdminOverview((await res.json()) as AdminOverviewPayload);
    }
  };

  const handleAdminToggleOpenSignup = async (communityId: string) => {
    const res = await apiFetch(
      `/api/admin/buildings/${encodeURIComponent(communityId)}/toggle-open-signup`,
      { method: 'PATCH' }
    );
    if (res.ok) {
      setAdminOverview((await res.json()) as AdminOverviewPayload);
    }
  };

  // --- Building Manager API Handlers ---
  const handleCreateBuilding = async (community: Community, initialInvite: BuildingInviteLink) => {
    const res = await apiFetch('/api/manager/buildings', {
      method: 'POST',
      body: JSON.stringify({ community, initialInvite }),
    });
    if (res.ok) {
      applyServerState(await res.json());
    }
  };

  const handleLoadBostonSample = async (): Promise<string | null> => {
    const res = await apiFetch('/api/manager/seed-boston-sample', { method: 'POST' });
    if (!res.ok) return null;
    const data = await res.json();
    if (data.state) applyServerState(data.state);
    return typeof data.communityId === 'string' ? data.communityId : null;
  };

  const handleToggleResourceActive = async (resourceId: string) => {
    const res = await apiFetch(`/api/manager/resources/${encodeURIComponent(resourceId)}/toggle`, {
      method: 'PATCH',
    });
    if (res.ok) {
      applyServerState(await res.json());
    }
  };

  const handleImportRosterEntries = async (
    communityId: string,
    entries: BuildingRosterEntry[],
    activateImmediately = false
  ): Promise<number> => {
    const res = await apiFetch(`/api/manager/buildings/${encodeURIComponent(communityId)}/roster`, {
      method: 'POST',
      body: JSON.stringify({ entries, activateImmediately }),
    });
    if (!res.ok) return 0;
    const data = await res.json();
    if (data.state) applyServerState(data.state);
    return Number(data.addedCount ?? entries.length);
  };

  const handleToggleRosterStatus = async (entryId: string) => {
    const res = await apiFetch(`/api/manager/roster/${encodeURIComponent(entryId)}/toggle`, {
      method: 'PATCH',
    });
    if (res.ok) {
      applyServerState(await res.json());
    }
  };

  const handleUpdateCommunityPolicies = async (
    communityId: string,
    allowedUsagePolicies: AccessPolicyLevel[],
    allowPaidSharing: boolean
  ) => {
    const res = await apiFetch(`/api/manager/buildings/${encodeURIComponent(communityId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ allowedUsagePolicies, allowPaidSharing }),
    });
    if (res.ok) {
      applyServerState(await res.json());
    }
  };

  const handleUpdateFairUsePolicy = async (communityId: string, fairUsePolicy: FairUsePolicy) => {
    const res = await apiFetch(`/api/manager/buildings/${encodeURIComponent(communityId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ fairUsePolicy }),
    });
    if (res.ok) {
      applyServerState(await res.json());
    }
  };

  const handleToggleInviteActive = async (inviteId: string) => {
    const res = await apiFetch(`/api/manager/invites/${encodeURIComponent(inviteId)}/toggle`, {
      method: 'PATCH',
    });
    if (res.ok) {
      applyServerState(await res.json());
    }
  };

  const handleDecideExtendedRequest = async (
    requestId: string,
    status: ExtendedParkingRequest['status']
  ) => {
    const res = await apiFetch(`/api/extended-requests/${encodeURIComponent(requestId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      applyServerState(await res.json());
    }
  };

  const handleToggleCommunityFederation = async (communityId: string) => {
    const target = communities.find((c) => c.id === communityId);
    if (!target) return;
    const res = await apiFetch(`/api/manager/buildings/${encodeURIComponent(communityId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ federationEnabled: !target.federationEnabled }),
    });
    if (res.ok) applyServerState(await res.json());
  };

  const handleToggleCommunityAnalyticsConsent = async (communityId: string) => {
    const target = communities.find((c) => c.id === communityId);
    if (!target) return;
    const res = await apiFetch(`/api/manager/buildings/${encodeURIComponent(communityId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ consentDemandAnalytics: !target.consentDemandAnalytics }),
    });
    if (res.ok) applyServerState(await res.json());
  };

  const handleRotateCommunityKey = async (communityId: string) => {
    const res = await apiFetch(
      `/api/manager/buildings/${encodeURIComponent(communityId)}/rotate-key`,
      { method: 'POST' }
    );
    if (res.ok) applyServerState(await res.json());
  };

  const handleUpdateRetentionDays = async (communityId: string, days: 0 | 30 | 90) => {
    const res = await apiFetch(`/api/manager/buildings/${encodeURIComponent(communityId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ dataRetentionDays: days }),
    });
    if (res.ok) applyServerState(await res.json());
  };

  // --- Booking, Review, Extended Request & Privacy Handlers ---
  const handleBookOption = async (
    option: OptimizedScheduleOption,
    requester: UserProfile,
    anonymousBooking = true
  ): Promise<{ ok: boolean; message: string }> => {
    try {
      const res = await apiFetch('/api/bookings', {
        method: 'POST',
        body: JSON.stringify({
          option,
          requesterId: requester.id,
          anonymousBooking,
          networkOffline,
          pseudonymousLabel: pseudonymizeUser(requester.id, lang),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        return {
          ok: false,
          message:
            lang === 'fa'
              ? data.messageFa || 'خطا در ثبت رزرو'
              : data.messageEn || 'Booking failed',
        };
      }
      if (data.state) applyServerState(data.state);
      const codes = option.segments.map((s) => s.resource.code).join(' → ');
      return {
        ok: true,
        message:
          lang === 'fa'
            ? option.requiresManualApproval
              ? `درخواست رزرو روی ${codes} با هویت مخفی در انتظار تأیید مالک ثبت شد.`
              : `رزرو روی ${codes} با هویت مخفی قطعی شد.`
            : option.requiresManualApproval
              ? `Pseudonymous request on ${codes} submitted for owner approval.`
              : `Pseudonymous booking confirmed on ${codes}.`,
      };
    } catch {
      return {
        ok: false,
        message: t(lang, 'خطای ارتباط با سرور در ثبت رزرو.', 'Server error while creating booking.'),
      };
    }
  };

  const handleTransitionStatus = async (reservationId: string, nextStatus: ReservationStatus) => {
    const res = await apiFetch(`/api/bookings/${encodeURIComponent(reservationId)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStatus }),
    });
    if (res.ok) applyServerState(await res.json());
  };

  const handleTriggerOwnerRecall = async (reservationId: string) => {
    const res = await apiFetch(`/api/bookings/${encodeURIComponent(reservationId)}/recall`, {
      method: 'POST',
      body: JSON.stringify({ networkOffline }),
    });
    if (res.ok) applyServerState(await res.json());
  };

  const handleAcceptRelocation = async (reservationId: string) => {
    const res = await apiFetch(`/api/bookings/${encodeURIComponent(reservationId)}/relocate`, {
      method: 'POST',
    });
    if (res.ok) applyServerState(await res.json());
  };

  const handleSimulateDoubleBooking = (reservationId: string) => {
    const target = reservations.find((r) => r.id === reservationId);
    const resObj = resources.find((r) => r.id === target?.resourceId);
    const comm = communities.find((c) => c.id === resObj?.communityId);
    const sampleUser = users[0];
    if (!target || !resObj || !comm || !sampleUser) {
      return { ok: false, message: t(lang, 'رزرو یا کاربر یافت نشد.', 'Reservation or user not found.') };
    }
    const duplicateOption: OptimizedScheduleOption = {
      id: 'dup-check',
      type: 'continuous',
      segments: [
        {
          resource: resObj,
          community: comm,
          startMin: target.startMin,
          endMin: target.endMin,
          isFederated: false,
          policyDecision: 'Allowed',
        },
      ],
      totalCoverageMin: target.endMin - target.startMin,
      coverageRatio: 1,
      longestContinuousMin: target.endMin - target.startMin,
      relocationCount: 0,
      averageRisk: resObj.recallRiskScore,
      objectiveScore: 90,
      totalEstimatedEur: 0,
      requiresManualApproval: false,
    };
    const outcome = createAtomicBooking(
      duplicateOption,
      sampleUser,
      reservations,
      communities,
      networkOffline
    );
    return {
      ok: outcome.ok,
      message:
        lang === 'fa'
          ? outcome.errorMessageFa ?? 'درخواست تکراری مسدود شد.'
          : outcome.errorMessageEn ?? 'Duplicate booking blocked.',
    };
  };

  const handleSubmitReview = async (review: Omit<ParkingReview, 'id' | 'createdAt'>) => {
    const res = await apiFetch('/api/reviews', {
      method: 'POST',
      body: JSON.stringify(review),
    });
    if (res.ok) applyServerState(await res.json());
  };

  const handleSubmitExtendedRequest = async (
    req: Omit<ExtendedParkingRequest, 'id' | 'status' | 'createdAt'>
  ) => {
    const res = await apiFetch('/api/extended-requests', {
      method: 'POST',
      body: JSON.stringify(req),
    });
    if (res.ok) applyServerState(await res.json());
  };

  const handleEraseUserReservations = async () => {
    const res = await apiFetch('/api/privacy/my-reservations', { method: 'DELETE' });
    if (res.ok) applyServerState(await res.json());
  };

  const handleLogPrivacyExport = async (communityId: string, actorLabel: string) => {
    const res = await apiFetch('/api/privacy/log-export', {
      method: 'POST',
      body: JSON.stringify({ communityId, actorLabel }),
    });
    if (res.ok) applyServerState(await res.json());
  };

  // --- WhatsApp 1-on-1 GDPR Bot Handlers ---
  const handleSimulateWhatsApp = useCallback(
    async (payload: {
      senderPhone: string;
      messageText?: string;
      buttonId?: string;
    }): Promise<WhatsAppBotReply | null> => {
      try {
        const res = await apiFetch('/api/whatsapp/simulate', {
          method: 'POST',
          body: JSON.stringify({ ...payload, lang }),
        });
        if (!res.ok) return null;
        const data = await res.json();
        if (data.state) applyServerState(data.state);
        return (data.reply as WhatsAppBotReply) ?? null;
      } catch {
        return null;
      }
    },
    [apiFetch, applyServerState, lang]
  );

  const handleFetchWhatsAppConfig = useCallback(async () => {
    try {
      const res = await apiFetch('/api/whatsapp/config');
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  }, [apiFetch]);

  const handleUpdateWhatsAppGroup = useCallback(
    async (
      communityId: string,
      config: BuildingWhatsAppGroupConfig
    ): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await apiFetch(`/api/manager/buildings/${communityId}/whatsapp-group`, {
          method: 'PATCH',
          body: JSON.stringify(config),
        });
        const data = await res.json();
        if (!res.ok) {
          return {
            ok: false,
            error: lang === 'fa' ? data.errorFa || data.error : data.errorEn || data.error,
          };
        }
        applyServerState(data);
        return { ok: true };
      } catch {
        return {
          ok: false,
          error: lang === 'fa' ? 'خطا در ارتباط با سرور.' : 'Server connection error.',
        };
      }
    },
    [apiFetch, applyServerState, lang]
  );

  // Loading bootstrap state
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F6F5FB] flex flex-col items-center justify-center gap-3 p-6">
        <div className="w-11 h-11 rounded-2xl ps-hero-gradient text-white flex items-center justify-center shadow-sm">
          <Building2 className="w-5 h-5" />
        </div>
        <div className="text-sm font-medium text-[#5A5770]">
          {t(lang, 'در حال آماده‌سازی ParkShare...', 'Preparing ParkShare...', 'ParkShare voorbereiden...')}
        </div>
      </div>
    );
  }

  // Unauthenticated OR Manager previewing the neighbor invite link
  if (!authToken || !authAccount || previewInviteToken) {
    const activeLangMeta = SUPPORTED_LANGUAGES.find((l) => l.code === lang) ?? SUPPORTED_LANGUAGES[0];
    return (
      <div className="min-h-screen bg-[#F6F5FB] text-[#171525] flex flex-col">
        {askAnalyticsConsent && <AnalyticsConsentBar lang={lang} onDone={() => setAskAnalyticsConsent(false)} />}
        <header className="h-14 sm:h-16 bg-white/90 backdrop-blur-md border-b border-[#ECE9F7] px-3 sm:px-8 flex items-center justify-between gap-2 sm:gap-3 sticky top-0 z-20">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl ps-hero-gradient text-white flex items-center justify-center shrink-0">
              <Car className="w-4 h-4" />
            </div>
            <span className="text-base sm:text-lg font-bold tracking-tight text-[#171525] whitespace-nowrap shrink-0">
              ParkShare
            </span>
            {previewInviteToken && authAccount?.role === 'manager' && (
              <button
                type="button"
                onClick={() => setPreviewInviteToken(null)}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 text-xs font-semibold text-[#5A2FA8] bg-[#EFEAFC] rounded-xl hover:bg-[#E4DCFB] transition-colors whitespace-nowrap"
              >
                <ArrowRight className={`w-3.5 h-3.5 ${lang !== 'fa' ? 'rotate-180' : ''}`} />
                {t(lang, 'بازگشت به پنل مدیر', 'Back to Manager', 'Terug naar beheer')}
              </button>
            )}
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {!previewInviteToken && (
              <button
                type="button"
                onClick={() => {
                  setShowHelpGuide(false);
                  setDirectShareRoute((prev) => ({
                    active: !prev.active,
                    spotSlug: prev.spotSlug || 'boston-177',
                    buildingSlug: prev.buildingSlug || 'boston',
                  }));
                }}
                aria-label={
                  directShareRoute.active
                    ? t(lang, 'ورود مدیر / ساکن', 'Sign In (Manager / Resident)', 'Inloggen (Beheerder / Bewoner)')
                    : t(lang, 'رزرو مستقیم (پلاک ۱۷۷)', 'Direct Share (Spot 177)', 'Direct delen (Plek 177)')
                }
                title={
                  directShareRoute.active
                    ? t(lang, 'بازگشت به ورود', 'Back to Login', 'Terug naar inloggen')
                    : t(lang, 'رزرو مستقیم (پلاک ۱۷۷)', 'Direct Share (Spot 177)', 'Direct delen (Plek 177)')
                }
                className={`inline-flex items-center justify-center gap-1.5 min-w-[38px] min-h-[38px] px-2.5 sm:px-3 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
                  directShareRoute.active
                    ? 'bg-[#F46A46] text-white shadow-xs'
                    : 'bg-[#FFF1EC] text-[#C84321] border border-[#FFD6C9] hover:bg-[#FFE4DB]'
                }`}
              >
                {directShareRoute.active ? (
                  <LogIn className="w-4 h-4 shrink-0" />
                ) : (
                  <Car className="w-4 h-4 shrink-0" />
                )}
                <span className="hidden sm:inline">
                  {directShareRoute.active
                    ? t(lang, 'بازگشت به ورود', 'Back to Login', 'Terug naar inloggen')
                    : t(lang, 'رزرو مستقیم (پلاک ۱۷۷)', 'Direct Share (Spot 177)', 'Direct delen (Plek 177)')}
                </span>
              </button>
            )}
            {!previewInviteToken && (
              <button
                type="button"
                onClick={() => {
                  setDirectShareRoute((prev) => ({ ...prev, active: false }));
                  setShowHelpGuide((prev) => !prev);
                }}
                aria-label={t(
                  lang,
                  'راهنمای کامل و اینفوگرافیک',
                  'Complete Help Guide & Infographic',
                  'Complete handleiding & infographic'
                )}
                title={t(lang, 'راهنمای کامل', 'Help Guide', 'Handleiding')}
                className={`inline-flex items-center justify-center gap-1.5 min-w-[38px] min-h-[38px] px-2.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
                  showHelpGuide
                    ? 'ps-violet-btn text-white'
                    : 'bg-[#F3EFFC] text-[#5A2FA8] hover:bg-[#E7DFFA]'
                }`}
              >
                <HelpCircle className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">
                  {showHelpGuide
                    ? t(lang, 'بازگشت به ورود', 'Back to Sign In', 'Terug')
                    : t(lang, 'راهنما', 'Help', 'Hulp')}
                </span>
              </button>
            )}
            <div className="relative inline-flex items-center gap-1 px-2 sm:px-2.5 min-h-[38px] bg-[#F2EFFA] border border-[#E4DEF4] rounded-xl shrink-0 text-xs font-semibold text-[#5A2FA8]">
              <Globe2 className="w-3.5 h-3.5 text-[#5A2FA8] shrink-0" />
              <span className="sm:hidden whitespace-nowrap">{activeLangMeta.short}</span>
              <span className="hidden sm:inline whitespace-nowrap">
                {activeLangMeta.short} · {activeLangMeta.label}
              </span>
              <ChevronDown className="w-3 h-3 text-[#5A2FA8]/80 shrink-0" />
              <select
                aria-label={t(lang, 'انتخاب زبان', 'Language selector', 'Taalkeuze')}
                value={lang}
                onChange={(e) => setLang(e.target.value as Language)}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              >
                {SUPPORTED_LANGUAGES.map((item) => (
                  <option key={item.code} value={item.code} className="text-slate-900 bg-white">
                    {item.short} · {item.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </header>

        <main className="flex-1 w-full min-w-0 overflow-x-hidden flex items-center justify-center p-4 sm:p-6 lg:p-10">
          {directShareRoute.active && !previewInviteToken ? (
            <DirectNeighborShareView
              lang={lang}
              initialSpotSlug={directShareRoute.spotSlug}
              initialBuildingSlug={directShareRoute.buildingSlug}
              onBackToMain={() => {
                setDirectShareRoute((prev) => ({ ...prev, active: false }));
                if (typeof window !== 'undefined') {
                  const url = new URL(window.location.href);
                  url.searchParams.delete('spot');
                  url.searchParams.delete('direct');
                  window.history.replaceState({}, '', url.pathname + url.search);
                }
              }}
            />
          ) : showHelpGuide && !previewInviteToken ? (
            <div className="w-full min-w-0 max-w-[1240px] mx-auto">
              <HelpInfographicGuide
                lang={lang}
                onClose={() => setShowHelpGuide(false)}
                showTourButton={false}
              />
            </div>
          ) : (
            <div className="w-full max-w-5xl mx-auto space-y-4">
              {!isAdminRoute && !previewInviteToken && !inviteToken && (
                <div className="flex justify-center">
                  <button
                    type="button"
                    onClick={() =>
                      setDirectShareRoute({
                        active: true,
                        spotSlug: directShareRoute.spotSlug || 'boston-177',
                        buildingSlug: directShareRoute.buildingSlug || 'boston',
                      })
                    }
                    className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-2xl bg-[#FFF1EC] text-[#C84321] border border-[#FFD6C9] hover:bg-[#FFE4DB] text-xs font-bold shadow-xs"
                  >
                    <Car className="w-4 h-4 shrink-0" />
                    {t(
                      lang,
                      '← بازگشت به پارکینگ‌های اشتراکی همسایه‌ها (بوستون)',
                      '← Back to Shared Neighbor Spots (Boston)',
                      '← Terug naar gedeelde parkeerplekken (Boston)'
                    )}
                  </button>
                </div>
              )}
              <AuthView
                lang={lang}
                hasManager={hasManager}
                hasSuperAdmin={hasSuperAdmin}
                envAdminConfigured={envAdminConfigured}
                isAdminRoute={isAdminRoute}
                initialInviteToken={previewInviteToken ?? inviteToken}
                onAuthenticated={handleAuthenticated}
                onClearInviteToken={clearUrlInviteParam}
                onExitAdminRoute={handleExitAdminRoute}
              />
            </div>
          )}
        </main>
      </div>
    );
  }

  const isSuperAdmin = authAccount.role === 'super_admin';
  const isManager = authAccount.role === 'manager';

  const navItems: {
    id: ActiveTab;
    labelFa: string;
    labelEn: string;
    shortFa: string;
    shortEn: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = isSuperAdmin
    ? [
        {
          id: 'admin_overview',
          labelFa: 'داشبورد کل سامانه',
          labelEn: 'Platform Overview',
          shortFa: 'داشبورد',
          shortEn: 'Overview',
          icon: LayoutDashboard,
        },
        {
          id: 'admin_managers',
          labelFa: 'مدیران ساختمان',
          labelEn: 'Manager Accounts',
          shortFa: 'مدیران',
          shortEn: 'Managers',
          icon: Users,
        },
        {
          id: 'admin_buildings',
          labelFa: 'ساختمان‌ها و پارکینگ‌ها',
          labelEn: 'Buildings & Bays',
          shortFa: 'ساختمان‌ها',
          shortEn: 'Buildings',
          icon: Building2,
        },
        {
          id: 'admin_activity',
          labelFa: 'ساکنان، رزروها و امنیت',
          labelEn: 'Users & Security',
          shortFa: 'فعالیت‌ها',
          shortEn: 'Activity',
          icon: Activity,
        },
      ]
    : isManager
      ? [
          {
            id: 'manager',
            labelFa: 'پنل مدیر ساختمان',
            labelEn: 'Building Manager',
            shortFa: 'ساختمان',
            shortEn: 'Building',
            icon: Building2,
          },
          {
            id: 'bookings',
            labelFa: 'تقویم و رزروها',
            labelEn: 'Bookings & Schedule',
            shortFa: 'رزروها',
            shortEn: 'Bookings',
            icon: CalendarClock,
          },
          {
            id: 'resident',
            labelFa: 'نمای اپ ساکنان',
            labelEn: 'Resident App',
            shortFa: 'ساکنان',
            shortEn: 'Resident',
            icon: Car,
          },
          {
            id: 'federation',
            labelFa: 'اعتماد و حریم خصوصی',
            labelEn: 'Trust & Privacy',
            shortFa: 'اعتماد',
            shortEn: 'Privacy',
            icon: ShieldCheck,
          },
        ]
      : [
          {
            id: 'resident',
            labelFa: 'رزرو پارکینگ',
            labelEn: 'Find & Book',
            shortFa: 'پارکینگ',
            shortEn: 'Parking',
            icon: Car,
          },
          {
            id: 'whatsapp',
            labelFa: 'بات واتساپ خصوصی',
            labelEn: 'WhatsApp Bot',
            shortFa: 'واتساپ',
            shortEn: 'WhatsApp',
            icon: MessageCircle,
          },
          {
            id: 'federation',
            labelFa: 'اعتماد و حریم خصوصی',
            labelEn: 'Trust & Privacy',
            shortFa: 'اعتماد',
            shortEn: 'Privacy',
            icon: ShieldCheck,
          },
        ];

  const activeNavMeta = navItems.find((n) => n.id === activeTab) ?? navItems[0];
  const pendingExtendedCount = extendedRequests.filter((r) => r.status === 'Pending').length;
  const roleLabel = isSuperAdmin
    ? t(lang, 'مدیریت کل', 'Owner')
    : isManager
      ? t(lang, 'پنل مدیر', 'Manager')
      : t(lang, 'ساکن', 'Resident');

  const adminSectionFromTab = (tab: ActiveTab): AdminSection => {
    if (tab === 'admin_managers') return 'managers';
    if (tab === 'admin_buildings') return 'buildings';
    if (tab === 'admin_activity') return 'activity';
    return 'overview';
  };

  const tabFromAdminSection = (section: AdminSection): ActiveTab => {
    if (section === 'managers') return 'admin_managers';
    if (section === 'buildings') return 'admin_buildings';
    if (section === 'activity') return 'admin_activity';
    return 'admin_overview';
  };

  return (
    <div className="min-h-screen bg-[#F6F5FB] text-[#171525] flex">
      {askAnalyticsConsent && <AnalyticsConsentBar lang={lang} onDone={() => setAskAnalyticsConsent(false)} />}
      {/* Desktop Sidebar (260px) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white border-e border-[#ECE9F7] z-30">
        <div className="h-16 px-5 flex items-center justify-between border-b border-[#ECE9F7]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl ps-hero-gradient text-white flex items-center justify-center shrink-0">
              <Car className="w-4 h-4" />
            </div>
            <span className="text-lg font-bold tracking-tight text-[#171525] whitespace-nowrap">
              ParkShare
            </span>
          </div>
          <span className="text-xs font-semibold text-[#6E41C4]">
            {roleLabel}
          </span>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1.5 overflow-y-auto" aria-label="Main navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setShowHelpGuide(false);
                  setActiveTab(item.id);
                }}
                className={`w-full min-h-[44px] flex items-center justify-between gap-2 px-3.5 py-2.5 text-sm font-semibold rounded-2xl transition-all whitespace-nowrap ${
                  active && !showHelpGuide
                    ? 'ps-violet-btn text-white'
                    : 'text-[#5C5873] hover:bg-[#F5F1FD] hover:text-[#5A2FA8]'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className={`w-4 h-4 shrink-0 ${active && !showHelpGuide ? 'text-white' : 'text-[#8C87A3]'}`} />
                  <span className="truncate">{t(lang, item.labelFa, item.labelEn)}</span>
                </span>
                {item.id === 'manager' && pendingExtendedCount > 0 && (
                  <span
                    className={`text-[11px] font-mono tabular-nums font-bold px-1.5 py-0.5 rounded-md ${
                      active ? 'bg-white/20 text-white' : 'bg-[#FFF0EB] text-[#E05330]'
                    }`}
                  >
                    {pendingExtendedCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#ECE9F7] space-y-3.5 text-xs">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#EFEAFC] text-[#5A2FA8] flex items-center justify-center shrink-0">
              <UserCheck className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="font-semibold text-[#171525] truncate">{authAccount.displayName}</div>
              <div className="text-[11px] text-[#7D7A92] font-mono truncate">@{authAccount.username}</div>
            </div>
          </div>

          {isSuperAdmin && adminOverview && (
            <div className="pt-3 border-t border-slate-100 grid grid-cols-3 gap-2 text-center">
              <div>
                <div className="font-mono tabular-nums text-sm font-semibold text-slate-900">
                  {adminOverview.stats.totalManagers}
                </div>
                <div className="text-[11px] text-slate-500">{t(lang, 'مدیر', 'Mgrs')}</div>
              </div>
              <div>
                <div className="font-mono tabular-nums text-sm font-semibold text-slate-900">
                  {adminOverview.stats.totalBuildings}
                </div>
                <div className="text-[11px] text-slate-500">{t(lang, 'ساختمان', 'Bldgs')}</div>
              </div>
              <div>
                <div className="font-mono tabular-nums text-sm font-semibold text-slate-900">
                  {adminOverview.stats.totalBays}
                </div>
                <div className="text-[11px] text-slate-500">{t(lang, 'پارکینگ', 'Bays')}</div>
              </div>
            </div>
          )}

          {isManager && (
            <div className="pt-3 border-t border-slate-100 grid grid-cols-3 gap-2 text-center">
              <div>
                <div className="font-mono tabular-nums text-sm font-semibold text-slate-900">
                  {communities.length}
                </div>
                <div className="text-[11px] text-slate-500">{t(lang, 'ساختمان', 'Bldgs')}</div>
              </div>
              <div>
                <div className="font-mono tabular-nums text-sm font-semibold text-slate-900">
                  {rosterEntries.filter((e) => e.status !== 'revoked').length}
                </div>
                <div className="text-[11px] text-slate-500">{t(lang, 'مجاز', 'Roster')}</div>
              </div>
              <div>
                <div className="font-mono tabular-nums text-sm font-semibold text-slate-900">
                  {resources.length}
                </div>
                <div className="text-[11px] text-slate-500">{t(lang, 'پارکینگ', 'Bays')}</div>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={handleLogout}
            className="w-full min-h-[40px] inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-[#5C5873] bg-[#F5F2FB] hover:bg-[#EAE4F8] hover:text-[#171525] rounded-xl transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            {t(lang, 'خروج از حساب', 'Sign Out')}
          </button>
        </div>
      </aside>

      {/* Mobile Account Sheet (Triggered only from mobile header profile/account button) */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex items-end justify-center">
          <div
            className="fixed inset-0 bg-slate-900/45 backdrop-blur-xs"
            onClick={() => setMobileNavOpen(false)}
          />
          <div className="relative w-full max-w-lg bg-white rounded-t-3xl p-5 pb-safe space-y-4 z-10 border-t border-slate-200">
            <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto" />
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-800 flex items-center justify-center shrink-0">
                  <UserCheck className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 truncate">
                    {authAccount.displayName}
                  </div>
                  <div className="text-xs text-slate-500 font-mono truncate">
                    @{authAccount.username} · {roleLabel}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-500 hover:text-slate-900 rounded-xl"
                aria-label={t(lang, 'بستن', 'Close')}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2.5 pt-1">
              <div
                role="group"
                aria-label={t(lang, 'انتخاب زبان', 'Language selector', 'Taalkeuze')}
                className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-xl"
              >
                {SUPPORTED_LANGUAGES.map((item) => (
                  <button
                    key={item.code}
                    type="button"
                    onClick={() => {
                      setLang(item.code);
                      setMobileNavOpen(false);
                    }}
                    className={`min-h-[38px] text-xs font-medium rounded-lg transition-colors ${
                      lang === item.code
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  handleLogout();
                }}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl hover:bg-red-100"
              >
                <LogOut className="w-4 h-4" />
                {t(lang, 'خروج از حساب', 'Sign Out')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:ps-64 flex flex-col min-w-0 pb-20 lg:pb-0">
        {/* Compact Top Bar (52px mobile, 64px desktop — single language switch on desktop, no duplicate Sign Out) */}
        <header className="h-[52px] lg:h-16 bg-white/90 backdrop-blur-md border-b border-[#ECE9F7] px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-2 text-sm text-[#7D7A92] min-w-0">
            <span className="font-bold text-[#171525] whitespace-nowrap lg:hidden">ParkShare</span>
            <span aria-hidden="true" className="lg:hidden text-[#D6D0EC]">/</span>
            <span className="font-semibold text-[#171525] lg:text-base truncate">
              {showHelpGuide
                ? t(lang, 'راهنمای کامل و اینفوگرافیک', 'Help Guide & Infographic', 'Handleiding & Infographic')
                : t(lang, activeNavMeta.labelFa, activeNavMeta.labelEn)}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowHelpGuide((prev) => !prev)}
              aria-label={t(
                lang,
                'راهنمای کامل و اینفوگرافیک',
                'Complete Help Guide & Infographic',
                'Complete handleiding & infographic'
              )}
              title={t(lang, 'راهنمای کامل', 'Help Guide', 'Handleiding')}
              className={`min-w-[38px] min-h-[38px] px-2.5 rounded-xl inline-flex items-center justify-center gap-1.5 text-xs font-bold transition-all whitespace-nowrap ${
                showHelpGuide
                  ? 'ps-violet-btn text-white'
                  : 'bg-[#F3EFFC] text-[#5A2FA8] hover:bg-[#E7DFFA]'
              }`}
            >
              <HelpCircle className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">
                {showHelpGuide
                  ? t(lang, 'بستن راهنما', 'Close Help', 'Sluit hulp')
                  : t(lang, 'راهنما', 'Help', 'Hulp')}
              </span>
            </button>

            <div className="inline-flex items-center gap-1.5 px-2.5 min-h-[38px] bg-[#F2EFFA] border border-[#E4DEF4] rounded-xl">
              <Globe2 className="w-3.5 h-3.5 text-[#5A2FA8] shrink-0" />
              <select
                aria-label={t(lang, 'انتخاب زبان', 'Language selector', 'Taalkeuze')}
                value={lang}
                onChange={(e) => setLang(e.target.value as Language)}
                className="bg-transparent text-xs font-semibold text-[#5A2FA8] focus:outline-none cursor-pointer py-1"
              >
                {SUPPORTED_LANGUAGES.map((item) => (
                  <option key={item.code} value={item.code} className="text-slate-900 bg-white">
                    {item.short} · {item.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Mobile Account / Sign-out Sheet Trigger */}
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden min-w-[40px] min-h-[40px] flex items-center justify-center text-[#5A2FA8] bg-[#F3EFFC] hover:bg-[#E7DFFA] rounded-xl transition-colors"
              aria-label={t(lang, 'حساب کاربری و خروج', 'Account and sign out')}
            >
              <Menu className="w-4 h-4" />
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 pt-6 pb-4 sm:p-6 lg:p-8 max-w-[1280px] w-full mx-auto scroll-mt-20">
          {showHelpGuide ? (
            <HelpInfographicGuide
              lang={lang}
              onClose={() => setShowHelpGuide(false)}
              onStartTour={!isSuperAdmin ? handleRestartTour : undefined}
              showTourButton={!isSuperAdmin}
            />
          ) : loadingState && !isSuperAdmin ? (
            <div className="space-y-4 py-4 animate-pulse">
              <div className="h-8 w-56 bg-[#E8E2F7] rounded-xl" />
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="h-24 bg-white border border-[#ECE9F7] rounded-2xl" />
                <div className="h-24 bg-white border border-[#ECE9F7] rounded-2xl" />
                <div className="h-24 bg-white border border-[#ECE9F7] rounded-2xl" />
                <div className="h-24 bg-white border border-[#ECE9F7] rounded-2xl" />
              </div>
              <div className="h-64 bg-white border border-[#ECE9F7] rounded-2xl" />
            </div>
          ) : (
            <>
              {isSuperAdmin && (
                <SuperAdminView
                  lang={lang}
                  activeSection={adminSectionFromTab(activeTab)}
                  onSelectSection={(sec) => setActiveTab(tabFromAdminSection(sec))}
                  overview={adminOverview}
                  loading={loadingState}
                  onRefresh={loadAdminOverview}
                  onDownloadBackup={handleAdminDownloadBackup}
                  onCreateManager={handleAdminCreateManager}
                  onToggleManagerSuspend={handleAdminToggleManagerSuspend}
                  onResetManagerPassword={handleAdminResetManagerPassword}
                  onDeleteManager={handleAdminDeleteManager}
                  onToggleResidentSuspend={handleAdminToggleResidentSuspend}
                  onToggleBuildingFederation={handleAdminToggleBuildingFederation}
                  onToggleOpenSignup={handleAdminToggleOpenSignup}
                />
              )}

              {activeTab === 'manager' && isManager && (
                <BuildingManagerView
                  lang={lang}
                  communities={communities}
                  resources={resources}
                  inviteLinks={inviteLinks}
                  rosterEntries={rosterEntries}
                  blockedAttempts={blockedAttempts}
                  extendedRequests={extendedRequests}
                  reviews={reviews}
                  onCreateBuilding={handleCreateBuilding}
                  onLoadBostonSample={handleLoadBostonSample}
                  onToggleResourceActive={handleToggleResourceActive}
                  onImportRosterEntries={handleImportRosterEntries}
                  onToggleRosterStatus={handleToggleRosterStatus}
                  onUpdateCommunityPolicies={handleUpdateCommunityPolicies}
                  onUpdateFairUsePolicy={handleUpdateFairUsePolicy}
                  onDecideExtendedRequest={handleDecideExtendedRequest}
                  onToggleInviteActive={handleToggleInviteActive}
                  onOpenInviteForm={handleOpenInvitePreview}
                  onOpenTrustCenter={() => setActiveTab('federation')}
                  onLogBuildingExport={(commId) =>
                    handleLogPrivacyExport(commId, authAccount.displayName)
                  }
                  onSimulateWhatsApp={handleSimulateWhatsApp}
                  onFetchWhatsAppConfig={handleFetchWhatsAppConfig}
                  onUpdateWhatsAppGroup={handleUpdateWhatsAppGroup}
                />
              )}

              {activeTab === 'whatsapp' && !isSuperAdmin && !isManager && (
                <WhatsAppBotPanel
                  lang={lang}
                  role="resident"
                  community={communities.find((c) => c.id === authAccount.communityId) ?? communities[0] ?? null}
                  rosterEntries={[]}
                  residentOwnPhone={users.find((u) => u.id === authAccount.userId)?.phone}
                  residentOwnName={authAccount.displayName}
                  onSimulateMessage={handleSimulateWhatsApp}
                  onFetchConfig={handleFetchWhatsAppConfig}
                />
              )}

              {activeTab === 'resident' && !isSuperAdmin && (
                <ResidentAppView
                  lang={lang}
                  currentUserRole={authAccount.role === 'manager' ? 'manager' : 'resident'}
                  currentUserId={authAccount.userId}
                  users={users}
                  communities={communities}
                  resources={resources}
                  reservations={reservations}
                  reviews={reviews}
                  extendedRequests={extendedRequests}
                  networkOffline={networkOffline}
                  onBookOption={handleBookOption}
                  onCancelReservation={(id) => handleTransitionStatus(id, 'Cancelled')}
                  onSubmitReview={handleSubmitReview}
                  onSubmitExtendedRequest={handleSubmitExtendedRequest}
                  onEraseUserReservations={handleEraseUserReservations}
                  onLogPrivacyExport={handleLogPrivacyExport}
                  onOpenTrustCenter={() => setActiveTab('federation')}
                  onOpenManagerPanel={isManager ? () => setActiveTab('manager') : undefined}
                />
              )}

              {activeTab === 'bookings' && isManager && (
                <AvailabilityBookingsView
                  lang={lang}
                  communities={communities}
                  resources={resources}
                  reservations={reservations}
                  notifications={notifications}
                  onTransitionStatus={handleTransitionStatus}
                  onTriggerOwnerRecall={handleTriggerOwnerRecall}
                  onAcceptRelocation={handleAcceptRelocation}
                  onSimulateDoubleBooking={handleSimulateDoubleBooking}
                />
              )}

              {activeTab === 'federation' && (
                <FederationPrivacyView
                  lang={lang}
                  isManager={isManager}
                  communities={communities}
                  resources={resources}
                  reservations={reservations}
                  privacyAudits={privacyAudits}
                  networkOffline={networkOffline}
                  onToggleOffline={() => setNetworkOffline((prev) => !prev)}
                  onToggleCommunityFederation={handleToggleCommunityFederation}
                  onToggleCommunityAnalyticsConsent={handleToggleCommunityAnalyticsConsent}
                  onRotateCommunityKey={handleRotateCommunityKey}
                  onUpdateRetentionDays={handleUpdateRetentionDays}
                  onLogBuildingExport={(commId) =>
                    handleLogPrivacyExport(commId, authAccount.displayName)
                  }
                />
              )}
            </>
          )}
        </main>

        {/* Dismissible Guided Tour Across Real App Sections (Permanently hidden once exited) */}
        {!isSuperAdmin && !tourDismissed && !showHelpGuide && (
          <GuidedTourOverlay
            lang={lang}
            role={isManager ? 'manager' : 'resident'}
            activeTab={activeTab}
            onNavigateTab={(tab: TourTargetTab) => {
              setShowHelpGuide(false);
              setActiveTab(tab);
            }}
            onDismissForever={handleDismissTourForever}
            onOpenFullGuide={() => setShowHelpGuide(true)}
          />
        )}

        {/* Mobile Bottom Tab Bar */}
        <nav
          aria-label="Mobile navigation"
          className="lg:hidden fixed bottom-0 inset-x-0 bg-white/95 backdrop-blur-md border-t border-[#ECE9F7] rounded-t-3xl shadow-[0_-8px_28px_rgba(32,20,76,0.06)] px-2 py-1.5 pb-safe z-30"
        >
          <div
            className="grid items-center gap-1"
            style={{ gridTemplateColumns: `repeat(${navItems.length}, minmax(0, 1fr))` }}
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id && !showHelpGuide;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setShowHelpGuide(false);
                    setActiveTab(item.id);
                  }}
                  className={`relative min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-2xl text-[11px] font-semibold transition-colors ${
                    active ? 'text-[#6E41C4] bg-[#F4EFFD]' : 'text-[#8C87A3] active:bg-[#F5F2FB]'
                  }`}
                >
                  <Icon className="w-[19px] h-[19px]" />
                  <span className="truncate max-w-full px-1">
                    {t(lang, item.shortFa, item.shortEn)}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>
    </div>
  );
}
