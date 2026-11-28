import { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BadgeCheck,
  Bot,
  Check,
  CheckCircle2,
  ClipboardCopy,
  ExternalLink,
  FileDown,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  X,
} from 'lucide-react';
import { CANALES_DIFUSION, formatMarketplaceCopy } from '../data/channels';
import type {
  AuthUser,
  BrandConfig,
  CanalId,
  CanalPublicacion,
  EstadoAuditoria,
  EstadoPublicacion,
  Property,
  TipoExclusividad,
} from '../types/property';
import { apiFetch } from '../utils/apiClient';
import { PropertyVaultSection } from './PropertyVaultSection';

interface CaptacionControlModalProps {
  property: Property | null;
  authToken: string;
  authUser: AuthUser;
  team: AuthUser[];
  brandName?: string;
  brandConfig?: BrandConfig;
  initialMode?: 'canales' | 'auditoria';
  onClose: () => void;
  onUpdated: (updated: Property, publicProperties?: Property[]) => void;
}

function buildChannelsFromProperty(prop: Property): CanalPublicacion[] {
  const existing = prop.captacionControl?.canales ?? [];
  return CANALES_DIFUSION.map((meta) => {
    const found = existing.find((c) => c.canal === meta.id);
    return (
      found ?? {
        canal: meta.id,
        publicado: false,
        urlPublicacion: '',
        fechaPublicacion: '',
        consultasRecibidas: 0,
        verificadoPorBroker: false,
      }
    );
  });
}

