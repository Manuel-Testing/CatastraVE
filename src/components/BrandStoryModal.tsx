import { useEffect } from 'react';
import {
  Bot,
  CheckCircle2,
  Compass,
  MessageCircle,
  Palette,
  ShieldCheck,
  X,
} from 'lucide-react';
import { CATASTRAVE_STORY, WHITE_LABEL_PACKAGE } from '../data/brandStory';
import type { BrandConfig } from '../types/property';

interface BrandStoryModalProps {
  isOpen: boolean;
  brandConfig: BrandConfig;
  onClose: () => void;
  onGoToAdmin: () => void;
}

export function BrandStoryModal({
  isOpen,
  brandConfig,
  onClose,
  onGoToAdmin,
}: BrandStoryModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onEsc);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onEsc);
      document.body.style.overflow = '';
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const cleanPhone =
    (brandConfig.contactWhatsapp || '584142880140').replace(/\D/g, '') ||
    '584142880140';
  const waText = `Hola, quiero solicitar una demostración del "${WHITE_LABEL_PACKAGE.name}" (${WHITE_LABEL_PACKAGE.priceLabel}) para implementar mi agencia inmobiliaria con ${CATASTRAVE_STORY.brandName} y ${CATASTRAVE_STORY.aiName}.`;
  const waLink = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(
    waText
  )}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-navy-950/75 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="story-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl max-h-[94dvh] sm:max-h-[90vh] bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            backgroundColor: 'var(--brand-primary)',
            color: 'var(--brand-primary-contrast)',
          }}
          className="px-4 sm:px-6 py-4 border-b border-white/10 flex items-center justify-between gap-4 shrink-0"
        >
          <div className="flex items-center gap-3 min-w-0">
            {brandConfig.logoUrl ? (
              <img
                src={brandConfig.logoUrl}
                alt={`Logo ${brandConfig.brandName}`}
                referrerPolicy="no-referrer"
                className="h-8 w-auto max-w-[110px] object-contain rounded bg-white px-1.5 py-0.5 shrink-0"
              />
            ) : (
              <ShieldCheck
                style={{ color: 'var(--brand-accent-on-dark)' }}
                className="w-5 h-5 shrink-0"
              />
            )}
            <div className="min-w-0">
              <p
                style={{ color: 'var(--brand-accent-on-dark)' }}
                className="text-[11px] font-semibold"
              >
                Propuesta Comercial · {brandConfig.brandName} &{' '}
                {CATASTRAVE_STORY.aiName}
              </p>
              <h2
                id="story-modal-title"
                className="font-display text-base sm:text-lg font-bold truncate"
              >
                Historia, Significado y Plan Marca Blanca Llave en Mano
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar presentación comercial"
            className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl opacity-80 hover:opacity-100 hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="overflow-y-auto flex-1 p-4 sm:p-6 lg:p-8 space-y-8">
          {/* Section 1: Meaning & Origin Story */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 space-y-3">
              <div
                style={{ color: 'var(--brand-accent-text)' }}
                className="inline-flex items-center gap-2 text-xs font-semibold"
              >
                <Compass className="w-4 h-4 shrink-0" />
                <span>¿Por qué existe {CATASTRAVE_STORY.brandName}?</span>
              </div>
              <h3 className="font-display text-xl sm:text-2xl font-bold text-navy-900 leading-tight text-balance">
                {CATASTRAVE_STORY.headline}
              </h3>
              <div className="space-y-3 text-sm text-slate-600 leading-relaxed">
                {CATASTRAVE_STORY.narrative.map((paragraph, idx) => (
                  <p key={idx}>{paragraph}</p>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 space-y-3">
              <div className="p-4 sm:p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                <p className="font-display text-sm font-bold text-navy-900">
                  Significado de "{CATASTRAVE_STORY.brandName}"
                </p>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  {CATASTRAVE_STORY.etymology}
                </p>
              </div>

              <div
                style={{
                  backgroundColor: 'var(--brand-primary)',
                  color: 'var(--brand-primary-contrast)',
                }}
                className="p-4 sm:p-5 rounded-2xl space-y-2"
              >
                <div className="flex items-center gap-2">
                  <Bot
                    style={{ color: 'var(--brand-accent-on-dark)' }}
                    className="w-4 h-4 shrink-0"
                  />
                  <p className="font-display text-sm font-bold">
                    Motor inteligente: {CATASTRAVE_STORY.aiName}
                  </p>
                </div>
                <p
                  style={{ color: 'var(--brand-primary-muted)' }}
                  className="text-xs sm:text-sm leading-relaxed"
                >
                  {CATASTRAVE_STORY.aiEtymology}
                </p>
              </div>
            </div>
          </div>

          {/* Section 2: Single Unified White-Label Turnkey Offer */}
          <div className="space-y-5 pt-6 border-t border-slate-200">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div className="space-y-1">
                <span
                  style={{ color: 'var(--brand-accent-text)' }}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold"
                >
                  <Palette className="w-3.5 h-3.5" />
                  <span>Solución Comercial Exclusiva</span>
                </span>
                <h3 className="font-display text-xl sm:text-2xl font-bold text-navy-900">
                  {WHITE_LABEL_PACKAGE.name}
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 max-w-2xl">
                  {WHITE_LABEL_PACKAGE.summary}
                </p>
              </div>

              <div className="shrink-0 bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3 text-left md:text-right">
                <p className="font-display text-xl font-bold text-navy-900 tabular-nums">
                  {WHITE_LABEL_PACKAGE.priceLabel}
                </p>
                <p
                  style={{ color: 'var(--brand-accent-text)' }}
                  className="text-xs font-semibold mt-0.5"
                >
                  {WHITE_LABEL_PACKAGE.billingNote}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {WHITE_LABEL_PACKAGE.deliverables.map((item, idx) => (
                <div
                  key={idx}
                  className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-1.5"
                >
                  <div className="flex items-start gap-2">
                    <CheckCircle2
                      style={{ color: 'var(--brand-accent)' }}
                      className="w-4 h-4 shrink-0 mt-0.5"
                    />
                    <h4 className="font-display text-sm font-bold text-navy-900">
                      {item.title}
                    </h4>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed pl-6">
                    {item.detail}
                  </p>
                </div>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 sm:p-5 rounded-2xl bg-slate-50 border border-slate-200">
              <div className="space-y-0.5">
                <p className="font-display text-sm font-bold text-navy-900">
                  ¿Listo para lanzar tu propia plataforma inmobiliaria?
                </p>
                <p className="text-xs text-slate-600">
                  Configura tu logo, colores y carga el portafolio de
                  demostración en vivo en menos de 2 minutos.
                </p>
              </div>
              <a
                href={waLink}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  backgroundColor: 'var(--brand-accent)',
                  color: 'var(--brand-accent-contrast)',
                }}
                className="min-h-[44px] px-5 py-2.5 rounded-xl hover:opacity-90 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-opacity whitespace-nowrap shrink-0"
              >
                <MessageCircle className="w-4 h-4 shrink-0" />
                <span>Solicitar Marca Blanca por WhatsApp</span>
              </a>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <p className="text-xs text-slate-500">
            Personaliza logo, colores, textos, contacto y ficha PDF desde el
            Estudio Marca Blanca del Broker.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Cerrar
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onGoToAdmin();
              }}
              style={{
                backgroundColor: 'var(--brand-primary)',
                color: 'var(--brand-primary-contrast)',
              }}
              className="min-h-[40px] px-4 py-2 rounded-xl hover:opacity-90 text-xs font-semibold transition-opacity"
            >
              Ir al Estudio Marca Blanca
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
