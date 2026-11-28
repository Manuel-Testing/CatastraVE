import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BadgeCheck,
  Bot,
  Building2,
  Check,
  CheckCircle2,
  ClipboardCheck,
  ClipboardCopy,
  Clock,
  Database,
  Download,
  Eraser,
  ExternalLink,
  FileDown,
  FlaskConical,
  KeyRound,
  Loader2,
  MessageCircle,
  Minus,
  Palette,
  PauseCircle,
  Pencil,
  PlusCircle,
  Share2,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  UserX,
  Users,
} from 'lucide-react';
import { CANALES_DIFUSION, formatMarketplaceCopy } from '../data/channels';
import { WHITE_LABEL_PACKAGE } from '../data/brandStory';
import { CIUDADES_VENEZUELA } from '../data/properties';
import type {
  AuthUser,
  BrandConfig,
  Ciudad,
  EstadoPublicacion,
  Property,
  TenantInfo,
} from '../types/property';
import {
  BRAND_COLOR_PRESETS,
  DEFAULT_ACCENT_COLOR,
  DEFAULT_PRIMARY_COLOR,
  normalizeHexColor,
} from '../utils/brandTheme';
import { compressLogoFile } from '../utils/imageCompress';
import { CaptacionControlModal } from './CaptacionControlModal';
import { PropertyEditModal } from './PropertyEditModal';
import { PropertyImage } from './PropertyImage';
import { SolvensCopilotPanel } from './SolvensCopilotPanel';
import { apiFetch } from '../utils/apiClient';

interface AdminDashboardProps {
  authToken: string;
  authUser: AuthUser;
  activeTenant?: TenantInfo;
  brandConfig: BrandConfig;
  onBrandUpdated: (next: BrandConfig) => void;
  onPublicCatalogUpdated: (nextPublic: Property[]) => void;
  onOpenPublishForm: () => void;
  onInspectProperty: (property: Property) => void;
  onOpenChangePassword: () => void;
}

type AdminSection = 'captaciones' | 'solvens' | 'equipo' | 'marca';

type CaptacionFilter =
  | 'todas'
  | 'sin_fb'
  | 'con_observaciones'
  | 'sin_auditar'
  | 'pendiente_revision'
  | 'publicada';

