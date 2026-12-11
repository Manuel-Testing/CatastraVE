import { useEffect, useState } from 'react';
import {
  Bath,
  BedDouble,
  Calculator,
  Car,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Droplets,
  FileCheck2,
  FileDown,
  Loader2,
  MapPin,
  Maximize2,
  MessageCircle,
  ShieldCheck,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import type { BrandConfig, Property } from '../types/property';
import { PropertyImage } from './PropertyImage';

interface PropertyDetailModalProps {
  property: Property | null;
  brandName?: string;
  brandConfig?: BrandConfig;
  onClose: () => void;
}

export function PropertyDetailModal({
  property,
  brandName = 'CatastraVE',
  brandConfig,
  onClose,
}: PropertyDetailModalProps) {
  const agencyRate =
    brandConfig?.exchangeRate && brandConfig.exchangeRate > 0
      ? brandConfig.exchangeRate
      : 46.5;
  const agencyRateStr = agencyRate.toFixed(2);
  const rateLabel =
    brandConfig?.exchangeRateLabel?.trim() || 'Tasa de cambio referencial (Bs/USD)';

  const [exchangeRateInput, setExchangeRateInput] =
    useState<string>(agencyRateStr);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);

  const gallery =
    property?.galeriaUrls && property.galeriaUrls.length > 0
      ? property.galeriaUrls
      : property?.imagenUrl
        ? [property.imagenUrl]
        : [];

  useEffect(() => {
    setActivePhotoIdx(0);
    setExchangeRateInput(agencyRateStr);
  }, [property?.id, agencyRateStr]);

  useEffect(() => {
    if (!property) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (gallery.length > 1 && e.key === 'ArrowRight') {
        setActivePhotoIdx((prev) => (prev + 1) % gallery.length);
      }
      if (gallery.length > 1 && e.key === 'ArrowLeft') {
        setActivePhotoIdx((prev) => (prev - 1 + gallery.length) % gallery.length);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
    };
  }, [property, onClose, gallery.length]);

  if (!property) return null;

  const parsedRate = Number.parseFloat(exchangeRateInput.replace(',', '.'));
  const validRate = Number.isFinite(parsedRate) && parsedRate > 0 ? parsedRate : 0;

  const isVenta = property.operacion === 'Venta';
  const baseUsd = property.precioUsd;
  const baseBs = baseUsd * validRate;

  // Reserva & Gastos Administrativos/Legales estimados según operación en Venezuela
  const reservaUsd = isVenta ? baseUsd * 0.1 : baseUsd * 3; // 10% reserva venta o 3 meses depósito alquiler
  const gastosLegalesUsd = isVenta ? baseUsd * 0.035 : baseUsd * 1; // 3.5% registro/aranceles/honorarios o 1 mes contrato/honorarios
  const totalEstimadoInicialUsd = isVenta
    ? reservaUsd + gastosLegalesUsd
    : baseUsd + reservaUsd + gastosLegalesUsd;

  const formatUsd = (amount: number) =>
    `$${amount.toLocaleString('en-US', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    })} USD`;

  const formatBs = (amount: number) =>
    validRate > 0
      ? `Bs. ${amount.toLocaleString('es-VE', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}`
      : 'Ingresa una tasa válida';

  const activeBrand = brandConfig?.brandName || brandName;
  const whatsappMessage = `Hola ${property.asesorNombre}, vi esta propiedad en ${activeBrand} y deseo agendar una visita:\n\n• Inmueble: ${property.titulo}\n• Código: ${property.codigo}\n• Ubicación: ${property.urbanizacion}, ${property.ciudad}\n• Precio: $${property.precioUsd.toLocaleString('en-US')} USD${isVenta ? '' : '/mes'}`;

  const whatsappUrl = `https://wa.me/${property.asesorTelefono}?text=${encodeURIComponent(
    whatsappMessage
  )}`;

  const handleDownloadPdf = async () => {
    setPdfError(null);
    setIsDownloadingPdf(true);
    try {
      const { generatePropertyPdf } = await import(
        '../utils/generatePropertyPdf'
      );
      await generatePropertyPdf(property, {
        brandName: activeBrand,
        brandConfig,
        exchangeRate: validRate > 0 ? validRate : agencyRate,
        includeAdvisorContact: true,
      });
    } catch {
      setPdfError('No se pudo generar la ficha PDF. Intenta nuevamente.');
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-navy-950/70 backdrop-blur-sm sm:p-4 lg:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="property-modal-title"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-5xl max-h-[94dvh] sm:max-h-[90vh] bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky Modal Header */}
        <div className="flex items-center justify-between gap-4 px-4 sm:px-6 py-3.5 bg-navy-900 text-white border-b border-white/10 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-white/10 text-emerald-300 shrink-0">
              {property.codigo}
            </span>
            <span className="text-xs sm:text-sm text-slate-200 truncate">
              {property.operacion} · {property.urbanizacion}, {property.ciudad}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar detalle de propiedad"
            className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="overflow-y-auto flex-1 p-4 sm:p-6 lg:p-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8">
            {/* Left Column: Visual, Specs, Description, Legal Status */}
            <div className="lg:col-span-7 space-y-6">
              {/* Hero Multi-Photo Carousel */}
              <div className="space-y-2.5">
                <div className="relative aspect-[16/10] w-full rounded-2xl overflow-hidden bg-slate-100 border border-slate-200">
                  <PropertyImage
                    src={gallery[activePhotoIdx] || property.imagenUrl}
                    alt={`${property.titulo} - foto ${activePhotoIdx + 1}`}
                  />
                  {gallery.length > 1 && (
                    <>
                      <button
                        type="button"
                        aria-label="Foto anterior"
                        onClick={() =>
                          setActivePhotoIdx(
                            (prev) => (prev - 1 + gallery.length) % gallery.length
                          )
                        }
                        className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-navy-950/70 hover:bg-navy-950 text-white flex items-center justify-center backdrop-blur-sm transition-colors"
                      >
                        <ChevronLeft className="w-5 h-5" />
                      </button>
                      <button
                        type="button"
                        aria-label="Siguiente foto"
                        onClick={() =>
                          setActivePhotoIdx((prev) => (prev + 1) % gallery.length)
                        }
                        className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-navy-950/70 hover:bg-navy-950 text-white flex items-center justify-center backdrop-blur-sm transition-colors"
                      >
                        <ChevronRight className="w-5 h-5" />
                      </button>
                      <span className="absolute bottom-3 right-3 px-2.5 py-1 rounded-lg bg-navy-950/75 text-white text-xs font-mono font-medium backdrop-blur-sm">
                        {activePhotoIdx + 1} / {gallery.length}
                      </span>
                    </>
                  )}
                </div>

                {gallery.length > 1 && (
                  <div className="flex items-center gap-2 overflow-x-auto pb-1">
                    {gallery.map((photoUrl, idx) => (
                      <button
                        key={`${idx}-${photoUrl.slice(0, 32)}`}
                        type="button"
                        onClick={() => setActivePhotoIdx(idx)}
                        className={`relative w-20 h-14 rounded-xl overflow-hidden border-2 shrink-0 transition-all ${
                          idx === activePhotoIdx
                            ? 'border-emerald-600 ring-2 ring-emerald-500/30'
                            : 'border-slate-200 opacity-75 hover:opacity-100'
                        }`}
                      >
                        <PropertyImage
                          src={photoUrl}
                          alt={`Miniatura ${idx + 1}`}
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Title + Verified Seal + Location */}
              <div className="space-y-2.5">
                {property.documentosVerificados && (
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                    <span>Documentos Verificados · Auditoría Legal Activa</span>
                  </div>
                )}

                <h2
                  id="property-modal-title"
                  className="font-display text-xl sm:text-2xl font-bold text-navy-900 leading-tight"
                >
                  {property.titulo}
                </h2>

                <p className="flex items-center gap-1.5 text-sm text-slate-600">
                  <MapPin className="w-4 h-4 text-slate-400 shrink-0" />
                  <span>
                    {property.urbanizacion}, {property.ciudad}, Venezuela
                  </span>
                </p>
              </div>

              {/* Specs Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 py-4 border-y border-slate-200 tabular-nums">
                <div className="flex items-center gap-2.5">
                  <BedDouble className="w-4 h-4 text-navy-900 shrink-0" />
                  <div>
                    <p className="text-xs text-slate-500">Habitaciones</p>
                    <p className="text-sm font-bold text-navy-900">
                      {property.habitaciones}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2.5">
                  <Bath className="w-4 h-4 text-navy-900 shrink-0" />
                  <div>
                    <p className="text-xs text-slate-500">Baños</p>
                    <p className="text-sm font-bold text-navy-900">
                      {property.banos}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2.5">
                  <Maximize2 className="w-4 h-4 text-navy-900 shrink-0" />
                  <div>
                    <p className="text-xs text-slate-500">Superficie</p>
                    <p className="text-sm font-bold text-navy-900">
                      {property.metrosCuadrados} m²
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2.5">
                  <Car className="w-4 h-4 text-navy-900 shrink-0" />
                  <div>
                    <p className="text-xs text-slate-500">Estac.</p>
                    <p className="text-sm font-bold text-navy-900">
                      {property.puestosEstacionamiento} puestos
                    </p>
                  </div>
                </div>
              </div>

              {/* Description */}
              <div className="space-y-2">
                <h3 className="font-display text-base font-bold text-navy-900">
                  Descripción del inmueble
                </h3>
                <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                  {property.descripcion}
                </p>
              </div>

              {/* Servicios declarados y estado de verificación */}
              <div className="space-y-3">
                <h3 className="font-display text-base font-bold text-navy-900">
                  Servicios declarados
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-sm">
                  <div
                    className={`flex items-center gap-2.5 p-3 rounded-xl border ${
                      property.servicios.plantaElectrica
                        ? 'bg-emerald-50/70 border-emerald-200 text-navy-900'
                        : 'bg-slate-50 border-slate-200 text-slate-400'
                    }`}
                  >
                    <Zap
                      className={`w-4 h-4 shrink-0 ${
                        property.servicios.plantaElectrica
                          ? 'text-emerald-600'
                          : 'text-slate-400'
                      }`}
                    />
                    <span className="font-medium">
                      Planta eléctrica{' '}
                      {!property.servicios.plantaElectrica && '(No aplica)'}
                    </span>
                  </div>

                  <div
                    className={`flex items-center gap-2.5 p-3 rounded-xl border ${
                      property.servicios.pozoAgua
                        ? 'bg-emerald-50/70 border-emerald-200 text-navy-900'
                        : 'bg-slate-50 border-slate-200 text-slate-400'
                    }`}
                  >
                    <Droplets
                      className={`w-4 h-4 shrink-0 ${
                        property.servicios.pozoAgua
                          ? 'text-emerald-600'
                          : 'text-slate-400'
                      }`}
                    />
                    <span className="font-medium">
                      Pozo de Agua / Tanque{' '}
                      {!property.servicios.pozoAgua && '(No aplica)'}
                    </span>
                  </div>

                  <div
                    className={`flex items-center gap-2.5 p-3 rounded-xl border ${
                      property.servicios.fibraOptica
                        ? 'bg-emerald-50/70 border-emerald-200 text-navy-900'
                        : 'bg-slate-50 border-slate-200 text-slate-400'
                    }`}
                  >
                    <Wifi
                      className={`w-4 h-4 shrink-0 ${
                        property.servicios.fibraOptica
                          ? 'text-emerald-600'
                          : 'text-slate-400'
                      }`}
                    />
                    <span className="font-medium">
                      Fibra Óptica{' '}
                      {!property.servicios.fibraOptica && '(No aplica)'}
                    </span>
                  </div>

                  <div
                    className={`flex items-center gap-2.5 p-3 rounded-xl border ${
                      property.servicios.vigilancia247
                        ? 'bg-emerald-50/70 border-emerald-200 text-navy-900'
                        : 'bg-slate-50 border-slate-200 text-slate-400'
                    }`}
                  >
                    <ShieldCheck
                      className={`w-4 h-4 shrink-0 ${
                        property.servicios.vigilancia247
                          ? 'text-emerald-600'
                          : 'text-slate-400'
                      }`}
                    />
                    <span className="font-medium">
                      Vigilancia 24/7{' '}
                      {!property.servicios.vigilancia247 && '(No aplica)'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Estado Legal Verificado */}
              <div className="space-y-3 pt-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FileCheck2 className="w-4 h-4 text-emerald-600" />
                    <h3 className="font-display text-base font-bold text-navy-900">
                      Desglose de Estado Legal
                    </h3>
                  </div>
                  <span className="text-xs text-slate-500">
                    Revisado: {property.estadoLegal.fechaAuditoria}
                  </span>
                </div>

                <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 bg-slate-50/60">
                  <div className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <span className="text-xs font-semibold text-slate-600">
                      Ficha Catastral
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-navy-900">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      {property.estadoLegal.fichaCatastral}
                    </span>
                  </div>
                  <div className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <span className="text-xs font-semibold text-slate-600">
                      Solvencias Municipales
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-navy-900">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      {property.estadoLegal.solvenciaMunicipal}
                    </span>
                  </div>
                  <div className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <span className="text-xs font-semibold text-slate-600">
                      Registro Público
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-navy-900">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      {property.estadoLegal.registroPublico}
                    </span>
                  </div>
                  <div className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <span className="text-xs font-semibold text-slate-600">
                      Solvencia de Condominio
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-navy-900">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      {property.estadoLegal.condominioSolvente
                        ? 'Al día (sin cuotas pendientes)'
                        : 'En proceso de conciliación'}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Column: Price, Interactive Bs/USD & Legal Estimator Calculator, WhatsApp CTA */}
            <div className="lg:col-span-5">
              <div className="lg:sticky lg:top-0 space-y-5">
                {/* Price Summary Box */}
                <div className="p-5 rounded-2xl bg-navy-900 text-white space-y-4">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-medium text-slate-300">
                      {isVenta ? 'Precio de Venta' : 'Canon Mensual'}
                    </span>
                    <span className="text-xs text-emerald-300 font-medium">
                      Asesor: {property.asesorNombre}
                    </span>
                  </div>
                  <div>
                    <p className="font-display text-3xl font-bold tracking-tight tabular-nums">
                      {formatUsd(baseUsd)}
                      {!isVenta && (
                        <span className="text-sm font-normal text-slate-300 ml-1">
                          / mes
                        </span>
                      )}
                    </p>
                    <p className="text-sm text-emerald-300 font-mono tabular-nums mt-1">
                      ≈ {formatBs(baseBs)}
                    </p>
                  </div>

                  {/* Interactive Exchange Rate & Expenses Calculator */}
                  <div className="pt-4 border-t border-white/15 space-y-3.5">
                    <div className="flex items-center gap-2">
                      <Calculator className="w-4 h-4 text-emerald-400 shrink-0" />
                      <h4 className="text-sm font-semibold text-white">
                        Calculadora Bs/USD y Gastos Estimados
                      </h4>
                    </div>

                    <div>
                      <label
                        htmlFor="exchange-rate-input"
                        className="block text-xs text-slate-300 mb-1.5"
                      >
                        {rateLabel}
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          id="exchange-rate-input"
                          type="number"
                          step="0.01"
                          min="1"
                          inputMode="decimal"
                          value={exchangeRateInput}
                          onChange={(e) => setExchangeRateInput(e.target.value)}
                          className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white/10 border border-white/20 text-white font-mono text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-400 focus:bg-white/15"
                        />
                        <button
                          type="button"
                          onClick={() => setExchangeRateInput(agencyRateStr)}
                          title="Restablecer a la tasa configurada por la agencia"
                          className="min-h-[44px] px-3 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-medium text-slate-200 whitespace-nowrap transition-colors"
                        >
                          {agencyRateStr}
                        </button>
                      </div>
                    </div>

                    {/* Calculated Breakdown */}
                    <div className="space-y-2.5 pt-2 text-xs sm:text-sm tabular-nums">
                      <div className="flex items-start justify-between gap-3">
                        <span className="text-slate-300">
                          {isVenta
                            ? 'Reserva sugerida (10%)'
                            : 'Depósito en garantía (3 meses)'}
                        </span>
                        <div className="text-right">
                          <p className="font-semibold text-white">
                            {formatUsd(reservaUsd)}
                          </p>
                          <p className="text-[11px] font-mono text-slate-300">
                            {formatBs(reservaUsd * validRate)}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-start justify-between gap-3">
                        <span className="text-slate-300">
                          {isVenta
                            ? 'Gastos legales, registro y aranceles (~3.5%)'
                            : 'Gastos admin. y redacción de contrato (1 mes)'}
                        </span>
                        <div className="text-right">
                          <p className="font-semibold text-white">
                            {formatUsd(gastosLegalesUsd)}
                          </p>
                          <p className="text-[11px] font-mono text-slate-300">
                            {formatBs(gastosLegalesUsd * validRate)}
                          </p>
                        </div>
                      </div>

                      <div className="pt-2.5 border-t border-white/15 flex items-start justify-between gap-3">
                        <span className="font-semibold text-emerald-300">
                          {isVenta
                            ? 'Estimado para reserva + cierre legal'
                            : 'Total inicial estimado (incluye 1er mes)'}
                        </span>
                        <div className="text-right">
                          <p className="font-bold text-emerald-300">
                            {formatUsd(totalEstimadoInicialUsd)}
                          </p>
                          <p className="text-[11px] font-mono text-emerald-200">
                            {formatBs(totalEstimadoInicialUsd * validRate)}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Primary WhatsApp CTA + Shareable PDF Download */}
                <div className="space-y-2.5">
                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      backgroundColor: 'var(--brand-accent)',
                      color: 'var(--brand-accent-contrast)',
                    }}
                    className="w-full min-h-[48px] px-5 py-3.5 rounded-xl hover:opacity-90 font-semibold text-sm sm:text-base flex items-center justify-center gap-2.5 shadow-sm transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2"
                  >
                    <MessageCircle className="w-5 h-5 shrink-0" />
                    <span>Agendar visita por WhatsApp</span>
                  </a>

                  <button
                    type="button"
                    disabled={isDownloadingPdf}
                    onClick={handleDownloadPdf}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-white border border-slate-300 hover:border-navy-900 hover:bg-slate-50 disabled:opacity-60 text-navy-900 font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
                  >
                    {isDownloadingPdf ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                        <span>Generando ficha PDF...</span>
                      </>
                    ) : (
                      <>
                        <FileDown className="w-4 h-4 text-navy-900 shrink-0" />
                        <span>Descargar Ficha PDF compartible</span>
                      </>
                    )}
                  </button>

                  {pdfError && (
                    <p
                      role="alert"
                      className="text-xs text-red-700 text-center font-medium"
                    >
                      {pdfError}
                    </p>
                  )}
                </div>

                <p className="text-xs text-slate-500 text-center leading-relaxed">
                  Al pulsar WhatsApp coordinarás la visita con{' '}
                  {property.asesorNombre} (código{' '}
                  <span className="font-mono font-medium text-slate-700">
                    {property.codigo}
                  </span>
                  ). La ficha PDF incluye servicios, estado legal y tu cálculo a
                  tasa{' '}
                  <span className="font-mono font-medium text-slate-700">
                    {validRate > 0 ? validRate.toFixed(2) : agencyRateStr}
                  </span>{' '}
                  Bs/USD sin datos confidenciales.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
