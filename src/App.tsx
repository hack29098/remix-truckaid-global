import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  LocateFixed,
  Search,
  ShieldCheck,
  Star,
  Phone,
  ExternalLink,
  MessageSquare,
  AlertTriangle,
  Navigation,
  RotateCcw,
  LogIn,
  LogOut,
  Users,
  MapPin,
} from 'lucide-react';
import {
  ActiveTab,
  AuthSession,
  CurrencyCode,
  DistanceUnit,
  FaultType,
  FilterState,
  Language,
  LatLng,
  OsmServiceSpot,
  PaymentMethod,
  RequestStatus,
  ServiceRequest,
  UserRole,
  VehicleType,
  Workshop,
  WorkshopWithMetrics,
} from './types/truckaid';
import { GLOBAL_CITIES, INITIAL_WORKSHOPS } from './data/cities';
import {
  estimateEtaMinutes,
  estimateServicePricing,
  filterAndSortWorkshops,
  findNearestSosWorkshop,
  formatDistance,
  formatMoney,
} from './utils/dispatch';
import {
  buildNearbyOnlineUnits,
  fetchNearbyOsmServices,
  osmSpotToWorkshop,
  reverseGeocodeOsm,
} from './utils/osmService';
import { t } from './utils/i18n';
import { TruckAid3DScene } from './components/TruckAid3DScene';
import { GlobalAddressSearch } from './components/GlobalAddressSearch';
import { GlobalMap } from './components/GlobalMap';
import { DispatchModal } from './components/DispatchModal';
import { LiveTrackingPanel } from './components/LiveTrackingPanel';
import { WorkshopDashboard } from './components/WorkshopDashboard';
import { DispatchCommandCenter } from './components/DispatchCommandCenter';
import { AuthLoginPortal } from './components/AuthLoginPortal';

const STORAGE_WORKSHOPS = 'hemoservice_workshops_v1';
const STORAGE_REQUESTS = 'hemoservice_requests_v1';
const STORAGE_SESSION = 'hemoservice_session_v1';