export function AdminDashboard({
  authToken,
  authUser,
  activeTenant,
  brandConfig,
  onBrandUpdated,
  onPublicCatalogUpdated,
  onOpenPublishForm,
  onInspectProperty,
  onOpenChangePassword,
}: AdminDashboardProps) {
  const isBroker = authUser.role === 'broker';

  const [section, setSection] = useState<AdminSection>('captaciones');
  const [properties, setProperties] = useState<Property[]>([]);
  const [team, setTeam] = useState<AuthUser[]>([]);
  const [captacionFilter, setCaptacionFilter] =
    useState<CaptacionFilter>('todas');
  const [advisorFilter, setAdvisorFilter] = useState<string>('todos');
  const [isLoading, setIsLoading] = useState(true);
  const [feedback, setFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  // Modal state for Control de Canales / Auditoría Broker
  const [controlModalProp, setControlModalProp] = useState<Property | null>(
    null
  );
  const [controlModalMode, setControlModalMode] = useState<
    'canales' | 'auditoria'
  >('canales');
  const [editingProp, setEditingProp] = useState<Property | null>(null);
  const [copiedPropId, setCopiedPropId] = useState<string | null>(null);
  const [downloadingPdfId, setDownloadingPdfId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // New Advisor Form State (Broker only)
  const [advName, setAdvName] = useState('');
  const [advEmail, setAdvEmail] = useState('');
  const [advPhone, setAdvPhone] = useState('58414');
  const [advCity, setAdvCity] = useState<Ciudad>('Caracas');
  const [advCityCustom, setAdvCityCustom] = useState('');
  const [advPassword, setAdvPassword] = useState('');
  const [isCreatingAdvisor, setIsCreatingAdvisor] = useState(false);

  // White-Label Brand Studio Custom State
  const [customBrandName, setCustomBrandName] = useState(brandConfig.brandName);
  const [customTagline, setCustomTagline] = useState(brandConfig.tagline);
  const [customHeroDescription, setCustomHeroDescription] = useState(
    brandConfig.heroDescription ?? ''
  );
  const [customLogoUrl, setCustomLogoUrl] = useState(brandConfig.logoUrl ?? '');
  const [customPrimaryColor, setCustomPrimaryColor] = useState(
    normalizeHexColor(brandConfig.primaryColor, DEFAULT_PRIMARY_COLOR)
  );
  const [customAccentColor, setCustomAccentColor] = useState(
    normalizeHexColor(brandConfig.accentColor, DEFAULT_ACCENT_COLOR)
  );
  const [customContactWhatsapp, setCustomContactWhatsapp] = useState(
    brandConfig.contactWhatsapp ?? '584142880140'
  );
  const [customContactEmail, setCustomContactEmail] = useState(
    brandConfig.contactEmail ?? ''
  );
  const [customWebsiteUrl, setCustomWebsiteUrl] = useState(
    brandConfig.websiteUrl ?? ''
  );
  const [customInstagram, setCustomInstagram] = useState(
    brandConfig.instagramHandle ?? ''
  );
  const [customOfficeAddress, setCustomOfficeAddress] = useState(
    brandConfig.officeAddress ?? ''
  );
  const [customFooterNote, setCustomFooterNote] = useState(
    brandConfig.footerNote ?? ''
  );
  const [customDomain, setCustomDomain] = useState(
    brandConfig.customDomain ?? ''
  );
  const [customExchangeRate, setCustomExchangeRate] = useState(
    String(brandConfig.exchangeRate ?? 46.5)
  );
  const [customExchangeRateLabel, setCustomExchangeRateLabel] = useState(
    brandConfig.exchangeRateLabel ?? 'Referencial Bs/USD'
  );
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [isSavingBrand, setIsSavingBrand] = useState(false);
  const [isProcessingDemo, setIsProcessingDemo] = useState<
    'load' | 'clear' | 'clear_all' | null
  >(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [copiedTenantLink, setCopiedTenantLink] = useState(false);
  const [isExportingSnapshot, setIsExportingSnapshot] = useState(false);
  const [issuingRecoveryId, setIssuingRecoveryId] = useState<string | null>(
    null
  );
  const [issuedRecovery, setIssuedRecovery] = useState<{
    advisorName: string;
    advisorEmail: string;
    advisorPhone: string;
    code: string;
    copied?: boolean;
  } | null>(null);

  const syncBrandFields = useCallback((cfg: BrandConfig) => {
    setCustomBrandName(cfg.brandName);
    setCustomTagline(cfg.tagline);
    setCustomHeroDescription(cfg.heroDescription ?? '');
    setCustomLogoUrl(cfg.logoUrl ?? '');
    setCustomPrimaryColor(
      normalizeHexColor(cfg.primaryColor, DEFAULT_PRIMARY_COLOR)
    );
    setCustomAccentColor(
      normalizeHexColor(cfg.accentColor, DEFAULT_ACCENT_COLOR)
    );
    setCustomContactWhatsapp(cfg.contactWhatsapp ?? '584142880140');
    setCustomContactEmail(cfg.contactEmail ?? '');
    setCustomWebsiteUrl(cfg.websiteUrl ?? '');
    setCustomInstagram(cfg.instagramHandle ?? '');
    setCustomOfficeAddress(cfg.officeAddress ?? '');
    setCustomFooterNote(cfg.footerNote ?? '');
    setCustomDomain(cfg.customDomain ?? '');
    setCustomExchangeRate(String(cfg.exchangeRate ?? 46.5));
    setCustomExchangeRateLabel(cfg.exchangeRateLabel ?? 'Referencial Bs/USD');
  }, []);

  const loadOverview = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await apiFetch<{
        properties?: Property[];
        team?: AuthUser[];
        brandConfig?: BrandConfig;
      }>('/api/admin/overview', { token: authToken });

      setProperties(data.properties ?? []);
      setTeam(data.team ?? []);
      if (data.brandConfig) {
        onBrandUpdated(data.brandConfig);
        syncBrandFields(data.brandConfig);
      }
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Error cargando datos administrativos.',
      });
    } finally {
      setIsLoading(false);
    }
  }, [authToken, onBrandUpdated, syncBrandFields]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (!confirmDeleteId) return;
    const timer = setTimeout(() => setConfirmDeleteId(null), 4000);
    return () => clearTimeout(timer);
  }, [confirmDeleteId]);

  const handleModerateProperty = async (
    propId: string,
    patch: Partial<{
      estadoPublicacion: EstadoPublicacion;
      documentosVerificados: boolean;
    }>,
    successText: string
  ) => {
    setFeedback(null);
    try {
      const data = await apiFetch<{
        property?: Property;
        publicProperties?: Property[];
      }>(`/api/properties/${propId}`, {
        method: 'PATCH',
        token: authToken,
        body: JSON.stringify(patch),
      });
      if (!data.property) {
        throw new Error('No se pudo actualizar el inmueble.');
      }
      setProperties((prev) =>
        prev.map((p) => (p.id === propId ? data.property! : p))
      );
      if (data.publicProperties) {
        onPublicCatalogUpdated(data.publicProperties);
      }
      setFeedback({ type: 'ok', text: successText });
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error ? err.message : 'Error actualizando inmueble.',
      });
    }
  };

  const handleDeleteProperty = async (propId: string) => {
    if (confirmDeleteId !== propId) {
      setConfirmDeleteId(propId);
      return;
    }
    setConfirmDeleteId(null);
    setFeedback(null);
    try {
      const data = await apiFetch<{ publicProperties?: Property[] }>(
        `/api/properties/${propId}`,
        {
          method: 'DELETE',
          token: authToken,
        }
      );
      setProperties((prev) => prev.filter((p) => p.id !== propId));
      if (data.publicProperties) {
        onPublicCatalogUpdated(data.publicProperties);
      }
      setFeedback({ type: 'ok', text: 'Inmueble eliminado del sistema.' });
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Error eliminando inmueble.',
      });
    }
  };

  const handleCopyMarketplaceQuick = async (prop: Property) => {
    try {
      await navigator.clipboard.writeText(formatMarketplaceCopy(prop));
      setCopiedPropId(prop.id);
      setTimeout(() => setCopiedPropId(null), 2200);
    } catch {
      setFeedback({
        type: 'err',
        text: 'No se pudo copiar al portapapeles.',
      });
    }
  };

  const handleDownloadPdfQuick = async (prop: Property) => {
    setFeedback(null);
    setDownloadingPdfId(prop.id);
    try {
      const { generatePropertyPdf } = await import(
        '../utils/generatePropertyPdf'
      );
      await generatePropertyPdf(prop, {
        brandName: brandConfig.brandName,
        brandConfig,
        exchangeRate:
          brandConfig.exchangeRate && brandConfig.exchangeRate > 0
            ? brandConfig.exchangeRate
            : 46.5,
        includeAdvisorContact: true,
      });
      setFeedback({
        type: 'ok',
        text: `Ficha PDF comercial de ${prop.codigo} generada sin datos privados del propietario ni comisiones.`,
      });
    } catch {
      setFeedback({
        type: 'err',
        text: 'No se pudo generar la ficha PDF.',
      });
    } finally {
      setDownloadingPdfId(null);
    }
  };

  const handleCreateAdvisor = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const resolvedCity =
      advCity === '__otra__' ? advCityCustom.trim() : advCity;
    if (!resolvedCity || resolvedCity.length < 2) {
      setFeedback({
        type: 'err',
        text: 'Indica la ciudad del asesor inmobiliario.',
      });
      return;
    }
    setIsCreatingAdvisor(true);
    try {
      const data = await apiFetch<{ advisor?: AuthUser }>(
        '/api/admin/advisors',
        {
          method: 'POST',
          token: authToken,
          body: JSON.stringify({
            name: advName,
            email: advEmail,
            phone: advPhone,
            city: resolvedCity,
            password: advPassword,
            role: 'asesor',
          }),
        }
      );
      if (!data.advisor) {
        throw new Error('No se pudo crear el asesor.');
      }
      setTeam((prev) => [data.advisor!, ...prev]);
      setAdvName('');
      setAdvEmail('');
      setAdvCityCustom('');
      setAdvPassword('');
      setFeedback({
        type: 'ok',
        text: `Asesor ${data.advisor.name} creado. Ya puede iniciar sesión con su correo y contraseña.`,
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Error creando asesor.',
      });
    } finally {
      setIsCreatingAdvisor(false);
    }
  };

  const handleToggleAdvisorActive = async (advisor: AuthUser) => {
    setFeedback(null);
    try {
      const data = await apiFetch<{ advisor?: AuthUser }>(
        `/api/admin/advisors/${advisor.id}`,
        {
          method: 'PATCH',
          token: authToken,
          body: JSON.stringify({ active: !advisor.active }),
        }
      );
      if (!data.advisor) {
        throw new Error('No se pudo actualizar al asesor.');
      }
      setTeam((prev) =>
        prev.map((u) => (u.id === advisor.id ? data.advisor! : u))
      );
      setFeedback({
        type: 'ok',
        text: data.advisor.active
          ? `Acceso reactivado para ${data.advisor.name}.`
          : `Acceso suspendido para ${data.advisor.name}.`,
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error ? err.message : 'Error actualizando estado.',
      });
    }
  };

  const handleIssueRecoveryCode = async (advisor: AuthUser) => {
    setFeedback(null);
    setIssuingRecoveryId(advisor.id);
    try {
      const data = await apiFetch<{ recoveryCode?: string }>(
        `/api/admin/advisors/${advisor.id}/recovery-code`,
        {
          method: 'POST',
          token: authToken,
        }
      );
      if (!data.recoveryCode) {
        throw new Error('No se pudo generar el código.');
      }
      setIssuedRecovery({
        advisorName: advisor.name,
        advisorEmail: advisor.email,
        advisorPhone: advisor.phone,
        code: data.recoveryCode,
      });
      setFeedback({
        type: 'ok',
        text: `Código temporal de 30 minutos generado para ${advisor.name}. Compártelo por WhatsApp.`,
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Error generando código de recuperación.',
      });
    } finally {
      setIssuingRecoveryId(null);
    }
  };

  const handleLogoFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFeedback(null);
    setIsUploadingLogo(true);
    try {
      const dataUri = await compressLogoFile(file, 512);
      setCustomLogoUrl(dataUri);
      setFeedback({
        type: 'ok',
        text: 'Logo optimizado en vista previa. Pulsa "Guardar Marca Blanca" para aplicarlo en la web y fichas PDF.',
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'No se pudo procesar el archivo del logo.',
      });
    } finally {
      setIsUploadingLogo(false);
    }
  };

  const handleSaveBrand = async (
    overrides?: Partial<BrandConfig>
  ) => {
    setFeedback(null);
    setIsSavingBrand(true);
    try {
      const rawRateInput =
        overrides?.exchangeRate !== undefined
          ? overrides.exchangeRate
          : Number.parseFloat(customExchangeRate.replace(',', '.'));
      if (!Number.isFinite(rawRateInput) || rawRateInput < 1 || rawRateInput > 100000) {
        setFeedback({
          type: 'err',
          text: 'Ingresa una tasa Bs/USD válida entre 1 y 100.000.',
        });
        setIsSavingBrand(false);
        return;
      }

      const payload = {
        brandName: overrides?.brandName ?? customBrandName,
        tagline: overrides?.tagline ?? customTagline,
        heroDescription: overrides?.heroDescription ?? customHeroDescription,
        logoUrl: overrides?.logoUrl ?? customLogoUrl,
        primaryColor: normalizeHexColor(
          overrides?.primaryColor ?? customPrimaryColor,
          DEFAULT_PRIMARY_COLOR
        ),
        accentColor: normalizeHexColor(
          overrides?.accentColor ?? customAccentColor,
          DEFAULT_ACCENT_COLOR
        ),
        autoApproveAdvisors:
          overrides?.autoApproveAdvisors ?? brandConfig.autoApproveAdvisors,
        commercialMode: 'marca_blanca',
        contactWhatsapp: overrides?.contactWhatsapp ?? customContactWhatsapp,
        contactEmail: overrides?.contactEmail ?? customContactEmail,
        websiteUrl: overrides?.websiteUrl ?? customWebsiteUrl,
        instagramHandle: overrides?.instagramHandle ?? customInstagram,
        officeAddress: overrides?.officeAddress ?? customOfficeAddress,
        footerNote: overrides?.footerNote ?? customFooterNote,
        customDomain: overrides?.customDomain ?? customDomain,
        exchangeRate: Math.round(rawRateInput * 100) / 100,
        exchangeRateLabel:
          overrides?.exchangeRateLabel ?? customExchangeRateLabel,
      };

      const data = await apiFetch<{ brandConfig?: BrandConfig }>(
        '/api/admin/brand',
        {
          method: 'PUT',
          token: authToken,
          body: JSON.stringify(payload),
        }
      );
      if (!data.brandConfig) {
        throw new Error('No se pudo guardar la configuración.');
      }
      onBrandUpdated(data.brandConfig);
      syncBrandFields(data.brandConfig);
      setFeedback({
        type: 'ok',
        text: `Identidad Marca Blanca de "${data.brandConfig.brandName}" aplicada en toda la plataforma y fichas PDF.`,
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error ? err.message : 'Error guardando identidad.',
      });
    } finally {
      setIsSavingBrand(false);
    }
  };

  const handleDemoAction = async (action: 'load' | 'clear' | 'clear_all') => {
    if (action === 'clear_all' && !confirmClearAll) {
      setConfirmClearAll(true);
      setTimeout(() => setConfirmClearAll(false), 5000);
      return;
    }
    setConfirmClearAll(false);
    setFeedback(null);
    setIsProcessingDemo(action);
    try {
      const data = await apiFetch<{
        properties?: Property[];
        publicProperties?: Property[];
        message?: string;
      }>('/api/admin/demo-data', {
        method: 'POST',
        token: authToken,
        body: JSON.stringify({ action }),
      });
      if (!data.properties) {
        throw new Error('No se pudo actualizar el inventario de demostración.');
      }
      setProperties(data.properties);
      if (data.publicProperties) {
        onPublicCatalogUpdated(data.publicProperties);
      }
      setFeedback({
        type: 'ok',
        text:
          data.message ||
          (action === 'load'
            ? 'Portafolio de demostración cargado.'
            : 'Propiedades de demostración retiradas.'),
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Error actualizando portafolio de demostración.',
      });
    } finally {
      setIsProcessingDemo(null);
    }
  };

  const activeTenantSlug =
    activeTenant?.slug || brandConfig.tenantSlug || 'catastrave';

  const handleCopyTenantUrl = async () => {
    const cleanDomain = (brandConfig.customDomain || '').trim();
    const url = cleanDomain
      ? `https://${cleanDomain}`
      : `${window.location.origin}/?oficina=${encodeURIComponent(activeTenantSlug)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedTenantLink(true);
      setTimeout(() => setCopiedTenantLink(false), 2400);
    } catch {
      setFeedback({
        type: 'err',
        text: 'No se pudo copiar el enlace al portapapeles.',
      });
    }
  };

  const handleExportSnapshot = async () => {
    setFeedback(null);
    setIsExportingSnapshot(true);
    try {
      const snapshot = await apiFetch<Record<string, unknown>>(
        '/api/admin/export-snapshot',
        { token: authToken }
      );
      const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
        type: 'application/json',
      });
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = `respaldo-${activeTenantSlug}-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(objectUrl);
      setFeedback({
        type: 'ok',
        text: `Respaldo portable de "${brandConfig.brandName}" descargado (listo para migrar a Supabase sin exponer contraseñas).`,
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'No se pudo exportar el respaldo.',
      });
    } finally {
      setIsExportingSnapshot(false);
    }
  };

  // Metrics for Captaciones & Multi-Channel Diffusion
  const fbMarketplaceCount = properties.filter((p) =>
    p.captacionControl?.canales.some(
      (c) => c.canal === 'facebook_marketplace' && c.publicado
    )
  ).length;

  const franchiseCount = properties.filter((p) =>
    p.captacionControl?.canales.some(
      (c) => c.canal === 'portal_franquicia' && c.publicado
    )
  ).length;

  const totalConsultas = properties.reduce(
    (sum, p) =>
      sum +
      (p.captacionControl?.canales.reduce(
        (cSum, c) => cSum + (c.consultasRecibidas || 0),
        0
      ) ?? 0),
    0
  );

  const demoCount = properties.filter((p) => p.isDemo).length;
  const realCount = properties.length - demoCount;

  const pendingAuditCount = properties.filter(
    (p) =>
      (p.auditoriaBroker?.estadoAuditoria ?? 'sin_auditar') !== 'aprobada'
  ).length;

  const uniqueAdvisorNames = Array.from(
    new Set(properties.map((p) => p.asesorNombre).filter(Boolean))
  );

  const visibleProperties = properties.filter((p) => {
    if (advisorFilter !== 'todos' && p.asesorNombre !== advisorFilter) {
      return false;
    }
    const pubState = p.estadoPublicacion ?? 'publicada';
    const auditState = p.auditoriaBroker?.estadoAuditoria ?? 'sin_auditar';
    const hasFb = Boolean(
      p.captacionControl?.canales.some(
        (c) => c.canal === 'facebook_marketplace' && c.publicado
      )
    );

    if (captacionFilter === 'sin_fb') return !hasFb;
    if (captacionFilter === 'con_observaciones') {
      return auditState === 'observaciones';
    }
    if (captacionFilter === 'sin_auditar') return auditState === 'sin_auditar';
    if (captacionFilter === 'pendiente_revision') {
      return pubState === 'pendiente_revision';
    }
    if (captacionFilter === 'publicada') return pubState === 'publicada';
    return true;
  });

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-700">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>
              {isBroker
                ? 'Consola de Broker Administrador y Auditoría'
                : 'Control de Captaciones y Difusión del Asesor'}
            </span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-navy-900">
            Panel Administrativo · {authUser.name}
          </h1>
          <p className="text-sm text-slate-600">
            {isBroker
              ? 'Audita las captaciones, enlaces de Facebook Marketplace y portales de franquicia de todo tu equipo.'
              : 'Lleva el control de tus captaciones en Facebook Marketplace, portal de franquicia, Instagram y atiende observaciones del Broker.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenChangePassword}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl bg-white border border-slate-200 hover:border-navy-900 text-navy-900 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
          >
            <KeyRound className="w-4 h-4 text-slate-600" />
            <span>Cambiar contraseña</span>
          </button>

          <button
            type="button"
            onClick={onOpenPublishForm}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition-colors whitespace-nowrap"
          >
            <PlusCircle className="w-4 h-4" />
            <span>Nueva Captación</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4 tabular-nums">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <p className="text-xs font-medium text-slate-500">
            {isBroker ? 'Captaciones Totales' : 'Mis Captaciones'}
          </p>
          <p className="font-display text-2xl font-bold text-navy-900 mt-1">
            {properties.length}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <p className="text-xs font-medium text-slate-500">
            En FB Marketplace
          </p>
          <p className="font-display text-2xl font-bold text-navy-900 mt-1">
            {fbMarketplaceCount}
            <span className="text-xs font-normal text-slate-400 ml-1">
              / {properties.length}
            </span>
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <p className="text-xs font-medium text-slate-500">
            En Portal Franquicia
          </p>
          <p className="font-display text-2xl font-bold text-navy-900 mt-1">
            {franchiseCount}
            <span className="text-xs font-normal text-slate-400 ml-1">
              / {properties.length}
            </span>
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <p className="text-xs font-medium text-slate-500">
            Consultas / Leads
          </p>
          <p className="font-display text-2xl font-bold text-emerald-700 mt-1">
            {totalConsultas}
          </p>
        </div>

        <div className="col-span-2 lg:col-span-1 bg-white rounded-2xl border border-slate-200 p-4">
          <p className="text-xs font-medium text-slate-500">
            Por Auditar / Obs.
          </p>
          <p className="font-display text-2xl font-bold text-amber-600 mt-1">
            {pendingAuditCount}
          </p>
        </div>
      </div>

      {/* Quick Daily Bs/USD Exchange Rate Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="text-xs sm:text-sm text-slate-700">
          <strong className="text-navy-900">
            Tasa oficial de la agencia (Bs/USD):
          </strong>{' '}
          <span className="font-mono font-bold text-emerald-700 tabular-nums">
            Bs. {(brandConfig.exchangeRate ?? 46.5).toFixed(2)}
          </span>{' '}
          <span className="text-xs text-slate-500">
            ({brandConfig.exchangeRateLabel || 'Referencial Bs/USD'}) · Se aplica en
            calculadora pública, fichas PDF y Solvens IA.
          </span>
        </div>

        {isBroker && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <input
              type="number"
              step="0.01"
              min="1"
              aria-label="Tasa Bs por USD de la agencia"
              value={customExchangeRate}
              onChange={(e) => setCustomExchangeRate(e.target.value)}
              className="w-28 min-h-[38px] px-3 py-1.5 text-xs font-mono font-bold tabular-nums bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
            />
            <input
              type="text"
              maxLength={40}
              aria-label="Etiqueta de la tasa"
              value={customExchangeRateLabel}
              onChange={(e) => setCustomExchangeRateLabel(e.target.value)}
              placeholder="Ej. Tasa BCV del día"
              className="w-40 min-h-[38px] px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
            />
            <button
              type="button"
              disabled={isSavingBrand}
              onClick={() => handleSaveBrand()}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-navy-900 hover:bg-navy-800 disabled:opacity-60 text-white text-xs font-semibold transition-colors"
            >
              {isSavingBrand ? 'Guardando...' : 'Actualizar tasa'}
            </button>
          </div>
        )}
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          role="status"
          className={`p-3.5 rounded-xl border text-xs sm:text-sm flex items-center gap-2.5 ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {feedback.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Navigation Tabs inside Admin Panel */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setSection('captaciones')}
          className={`inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors ${
            section === 'captaciones'
              ? 'bg-navy-900 text-white'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Building2 className="w-4 h-4" />
          <span>Control de Captaciones ({properties.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setSection('solvens')}
          className={`inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors ${
            section === 'solvens'
              ? 'bg-navy-900 text-white'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Bot className="w-4 h-4 text-emerald-500" />
          <span>Solvens IA (Copiloto)</span>
        </button>

        {isBroker && (
          <>
            <button
              type="button"
              onClick={() => setSection('equipo')}
              className={`inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors ${
                section === 'equipo'
                  ? 'bg-navy-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Users className="w-4 h-4" />
              <span>Asesores Inmobiliarios ({team.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setSection('marca')}
              className={`inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors ${
                section === 'marca'
                  ? 'bg-navy-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Palette className="w-4 h-4" />
              <span>Marca Blanca y Demo</span>
            </button>
          </>
        )}
      </div>

      {/* SECTION 1: Control de Captaciones, Canales y Auditoría */}
      {section === 'captaciones' && (
        <div className="space-y-4">
          {/* Filter Bar */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-200/70 rounded-xl">
              {(
                [
                  ['todas', 'Todas'],
                  ['sin_fb', 'Sin FB Marketplace'],
                  ['con_observaciones', 'Con observaciones'],
                  ['sin_auditar', 'Sin auditar'],
                  ['pendiente_revision', 'Por aprobar'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setCaptacionFilter(key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                    captacionFilter === key
                      ? 'bg-white text-navy-900 shadow-sm'
                      : 'text-slate-600 hover:text-navy-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isBroker && uniqueAdvisorNames.length > 0 && (
                <select
                  aria-label="Filtrar por asesor"
                  value={advisorFilter}
                  onChange={(e) => setAdvisorFilter(e.target.value)}
                  className="min-h-[38px] px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-xl text-navy-900 focus:outline-none focus:border-navy-900"
                >
                  <option value="todos">Todos los asesores</option>
                  {uniqueAdvisorNames.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              )}

              {isBroker && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isProcessingDemo !== null}
                    onClick={() => handleDemoAction('load')}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-navy-900 hover:bg-slate-100 py-2 px-3 rounded-xl bg-white border border-slate-200 transition-colors disabled:opacity-60"
                  >
                    {isProcessingDemo === 'load' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <FlaskConical className="w-3.5 h-3.5 text-emerald-600" />
                    )}
                    <span>
                      {demoCount > 0
                        ? 'Recargar demo (6)'
                        : 'Cargar datos de demostración'}
                    </span>
                  </button>

                  {demoCount > 0 && (
                    <button
                      type="button"
                      disabled={isProcessingDemo !== null}
                      onClick={() => handleDemoAction('clear')}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-50 py-2 px-3 rounded-xl bg-white border border-amber-200 transition-colors disabled:opacity-60"
                    >
                      {isProcessingDemo === 'clear' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Eraser className="w-3.5 h-3.5" />
                      )}
                      <span>Vaciar demo ({demoCount})</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {isLoading ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-12 flex items-center justify-center gap-2 text-sm text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Cargando captaciones...</span>
            </div>
          ) : properties.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 text-navy-900 flex items-center justify-center mx-auto">
                <Building2 className="w-6 h-6" />
              </div>
              <div className="space-y-1 max-w-md mx-auto">
                <p className="font-display text-base font-bold text-navy-900">
                  Vitrina limpia sin propiedades cargadas
                </p>
                <p className="text-xs sm:text-sm text-slate-600">
                  Publica la primera captación real de tu agencia o carga el
                  portafolio de demostración temporal para presentar la
                  plataforma a un cliente potencial.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={onOpenPublishForm}
                  className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-xl bg-navy-900 text-white text-xs sm:text-sm font-semibold"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>Publicar primera captación</span>
                </button>
                {isBroker && (
                  <button
                    type="button"
                    disabled={isProcessingDemo !== null}
                    onClick={() => handleDemoAction('load')}
                    className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-navy-900 text-xs sm:text-sm font-semibold"
                  >
                    {isProcessingDemo === 'load' ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <FlaskConical className="w-4 h-4 text-emerald-600" />
                    )}
                    <span>Cargar portafolio de demostración</span>
                  </button>
                )}
              </div>
            </div>
          ) : visibleProperties.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-3">
              <p className="text-sm font-semibold text-navy-900">
                No hay captaciones que coincidan con este filtro.
              </p>
              <button
                type="button"
                onClick={() => {
                  setCaptacionFilter('todas');
                  setAdvisorFilter('todos');
                }}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-navy-900 text-white text-xs font-semibold"
              >
                Ver todas las captaciones
              </button>
            </div>
          ) : (
            <div className="space-y-3.5">
              {visibleProperties.map((prop) => {
                const pubState = prop.estadoPublicacion ?? 'publicada';
                const audit = prop.auditoriaBroker;
                const cap = prop.captacionControl;
                const propConsultas =
                  cap?.canales.reduce(
                    (s, c) => s + (c.consultasRecibidas || 0),
                    0
                  ) ?? 0;

                return (
                  <div
                    key={prop.id}
                    className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4"
                  >
                    <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                      {/* Left Info */}
                      <div className="flex items-start gap-4 min-w-0">
                        <div className="w-24 sm:w-28 aspect-[4/3] rounded-xl overflow-hidden bg-slate-100 shrink-0 border border-slate-200">
                          <PropertyImage
                            src={prop.imagenUrl}
                            alt={prop.titulo}
                          />
                        </div>
                        <div className="min-w-0 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-mono font-semibold text-navy-900">
                              {prop.codigo}
                            </span>
                            {prop.isDemo && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-semibold text-amber-700">
                                  Demo
                                </span>
                              </>
                            )}
                            <span aria-hidden="true">·</span>
                            <span className="font-medium text-slate-600">
                              {prop.operacion} · {prop.ciudad}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-semibold text-navy-900">
                              {cap?.exclusividad ?? 'Exclusiva'} (
                              {cap?.porcentajeComision ??
                                (prop.operacion === 'Venta' ? 5 : 1)}
                              {prop.operacion === 'Venta' ? '%' : ' mes'})
                            </span>
                            <span aria-hidden="true">·</span>
                            {pubState === 'publicada' && (
                              <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Publicada
                              </span>
                            )}
                            {pubState === 'pendiente_revision' && (
                              <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                                <Clock className="w-3.5 h-3.5" />
                                Por aprobar
                              </span>
                            )}
                            {pubState === 'pausada' && (
                              <span className="inline-flex items-center gap-1 font-semibold text-slate-500">
                                <PauseCircle className="w-3.5 h-3.5" />
                                Pausada
                              </span>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => onInspectProperty(prop)}
                            className="font-display text-sm sm:text-base font-bold text-navy-900 hover:text-emerald-700 text-left line-clamp-1"
                          >
                            {prop.titulo}
                          </button>

                          <p className="text-xs text-slate-600 tabular-nums">
                            <strong className="text-navy-900">
                              ${prop.precioUsd.toLocaleString('en-US')} USD
                            </strong>{' '}
                            · {prop.urbanizacion} · Asesor: {prop.asesorNombre}{' '}
                            {cap?.propietarioNombre && (
                              <>
                                · Propietario:{' '}
                                <span className="font-medium text-slate-800">
                                  {cap.propietarioNombre}
                                </span>
                              </>
                            )}{' '}
                            ·{' '}
                            <strong className="text-emerald-700">
                              {propConsultas} consultas
                            </strong>
                            {(prop.galeriaUrls?.length ?? 1) > 1 && (
                              <> · {prop.galeriaUrls!.length} fotos</>
                            )}
                            {(prop.recaudosPrivados?.length ?? 0) > 0 && (
                              <> · {prop.recaudosPrivados!.length} recaudos</>
                            )}
                          </p>
                        </div>
                      </div>

                      {/* Right Audit Badge + Primary Actions */}
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setEditingProp(prop)}
                          className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-1.5 rounded-xl bg-white border border-slate-200 hover:border-navy-900 text-navy-900 text-xs font-semibold transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5 text-slate-600" />
                          <span>Editar</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setControlModalProp(prop);
                            setControlModalMode('canales');
                          }}
                          className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-1.5 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-semibold transition-colors"
                        >
                          <Share2 className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Canales y FB Marketplace</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleCopyMarketplaceQuick(prop)}
                          title="Copiar texto listo para pegar en Facebook Marketplace"
                          className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-navy-900 text-xs font-semibold transition-colors"
                        >
                          {copiedPropId === prop.id ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              <span className="text-emerald-700">Copiado</span>
                            </>
                          ) : (
                            <>
                              <ClipboardCopy className="w-3.5 h-3.5" />
                              <span>Copiar para FB</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          disabled={downloadingPdfId === prop.id}
                          onClick={() => handleDownloadPdfQuick(prop)}
                          title="Descargar Ficha PDF comercial sin datos sensibles"
                          className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:border-navy-900 disabled:opacity-60 text-navy-900 text-xs font-semibold transition-colors"
                        >
                          {downloadingPdfId === prop.id ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span>PDF...</span>
                            </>
                          ) : (
                            <>
                              <FileDown className="w-3.5 h-3.5" />
                              <span>Ficha PDF</span>
                            </>
                          )}
                        </button>

                        {isBroker && (
                          <button
                            type="button"
                            onClick={() => {
                              setControlModalProp(prop);
                              setControlModalMode('auditoria');
                            }}
                            className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors"
                          >
                            <ClipboardCheck className="w-3.5 h-3.5" />
                            <span>Auditar</span>
                          </button>
                        )}

                        {isBroker && pubState === 'publicada' && (
                          <button
                            type="button"
                            onClick={() =>
                              handleModerateProperty(
                                prop.id,
                                { estadoPublicacion: 'pausada' },
                                `Publicación ${prop.codigo} pausada.`
                              )
                            }
                            className="inline-flex items-center gap-1 min-h-[40px] px-2.5 py-1.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-semibold"
                          >
                            <PauseCircle className="w-3.5 h-3.5" />
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => handleDeleteProperty(prop.id)}
                          aria-label={
                            confirmDeleteId === prop.id
                              ? `Confirmar eliminación de ${prop.codigo}`
                              : `Eliminar ${prop.codigo}`
                          }
                          title={
                            confirmDeleteId === prop.id
                              ? 'Haz clic de nuevo para confirmar'
                              : 'Eliminar inmueble'
                          }
                          className={`inline-flex items-center justify-center gap-1 min-h-[40px] min-w-[40px] px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition-colors ${
                            confirmDeleteId === prop.id
                              ? 'bg-red-600 border-red-600 text-white hover:bg-red-700'
                              : 'border-red-200 text-red-700 hover:bg-red-50'
                          }`}
                        >
                          <Trash2 className="w-3.5 h-3.5 shrink-0" />
                          {confirmDeleteId === prop.id && (
                            <span>Confirmar</span>
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Channel Matrix Strip */}
                    <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        {CANALES_DIFUSION.map((meta) => {
                          const ch = cap?.canales.find(
                            (c) => c.canal === meta.id
                          );
                          const published = Boolean(ch?.publicado);
                          const verified = Boolean(ch?.verificadoPorBroker);
                          return (
                            <div
                              key={meta.id}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium border ${
                                published
                                  ? verified
                                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                    : 'bg-slate-100 border-slate-200 text-navy-900'
                                  : 'bg-white border-dashed border-slate-200 text-slate-400'
                              }`}
                            >
                              {published ? (
                                verified ? (
                                  <BadgeCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                ) : (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-navy-900 shrink-0" />
                                )
                              ) : (
                                <Minus className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                              )}
                              <span>{meta.shortLabel}</span>
                              {published && ch && ch.consultasRecibidas > 0 && (
                                <span className="font-mono text-[10px] opacity-75">
                                  ({ch.consultasRecibidas})
                                </span>
                              )}
                              {published && ch?.urlPublicacion && (
                                <a
                                  href={ch.urlPublicacion}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title={`Abrir publicación en ${meta.label}`}
                                  className="hover:text-emerald-700"
                                >
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {/* Broker Audit Status */}
                      <div className="text-xs shrink-0">
                        {audit?.estadoAuditoria === 'aprobada' && (
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            Auditoría aprobada
                          </span>
                        )}
                        {audit?.estadoAuditoria === 'observaciones' && (
                          <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Con observaciones
                          </span>
                        )}
                        {(!audit || audit.estadoAuditoria === 'sin_auditar') && (
                          <span className="inline-flex items-center gap-1 font-medium text-slate-500">
                            <Clock className="w-3.5 h-3.5" />
                            Pendiente auditoría Broker
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Show Broker Observation Inline if present */}
                    {audit?.estadoAuditoria === 'observaciones' &&
                      audit.observaciones && (
                        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-start gap-2">
                          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                          <p>
                            <strong>Observación del Broker:</strong>{' '}
                            {audit.observaciones}
                          </p>
                        </div>
                      )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SECTION 1B: Solvens IA (Broker & Asesor) */}
      {section === 'solvens' && (
        <SolvensCopilotPanel
          authToken={authToken}
          authUser={authUser}
          brandName={brandConfig.brandName}
          defaultExchangeRate={brandConfig.exchangeRate}
          properties={properties}
          onOpenAuditModal={
            isBroker
              ? (prop) => {
                  setControlModalProp(prop);
                  setControlModalMode('auditoria');
                }
              : undefined
          }
        />
      )}

      {/* SECTION 2: Equipo de Asesores (Broker Only) */}
      {section === 'equipo' && isBroker && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleCreateAdvisor}
            className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4 h-fit"
          >
            <div className="flex items-center gap-2">
              <UserPlus className="w-5 h-5 text-emerald-600" />
              <h2 className="font-display text-base font-bold text-navy-900">
                Registrar nuevo Asesor Inmobiliario
              </h2>
            </div>

            <div>
              <label
                htmlFor="adv-name"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Nombre y Apellido *
              </label>
              <input
                id="adv-name"
                type="text"
                required
                value={advName}
                onChange={(e) => setAdvName(e.target.value)}
                placeholder="Ej. Valeria Briceño"
                className="w-full min-h-[42px] px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
              />
            </div>

            <div>
              <label
                htmlFor="adv-email"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Correo electrónico *
              </label>
              <input
                id="adv-email"
                type="email"
                required
                value={advEmail}
                onChange={(e) => setAdvEmail(e.target.value)}
                placeholder="valeria@tuinmobiliaria.com"
                className="w-full min-h-[42px] px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="adv-phone"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  WhatsApp (58...)
                </label>
                <input
                  id="adv-phone"
                  type="text"
                  inputMode="tel"
                  value={advPhone}
                  onChange={(e) => setAdvPhone(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
                />
              </div>

              <div>
                <label
                  htmlFor="adv-city"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Ciudad
                </label>
                <select
                  id="adv-city"
                  value={advCity}
                  onChange={(e) => setAdvCity(e.target.value as Ciudad)}
                  className="w-full min-h-[42px] px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
                >
                  {CIUDADES_VENEZUELA.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                  <option value="__otra__">Otra ciudad...</option>
                </select>
                {advCity === '__otra__' && (
                  <input
                    type="text"
                    required
                    value={advCityCustom}
                    onChange={(e) => setAdvCityCustom(e.target.value)}
                    placeholder="Ej. Mérida"
                    className="mt-2 w-full min-h-[40px] px-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
                  />
                )}
              </div>
            </div>

            <div>
              <label
                htmlFor="adv-pass"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Contraseña inicial (mín. 8 caracteres) *
              </label>
              <input
                id="adv-pass"
                type="password"
                required
                minLength={8}
                value={advPassword}
                onChange={(e) => setAdvPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full min-h-[42px] px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
              />
            </div>

            <button
              type="submit"
              disabled={isCreatingAdvisor}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-navy-900 hover:bg-navy-800 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              {isCreatingAdvisor ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Registrando...</span>
                </>
              ) : (
                <>
                  <UserPlus className="w-4 h-4 text-emerald-400" />
                  <span>Crear cuenta de Asesor</span>
                </>
              )}
            </button>
          </form>

          <div className="lg:col-span-7 space-y-3">
            <h2 className="font-display text-base font-bold text-navy-900">
              Cuentas con acceso al sistema
            </h2>

            {issuedRecovery && (
              <div className="p-4 rounded-2xl bg-navy-900 text-white space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs text-emerald-300 font-semibold">
                      Código temporal de recuperación (válido 30 min · un solo
                      uso)
                    </p>
                    <p className="text-sm font-bold mt-0.5">
                      {issuedRecovery.advisorName} ({issuedRecovery.advisorEmail})
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIssuedRecovery(null)}
                    className="text-xs text-slate-300 hover:text-white underline"
                  >
                    Ocultar
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-3.5 py-2 rounded-xl bg-white/10 font-mono text-base font-bold tracking-widest text-emerald-300">
                    {issuedRecovery.code}
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(issuedRecovery.code);
                      setIssuedRecovery((prev) =>
                        prev ? { ...prev, copied: true } : null
                      );
                    }}
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold"
                  >
                    {issuedRecovery.copied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Copiado</span>
                      </>
                    ) : (
                      <>
                        <ClipboardCopy className="w-3.5 h-3.5" />
                        <span>Copiar código</span>
                      </>
                    )}
                  </button>
                  <a
                    href={`https://wa.me/${issuedRecovery.advisorPhone.replace(/\D/g, '') || '584142880140'}?text=${encodeURIComponent(
                      `Hola ${issuedRecovery.advisorName}, tu código temporal de recuperación para ${brandConfig.brandName} es: ${issuedRecovery.code} (válido por 30 minutos). Úsalo en "¿Olvidaste tu contraseña?".`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>Enviar por WhatsApp</span>
                  </a>
                </div>
              </div>
            )}

            <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
              {team.map((member) => (
                <div
                  key={member.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-sm font-bold text-navy-900">
                        {member.name}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="text-xs font-semibold text-emerald-700">
                        {member.role === 'broker' ? 'Broker Admin' : 'Asesor'}
                      </span>
                      {member.mustChangePassword && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-xs font-semibold text-amber-700">
                            Clave temporal pendiente
                          </span>
                        </>
                      )}
                      {!member.active && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-xs font-semibold text-red-600">
                            Suspendido
                          </span>
                        </>
                      )}
                    </div>
                    <p className="text-xs text-slate-500">
                      {member.email} · {member.city} · WhatsApp +{member.phone}
                    </p>
                  </div>

                  {member.id !== authUser.id && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {member.active && (
                        <button
                          type="button"
                          disabled={issuingRecoveryId === member.id}
                          onClick={() => handleIssueRecoveryCode(member)}
                          className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 text-navy-900 hover:bg-slate-50 transition-colors"
                        >
                          {issuingRecoveryId === member.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <KeyRound className="w-3.5 h-3.5 text-slate-600" />
                          )}
                          <span>Código recuperación</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleToggleAdvisorActive(member)}
                        className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                          member.active
                            ? 'border-amber-200 text-amber-800 hover:bg-amber-50'
                            : 'border-emerald-200 text-emerald-800 hover:bg-emerald-50'
                        }`}
                      >
                        {member.active ? (
                          <>
                            <UserX className="w-3.5 h-3.5" />
                            <span>Suspender</span>
                          </>
                        ) : (
                          <>
                            <UserCheck className="w-3.5 h-3.5" />
                            <span>Reactivar</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SECTION 3: Estudio Marca Blanca Llave en Mano & Herramienta de Demostración (Broker Only) */}
      {section === 'marca' && isBroker && (
        <div className="space-y-6">
          {/* Herramienta de Demostración para Clientes Potenciales */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <FlaskConical className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-base font-bold text-navy-900">
                    Herramienta de Demostración para Clientes
                  </h2>
                  <span className="text-xs font-semibold text-slate-500 tabular-nums">
                    · {demoCount} de demostración · {realCount} reales
                  </span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">
                  Carga 6 propiedades de muestra verificadas cuando estés
                  presentando la plataforma a un prospecto, y vacíalas con un
                  clic al terminar sin tocar tus captaciones reales.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                disabled={isProcessingDemo !== null}
                onClick={() => handleDemoAction('load')}
                className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold transition-colors"
              >
                {isProcessingDemo === 'load' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FlaskConical className="w-4 h-4" />
                )}
                <span>
                  {demoCount > 0
                    ? 'Recargar portafolio demo'
                    : 'Cargar datos de demostración'}
                </span>
              </button>

              <button
                type="button"
                disabled={demoCount === 0 || isProcessingDemo !== null}
                onClick={() => handleDemoAction('clear')}
                className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-xl border border-amber-200 bg-amber-50/70 hover:bg-amber-100 disabled:opacity-45 text-amber-900 text-xs font-semibold transition-colors"
              >
                {isProcessingDemo === 'clear' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Eraser className="w-4 h-4" />
                )}
                <span>Vaciar demostración ({demoCount})</span>
              </button>

              {realCount > 0 && (
                <button
                  type="button"
                  disabled={isProcessingDemo !== null}
                  onClick={() => handleDemoAction('clear_all')}
                  className={`inline-flex items-center gap-2 min-h-[42px] px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                    confirmClearAll
                      ? 'border-red-600 bg-red-600 text-white'
                      : 'border-slate-200 bg-white hover:bg-red-50 text-red-700'
                  }`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>
                    {confirmClearAll
                      ? 'Confirmar vaciar TODO'
                      : 'Vaciar todo el catálogo'}
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* Estudio Completo de Marca Blanca Llave en Mano */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Palette className="w-5 h-5 text-emerald-600 shrink-0" />
                  <h2 className="font-display text-base sm:text-lg font-bold text-navy-900">
                    Estudio Marca Blanca Llave en Mano
                  </h2>
                  <span className="text-xs font-semibold text-emerald-700">
                    · {WHITE_LABEL_PACKAGE.priceLabel}
                  </span>
                </div>
                <p className="text-xs text-slate-500">
                  Personaliza logotipo, paleta de colores, textos de portada,
                  datos de contacto y el sello de las fichas PDF de cualquier
                  agencia inmobiliaria en tiempo real.
                </p>
              </div>
              <label className="inline-flex items-center gap-2.5 text-xs sm:text-sm font-medium text-navy-900 cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={brandConfig.autoApproveAdvisors}
                  onChange={(e) =>
                    handleSaveBrand({ autoApproveAdvisors: e.target.checked })
                  }
                  className="w-4 h-4 accent-emerald-600"
                />
                <span>Auto-aprobar propiedades de asesores</span>
              </label>
            </div>

            {/* Sub-block 1: Logo & Live Color Theme */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Logo uploader + preview */}
              <div className="lg:col-span-5 space-y-3">
                <span className="block text-xs font-semibold text-slate-700">
                  Logotipo corporativo (Web + Ficha PDF)
                </span>
                <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-3">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div
                      style={{ backgroundColor: customPrimaryColor }}
                      className="h-16 rounded-xl flex items-center justify-center px-3 border border-black/10"
                    >
                      {customLogoUrl ? (
                        <img
                          src={customLogoUrl}
                          alt="Vista previa logo sobre fondo oscuro"
                          referrerPolicy="no-referrer"
                          className="max-h-11 max-w-full object-contain"
                        />
                      ) : (
                        <span className="text-[11px] font-semibold text-white/80 text-center">
                          Sin logo aún
                        </span>
                      )}
                    </div>
                    <div className="h-16 rounded-xl bg-white flex items-center justify-center px-3 border border-slate-200">
                      {customLogoUrl ? (
                        <img
                          src={customLogoUrl}
                          alt="Vista previa logo sobre fondo claro"
                          referrerPolicy="no-referrer"
                          className="max-h-11 max-w-full object-contain"
                        />
                      ) : (
                        <span className="text-[11px] font-semibold text-slate-400 text-center">
                          Vista PDF
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-semibold cursor-pointer transition-colors">
                      {isUploadingLogo ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Upload className="w-3.5 h-3.5" />
                      )}
                      <span>Subir logo (PNG/JPG)</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handleLogoFileUpload}
                        className="sr-only"
                      />
                    </label>
                    {customLogoUrl && (
                      <button
                        type="button"
                        onClick={() => setCustomLogoUrl('')}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-red-50 text-xs font-semibold text-red-700 transition-colors"
                      >
                        Quitar logo
                      </button>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="brand-logo-url"
                      className="block text-[11px] font-medium text-slate-500 mb-1"
                    >
                      O pega la URL directa del logo (https://...)
                    </label>
                    <input
                      id="brand-logo-url"
                      type="url"
                      value={customLogoUrl}
                      onChange={(e) => setCustomLogoUrl(e.target.value)}
                      placeholder="https://tuinmobiliaria.com/logo.png"
                      className="w-full min-h-[38px] px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-navy-900"
                    />
                  </div>
                </div>
              </div>

              {/* Color Presets + Custom Pickers */}
              <div className="lg:col-span-7 space-y-3">
                <span className="block text-xs font-semibold text-slate-700">
                  Paleta de colores de la agencia
                </span>
                <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-4">
                  <div className="flex flex-wrap gap-2">
                    {BRAND_COLOR_PRESETS.map((preset) => {
                      const active =
                        customPrimaryColor === preset.primaryColor &&
                        customAccentColor === preset.accentColor;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            setCustomPrimaryColor(preset.primaryColor);
                            setCustomAccentColor(preset.accentColor);
                          }}
                          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                            active
                              ? 'bg-white border-navy-900 text-navy-900 shadow-sm'
                              : 'bg-white/70 border-slate-200 text-slate-700 hover:bg-white'
                          }`}
                        >
                          <span className="inline-flex items-center gap-1 shrink-0">
                            <span
                              style={{ backgroundColor: preset.primaryColor }}
                              className="w-3.5 h-3.5 rounded border border-black/15"
                            />
                            <span
                              style={{ backgroundColor: preset.accentColor }}
                              className="w-3.5 h-3.5 rounded border border-black/15"
                            />
                          </span>
                          <span>{preset.name}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="brand-primary-color"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Color primario (Cabecera y Portada)
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          id="brand-primary-color"
                          type="color"
                          value={normalizeHexColor(
                            customPrimaryColor,
                            DEFAULT_PRIMARY_COLOR
                          )}
                          onChange={(e) =>
                            setCustomPrimaryColor(e.target.value.toUpperCase())
                          }
                          className="w-11 h-10 p-1 rounded-xl border border-slate-200 bg-white cursor-pointer shrink-0"
                        />
                        <input
                          type="text"
                          value={customPrimaryColor}
                          onChange={(e) =>
                            setCustomPrimaryColor(e.target.value.toUpperCase())
                          }
                          maxLength={7}
                          className="w-full min-h-[40px] px-3 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-navy-900"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="brand-accent-color"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Color de acento (Botones y Sellos)
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          id="brand-accent-color"
                          type="color"
                          value={normalizeHexColor(
                            customAccentColor,
                            DEFAULT_ACCENT_COLOR
                          )}
                          onChange={(e) =>
                            setCustomAccentColor(e.target.value.toUpperCase())
                          }
                          className="w-11 h-10 p-1 rounded-xl border border-slate-200 bg-white cursor-pointer shrink-0"
                        />
                        <input
                          type="text"
                          value={customAccentColor}
                          onChange={(e) =>
                            setCustomAccentColor(e.target.value.toUpperCase())
                          }
                          maxLength={7}
                          className="w-full min-h-[40px] px-3 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-navy-900"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Sub-block 2: Agency Name, Copy & Hero */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 pt-2 border-t border-slate-100">
              <div className="md:col-span-4">
                <label
                  htmlFor="custom-brand-input"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Nombre de la inmobiliaria *
                </label>
                <input
                  id="custom-brand-input"
                  type="text"
                  value={customBrandName}
                  onChange={(e) => setCustomBrandName(e.target.value)}
                  placeholder="Ej. Grupo Inmobiliario Ávila"
                  className="w-full min-h-[42px] px-3.5 py-2 text-sm font-semibold bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
                />
              </div>

              <div className="md:col-span-8">
                <label
                  htmlFor="custom-tagline-input"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Titular principal del catálogo
                </label>
                <input
                  id="custom-tagline-input"
                  type="text"
                  value={customTagline}
                  onChange={(e) => setCustomTagline(e.target.value)}
                  className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
                />
              </div>

              <div className="md:col-span-7">
                <label
                  htmlFor="custom-hero-desc"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Subtítulo descriptivo de portada
                </label>
                <input
                  id="custom-hero-desc"
                  type="text"
                  value={customHeroDescription}
                  onChange={(e) => setCustomHeroDescription(e.target.value)}
                  placeholder="Filtra propiedades con planta eléctrica, pozo de agua, fibra óptica y catastro al día..."
                  className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
                />
              </div>

              <div className="md:col-span-5">
                <label
                  htmlFor="custom-footer-note"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Nota institucional / Pie de ficha PDF
                </label>
                <input
                  id="custom-footer-note"
                  type="text"
                  value={customFooterNote}
                  onChange={(e) => setCustomFooterNote(e.target.value)}
                  placeholder="Ej. Miembro Cámara Inmobiliaria · RIF J-00000000-0"
                  className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
                />
              </div>
            </div>

            {/* Sub-block 3: Corporate Contact & Socials */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2 border-t border-slate-100">
              <div>
                <label
                  htmlFor="commercial-whatsapp"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  WhatsApp comercial (58...)
                </label>
                <input
                  id="commercial-whatsapp"
                  type="text"
                  inputMode="tel"
                  value={customContactWhatsapp}
                  onChange={(e) => setCustomContactWhatsapp(e.target.value)}
                  placeholder="584142880140"
                  className="w-full min-h-[42px] px-3.5 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
                />
              </div>

              <div>
                <label
                  htmlFor="brand-email"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Correo corporativo
                </label>
                <input
                  id="brand-email"
                  type="email"
                  value={customContactEmail}
                  onChange={(e) => setCustomContactEmail(e.target.value)}
                  placeholder="contacto@tuagencia.com"
                  className="w-full min-h-[42px] px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
                />
              </div>

              <div>
                <label
                  htmlFor="brand-website"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Sitio web / Portal propio
                </label>
                <input
                  id="brand-website"
                  type="text"
                  value={customWebsiteUrl}
                  onChange={(e) => setCustomWebsiteUrl(e.target.value)}
                  placeholder="https://tuagencia.com"
                  className="w-full min-h-[42px] px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
                />
              </div>

              <div>
                <label
                  htmlFor="brand-instagram"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Instagram de la agencia
                </label>
                <input
                  id="brand-instagram"
                  type="text"
                  value={customInstagram}
                  onChange={(e) => setCustomInstagram(e.target.value)}
                  placeholder="@tuagencia.ve"
                  className="w-full min-h-[42px] px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-4">
                <label
                  htmlFor="brand-address"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Dirección / Sede física o cobertura
                </label>
                <input
                  id="brand-address"
                  type="text"
                  value={customOfficeAddress}
                  onChange={(e) => setCustomOfficeAddress(e.target.value)}
                  placeholder="Ej. Av. Francisco de Miranda, Chacao · Caracas"
                  className="w-full min-h-[42px] px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-4">
                <label
                  htmlFor="brand-custom-domain"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Dominio propio Llave en Mano (sin ?oficina=)
                </label>
                <input
                  id="brand-custom-domain"
                  type="text"
                  value={customDomain}
                  onChange={(e) => setCustomDomain(e.target.value)}
                  placeholder="Ej. catalogo.tuagencia.com"
                  className="w-full min-h-[42px] px-3.5 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
                />
              </div>

              <div className="sm:col-span-1 lg:col-span-2">
                <label
                  htmlFor="brand-exchange-rate"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Tasa Bs/USD
                </label>
                <input
                  id="brand-exchange-rate"
                  type="number"
                  step="0.01"
                  min="1"
                  value={customExchangeRate}
                  onChange={(e) => setCustomExchangeRate(e.target.value)}
                  placeholder="46.50"
                  className="w-full min-h-[42px] px-3.5 py-2 text-xs font-mono font-bold tabular-nums bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
                />
              </div>

              <div className="sm:col-span-1 lg:col-span-2">
                <label
                  htmlFor="brand-exchange-label"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Etiqueta de tasa
                </label>
                <input
                  id="brand-exchange-label"
                  type="text"
                  maxLength={40}
                  value={customExchangeRateLabel}
                  onChange={(e) => setCustomExchangeRateLabel(e.target.value)}
                  placeholder="Tasa BCV del día"
                  className="w-full min-h-[42px] px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-12 flex justify-end pt-1">
                <button
                  type="button"
                  disabled={isSavingBrand}
                  onClick={() => handleSaveBrand()}
                  className="w-full sm:w-auto min-h-[44px] px-6 py-2.5 rounded-xl bg-navy-900 hover:bg-navy-800 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold transition-colors"
                >
                  {isSavingBrand
                    ? 'Aplicando marca...'
                    : 'Guardar Marca Blanca en toda la plataforma'}
                </button>
              </div>
            </div>
          </div>

          {/* Separación por Cliente y Camino a Supabase */}
          <div className="bg-navy-900 text-white rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <Database className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h2 className="font-display text-base font-bold">
                    Dominio Propio, Aislamiento por Agencia y Respaldo BYO
                  </h2>
                  <p className="text-xs text-slate-300 leading-relaxed max-w-2xl">
                    {brandConfig.customDomain ? (
                      <>
                        Dominio limpio configurado:{' '}
                        <span className="font-mono text-emerald-300 font-semibold">
                          https://{brandConfig.customDomain}
                        </span>{' '}
                        (al apuntar el DNS/CNAME, el sistema detecta esta
                        inmobiliaria automáticamente sin mostrar{' '}
                        <span className="font-mono">?oficina=</span>).
                      </>
                    ) : (
                      <>
                        Esta agencia responde por subdominio limpio{' '}
                        <span className="font-mono text-emerald-300 font-semibold">
                          {activeTenantSlug}.tudominio.com
                        </span>{' '}
                        o parámetro temporal{' '}
                        <span className="font-mono text-emerald-300 font-semibold">
                          ?oficina={activeTenantSlug}
                        </span>
                        . Configura arriba el dominio propio del cliente o
                        descarga el respaldo JSON portable para su entorno BYO
                        Supabase.
                      </>
                    )}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={handleCopyTenantUrl}
                  className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white transition-colors"
                >
                  {copiedTenantLink ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-400" />
                      <span>Enlace copiado</span>
                    </>
                  ) : (
                    <>
                      <ClipboardCopy className="w-4 h-4 text-emerald-400" />
                      <span>Copiar enlace público</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={isExportingSnapshot}
                  onClick={handleExportSnapshot}
                  className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-xs font-semibold text-white transition-colors"
                >
                  {isExportingSnapshot ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Exportando...</span>
                    </>
                  ) : (
                    <>
                      <Download className="w-4 h-4" />
                      <span>Exportar respaldo JSON</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Captacion Control & Broker Audit Modal */}
      <CaptacionControlModal
        property={controlModalProp}
        authToken={authToken}
        authUser={authUser}
        team={team}
        brandName={brandConfig.brandName}
        brandConfig={brandConfig}
        initialMode={controlModalMode}
        onClose={() => setControlModalProp(null)}
        onUpdated={(updatedProp, publicProps) => {
          setProperties((prev) =>
            prev.map((p) => (p.id === updatedProp.id ? updatedProp : p))
          );
          setControlModalProp(updatedProp);
          if (publicProps) {
            onPublicCatalogUpdated(publicProps);
          }
        }}
      />

      {/* Full Property Edit Modal */}
      <PropertyEditModal
        property={editingProp}
        authToken={authToken}
        onClose={() => setEditingProp(null)}
        onUpdated={(updatedProp, publicProps) => {
          setProperties((prev) =>
            prev.map((p) => (p.id === updatedProp.id ? updatedProp : p))
          );
          setEditingProp(updatedProp);
          if (publicProps) {
            onPublicCatalogUpdated(publicProps);
          }
        }}
      />
    </div>
  );
}
