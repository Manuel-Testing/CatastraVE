import {
  lazy,
  Suspense,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Building2,
  Compass,
  FileCheck2,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FilterBar } from './components/FilterBar';
import { Navbar } from './components/Navbar';
import { BrokerDomainVerification } from './components/BrokerDomainVerification';
import { PropertyCard } from './components/PropertyCard';
import { CIUDADES_VENEZUELA } from './data/properties';
import type {
  ActiveTab,
  AuthUser,
  BrandConfig,
  CatalogFilters,
  Property,
  TenantInfo,
} from './types/property';
import { apiFetch, registerUnauthorizedHandler } from './utils/apiClient';
import {
  applyBrandThemeToRoot,
  DEFAULT_ACCENT_COLOR,
  DEFAULT_PRIMARY_COLOR,
} from './utils/brandTheme';

const PropertyDetailModal = lazy(() =>
  import('./components/PropertyDetailModal').then((m) => ({
    default: m.PropertyDetailModal,
  }))
);
const AdvisorPanel = lazy(() =>
  import('./components/AdvisorPanel').then((m) => ({
    default: m.AdvisorPanel,
  }))
);
const AdminDashboard = lazy(() =>
  import('./components/AdminDashboard').then((m) => ({
    default: m.AdminDashboard,
  }))
);
const AuthGate = lazy(() =>
  import('./components/AuthGate').then((m) => ({
    default: m.AuthGate,
  }))
);
const BrandStoryModal = lazy(() =>
  import('./components/BrandStoryModal').then((m) => ({
    default: m.BrandStoryModal,
  }))
);
const ChangePasswordModal = lazy(() =>
  import('./components/ChangePasswordModal').then((m) => ({
    default: m.ChangePasswordModal,
  }))
);

const DEFAULT_FILTERS: CatalogFilters = {
  search: '',
  operacion: 'Todas',
  tipoInmueble: 'Todos',
  ciudad: 'Todas',
  pricePreset: 'todos',
  minPrecio: '',
  maxPrecio: '',
  servicios: {
    plantaElectrica: false,
    pozoAgua: false,
    fibraOptica: false,
    vigilancia247: false,
  },
};