function loadStored<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [language, setLanguage] = useState<Language>('ar');
  const [distanceUnit, setDistanceUnit] = useState<DistanceUnit>('km');
  const [currency, setCurrency] = useState<CurrencyCode>('SAR');
  const [activeTab, setActiveTab] = useState<ActiveTab>('dispatch');

  const [defaultCityId, setDefaultCityId] = useState<string>(GLOBAL_CITIES[0].id);
  const [driverLocation, setDriverLocation] = useState<LatLng>(GLOBAL_CITIES[0].center);
  const [mapZoom, setMapZoom] = useState<number>(11);
  const [locationLabel, setLocationLabel] = useState<string>('');
  const [gpsNotice, setGpsNotice] = useState<string>('');
  const [gpsBusy, setGpsBusy] = useState(false);

  // Role login session + portal switcher
  const [session, setSession] = useState<AuthSession | null>(() =>
    loadStored<AuthSession | null>(STORAGE_SESSION, null)
  );
  const [authPortalRole, setAuthPortalRole] = useState<UserRole | null>(null);

  // Live OpenStreetMap Overpass API stations + nearby online people/units
  const [osmSpots, setOsmSpots] = useState<OsmServiceSpot[]>([]);
  const [osmLoading, setOsmLoading] = useState(false);
  const [showNearbyUnits, setShowNearbyUnits] = useState(true);
  const [showOsmSpots, setShowOsmSpots] = useState(true);

  const [workshops, setWorkshops] = useState<Workshop[]>(() =>
    loadStored(STORAGE_WORKSHOPS, INITIAL_WORKSHOPS)
  );
  const [requests, setRequests] = useState<ServiceRequest[]>(() =>
    loadStored(STORAGE_REQUESTS, [])
  );
  const [activeRequestId, setActiveRequestId] = useState<string | null>(() => {
    const existing = loadStored<ServiceRequest[]>(STORAGE_REQUESTS, []);
    return existing[0]?.id ?? null;
  });

  const [filters, setFilters] = useState<FilterState>({
    vehicleType: 'all',
    faultType: 'all',
    availableOnly: false,
    searchQuery: '',
  });

  const [selectedWorkshopId, setSelectedWorkshopId] = useState<string | null>(null);
  const [dispatchTarget, setDispatchTarget] = useState<{
    workshop: WorkshopWithMetrics;
    isSos: boolean;
  } | null>(null);

  const copy = t(language);
  const formattedCoords = `${Math.abs(driverLocation.lat).toFixed(4)}°${driverLocation.lat >= 0 ? 'N' : 'S'}, ${Math.abs(driverLocation.lng).toFixed(4)}°${driverLocation.lng >= 0 ? 'E' : 'W'}`;
  const activeLocationDisplay = locationLabel || formattedCoords;

  const nearbyUnits = useMemo(
    () =>
      buildNearbyOnlineUnits(
        driverLocation,
        `${driverLocation.lat.toFixed(2)},${driverLocation.lng.toFixed(2)}`
      ),
    [driverLocation]
  );

  // Merge registered workshops with live OpenStreetMap Overpass road services
  // so nearest-first ranking works anywhere on Earth.
  const combinedWorkshops = useMemo(() => {
    if (!showOsmSpots || osmSpots.length === 0) return workshops;
    const liveAsWorkshops = osmSpots.map(osmSpotToWorkshop);
    return [...workshops, ...liveAsWorkshops];
  }, [workshops, osmSpots, showOsmSpots]);

  // Sync RTL/LTR & language on <html>
  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
  }, [language]);

  // Persist user changes locally
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_WORKSHOPS, JSON.stringify(workshops));
    } catch {
      // ignore storage quota errors
    }
  }, [workshops]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_REQUESTS, JSON.stringify(requests));
    } catch {
      // ignore storage quota errors
    }
  }, [requests]);

  const filteredWorkshops = useMemo(
    () => filterAndSortWorkshops(combinedWorkshops, driverLocation, filters),
    [combinedWorkshops, driverLocation, filters]
  );

  const activeRequest = useMemo(
    () => requests.find((r) => r.id === activeRequestId) ?? null,
    [requests, activeRequestId]
  );

  // Auto-advance simulated mobile unit movement while en route
  useEffect(() => {
    if (!activeRequest || activeRequest.status !== 'en_route') return;
    const timer = window.setInterval(() => {
      setRequests((prev) =>
        prev.map((req) => {
          if (req.id !== activeRequest.id || req.status !== 'en_route') return req;
          const nextProgress = Math.min(1, req.progress + 0.08);
          return {
            ...req,
            progress: nextProgress,
            status: nextProgress >= 1 ? 'on_site' : 'en_route',
          };
        })
      );
    }, 2800);
    return () => clearInterval(timer);
  }, [activeRequest]);

  // Persist login session locally
  useEffect(() => {
    try {
      if (session) localStorage.setItem(STORAGE_SESSION, JSON.stringify(session));
      else localStorage.removeItem(STORAGE_SESSION);
    } catch {
      // ignore storage errors
    }
  }, [session]);

  const loadOsmNearby = useCallback(async (coords: LatLng) => {
    setOsmLoading(true);
    const spots = await fetchNearbyOsmServices(coords);
    setOsmSpots(spots);
    setOsmLoading(false);
    return spots.length;
  }, []);

  // On mount, silently attempt real GPS detection anywhere in the world;
  // fall back smoothly to the initial hub and fetch live OpenStreetMap spots.
  useEffect(() => {
    let active = true;
    const applyCoords = async (coords: LatLng, zoomLevel: number, isGps: boolean) => {
      if (!active) return;
      setDriverLocation(coords);
      setMapZoom(zoomLevel);
      const [place, count] = await Promise.all([
        reverseGeocodeOsm(coords, language),
        loadOsmNearby(coords),
      ]);
      if (!active) return;
      if (place) setLocationLabel(place);
      if (isGps) {
        setGpsNotice(
          place ? `${copy.gpsFound} · ${count} OSM` : `${copy.gpsFound} (${count} OSM)`
        );
      }
    };

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          void applyCoords(
            { lat: pos.coords.latitude, lng: pos.coords.longitude },
            12,
            true
          );
        },
        () => {
          void applyCoords(GLOBAL_CITIES[0].center, 11, false);
        },
        { timeout: 5000, maximumAge: 60000 }
      );
    } else {
      void applyCoords(GLOBAL_CITIES[0].center, 11, false);
    }

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSelectManualPlace = useCallback(
    async (coords: LatLng, label: string) => {
      setDriverLocation(coords);
      setMapZoom(12);
      setLocationLabel(label);
      setSelectedWorkshopId(null);
      setGpsNotice('');
      const count = await loadOsmNearby(coords);
      setGpsNotice(
        language === 'ar' ? `تم تحديد الموقع · ${count} نقطة OSM قريبة` : `Location set · ${count} nearby OSM spots`
      );
    },
    [language, loadOsmNearby]
  );

  const handleMapPickLocation = useCallback(
    async (coords: LatLng) => {
      setDriverLocation(coords);
      setSelectedWorkshopId(null);
      setGpsNotice('');
      const [place, count] = await Promise.all([
        reverseGeocodeOsm(coords, language),
        loadOsmNearby(coords),
      ]);
      setLocationLabel(
        place ||
          `${Math.abs(coords.lat).toFixed(4)}°${coords.lat >= 0 ? 'N' : 'S'}, ${Math.abs(coords.lng).toFixed(4)}°${coords.lng >= 0 ? 'E' : 'W'}`
      );
      setGpsNotice(
        language === 'ar' ? `تم نقل الدبوس · ${count} نقطة OSM قريبة` : `Pin updated · ${count} nearby OSM spots`
      );
    },
    [language, loadOsmNearby]
  );

  const handleLocateGps = () => {
    if (!navigator.geolocation) {
      setGpsNotice(copy.gpsDenied);
      return;
    }
    setGpsBusy(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setDriverLocation(coords);
        setMapZoom(12);
        setSelectedWorkshopId(null);
        const [place, count] = await Promise.all([
          reverseGeocodeOsm(coords, language),
          loadOsmNearby(coords),
        ]);
        if (place) setLocationLabel(place);
        setGpsNotice(
          place ? `${copy.gpsFound} (${count} OSM)` : `${copy.gpsFound} (${count} OSM)`
        );
        setGpsBusy(false);
      },
      () => {
        setGpsNotice(copy.gpsDenied);
        setGpsBusy(false);
      },
      { timeout: 6000 }
    );
  };

  const handleSosTrigger = () => {
    const nearest = findNearestSosWorkshop(
      combinedWorkshops,
      driverLocation,
      filters.vehicleType,
      filters.faultType
    );
    if (!nearest) return;
    setActiveTab('dispatch');
    setSelectedWorkshopId(nearest.id);
    setDispatchTarget({ workshop: nearest, isSos: true });
  };

  const handleCreateRequest = (payload: {
    driverName: string;
    driverPhone: string;
    vehicleType: VehicleType;
    vehicleModel: string;
    faultType: FaultType;
    description: string;
    highwayNote: string;
    paymentMethod: PaymentMethod;
    mediaPreview?: string;
    mediaName?: string;
  }) => {
    if (!dispatchTarget) return;
    const ws = dispatchTarget.workshop;
    const pricing = estimateServicePricing(ws, ws.distanceKm, payload.faultType);
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    const newReq: ServiceRequest = {
      id: `TA-${Date.now().toString(36).toUpperCase()}`,
      workshopId: ws.id,
      workshopNameAr: ws.nameAr,
      workshopNameEn: ws.nameEn,
      cityId: ws.cityId,
      driverName: payload.driverName,
      driverPhone: payload.driverPhone,
      vehicleType: payload.vehicleType,
      vehicleModel: payload.vehicleModel,
      faultType: payload.faultType,
      description: payload.description,
      highwayNote: payload.highwayNote,
      driverLocation: { ...driverLocation },
      workshopStartLocation: { ...ws.location },
      distanceKm: ws.distanceKm,
      etaMinutes: estimateEtaMinutes(ws.distanceKm),
      estimatedTotalUsd: pricing.totalUsd,
      calloutFeeUsd: pricing.calloutUsd,
      paymentMethod: payload.paymentMethod,
      paymentStatus: payload.paymentMethod === 'stripe' ? 'paid_stripe' : 'pay_on_site',
      status: 'en_route',
      createdAt: new Date().toISOString(),
      mediaPreview: payload.mediaPreview,
      mediaName: payload.mediaName,
      progress: 0.12,
      isSos: dispatchTarget.isSos,
      messages: [
        {
          id: `msg-${Date.now()}`,
          sender: 'workshop',
          text:
            language === 'ar'
              ? `تم استلام طلبك. شاحنة الصيانة المتنقلة انطلقت الآن نحوك (وقت الوصول التقديري ${ws.etaMinutes} دقيقة).`
              : `Request confirmed. Mobile recovery rig dispatched (ETA ${ws.etaMinutes} min).`,
          timestamp: nowTime,
          attachmentName: payload.mediaName,
        },
      ],
    };

    setRequests((prev) => [newReq, ...prev]);
    setActiveRequestId(newReq.id);
    setDispatchTarget(null);
  };

  const handleAdvanceSimulation = () => {
    if (!activeRequest) return;
    setRequests((prev) =>
      prev.map((req) => {
        if (req.id !== activeRequest.id) return req;
        if (req.status === 'received') return { ...req, status: 'en_route', progress: 0.25 };
        if (req.status === 'en_route') {
          const next = Math.min(1, req.progress + 0.35);
          return { ...req, progress: next, status: next >= 1 ? 'on_site' : 'en_route' };
        }
        if (req.status === 'on_site') return { ...req, status: 'completed', progress: 1 };
        return req;
      })
    );
  };

  const handleSendChat = (text: string) => {
    if (!activeRequest) return;
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setRequests((prev) =>
      prev.map((req) => {
        if (req.id !== activeRequest.id) return req;
        return {
          ...req,
          messages: [
            ...req.messages,
            { id: `msg-${Date.now()}`, sender: 'driver', text, timestamp: nowTime },
          ],
        };
      })
    );
  };

  const handleSubmitReview = (rating: number, comment: string) => {
    if (!activeRequest) return;
    setWorkshops((prev) =>
      prev.map((ws) => {
        if (ws.id !== activeRequest.workshopId) return ws;
        const newCount = ws.reviewCount + 1;
        const newRating = (ws.rating * ws.reviewCount + rating) / newCount;
        return {
          ...ws,
          rating: Math.round(newRating * 10) / 10,
          reviewCount: newCount,
          reviews: [
            {
              id: `rv-${Date.now()}`,
              driverName: activeRequest.driverName,
              vehicleLabel: activeRequest.vehicleModel,
              rating,
              comment,
              date: new Date().toISOString().slice(0, 10),
            },
            ...ws.reviews,
          ],
        };
      })
    );
    setRequests((prev) =>
      prev.map((r) => (r.id === activeRequest.id ? { ...r, rated: true } : r))
    );
  };

  const handleUpdateWorkshop = (id: string, patch: Partial<Workshop>) => {
    setWorkshops((prev) => prev.map((w) => (w.id === id ? { ...w, ...patch } : w)));
  };

  const handleUpdateRequestStatus = (requestId: string, status: RequestStatus) => {
    setRequests((prev) =>
      prev.map((r) => {
        if (r.id !== requestId) return r;
        const progress =
          status === 'completed' || status === 'on_site' ? 1 : status === 'en_route' ? Math.max(0.2, r.progress) : r.progress;
        return { ...r, status, progress };
      })
    );
  };

  const handleRegisterWorkshop = (ws: Workshop) => {
    setWorkshops((prev) => [ws, ...prev]);
    setDefaultCityId(ws.cityId);
    setDriverLocation(ws.location);
    setMapZoom(12);
    void loadOsmNearby(ws.location);
  };

  const handleAssignWorkshop = (requestId: string, workshopId: string) => {
    const ws = workshops.find((w) => w.id === workshopId);
    if (!ws) return;
    setRequests((prev) =>
      prev.map((r) =>
        r.id === requestId
          ? {
              ...r,
              workshopId: ws.id,
              workshopNameAr: ws.nameAr,
              workshopNameEn: ws.nameEn,
              workshopStartLocation: { ...ws.location },
            }
          : r
      )
    );
  };

  const handleLoginSuccess = (newSession: AuthSession) => {
    setSession(newSession);
    setAuthPortalRole(null);
    if (newSession.role === 'workshop') setActiveTab('workshop');
    else if (newSession.role === 'dispatch') setActiveTab('dispatcher');
    else setActiveTab('dispatch');
  };

  const activeRequestWorkshop = activeRequest
    ? workshops.find((w) => w.id === activeRequest.workshopId)
    : undefined;

  if (authPortalRole) {
    return (
      <AuthLoginPortal
        language={language}
        initialRole={authPortalRole}
        workshops={workshops}
        onToggleLanguage={() => setLanguage((prev) => (prev === 'ar' ? 'en' : 'ar'))}
        onLogin={handleLoginSuccess}
        onClose={() => setAuthPortalRole(null)}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#0B0D10] text-[#F1F3F6]">
      {/* Top Navigation Bar — strict 3-zone contract */}
      <header className="sticky top-0 z-50 border-b border-[#232833] bg-[#0B0D10]/96">
        <div className="mx-auto flex max-w-[1380px] items-center justify-between gap-8 px-5 py-3.5">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('dispatch')}
            className="font-display text-2xl font-extrabold tracking-wide text-[#F5B800] whitespace-nowrap shrink-0"
          >
            {copy.brand}
          </button>

          {/* Zone 2: 4 Clean Single-Line Text Nav Links */}
          <nav className="hidden items-center gap-5 text-sm font-semibold md:flex" aria-label="Primary navigation">
            {(
              [
                { id: 'dispatch', label: copy.navDispatch },
                { id: 'rig3d', label: copy.navRig3d },
                { id: 'workshop', label: copy.navWorkshop },
                { id: 'dispatcher', label: copy.navDispatcher },
              ] as { id: ActiveTab; label: string }[]
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`border-b-2 pb-1 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === item.id
                    ? 'border-[#F5B800] text-white'
                    : 'border-transparent text-[#9AA4B5] hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: 1 Primary Emergency Action */}
          <button
            type="button"
            onClick={handleSosTrigger}
            className="btn-3d-sos inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-extrabold whitespace-nowrap shrink-0"
          >
            <AlertTriangle className="h-4 w-4" />
            <span>{copy.sosBtn}</span>
          </button>
        </div>

        {/* Mobile navigation row */}
        <div className="grid grid-cols-4 gap-1 border-t border-[#1E232D] px-2 py-2 md:hidden">
          {(
            [
              { id: 'dispatch', label: copy.navDispatch },
              { id: 'rig3d', label: copy.navRig3d },
              { id: 'workshop', label: copy.navWorkshop },
              { id: 'dispatcher', label: copy.navDispatcher },
            ] as { id: ActiveTab; label: string }[]
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`truncate rounded-md px-1 py-1.5 text-center text-[10px] font-semibold ${
                activeTab === item.id
                  ? 'bg-[#F5B800] text-[#0B0D10]'
                  : 'text-[#9AA4B5]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      {/* Industrial Workspace Toolbar: Worldwide Manual Address Search, GPS, Units, Currency, Language */}
      <div className="border-b border-[#1D222B] bg-[#101319]">
        <div className="mx-auto flex max-w-[1380px] flex-wrap items-center justify-between gap-3 px-5 py-2.5 text-xs">
          <div className="flex flex-1 flex-wrap items-center gap-2.5 min-w-[260px]">
            <GlobalAddressSearch
              language={language}
              currentLabel={locationLabel}
              onSelectPlace={(coords, label) => void handleSelectManualPlace(coords, label)}
            />

            <button
              type="button"
              onClick={handleLocateGps}
              disabled={gpsBusy}
              className="btn-3d-steel inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <LocateFixed className="h-3.5 w-3.5 text-[#F5B800]" />
              <span>{gpsBusy ? copy.gpsLocating : copy.useGps}</span>
            </button>

            {gpsNotice && (
              <span className="text-[11px] font-medium text-[#F5B800] whitespace-nowrap">
                {gpsNotice}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Unit Switcher */}
            <div className="flex items-center rounded-md border border-[#282E3A] bg-[#0B0D10] p-0.5">
              {(['km', 'mi'] as DistanceUnit[]).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => setDistanceUnit(u)}
                  className={`rounded px-2 py-1 font-mono text-[11px] font-bold ${
                    distanceUnit === u ? 'bg-[#F5B800] text-[#0B0D10]' : 'text-[#9AA4B5]'
                  }`}
                >
                  {u.toUpperCase()}
                </button>
              ))}
            </div>

            {/* Currency Switcher */}
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
              aria-label={language === 'ar' ? 'العملة' : 'Currency'}
              className="recessed-input rounded-md px-2 py-1 font-mono text-[11px] font-semibold text-white"
            >
              <option value="SAR">SAR</option>
              <option value="USD">USD</option>
              <option value="EUR">EUR</option>
              <option value="GBP">GBP</option>
            </select>

            {/* Role Login / Session Switcher */}
            {session ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setAuthPortalRole(session.role)}
                  className="rounded-md border border-[#323A4A] bg-[#161B24] px-2.5 py-1 text-[11px] font-semibold text-[#F5B800] whitespace-nowrap"
                >
                  {session.name} ·{' '}
                  {session.role === 'driver'
                    ? language === 'ar'
                      ? 'سائق'
                      : 'Driver'
                    : session.role === 'workshop'
                      ? language === 'ar'
                        ? 'ورشة'
                        : 'Workshop'
                      : language === 'ar'
                        ? 'دسباتش'
                        : 'Dispatch'}
                </button>
                <button
                  type="button"
                  onClick={() => setSession(null)}
                  className="btn-3d-steel rounded-md p-1.5 text-[#FCA5A5]"
                  aria-label={language === 'ar' ? 'تسجيل الخروج' : 'Sign out'}
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAuthPortalRole('driver')}
                className="btn-3d-amber inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-bold whitespace-nowrap"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>{language === 'ar' ? 'تسجيل الدخول' : 'Login'}</span>
              </button>
            )}

            {/* Language Switcher */}
            <button
              type="button"
              onClick={() => setLanguage((prev) => (prev === 'ar' ? 'en' : 'ar'))}
              className="btn-3d-steel rounded-md px-3 py-1 text-xs font-bold whitespace-nowrap"
            >
              {language === 'ar' ? 'English' : 'العربية'}
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Container with 3D Page Transitions */}
      <main className="mx-auto max-w-[1380px] px-5 py-6">
        <div key={activeTab} className="page-transition-3d">
        {activeTab === 'dispatch' && (
          <div className="space-y-6">
            {/* Hero 2-Column Split with Live 3D Heavy Truck Showcase */}
            <section className="grid items-stretch gap-6 lg:grid-cols-12">
              <div className="surface-3d flex flex-col justify-between rounded-2xl p-6 lg:col-span-5">
                <div>
                  <p className="text-xs font-semibold text-[#F5B800]">{copy.heroKicker}</p>
                  <h1 className="mt-2 text-balance text-3xl font-extrabold leading-tight text-white sm:text-4xl">
                    {copy.heroTitle}
                  </h1>
                  <p className="mt-3 text-sm leading-relaxed text-[#A3AEBF]">
                    {copy.heroSubtitle}
                  </p>
                </div>

                <div className="mt-6 space-y-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={handleSosTrigger}
                      className="btn-3d-sos inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-extrabold"
                    >
                      <AlertTriangle className="h-4 w-4" />
                      <span>
                        {language === 'ar' ? 'اطلب أقرب ورشة طوارئ الآن' : 'Dispatch Nearest SOS Unit'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('rig3d')}
                      className="btn-3d-steel rounded-xl px-4 py-3 text-xs font-bold"
                    >
                      {language === 'ar' ? 'فحص الشاحنة 3D' : 'Open 3D Inspector'}
                    </button>
                  </div>

                  <div className="flex flex-col gap-1 border-t border-[#252B36] pt-4 text-xs text-[#9AA4B5] tabular-nums sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
                    <span>
                      <strong className="text-white">{filteredWorkshops.length}</strong>{' '}
                      {language === 'ar' ? 'خدمة قريبة مرتّبة حسب الأقرب' : 'nearby services by distance'}
                    </span>
                    <span aria-hidden="true" className="hidden sm:inline">·</span>
                    <span className="min-w-0 truncate">
                      <strong className="text-[#F5B800]" dir={locationLabel ? undefined : 'ltr'}>
                        {activeLocationDisplay}
                      </strong>
                    </span>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-7">
                <TruckAid3DScene
                  mode="compact"
                  vehicleType={filters.vehicleType}
                  faultType={filters.faultType}
                  language={language}
                  onSelectVehicle={(v) => setFilters((prev) => ({ ...prev, vehicleType: v }))}
                />
              </div>
            </section>

            {/* Subtle Industrial Hazard Rule */}
            <div className="hazard-rule h-1.5 w-full rounded-full opacity-80" />

            {/* Live Tracking Panel (visible when active order exists) */}
            {activeRequest && (
              <LiveTrackingPanel
                request={activeRequest}
                workshopPhone={activeRequestWorkshop?.phone ?? '+966501122334'}
                workshopWhatsapp={activeRequestWorkshop?.whatsapp ?? '966501122334'}
                language={language}
                distanceUnit={distanceUnit}
                currency={currency}
                onAdvanceSimulation={handleAdvanceSimulation}
                onSendChat={handleSendChat}
                onSubmitReview={handleSubmitReview}
                onDismiss={() => setActiveRequestId(null)}
              />
            )}

            {/* Quick Emergency Filter Bar */}
            <section className="surface-3d flex flex-wrap items-center justify-between gap-4 rounded-2xl p-4">
              <div className="flex flex-wrap items-center gap-3">
                {/* Vehicle Filter */}
                <div className="flex items-center gap-1 rounded-lg bg-[#0B0E13] p-1">
                  {(['all', 'truck', 'trailer', 'reefer'] as const).map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setFilters((prev) => ({ ...prev, vehicleType: v }))}
                      className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                        filters.vehicleType === v
                          ? 'bg-[#F5B800] text-[#0B0D10]'
                          : 'text-[#A6B0C2] hover:text-white'
                      }`}
                    >
                      {v === 'all' ? copy.all : copy.vehicles[v]}
                    </button>
                  ))}
                </div>

                {/* Fault Filter */}
                <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#0B0E13] p-1">
                  {(['all', 'tires', 'mechanical', 'electrical', 'towing', 'cooling'] as const).map(
                    (f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setFilters((prev) => ({ ...prev, faultType: f }))}
                        className={`rounded-md px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                          filters.faultType === f
                            ? 'bg-[#283141] text-[#F5B800]'
                            : 'text-[#A6B0C2] hover:text-white'
                        }`}
                      >
                        {f === 'all' ? copy.all : copy.faults[f]}
                      </button>
                    )
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#CFD6E3]">
                  <input
                    type="checkbox"
                    checked={filters.availableOnly}
                    onChange={(e) =>
                      setFilters((prev) => ({ ...prev, availableOnly: e.target.checked }))
                    }
                    className="h-4 w-4 accent-[#F5B800]"
                  />
                  <span>{copy.availableOnly}</span>
                </label>

                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 start-3 h-3.5 w-3.5 -translate-y-1/2 text-[#7D8799]" />
                  <input
                    type="search"
                    value={filters.searchQuery}
                    onChange={(e) =>
                      setFilters((prev) => ({ ...prev, searchQuery: e.target.value }))
                    }
                    placeholder={copy.searchPlaceholder}
                    className="recessed-input w-64 rounded-lg py-2 ps-9 pe-3 text-xs text-white sm:w-72"
                  />
                </div>
              </div>
            </section>

            {/* Map + Nearby Workshops Grid */}
            <section className="grid gap-6 lg:grid-cols-12">
              <div className="lg:col-span-7 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowNearbyUnits((prev) => !prev)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-semibold transition-colors ${
                        showNearbyUnits
                          ? 'border-[#38BDF8]/60 bg-[#38BDF8]/12 text-[#7DD3FC]'
                          : 'border-[#2A313E] bg-[#101319] text-[#8E98AB]'
                      }`}
                    >
                      <Users className="h-3.5 w-3.5" />
                      <span>
                        {language === 'ar'
                          ? `المتواجدون الآن (${nearbyUnits.length})`
                          : `Online Nearby (${nearbyUnits.length})`}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowOsmSpots((prev) => !prev)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-semibold transition-colors ${
                        showOsmSpots
                          ? 'border-[#C084FC]/60 bg-[#C084FC]/12 text-[#E9D5FF]'
                          : 'border-[#2A313E] bg-[#101319] text-[#8E98AB]'
                      }`}
                    >
                      <MapPin className="h-3.5 w-3.5" />
                      <span>
                        {osmLoading
                          ? language === 'ar'
                            ? 'جلب OpenStreetMap...'
                            : 'Loading OSM...'
                          : language === 'ar'
                            ? `نقاط OpenStreetMap (${osmSpots.length})`
                            : `OSM Live (${osmSpots.length})`}
                      </span>
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadOsmNearby(driverLocation)}
                    className="btn-3d-steel rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-[#F5B800]"
                  >
                    {language === 'ar' ? 'تحديث الخريطة الحية' : 'Refresh Live Map'}
                  </button>
                </div>

                <GlobalMap
                  center={driverLocation}
                  zoom={mapZoom}
                  driverLocation={driverLocation}
                  workshops={filteredWorkshops}
                  nearbyUnits={nearbyUnits}
                  osmSpots={osmSpots}
                  showNearbyUnits={showNearbyUnits}
                  showOsmSpots={showOsmSpots}
                  selectedWorkshopId={selectedWorkshopId}
                  activeRequest={activeRequest}
                  language={language}
                  distanceUnit={distanceUnit}
                  currency={currency}
                  onSelectWorkshop={(id) => setSelectedWorkshopId(id)}
                  onRequestWorkshop={(ws) => setDispatchTarget({ workshop: ws, isSos: false })}
                  onPickLocation={(coords) => void handleMapPickLocation(coords)}
                />
              </div>

              <div className="flex max-h-[520px] flex-col gap-3 overflow-y-auto pe-1 lg:col-span-5">
                {filteredWorkshops.length === 0 ? (
                  <div className="surface-3d flex flex-col items-center justify-center rounded-2xl p-8 text-center">
                    <p className="text-sm text-[#A3AEBF]">{copy.noResults}</p>
                    <button
                      type="button"
                      onClick={() =>
                        setFilters({
                          vehicleType: 'all',
                          faultType: 'all',
                          availableOnly: false,
                          searchQuery: '',
                        })
                      }
                      className="btn-3d-amber mt-4 inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>{copy.resetFilters}</span>
                    </button>
                  </div>
                ) : (
                  filteredWorkshops.slice(0, 30).map((ws) => {
                    const isSelected = ws.id === selectedWorkshopId;
                    const isOsmLive = ws.id.startsWith('osm-');
                    const osmDirUrl = `https://www.openstreetmap.org/?mlat=${ws.location.lat}&mlon=${ws.location.lng}#map=16/${ws.location.lat}/${ws.location.lng}`;
                    return (
                      <article
                        key={ws.id}
                        onClick={() => setSelectedWorkshopId(ws.id)}
                        className={`surface-3d surface-3d-hover cursor-pointer rounded-xl p-4 ${
                          isSelected ? 'border-[#F5B800]/80' : ''
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <h3 className="truncate text-base font-bold text-white">
                              {language === 'ar' ? ws.nameAr : ws.nameEn}
                            </h3>
                            <p className="mt-0.5 truncate text-xs text-[#9AA4B5]">
                              {language === 'ar' ? ws.addressAr : ws.addressEn}
                            </p>
                          </div>
                          <div className="text-end shrink-0">
                            <div className="font-mono text-base font-bold text-[#F5B800] tabular-nums" dir="ltr">
                              {formatMoney(ws.estimatedTotalUsd, currency)}
                            </div>
                            <div className="text-[10px] text-[#8E98AB]">
                              {copy.estimatedFrom}
                            </div>
                          </div>
                        </div>

                        {/* Unboxed clean metadata with typographic separators */}
                        <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#CBD5E1] tabular-nums">
                          {isOsmLive ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-[#C084FC]">
                              <MapPin className="h-3.5 w-3.5" />
                              OpenStreetMap Live
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-semibold text-[#F5B800]">
                              <Star className="h-3.5 w-3.5 fill-[#F5B800]" />
                              {ws.rating.toFixed(1)} ({ws.reviewCount})
                            </span>
                          )}
                          <span className="text-[#525B6D]">·</span>
                          <span className="font-semibold text-white" dir="ltr">
                            {formatDistance(ws.distanceKm, distanceUnit)}
                          </span>
                          <span className="text-[#525B6D]">·</span>
                          <span>
                            {ws.etaMinutes} {copy.min}
                          </span>
                          <span className="text-[#525B6D]">·</span>
                          <span
                            className={
                              ws.availability === 'available_24_7'
                                ? 'text-[#4ADE80]'
                                : ws.availability === 'busy'
                                  ? 'text-[#F5B800]'
                                  : 'text-[#9AA4B5]'
                            }
                          >
                            {copy.availability[ws.availability]}
                          </span>
                          {ws.verified && (
                            <>
                              <span className="text-[#525B6D]">·</span>
                              <span className="inline-flex items-center gap-1 text-[#4ADE80]">
                                <ShieldCheck className="h-3.5 w-3.5" />
                                {copy.verified}
                              </span>
                            </>
                          )}
                        </div>

                        <div className="mt-2 text-[11px] text-[#8E98AB]">
                          {ws.vehicles.map((v) => copy.vehicles[v]).join(' / ')} —{' '}
                          {ws.faults.map((f) => copy.faults[f]).join(' · ')}
                        </div>

                        <div
                          className="mt-3.5 flex flex-wrap items-center gap-2"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => setDispatchTarget({ workshop: ws, isSos: false })}
                            className="btn-3d-amber flex-1 rounded-lg px-4 py-2 text-xs font-bold whitespace-nowrap"
                          >
                            {copy.requestNow}
                          </button>
                          {ws.phone ? (
                            <a
                              href={`tel:${ws.phone}`}
                              className="btn-3d-steel inline-flex items-center justify-center rounded-lg p-2"
                              aria-label={`${copy.call} ${ws.nameEn}`}
                            >
                              <Phone className="h-3.5 w-3.5 text-[#F5B800]" />
                            </a>
                          ) : null}
                          {ws.whatsapp ? (
                            <a
                              href={`https://wa.me/${ws.whatsapp}`}
                              target="_blank"
                              rel="noreferrer"
                              className="btn-3d-steel inline-flex items-center justify-center rounded-lg p-2"
                              aria-label={`${copy.whatsapp} ${ws.nameEn}`}
                            >
                              <ExternalLink className="h-3.5 w-3.5 text-[#4ADE80]" />
                            </a>
                          ) : null}
                          {isOsmLive && (
                            <a
                              href={osmDirUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="btn-3d-steel inline-flex items-center justify-center rounded-lg p-2"
                              aria-label={
                                language === 'ar'
                                  ? `فتح موقع ${ws.nameEn} على الخريطة`
                                  : `Open ${ws.nameEn} in OpenStreetMap`
                              }
                            >
                              <Navigation className="h-3.5 w-3.5 text-[#C084FC]" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => setDispatchTarget({ workshop: ws, isSos: false })}
                            className="btn-3d-steel inline-flex items-center justify-center rounded-lg p-2"
                            aria-label={`${copy.chat} ${ws.nameEn}`}
                          >
                            <MessageSquare className="h-3.5 w-3.5 text-[#60A5FA]" />
                          </button>
                        </div>
                      </article>
                    );
                  })
                )}
              </div>
            </section>
          </div>
        )}

        {activeTab === 'rig3d' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-2xl font-bold text-white">
                  {language === 'ar'
                    ? 'الاستعراض التفاعلي ثلاثي الأبعاد للشاحنات الثقيلة'
                    : 'Interactive 3D Heavy Truck & Recovery Inspector'}
                </h2>
                <p className="mt-1 text-xs text-[#9AA4B5]">
                  {language === 'ar'
                    ? 'اختر نوع الشاحنة أو موضع العطل لتوجيه الكاميرا ثلاثية الأبعاد مباشرة إلى الجزء المتضرر.'
                    : 'Select a vehicle configuration or fault zone to glide the 3D camera directly to that subsystem.'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleSosTrigger}
                className="btn-3d-sos inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold"
              >
                <AlertTriangle className="h-4 w-4" />
                <span>{copy.sosBtn}</span>
              </button>
            </div>
            <TruckAid3DScene
              mode="full"
              vehicleType={filters.vehicleType}
              faultType={filters.faultType}
              language={language}
              onSelectVehicle={(v) => setFilters((prev) => ({ ...prev, vehicleType: v }))}
              onSelectFault={(f) => setFilters((prev) => ({ ...prev, faultType: f }))}
            />
          </div>
        )}

        {activeTab === 'workshop' && (
          <WorkshopDashboard
            workshops={workshops}
            cities={GLOBAL_CITIES}
            requests={requests}
            selectedCityId={defaultCityId}
            language={language}
            distanceUnit={distanceUnit}
            currency={currency}
            onUpdateWorkshop={handleUpdateWorkshop}
            onUpdateRequestStatus={handleUpdateRequestStatus}
            onRegisterWorkshop={handleRegisterWorkshop}
          />
        )}

        {activeTab === 'dispatcher' && (
          <DispatchCommandCenter
            language={language}
            distanceUnit={distanceUnit}
            currency={currency}
            workshops={workshops}
            requests={requests}
            nearbyUnits={nearbyUnits}
            osmSpots={osmSpots}
            onAssignWorkshop={handleAssignWorkshop}
            onUpdateRequestStatus={handleUpdateRequestStatus}
          />
        )}
        </div>
      </main>

      {/* Footer */}
      <footer className="mt-10 border-t border-[#1D222B] bg-[#0B0D10] py-6">
        <div className="mx-auto flex max-w-[1380px] flex-wrap items-center justify-between gap-4 px-5 text-xs text-[#7E8799]">
          <span className="font-display text-sm font-bold tracking-wide text-[#CBD5E1]">
            hemoservice
          </span>
          <span>
            {language === 'ar'
              ? 'منصة hemoservice العالمية للمساعدة على الطريق للشاحنات الثقيلة · OpenStreetMap · © 2026'
              : 'hemoservice global heavy-duty truck & trailer roadside platform · OpenStreetMap · © 2026'}
          </span>
        </div>
      </footer>

      {/* Quick Service Request / SOS Modal */}
      {dispatchTarget && (
        <DispatchModal
          workshop={dispatchTarget.workshop}
          isSos={dispatchTarget.isSos}
          defaultVehicle={filters.vehicleType === 'all' ? 'truck' : filters.vehicleType}
          defaultFault={filters.faultType === 'all' ? 'tires' : filters.faultType}
          defaultHighwayNote={activeLocationDisplay}
          language={language}
          distanceUnit={distanceUnit}
          currency={currency}
          onClose={() => setDispatchTarget(null)}
          onSubmit={handleCreateRequest}
        />
      )}
    </div>
  );
}