export function CaptacionControlModal({
  property,
  authToken,
  authUser,
  team,
  brandName = 'CatastraVE',
  brandConfig,
  initialMode = 'canales',
  onClose,
  onUpdated,
}: CaptacionControlModalProps) {
  const isBroker = authUser.role === 'broker';
  const [mode, setMode] = useState<'canales' | 'auditoria'>(
    isBroker ? initialMode : 'canales'
  );

  const [canales, setCanales] = useState<CanalPublicacion[]>([]);
  const [exclusividad, setExclusividad] =
    useState<TipoExclusividad>('Exclusiva');
  const [porcentajeComision, setPorcentajeComision] = useState('5');
  const [propietarioNombre, setPropietarioNombre] = useState('');
  const [propietarioTelefono, setPropietarioTelefono] = useState('');

  // Broker Audit Fields
  const [estadoAuditoria, setEstadoAuditoria] =
    useState<EstadoAuditoria>('aprobada');
  const [observaciones, setObservaciones] = useState('');
  const [documentosVerificados, setDocumentosVerificados] = useState(true);
  const [estadoPublicacion, setEstadoPublicacion] =
    useState<EstadoPublicacion>('publicada');
  const [verifiedChannels, setVerifiedChannels] = useState<CanalId[]>([]);
  const [assignToAdvisorId, setAssignToAdvisorId] = useState('');

  const [copiedMarketplace, setCopiedMarketplace] = useState(false);
  const [includeContactInPdf, setIncludeContactInPdf] = useState(true);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isRunningPreAudit, setIsRunningPreAudit] = useState(false);
  const [preAuditResult, setPreAuditResult] = useState<{
    veredicto: 'aprobada' | 'observaciones';
    puntajeCalidad: number;
    hallazgos: string[];
    observacionesSugeridas: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!property) return;
    setMode(isBroker ? initialMode : 'canales');
    const builtChannels = buildChannelsFromProperty(property);
    setCanales(builtChannels);
    setExclusividad(property.captacionControl?.exclusividad ?? 'Exclusiva');
    setPorcentajeComision(
      String(
        property.captacionControl?.porcentajeComision ??
          (property.operacion === 'Venta' ? 5 : 1)
      )
    );
    setPropietarioNombre(
      property.captacionControl?.propietarioNombre ?? ''
    );
    setPropietarioTelefono(
      property.captacionControl?.propietarioTelefono ?? ''
    );

    setEstadoAuditoria(
      property.auditoriaBroker?.estadoAuditoria ?? 'sin_auditar'
    );
    setObservaciones(property.auditoriaBroker?.observaciones ?? '');
    setDocumentosVerificados(property.documentosVerificados);
    setEstadoPublicacion(property.estadoPublicacion ?? 'publicada');
    setVerifiedChannels(
      builtChannels.filter((c) => c.verificadoPorBroker).map((c) => c.canal)
    );
    setAssignToAdvisorId(property.ownerId ?? '');
    setPreAuditResult(null);
    setError(null);
    setSuccessMsg(null);
  }, [property, isBroker, initialMode]);

  useEffect(() => {
    if (!property) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onEsc);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onEsc);
      document.body.style.overflow = '';
    };
  }, [property, onClose]);

  if (!property) return null;

  const updateChannel = (
    canalId: CanalId,
    patch: Partial<CanalPublicacion>
  ) => {
    setCanales((prev) =>
      prev.map((ch) => (ch.canal === canalId ? { ...ch, ...patch } : ch))
    );
  };

  const handleCopyMarketplace = async () => {
    const text = formatMarketplaceCopy(property);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMarketplace(true);
      setTimeout(() => setCopiedMarketplace(false), 2500);
    } catch {
      setError('No se pudo copiar al portapapeles automáticamente.');
    }
  };

  const handleDownloadPdf = async () => {
    setError(null);
    setSuccessMsg(null);
    setIsDownloadingPdf(true);
    try {
      const { generatePropertyPdf } = await import(
        '../utils/generatePropertyPdf'
      );
      await generatePropertyPdf(property, {
        brandName: brandConfig?.brandName || brandName,
        brandConfig,
        exchangeRate:
          brandConfig?.exchangeRate && brandConfig.exchangeRate > 0
            ? brandConfig.exchangeRate
            : 46.5,
        includeAdvisorContact: includeContactInPdf,
      });
      setSuccessMsg(
        includeContactInPdf
          ? 'Ficha PDF descargada con tu contacto (sin datos del propietario ni comisiones).'
          : 'Ficha PDF blanca (MLS / colegas) descargada sin teléfono directo ni datos sensibles.'
      );
    } catch {
      setError('No se pudo generar la ficha PDF.');
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const handleSaveChannels = async () => {
    setError(null);
    setSuccessMsg(null);
    setIsSaving(true);
    try {
      const data = await apiFetch<{ property?: Property }>(
        `/api/properties/${property.id}/channels`,
        {
          method: 'PATCH',
          token: authToken,
          body: JSON.stringify({
            exclusividad,
            porcentajeComision: Number(porcentajeComision) || 5,
            propietarioNombre,
            propietarioTelefono,
            canales,
          }),
        }
      );
      if (!data.property) {
        throw new Error('No se pudieron guardar los canales.');
      }
      onUpdated(data.property);
      setCanales(buildChannelsFromProperty(data.property));
      setSuccessMsg(
        'Canales de publicación y datos de captación actualizados correctamente.'
      );
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Error al guardar cambios.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleSubmitAudit = async () => {
    setError(null);
    setSuccessMsg(null);
    setIsSaving(true);
    try {
      const data = await apiFetch<{
        property?: Property;
        publicProperties?: Property[];
      }>(`/api/properties/${property.id}/audit`, {
        method: 'POST',
        token: authToken,
        body: JSON.stringify({
          estadoAuditoria,
          observaciones,
          documentosVerificados,
          estadoPublicacion,
          verifiedChannels,
          assignToAdvisorId:
            assignToAdvisorId && assignToAdvisorId !== property.ownerId
              ? assignToAdvisorId
              : undefined,
        }),
      });
      if (!data.property) {
        throw new Error('No se pudo registrar la auditoría.');
      }
      onUpdated(data.property, data.publicProperties);
      setSuccessMsg('Auditoría del Broker registrada y notificada.');
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Error al guardar auditoría.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleRunPreAudit = async () => {
    setError(null);
    setSuccessMsg(null);
    setIsRunningPreAudit(true);
    try {
      const data = await apiFetch<{
        audit?: {
          veredicto: 'aprobada' | 'observaciones';
          puntajeCalidad: number;
          hallazgos: string[];
          observacionesSugeridas: string;
        };
      }>('/api/ai/copilot', {
        method: 'POST',
        token: authToken,
        body: JSON.stringify({
          mode: 'broker_preaudit',
          propertyId: property.id,
        }),
      });
      if (!data.audit) {
        throw new Error('Solvens IA no pudo completar la pre-auditoría.');
      }
      setPreAuditResult(data.audit);
      setEstadoAuditoria(data.audit.veredicto);
      setObservaciones(data.audit.observacionesSugeridas);
      setSuccessMsg(
        `Solvens IA evaluó la captación con ${data.audit.puntajeCalidad}/100 y prellenó el dictamen.`
      );
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Error ejecutando pre-auditoría con Solvens IA.'
      );
    } finally {
      setIsRunningPreAudit(false);
    }
  };

  const toggleBrokerVerifiedChannel = (canalId: CanalId) => {
    setVerifiedChannels((prev) =>
      prev.includes(canalId)
        ? prev.filter((c) => c !== canalId)
        : [...prev, canalId]
    );
  };

  const totalConsultas = canales.reduce(
    (sum, c) => sum + (c.consultasRecibidas || 0),
    0
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-navy-950/70 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="captacion-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[94dvh] sm:max-h-[90vh] bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 bg-navy-900 text-white border-b border-white/10 flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-emerald-300 font-mono">
              <span>{property.codigo}</span>
              <span>·</span>
              <span>
                {property.urbanizacion}, {property.ciudad}
              </span>
            </div>
            <h2
              id="captacion-modal-title"
              className="font-display text-base sm:text-lg font-bold truncate mt-0.5"
            >
              Control de Captación y Difusión
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar panel de captación"
            className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switcher + Quick Copy FB Marketplace */}
        <div className="px-4 sm:px-6 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-1.5 p-1 bg-slate-200/70 rounded-xl">
            <button
              type="button"
              onClick={() => setMode('canales')}
              className={`px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors ${
                mode === 'canales'
                  ? 'bg-white text-navy-900 shadow-sm'
                  : 'text-slate-600 hover:text-navy-900'
              }`}
            >
              Canales y Facebook Marketplace
            </button>
            {isBroker && (
              <button
                type="button"
                onClick={() => setMode('auditoria')}
                className={`px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors ${
                  mode === 'auditoria'
                    ? 'bg-navy-900 text-white shadow-sm'
                    : 'text-slate-600 hover:text-navy-900'
                }`}
              >
                Dictamen de Auditoría Broker
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label
              title="Desmarca esta opción para generar una ficha limpia sin tu teléfono y compartirla con colegas MLS"
              className="inline-flex items-center gap-2 min-h-[40px] px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-medium text-slate-700 cursor-pointer select-none"
            >
              <input
                type="checkbox"
                checked={includeContactInPdf}
                onChange={(e) => setIncludeContactInPdf(e.target.checked)}
                className="w-3.5 h-3.5 accent-emerald-600"
              />
              <span>Incluir mi WhatsApp</span>
            </label>

            <button
              type="button"
              disabled={isDownloadingPdf}
              onClick={handleDownloadPdf}
              title="Descargar Ficha PDF comercial sin datos del propietario ni comisiones"
              className="inline-flex items-center gap-2 min-h-[40px] px-3.5 py-1.5 rounded-xl bg-navy-900 hover:bg-navy-800 disabled:opacity-60 text-xs font-semibold text-white transition-colors"
            >
              {isDownloadingPdf ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Generando PDF...</span>
                </>
              ) : (
                <>
                  <FileDown className="w-4 h-4 text-emerald-400" />
                  <span>Ficha PDF</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleCopyMarketplace}
              className="inline-flex items-center gap-2 min-h-[40px] px-3.5 py-1.5 rounded-xl bg-white border border-slate-300 hover:border-navy-900 text-xs font-semibold text-navy-900 transition-colors"
            >
              {copiedMarketplace ? (
                <>
                  <Check className="w-4 h-4 text-emerald-600" />
                  <span className="text-emerald-700">
                    Ficha copiada para FB Marketplace
                  </span>
                </>
              ) : (
                <>
                  <ClipboardCopy className="w-4 h-4 text-slate-600" />
                  <span>Copiar para FB Marketplace</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="overflow-y-auto flex-1 p-4 sm:p-6 space-y-6">
          {error && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs sm:text-sm flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {successMsg && (
            <div
              role="status"
              className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs sm:text-sm flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Broker Observation Banner (visible to Advisor & Broker) */}
          {property.auditoriaBroker?.estadoAuditoria === 'observaciones' &&
            property.auditoriaBroker.observaciones && (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-xs sm:text-sm space-y-1">
                <p className="font-bold">
                  Observaciones de Auditoría del Broker (
                  {property.auditoriaBroker.fechaUltimaAuditoria}):
                </p>
                <p>{property.auditoriaBroker.observaciones}</p>
              </div>
            )}

          {mode === 'canales' ? (
            <>
              {/* Private Captacion Metadata */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-sm sm:text-base font-bold text-navy-900">
                    Datos privados de la captación
                  </h3>
                  <span className="text-xs font-medium text-slate-500 tabular-nums">
                    Consultas totales: <strong className="text-navy-900">{totalConsultas}</strong>
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label
                      htmlFor="cap-excl"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Exclusividad
                    </label>
                    <select
                      id="cap-excl"
                      value={exclusividad}
                      onChange={(e) =>
                        setExclusividad(e.target.value as TipoExclusividad)
                      }
                      className="w-full min-h-[42px] px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
                    >
                      <option value="Exclusiva">Exclusiva</option>
                      <option value="Compartida">Compartida (MLS)</option>
                      <option value="Abierta">Abierta</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="cap-com"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Comisión ({property.operacion === 'Venta' ? '%' : 'meses'})
                    </label>
                    <input
                      id="cap-com"
                      type="number"
                      step="0.5"
                      min="0.5"
                      max="20"
                      value={porcentajeComision}
                      onChange={(e) => setPorcentajeComision(e.target.value)}
                      className="w-full min-h-[42px] px-3 py-2 text-xs sm:text-sm tabular-nums bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="cap-owner-name"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Propietario (Confidencial)
                    </label>
                    <input
                      id="cap-owner-name"
                      type="text"
                      value={propietarioNombre}
                      onChange={(e) => setPropietarioNombre(e.target.value)}
                      placeholder="Nombre del propietario"
                      className="w-full min-h-[42px] px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="cap-owner-phone"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Teléfono propietario
                    </label>
                    <input
                      id="cap-owner-phone"
                      type="text"
                      inputMode="tel"
                      value={propietarioTelefono}
                      onChange={(e) => setPropietarioTelefono(e.target.value)}
                      placeholder="58414..."
                      className="w-full min-h-[42px] px-3 py-2 text-xs sm:text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
                    />
                  </div>
                </div>
              </div>

              {/* Private Legal Document Vault */}
              <PropertyVaultSection
                property={property}
                authToken={authToken}
                onPropertyUpdated={(updated) => onUpdated(updated)}
              />

              {/* Platforms Checklist & Links */}
              <div className="space-y-3">
                <h3 className="font-display text-sm sm:text-base font-bold text-navy-900">
                  Seguimiento en Facebook Marketplace y Plataformas de Franquicia
                </h3>

                <div className="space-y-3">
                  {CANALES_DIFUSION.map((meta) => {
                    const ch = canales.find((c) => c.canal === meta.id) ?? {
                      canal: meta.id,
                      publicado: false,
                      urlPublicacion: '',
                      fechaPublicacion: '',
                      consultasRecibidas: 0,
                      verificadoPorBroker: false,
                    };
                    const today = new Date().toISOString().slice(0, 10);

                    return (
                      <div
                        key={meta.id}
                        className={`p-4 rounded-2xl border transition-colors space-y-3 ${
                          ch.publicado
                            ? 'bg-white border-emerald-300'
                            : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <label className="inline-flex items-center gap-3 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={ch.publicado}
                              onChange={(e) =>
                                updateChannel(meta.id, {
                                  publicado: e.target.checked,
                                  fechaPublicacion:
                                    e.target.checked && !ch.fechaPublicacion
                                      ? today
                                      : ch.fechaPublicacion,
                                })
                              }
                              className="w-4 h-4 accent-emerald-600"
                            />
                            <div>
                              <span className="font-display text-sm font-bold text-navy-900">
                                {meta.label}
                              </span>
                              <p className="text-[11px] text-slate-500">
                                {meta.hint}
                              </p>
                            </div>
                          </label>

                          <div className="flex items-center gap-2">
                            {ch.verificadoPorBroker && (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                                <BadgeCheck className="w-4 h-4 text-emerald-600" />
                                Verificado por Broker
                              </span>
                            )}
                            {ch.urlPublicacion && (
                              <a
                                href={ch.urlPublicacion}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs font-semibold text-navy-900 hover:text-emerald-700 underline underline-offset-2"
                              >
                                <span>Abrir enlace</span>
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            )}
                          </div>
                        </div>

                        {ch.publicado && (
                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-1">
                            {meta.placeholderUrl ? (
                              <div className="sm:col-span-6">
                                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                  Enlace directo del anuncio
                                </label>
                                <input
                                  type="url"
                                  value={ch.urlPublicacion}
                                  onChange={(e) =>
                                    updateChannel(meta.id, {
                                      urlPublicacion: e.target.value,
                                    })
                                  }
                                  placeholder={meta.placeholderUrl}
                                  className="w-full min-h-[40px] px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
                                />
                              </div>
                            ) : (
                              <div className="sm:col-span-6 flex items-end pb-1">
                                <span className="text-xs text-slate-500">
                                  Difusión directa por estados y listas de
                                  WhatsApp Business.
                                </span>
                              </div>
                            )}

                            <div className="sm:col-span-3">
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                Última renovación
                              </label>
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="date"
                                  value={ch.fechaPublicacion}
                                  onChange={(e) =>
                                    updateChannel(meta.id, {
                                      fechaPublicacion: e.target.value,
                                    })
                                  }
                                  className="w-full min-h-[40px] px-2.5 py-1.5 text-xs tabular-nums bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
                                />
                                <button
                                  type="button"
                                  title="Marcar renovado hoy"
                                  onClick={() =>
                                    updateChannel(meta.id, {
                                      fechaPublicacion: today,
                                    })
                                  }
                                  className="min-h-[40px] min-w-[38px] flex items-center justify-center rounded-xl bg-slate-100 hover:bg-slate-200 text-navy-900 transition-colors"
                                >
                                  <RefreshCw className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            <div className="sm:col-span-3">
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                Consultas / Leads
                              </label>
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="number"
                                  min="0"
                                  value={ch.consultasRecibidas}
                                  onChange={(e) =>
                                    updateChannel(meta.id, {
                                      consultasRecibidas: Math.max(
                                        0,
                                        Number(e.target.value) || 0
                                      ),
                                    })
                                  }
                                  className="w-full min-h-[40px] px-3 py-1.5 text-xs font-semibold tabular-nums bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
                                />
                                <button
                                  type="button"
                                  title="Sumar 1 consulta"
                                  onClick={() =>
                                    updateChannel(meta.id, {
                                      consultasRecibidas:
                                        (ch.consultasRecibidas || 0) + 1,
                                    })
                                  }
                                  className="min-h-[40px] px-2.5 flex items-center justify-center gap-0.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold transition-colors"
                                >
                                  <Plus className="w-3.5 h-3.5" />1
                                </button>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          ) : (
            /* BROKER AUDIT PANEL */
            <div className="space-y-5">
              {/* Solvens IA Pre-Audit Assistant */}
              <div className="p-4 rounded-2xl bg-navy-900 text-white space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <Bot className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-display text-sm font-bold">
                        Pre-auditoría inteligente con Solvens IA
                      </p>
                      <p className="text-xs text-slate-300">
                        Revisa enlaces de Facebook Marketplace, comisión,
                        exclusividad y documentos para sugerirte el dictamen en
                        segundos.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={isRunningPreAudit}
                    onClick={handleRunPreAudit}
                    className="inline-flex items-center justify-center gap-2 min-h-[40px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold transition-colors shrink-0"
                  >
                    {isRunningPreAudit ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Auditando...</span>
                      </>
                    ) : (
                      <>
                        <Bot className="w-4 h-4" />
                        <span>Pre-auditar con Solvens IA</span>
                      </>
                    )}
                  </button>
                </div>

                {preAuditResult && (
                  <div className="pt-3 border-t border-white/10 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-emerald-300">
                        Veredicto sugerido:{' '}
                        {preAuditResult.veredicto === 'aprobada'
                          ? 'Aprobada'
                          : 'Con observaciones'}
                      </span>
                      <span className="font-mono font-bold text-white tabular-nums">
                        Calidad: {preAuditResult.puntajeCalidad}/100
                      </span>
                    </div>
                    <ul className="space-y-1 text-slate-200 list-disc list-inside">
                      {preAuditResult.hallazgos.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="audit-status"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Resultado de Auditoría de Captación
                  </label>
                  <select
                    id="audit-status"
                    value={estadoAuditoria}
                    onChange={(e) =>
                      setEstadoAuditoria(e.target.value as EstadoAuditoria)
                    }
                    className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
                  >
                    <option value="aprobada">
                      Aprobada (Captación y canales conformes)
                    </option>
                    <option value="observaciones">
                      Con observaciones (Requiere ajustes del asesor)
                    </option>
                    <option value="sin_auditar">Pendiente por auditar</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="audit-pub-state"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Visibilidad en Catálogo Público
                  </label>
                  <select
                    id="audit-pub-state"
                    value={estadoPublicacion}
                    onChange={(e) =>
                      setEstadoPublicacion(e.target.value as EstadoPublicacion)
                    }
                    className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
                  >
                    <option value="publicada">Publicada en catálogo</option>
                    <option value="pendiente_revision">
                      Pendiente de revisión
                    </option>
                    <option value="pausada">Pausada</option>
                  </select>
                </div>
              </div>

              {/* Legal Seal & Advisor Reassignment */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center p-4 rounded-2xl bg-slate-50 border border-slate-200">
                <label className="inline-flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={documentosVerificados}
                    onChange={(e) =>
                      setDocumentosVerificados(e.target.checked)
                    }
                    className="w-4 h-4 accent-emerald-600"
                  />
                  <div>
                    <span className="text-sm font-bold text-navy-900">
                      Otorgar sello "Documentos Verificados"
                    </span>
                    <p className="text-xs text-slate-500">
                      Certifica ficha catastral, solvencias y registro público.
                    </p>
                    {(property.recaudosPrivados?.length ?? 0) === 0 ? (
                      <p className="text-[11px] text-amber-700 font-medium mt-1 flex items-center gap-1">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          Aún no hay recaudos PDF/foto cargados en la bóveda privada.
                        </span>
                      </p>
                    ) : (
                      <p className="text-[11px] text-emerald-700 font-medium mt-1">
                        {property.recaudosPrivados!.length} recaudo(s) adjunto(s) disponible(s) para revisión en la bóveda abajo.
                      </p>
                    )}
                  </div>
                </label>

                {team.length > 0 && (
                  <div>
                    <label
                      htmlFor="audit-reassign"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Asignar captación a Asesor
                    </label>
                    <select
                      id="audit-reassign"
                      value={assignToAdvisorId}
                      onChange={(e) => setAssignToAdvisorId(e.target.value)}
                      className="w-full min-h-[40px] px-3 py-1.5 text-xs sm:text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-navy-900"
                    >
                      <option value="">
                        Mantener actual ({property.asesorNombre})
                      </option>
                      {team.map((member) => (
                        <option key={member.id} value={member.id}>
                          {member.name} ({member.role})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* Private Legal Document Vault for Broker Verification */}
              <PropertyVaultSection
                property={property}
                authToken={authToken}
                onPropertyUpdated={(updated) => onUpdated(updated)}
              />

              {/* Verify Individual Diffusion Channels */}
              <div className="space-y-2.5">
                <h3 className="font-display text-sm font-bold text-navy-900">
                  Verificación de enlaces por plataforma
                </h3>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden">
                  {CANALES_DIFUSION.map((meta) => {
                    const ch = canales.find((c) => c.canal === meta.id);
                    const isChecked = verifiedChannels.includes(meta.id);
                    return (
                      <div
                        key={meta.id}
                        className="p-3.5 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <label className="inline-flex items-center gap-3 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() =>
                              toggleBrokerVerifiedChannel(meta.id)
                            }
                            className="w-4 h-4 accent-emerald-600"
                          />
                          <div>
                            <span className="text-xs sm:text-sm font-semibold text-navy-900">
                              {meta.label}
                            </span>
                            <p className="text-[11px] text-slate-500">
                              {ch?.publicado
                                ? `Publicado · ${ch.consultasRecibidas} consultas`
                                : 'No marcado como publicado por el asesor'}
                            </p>
                          </div>
                        </label>

                        {ch?.urlPublicacion ? (
                          <a
                            href={ch.urlPublicacion}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:text-emerald-800 underline underline-offset-2 shrink-0"
                          >
                            <span>Revisar anuncio</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        ) : (
                          <span className="text-[11px] text-slate-400">
                            Sin enlace adjunto
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Observations Textarea */}
              <div>
                <label
                  htmlFor="audit-obs"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Observaciones de auditoría para el asesor
                </label>
                <textarea
                  id="audit-obs"
                  rows={3}
                  value={observaciones}
                  onChange={(e) => setObservaciones(e.target.value)}
                  placeholder="Ej. Enlace de Facebook Marketplace verificado. Actualizar fotos de fachada antes del viernes."
                  className="w-full p-3.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer Action */}
        <div className="px-4 sm:px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
          >
            Cerrar
          </button>

          {mode === 'canales' ? (
            <button
              type="button"
              disabled={isSaving}
              onClick={handleSaveChannels}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold transition-colors"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Guardando...</span>
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" />
                  <span>Guardar canales y captación</span>
                </>
              )}
            </button>
          ) : (
            <button
              type="button"
              disabled={isSaving}
              onClick={handleSubmitAudit}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 rounded-xl bg-navy-900 hover:bg-navy-800 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold transition-colors"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Registrando...</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  <span>Guardar dictamen de auditoría</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