function PanelFallback() {
  return (
    <div className="max-w-5xl mx-auto px-4 py-16 flex items-center justify-center gap-2.5 text-sm text-slate-600">
      <Loader2 className="w-5 h-5 animate-spin text-navy-900" />
      <span>Cargando módulo...</span>
    </div>
  );
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('catalogo');
  const [selectedProperty, setSelectedProperty] = useState<Property | null>(
    null
  );
  const [filters, setFilters] = useState<CatalogFilters>(DEFAULT_FILTERS);
  const deferredSearch = useDeferredValue(filters.search);

  const [properties, setProperties] = useState<Property[]>([]);
  const [isBootstrapping, setIsBootstrapping] = useState(true);
  const [activeTenant, setActiveTenant] = useState<TenantInfo>({
    id: 'tenant-catastrave-hq',
    slug: 'catastrave',
  });
  const [brandConfig, setBrandConfig] = useState<BrandConfig>({
    brandName: 'CatastraVE',
    tagline:
      'Propiedades organizadas en Venezuela, con información revisada por la agencia.',
    heroDescription:
      'Filtra inmuebles por ciudad, tipo, precio y servicios declarados. Cada inmueble con sello Documentos Verificados fue revisado previamente por el Broker.',
    autoApproveAdvisors: false,
    commercialMode: 'marca_blanca',
    contactWhatsapp: '',
    tenantSlug: 'catastrave',
    logoUrl: '',
    primaryColor: DEFAULT_PRIMARY_COLOR,
    accentColor: DEFAULT_ACCENT_COLOR,
    contactEmail: '',
    websiteUrl: '',
    instagramHandle: '',
    officeAddress: '',
    footerNote: '',
    exchangeRate: 46.5,
    exchangeRateLabel: 'Referencial Bs/USD',
  });
  const [isStoryModalOpen, setIsStoryModalOpen] = useState(false);
  const [isChangePasswordOpen, setIsChangePasswordOpen] = useState(false);

  const [authStatus, setAuthStatus] = useState<{
    brokerClaimed: boolean;
    envPasscodeConfigured: boolean;
    tenantCreationEnabled?: boolean;
    ssoEnabled?: boolean;
  }>({
    brokerClaimed: false,
    envPasscodeConfigured: false,
    tenantCreationEnabled: false,
    ssoEnabled: false,
  });

  // In-memory session state (never persisted to localStorage/sessionStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const ssoActionStarted = useRef(false);

  useEffect(() => {
    registerUnauthorizedHandler((msg) => {
      setAuthToken(null);
      setAuthUser(null);
      setSessionNotice(
        msg || 'Tu sesión expiró. Ingresa nuevamente para continuar.'
      );
    });
    return () => registerUnauthorizedHandler(null);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const searchParams = new URLSearchParams(window.location.search);
    const oficinaParam =
      searchParams.get('oficina') || searchParams.get('tenant') || '';
    const bootstrapUrl = oficinaParam
      ? `/api/bootstrap?oficina=${encodeURIComponent(oficinaParam)}`
      : '/api/bootstrap';

    const restoreCookieSession = apiFetch<{
      user?: AuthUser;
      tenant?: TenantInfo;
      brandConfig?: BrandConfig;
      publicProperties?: Property[];
    }>('/api/auth/me', { skipUnauthorizedRedirect: true }).catch(() => null);

    const loadBootstrap = fetch(bootstrapUrl, { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .catch(() => null);

    Promise.all([loadBootstrap, restoreCookieSession])
      .then(([bootData, meData]) => {
        if (cancelled) return;
        const data = bootData as {
          tenant?: TenantInfo;
          brandConfig?: BrandConfig;
          properties?: Property[];
          authStatus?: {
            brokerClaimed: boolean;
            envPasscodeConfigured: boolean;
            tenantCreationEnabled?: boolean;
            ssoEnabled?: boolean;
          };
        } | null;

        if (data?.tenant) setActiveTenant(data.tenant);
        if (Array.isArray(data?.properties)) setProperties(data.properties);
        if (data?.brandConfig) setBrandConfig(data.brandConfig);
        if (data?.authStatus) setAuthStatus(data.authStatus);

        if (meData?.user) {
          setAuthToken('__cookie__');
          setAuthUser(meData.user);
          if (meData.tenant) setActiveTenant(meData.tenant);
          if (meData.brandConfig) setBrandConfig(meData.brandConfig);
          if (Array.isArray(meData.publicProperties)) {
            setProperties(meData.publicProperties);
          }
          if (meData.user.role === 'broker') {
            setAuthStatus((prev) => ({ ...prev, brokerClaimed: true }));
          }
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsBootstrapping(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    document.title = `${brandConfig.brandName} — Catálogo inmobiliario`;
  }, [brandConfig.brandName]);

  useEffect(() => {
    applyBrandThemeToRoot(brandConfig);
  }, [brandConfig]);

  const filteredProperties = useMemo(() => {
    const query = deferredSearch.trim().toLowerCase();
    const minCustom =
      filters.minPrecio.trim() !== '' ? Number(filters.minPrecio) : null;
    const maxCustom =
      filters.maxPrecio.trim() !== '' ? Number(filters.maxPrecio) : null;

    return properties.filter((prop) => {
      // Defense in depth: the API already projects only published listings.
      if ((prop.estadoPublicacion ?? 'publicada') !== 'publicada') {
        return false;
      }

      if (query) {
        const haystack =
          `${prop.titulo} ${prop.urbanizacion} ${prop.ciudad} ${prop.codigo} ${prop.tipoInmueble}`.toLowerCase();
        if (!haystack.includes(query)) return false;
      }

      if (
        filters.operacion !== 'Todas' &&
        prop.operacion !== filters.operacion
      ) {
        return false;
      }

      if (
        filters.tipoInmueble !== 'Todos' &&
        prop.tipoInmueble !== filters.tipoInmueble
      ) {
        return false;
      }

      if (filters.ciudad !== 'Todas' && prop.ciudad !== filters.ciudad) {
        return false;
      }

      if (filters.pricePreset === 'hasta_1500' && prop.precioUsd > 1500) {
        return false;
      }
      if (
        filters.pricePreset === '1500_3000' &&
        (prop.precioUsd < 1500 || prop.precioUsd > 3000)
      ) {
        return false;
      }
      if (
        filters.pricePreset === '50k_150k' &&
        (prop.precioUsd < 50000 || prop.precioUsd > 150000)
      ) {
        return false;
      }
      if (filters.pricePreset === 'mas_150k' && prop.precioUsd <= 150000) {
        return false;
      }

      if (
        minCustom !== null &&
        Number.isFinite(minCustom) &&
        prop.precioUsd < minCustom
      ) {
        return false;
      }
      if (
        maxCustom !== null &&
        Number.isFinite(maxCustom) &&
        prop.precioUsd > maxCustom
      ) {
        return false;
      }

      if (
        filters.servicios.plantaElectrica &&
        !prop.servicios.plantaElectrica
      ) {
        return false;
      }
      if (filters.servicios.pozoAgua && !prop.servicios.pozoAgua) {
        return false;
      }
      if (filters.servicios.fibraOptica && !prop.servicios.fibraOptica) {
        return false;
      }
      if (filters.servicios.vigilancia247 && !prop.servicios.vigilancia247) {
        return false;
      }

      return true;
    });
  }, [properties, deferredSearch, filters]);

  const availableCities = useMemo(
    () =>
      Array.from(
        new Set([...CIUDADES_VENEZUELA, ...properties.map((p) => p.ciudad)])
      ),
    [properties]
  );

  const handleResetFilters = useCallback(() => {
    setFilters(DEFAULT_FILTERS);
  }, []);

  const handleAuthenticated = useCallback(
    (
      token: string,
      user: AuthUser,
      meta?: {
        tenant?: TenantInfo;
        brandConfig?: BrandConfig;
        publicProperties?: Property[];
      }
    ) => {
      setAuthToken(token);
      setAuthUser(user);
      setSessionNotice(null);
      if (meta?.tenant) {
        setActiveTenant(meta.tenant);
        const hostname = window.location.hostname.toLowerCase();
        const cleanCustomDomain = (
          meta.brandConfig?.customDomain || ''
        ).toLowerCase();
        const resolvedByDomain =
          (cleanCustomDomain && hostname === cleanCustomDomain) ||
          hostname.startsWith(`${meta.tenant.slug}.`);
        if (
          meta.tenant.slug &&
          meta.tenant.slug !== 'catastrave' &&
          !resolvedByDomain
        ) {
          const url = new URL(window.location.href);
          url.searchParams.set('oficina', meta.tenant.slug);
          window.history.replaceState({}, '', url.toString());
        }
      }
      if (meta?.brandConfig) {
        setBrandConfig(meta.brandConfig);
      }
      if (Array.isArray(meta?.publicProperties)) {
        setProperties(meta.publicProperties);
      }
      if (user.role === 'broker') {
        setAuthStatus((prev) => ({ ...prev, brokerClaimed: true }));
      }
    },
    []
  );

  useEffect(() => {
    if (ssoActionStarted.current) return;
    const url = new URL(window.location.href);
    const grant = url.searchParams.get('sso_grant');
    const state = url.searchParams.get('sso_state');

    if (grant !== null) {
      ssoActionStarted.current = true;
      const expectedState = sessionStorage.getItem('catastrave_sso_state');
      url.searchParams.delete('sso_grant');
      url.searchParams.delete('sso_state');
      window.history.replaceState({}, '', url.toString());
      if (!state || !expectedState || state !== expectedState) {
        sessionStorage.removeItem('catastrave_sso_state');
        setSessionNotice('No se pudo validar el retorno de inicio entre dominios.');
        return;
      }
      sessionStorage.removeItem('catastrave_sso_state');
      apiFetch<{
        token?: string;
        user?: AuthUser;
        tenant?: TenantInfo;
        brandConfig?: BrandConfig;
        publicProperties?: Property[];
      }>('/api/auth/sso/consume', {
        method: 'POST',
        skipUnauthorizedRedirect: true,
        body: JSON.stringify({ grant, state }),
      })
        .then((result) => {
          if (!result.token || !result.user) throw new Error('Código SSO inválido o expirado.');
          handleAuthenticated(result.token, result.user, result);
        })
        .catch((error: unknown) => {
          setSessionNotice(error instanceof Error ? error.message : 'No se pudo completar el inicio SSO.');
        });
      return;
    }

    const targetHost = url.searchParams.get('sso_target');
    if (!targetHost || !state || isBootstrapping || !authUser || authUser.mustChangePassword) {
      return;
    }
    ssoActionStarted.current = true;
    apiFetch<{ callbackUrl?: string }>('/api/auth/sso/issue', {
      method: 'POST',
      token: authToken ?? undefined,
      skipUnauthorizedRedirect: true,
      body: JSON.stringify({ targetHost, state }),
    })
      .then((result) => {
        if (!result.callbackUrl) throw new Error('No se recibió el destino autorizado.');
        const callback = new URL(result.callbackUrl);
        if (callback.hostname.toLowerCase() !== targetHost.toLowerCase()) {
          throw new Error('El destino SSO no coincide con el dominio solicitado.');
        }
        window.location.assign(callback.toString());
      })
      .catch((error: unknown) => {
        ssoActionStarted.current = false;
        setSessionNotice(error instanceof Error ? error.message : 'No se pudo completar el inicio SSO.');
      });
  }, [authToken, authUser, handleAuthenticated, isBootstrapping]);

  const handleLogout = useCallback(async () => {
    await apiFetch('/api/auth/logout', {
      method: 'POST',
      skipUnauthorizedRedirect: true,
    }).catch(() => {});
    setAuthToken(null);
    setAuthUser(null);
    setSessionNotice(null);
    setActiveTab('catalogo');
  }, []);

  const handlePublished = useCallback(
    (_newProp: Property, publicProperties: Property[]) => {
      if (Array.isArray(publicProperties)) {
        setProperties(publicProperties);
      }
    },
    []
  );

  const safeWebsiteHref =
    brandConfig.websiteUrl && /^https?:\/\//i.test(brandConfig.websiteUrl)
      ? brandConfig.websiteUrl
      : '';
  const cleanInstagram = (brandConfig.instagramHandle || '').replace(/^@+/, '');

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 pb-16 md:pb-0">
      <Navbar
        brandConfig={brandConfig}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        totalProperties={properties.length}
        authUser={authUser}
        onLogout={handleLogout}
      />

      <main className="flex-1">
        {activeTab === 'catalogo' && (
          <>
            {/* Architectural White-Label Hero */}
            <section
              style={{
                backgroundColor: 'var(--brand-primary)',
                color: 'var(--brand-primary-contrast)',
              }}
              className="border-b border-white/10 transition-colors"
            >
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-16 sm:pt-12 sm:pb-20">
                <div className="max-w-3xl space-y-4">
                  <div
                    style={{ color: 'var(--brand-accent-on-dark)' }}
                    className="inline-flex items-center gap-2 text-xs sm:text-sm font-medium"
                  >
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    <span>
                      Vitrina inmobiliaria verificada · {brandConfig.brandName}
                    </span>
                  </div>
                  <h1 className="font-display text-3xl sm:text-4xl lg:text-[44px] font-bold tracking-tight leading-[1.12] text-balance">
                    {brandConfig.tagline}
                  </h1>
                  <p
                    style={{ color: 'var(--brand-primary-muted)' }}
                    className="text-sm sm:text-base leading-relaxed max-w-2xl"
                  >
                    {brandConfig.heroDescription ||
                      'Filtra inmuebles verificados en toda Venezuela por ciudad, tipo de propiedad, planta eléctrica, pozo de agua, fibra óptica y solvencias auditadas antes de agendar tu visita.'}
                  </p>
                  <div className="pt-1 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setIsStoryModalOpen(true)}
                      className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/20 text-xs sm:text-sm font-semibold transition-colors"
                    >
                      <Compass
                        style={{ color: 'var(--brand-accent-on-dark)' }}
                        className="w-4 h-4"
                      />
                      <span>Historia y Plan Marca Blanca</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('admin')}
                      style={{
                        backgroundColor: 'var(--brand-accent)',
                        color: 'var(--brand-accent-contrast)',
                      }}
                      className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-xl hover:opacity-90 text-xs sm:text-sm font-semibold transition-opacity"
                    >
                      <ShieldCheck className="w-4 h-4" />
                      <span>Panel Broker y Asesores</span>
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* Filter Console & Property Catalog */}
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 -mt-8 sm:-mt-10 space-y-8 pb-12">
              <FilterBar
                filters={filters}
                onChange={setFilters}
                onReset={handleResetFilters}
                resultsCount={filteredProperties.length}
                totalCount={properties.length}
                availableCities={availableCities}
              />

              {/* Property Cards Grid / Loading / Empty Showcase / Filter No Results */}
              {isBootstrapping && properties.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-10 flex items-center justify-center gap-2.5 text-sm text-slate-600">
                  <Loader2 className="w-5 h-5 animate-spin text-navy-900" />
                  <span>Cargando catálogo de la agencia...</span>
                </div>
              ) : properties.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-10 sm:p-12 text-center space-y-4">
                  <div className="w-12 h-12 rounded-2xl bg-slate-100 text-navy-900 flex items-center justify-center mx-auto">
                    <Building2 className="w-6 h-6" />
                  </div>
                  <div className="space-y-1.5 max-w-lg mx-auto">
                    <h3 className="font-display text-lg sm:text-xl font-bold text-navy-900">
                      Tu vitrina de {brandConfig.brandName} está limpia y lista
                    </h3>
                    <p className="text-sm text-slate-600 leading-relaxed">
                      Aún no hay inmuebles publicados en este espacio. Publica tu
                      primera captación real o ingresa al Panel Broker para
                      cargar propiedades de demostración cuando presentes la
                      plataforma a un cliente.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => setActiveTab('asesor')}
                      style={{
                        backgroundColor: 'var(--brand-accent)',
                        color: 'var(--brand-accent-contrast)',
                      }}
                      className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl hover:opacity-90 text-sm font-semibold transition-opacity"
                    >
                      <span>Publicar primera propiedad</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('admin')}
                      className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-sm font-semibold transition-colors"
                    >
                      <span>Panel Broker · Cargar Demo / Marca</span>
                    </button>
                  </div>
                </div>
              ) : filteredProperties.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {filteredProperties.map((property, index) => (
                    <PropertyCard
                      key={property.id}
                      property={property}
                      onSelect={setSelectedProperty}
                      priority={index < 3}
                    />
                  ))}
                </div>
              ) : (
                <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-4">
                  <div className="w-12 h-12 rounded-2xl bg-slate-100 text-navy-900 flex items-center justify-center mx-auto">
                    <Building2 className="w-6 h-6" />
                  </div>
                  <div className="space-y-1 max-w-md mx-auto">
                    <h3 className="font-display text-lg font-bold text-navy-900">
                      No hay inmuebles con esa combinación de filtros
                    </h3>
                    <p className="text-sm text-slate-600">
                      Ajusta la ciudad, el rango de precio en USD o desmarca
                      alguno de los servicios declarados para ver más
                      opciones disponibles.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-sm font-semibold transition-colors"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Restablecer filtros</span>
                  </button>
                </div>
              )}

              {/* Legal Audit & Services Verification Section */}
              <section
                id="garantia-legal"
                aria-labelledby="garantia-legal-title"
                className="pt-8 border-t border-slate-200"
              >
                <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
                  <div className="space-y-1.5">
                    <span className="text-xs font-semibold text-emerald-700">
                      Estándar de verificación {brandConfig.brandName}
                    </span>
                    <h2
                      id="garantia-legal-title"
                      className="font-display text-xl sm:text-2xl font-bold text-navy-900"
                    >
                      ¿Qué validamos antes de publicar cada inmueble?
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('admin')}
                    className="self-start md:self-auto text-sm font-semibold text-navy-900 hover:text-emerald-700 underline underline-offset-4 transition-colors"
                  >
                    Acceso para Asesores y Broker
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  <div className="bg-white p-6 rounded-2xl border border-slate-200 space-y-2.5">
                    <FileCheck2 className="w-5 h-5 text-emerald-600" />
                    <h3 className="font-display text-base font-bold text-navy-900">
                      Documentación y Catastro
                    </h3>
                    <p className="text-sm text-slate-600 leading-relaxed">
                      Revisamos vigencia de ficha catastral, solvencias de
                      derecho de frente y aseo municipal, además de la libertad
                      de gravamen ante el Registro Público.
                    </p>
                  </div>

                  <div className="bg-white p-6 rounded-2xl border border-slate-200 space-y-2.5">
                    <Zap className="w-5 h-5 text-emerald-600" />
                    <h3 className="font-display text-base font-bold text-navy-900">
                      Continuidad de Servicios
                    </h3>
                    <p className="text-sm text-slate-600 leading-relaxed">
                      Confirmamos en inspección presencial si la planta
                      eléctrica cubre el 100% del inmueble, la autonomía del
                      pozo o tanque y la operatividad real de fibra óptica.
                    </p>
                  </div>

                  <div className="bg-white p-6 rounded-2xl border border-slate-200 space-y-2.5">
                    <ShieldCheck className="w-5 h-5 text-emerald-600" />
                    <h3 className="font-display text-base font-bold text-navy-900">
                      Transparencia en Bolívares y USD
                    </h3>
                    <p className="text-sm text-slate-600 leading-relaxed">
                      Cada ficha incluye calculadora interactiva a tasa Bs/USD
                      y un desglose realista de reserva, depósito y gastos
                      legales de cierre.
                    </p>
                  </div>
                </div>
              </section>
            </div>
          </>
        )}

        {activeTab === 'asesor' && (
          <ErrorBoundary fallbackTitle="No se pudo cargar el módulo de publicación">
            <Suspense fallback={<PanelFallback />}>
              {authToken && authUser ? (
                authUser.mustChangePassword ? (
                  <ChangePasswordModal
                    authToken={authToken}
                    authUser={authUser}
                    forced
                    onSuccess={(newToken, updatedUser) => {
                      setAuthToken(newToken);
                      setAuthUser(updatedUser);
                    }}
                    onLogout={handleLogout}
                  />
                ) : (
                  <AdvisorPanel
                    authToken={authToken}
                    authUser={authUser}
                    autoApproveAdvisors={brandConfig.autoApproveAdvisors}
                    onPublished={handlePublished}
                    onGoToCatalog={() => setActiveTab('catalogo')}
                    onGoToAdmin={() => setActiveTab('admin')}
                    onInspectProperty={(prop) => setSelectedProperty(prop)}
                  />
                )
              ) : (
                <AuthGate
                  brandName={brandConfig.brandName}
                  brandConfig={brandConfig}
                  brokerClaimed={authStatus.brokerClaimed}
                  envPasscodeConfigured={authStatus.envPasscodeConfigured}
                  tenantCreationEnabled={Boolean(
                    authStatus.tenantCreationEnabled
                  )}
                  ssoEnabled={Boolean(authStatus.ssoEnabled)}
                  contactWhatsapp={brandConfig.contactWhatsapp}
                  sessionNotice={sessionNotice}
                  onAuthenticated={handleAuthenticated}
                  onBackToCatalog={() => setActiveTab('catalogo')}
                />
              )}
            </Suspense>
          </ErrorBoundary>
        )}

        {activeTab === 'admin' && (
          <ErrorBoundary fallbackTitle="No se pudo cargar el Panel Administrativo">
            <Suspense fallback={<PanelFallback />}>
              {authToken && authUser ? (
                authUser.mustChangePassword ? (
                  <ChangePasswordModal
                    authToken={authToken}
                    authUser={authUser}
                    forced
                    onSuccess={(newToken, updatedUser) => {
                      setAuthToken(newToken);
                      setAuthUser(updatedUser);
                    }}
                    onLogout={handleLogout}
                  />
                ) : (
                  <>
                    <AdminDashboard
                      authToken={authToken}
                      authUser={authUser}
                      activeTenant={activeTenant}
                      brandConfig={brandConfig}
                      onBrandUpdated={setBrandConfig}
                      onPublicCatalogUpdated={setProperties}
                      onOpenPublishForm={() => setActiveTab('asesor')}
                      onInspectProperty={(prop) => setSelectedProperty(prop)}
                      onOpenChangePassword={() => setIsChangePasswordOpen(true)}
                    />
                    <BrokerDomainVerification
                      authToken={authToken}
                      authUser={authUser}
                      brandConfig={brandConfig}
                    />
                  </>
                )
              ) : (
                <AuthGate
                  brandName={brandConfig.brandName}
                  brandConfig={brandConfig}
                  brokerClaimed={authStatus.brokerClaimed}
                  envPasscodeConfigured={authStatus.envPasscodeConfigured}
                  tenantCreationEnabled={Boolean(
                    authStatus.tenantCreationEnabled
                  )}
                  ssoEnabled={Boolean(authStatus.ssoEnabled)}
                  contactWhatsapp={brandConfig.contactWhatsapp}
                  sessionNotice={sessionNotice}
                  onAuthenticated={handleAuthenticated}
                  onBackToCatalog={() => setActiveTab('catalogo')}
                />
              )}
            </Suspense>
          </ErrorBoundary>
        )}
      </main>

      {/* Quiet Editorial Corporate Footer */}
      <footer className="bg-white border-t border-slate-200 py-6">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col gap-3 text-xs text-slate-500">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <ShieldCheck
                style={{ color: 'var(--brand-accent)' }}
                className="w-4 h-4 shrink-0"
              />
              <span className="font-semibold text-navy-900">
                {brandConfig.brandName}
              </span>
              <span>
                ·{' '}
                {brandConfig.officeAddress ||
                  'Venezuela · Propiedades y recaudos verificados'}
              </span>
              {brandConfig.contactEmail && (
                <a
                  href={`mailto:${brandConfig.contactEmail}`}
                  className="hover:text-navy-900 underline underline-offset-2"
                >
                  · {brandConfig.contactEmail}
                </a>
              )}
              {cleanInstagram && (
                <a
                  href={`https://instagram.com/${encodeURIComponent(cleanInstagram)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-navy-900 underline underline-offset-2"
                >
                  · @{cleanInstagram}
                </a>
              )}
              {safeWebsiteHref && (
                <a
                  href={safeWebsiteHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-navy-900 underline underline-offset-2"
                >
                  · {safeWebsiteHref.replace(/^https?:\/\//i, '')}
                </a>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-4 shrink-0">
              <button
                type="button"
                onClick={() => setIsStoryModalOpen(true)}
                className="text-xs text-slate-500 hover:text-navy-900 underline underline-offset-4"
              >
                Historia y Plan Marca Blanca Llave en Mano
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('admin')}
                className="text-xs text-slate-500 hover:text-navy-900 underline underline-offset-4"
              >
                Panel Administrativo (Broker / Asesor)
              </button>
            </div>
          </div>
          {brandConfig.footerNote && (
            <p className="text-[11px] text-slate-400">
              {brandConfig.footerNote}
            </p>
          )}
        </div>
      </footer>

      {/* Lazy Property Detail Modal */}
      {selectedProperty && (
        <ErrorBoundary fallbackTitle="No se pudo abrir la ficha del inmueble">
          <Suspense fallback={null}>
            <PropertyDetailModal
              property={selectedProperty}
              brandName={brandConfig.brandName}
              brandConfig={brandConfig}
              onClose={() => setSelectedProperty(null)}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {/* Lazy Brand Story & White-Label Offer Modal */}
      {isStoryModalOpen && (
        <ErrorBoundary fallbackTitle="No se pudo abrir la historia y el plan Marca Blanca">
          <Suspense fallback={null}>
            <BrandStoryModal
              isOpen={isStoryModalOpen}
              brandConfig={brandConfig}
              onClose={() => setIsStoryModalOpen(false)}
              onGoToAdmin={() => {
                setIsStoryModalOpen(false);
                setActiveTab('admin');
              }}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {/* Lazy Change Password Modal */}
      {isChangePasswordOpen && authToken && authUser && (
        <ErrorBoundary fallbackTitle="No se pudo abrir el cambio de contraseña">
          <Suspense fallback={null}>
            <ChangePasswordModal
              authToken={authToken}
              authUser={authUser}
              onSuccess={(newToken, updatedUser) => {
                setAuthToken(newToken);
                setAuthUser(updatedUser);
                setIsChangePasswordOpen(false);
              }}
              onClose={() => setIsChangePasswordOpen(false)}
            />
          </Suspense>
        </ErrorBoundary>
      )}
    </div>
  );
}
