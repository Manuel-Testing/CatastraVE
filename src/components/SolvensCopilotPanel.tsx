import { useEffect, useState } from 'react';
import {
  Bot,
  Check,
  CheckCircle2,
  ClipboardCheck,
  ClipboardCopy,
  FileSearch,
  Loader2,
  MessageSquareText,
  Send,
  ShieldAlert,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import type { AuthUser, Property } from '../types/property';
import { apiFetch } from '../utils/apiClient';

interface SolvensCopilotPanelProps {
  authToken: string;
  authUser: AuthUser;
  brandName: string;
  defaultExchangeRate?: number;
  properties: Property[];
  onOpenAuditModal?: (property: Property) => void;
}

type SolvensTool =
  | 'whatsapp_reply'
  | 'captacion_pitch'
  | 'broker_preaudit'
  | 'broker_briefing';

interface PreAuditResult {
  veredicto: 'aprobada' | 'observaciones';
  puntajeCalidad: number;
  hallazgos: string[];
  observacionesSugeridas: string;
}

const WHATSAPP_PRESETS = [
  '¿Tiene planta eléctrica que cubra los aires acondicionados y pozo de agua constante?',
  '¿Cuál sería el monto aproximado en bolívares hoy y qué gastos legales debo considerar?',
  '¿El propietario acepta oferta por debajo o algún plan de financiamiento corto?',
];

const BRIEFING_PRESETS = [
  '¿Qué captaciones aún no están publicadas en Facebook Marketplace y quiénes son sus asesores?',
  '¿Qué inmuebles tienen mayor tracción de consultas y cuáles requieren auditoría urgente?',
  'Dame un plan de prioridades para esta semana según el estado legal y canales del equipo.',
];

export function SolvensCopilotPanel({
  authToken,
  authUser,
  brandName,
  defaultExchangeRate,
  properties,
  onOpenAuditModal,
}: SolvensCopilotPanelProps) {
  const isBroker = authUser.role === 'broker';
  const resolvedDefaultRate =
    defaultExchangeRate && defaultExchangeRate > 0 ? defaultExchangeRate : 46.5;

  const [tool, setTool] = useState<SolvensTool>(
    isBroker ? 'broker_briefing' : 'whatsapp_reply'
  );
  const [selectedPropertyId, setSelectedPropertyId] = useState<string>(
    properties[0]?.id ?? ''
  );
  const [exchangeRate, setExchangeRate] = useState(
    resolvedDefaultRate.toFixed(2)
  );
  const [promptInput, setPromptInput] = useState('');

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [textOutput, setTextOutput] = useState<string | null>(null);
  const [auditOutput, setAuditOutput] = useState<PreAuditResult | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setExchangeRate(resolvedDefaultRate.toFixed(2));
  }, [resolvedDefaultRate]);

  useEffect(() => {
    if (
      properties.length > 0 &&
      !properties.some((p) => p.id === selectedPropertyId)
    ) {
      setSelectedPropertyId(properties[0].id);
    }
  }, [properties, selectedPropertyId]);

  const needsProperty = tool !== 'broker_briefing';

  const handleRunCopilot = async (overridePrompt?: string) => {
    const promptToSend = (overridePrompt ?? promptInput).trim();
    if (tool === 'whatsapp_reply' && !promptToSend) {
      setError('Escribe o selecciona la pregunta del cliente para responder.');
      return;
    }
    if (needsProperty && !selectedPropertyId) {
      setError('Primero registra o selecciona una captación de tu inventario.');
      return;
    }

    setError(null);
    setTextOutput(null);
    setAuditOutput(null);
    setIsLoading(true);

    try {
      const data = await apiFetch<{
        reply?: string;
        auditResult?: PreAuditResult;
      }>('/api/ai/copilot', {
        method: 'POST',
        token: authToken,
        body: JSON.stringify({
          mode: tool,
          propertyId: needsProperty ? selectedPropertyId : undefined,
          prompt: promptToSend,
          exchangeRate:
            Number.parseFloat(exchangeRate.replace(',', '.')) ||
            resolvedDefaultRate,
        }),
      });

      if (data.auditResult) {
        setAuditOutput(data.auditResult);
      } else if (data.reply) {
        setTextOutput(data.reply);
      } else {
        throw new Error('Solvens IA no devolvió respuesta. Intenta de nuevo.');
      }
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Error consultando a Solvens IA.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopyOutput = async (content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      setError('No se pudo copiar al portapapeles.');
    }
  };

  const selectedProperty = properties.find((p) => p.id === selectedPropertyId);

  return (
    <div className="space-y-6">
      {/* Solvens IA Header Banner */}
      <div className="bg-navy-900 text-white rounded-2xl p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-300">
            <Bot className="w-4 h-4" />
            <span>Solvens IA · Copiloto Inmobiliario de {brandName}</span>
          </div>
          <h2 className="font-display text-lg sm:text-xl font-bold">
            Asistente inteligente conectado a tu cartera real
          </h2>
          <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
            {isBroker
              ? 'Pre-audita captaciones en segundos, detecta fallos en Facebook Marketplace y consulta prioridades operativas sin revisar chat por chat.'
              : 'Responde dudas de compradores en WhatsApp con datos verificados, defiende precios ante propietarios y genera copies listos para Marketplace.'}
          </p>
        </div>

        <div className="px-3.5 py-2 rounded-xl bg-white/10 border border-white/15 text-xs shrink-0">
          <p className="text-slate-300">Inmuebles disponibles</p>
          <p className="font-display text-lg font-bold text-emerald-300 tabular-nums">
            {properties.length} captaciones
          </p>
        </div>
      </div>

      {/* Mode Selector Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => {
            setTool('whatsapp_reply');
            setError(null);
            setTextOutput(null);
            setAuditOutput(null);
          }}
          className={`p-4 rounded-2xl border text-left transition-colors space-y-1.5 ${
            tool === 'whatsapp_reply'
              ? 'bg-emerald-50 border-emerald-500 text-navy-900'
              : 'bg-white border-slate-200 hover:border-slate-300 text-slate-700'
          }`}
        >
          <MessageSquareText
            className={`w-5 h-5 ${
              tool === 'whatsapp_reply' ? 'text-emerald-600' : 'text-navy-900'
            }`}
          />
          <p className="font-display text-sm font-bold text-navy-900">
            Respondedor WhatsApp
          </p>
          <p className="text-xs text-slate-600">
            Contesta objeciones y dudas usando servicios y legalidad reales.
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setTool('captacion_pitch');
            setError(null);
            setTextOutput(null);
            setAuditOutput(null);
          }}
          className={`p-4 rounded-2xl border text-left transition-colors space-y-1.5 ${
            tool === 'captacion_pitch'
              ? 'bg-emerald-50 border-emerald-500 text-navy-900'
              : 'bg-white border-slate-200 hover:border-slate-300 text-slate-700'
          }`}
        >
          <Sparkles
            className={`w-5 h-5 ${
              tool === 'captacion_pitch' ? 'text-emerald-600' : 'text-navy-900'
            }`}
          />
          <p className="font-display text-sm font-bold text-navy-900">
            Evaluador + Kit 3-en-1
          </p>
          <p className="text-xs text-slate-600">
            Argumentario de precio/exclusividad + Copy FB + Guion Reel.
          </p>
        </button>

        {isBroker && (
          <>
            <button
              type="button"
              onClick={() => {
                setTool('broker_preaudit');
                setError(null);
                setTextOutput(null);
                setAuditOutput(null);
              }}
              className={`p-4 rounded-2xl border text-left transition-colors space-y-1.5 ${
                tool === 'broker_preaudit'
                  ? 'bg-emerald-50 border-emerald-500 text-navy-900'
                  : 'bg-white border-slate-200 hover:border-slate-300 text-slate-700'
              }`}
            >
              <FileSearch
                className={`w-5 h-5 ${
                  tool === 'broker_preaudit'
                    ? 'text-emerald-600'
                    : 'text-navy-900'
                }`}
              />
              <p className="font-display text-sm font-bold text-navy-900">
                Pre-Auditoría Broker
              </p>
              <p className="text-xs text-slate-600">
                Califica calidad 0-100 y redacta observaciones automáticamente.
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                setTool('broker_briefing');
                setError(null);
                setTextOutput(null);
                setAuditOutput(null);
              }}
              className={`p-4 rounded-2xl border text-left transition-colors space-y-1.5 ${
                tool === 'broker_briefing'
                  ? 'bg-emerald-50 border-emerald-500 text-navy-900'
                  : 'bg-white border-slate-200 hover:border-slate-300 text-slate-700'
              }`}
            >
              <TrendingUp
                className={`w-5 h-5 ${
                  tool === 'broker_briefing'
                    ? 'text-emerald-600'
                    : 'text-navy-900'
                }`}
              />
              <p className="font-display text-sm font-bold text-navy-900">
                Consultor de Cartera
              </p>
              <p className="text-xs text-slate-600">
                Pregunta sobre rendimiento, canales vacíos y prioridades del equipo.
              </p>
            </button>
          </>
        )}
      </div>

      {/* Main Workspace */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
        {needsProperty && (
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
            <div className="sm:col-span-9">
              <label
                htmlFor="solvens-prop-select"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Inmueble a consultar con Solvens IA
              </label>
              <select
                id="solvens-prop-select"
                value={selectedPropertyId}
                onChange={(e) => setSelectedPropertyId(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
              >
                {properties.length === 0 ? (
                  <option value="">No hay captaciones registradas aún</option>
                ) : (
                  properties.map((p) => (
                    <option key={p.id} value={p.id}>
                      [{p.codigo}] {p.operacion} · {p.ciudad} — ${p.precioUsd.toLocaleString('en-US')} USD · {p.titulo}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="sm:col-span-3">
              <label
                htmlFor="solvens-rate-input"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Tasa ref. (Bs/USD)
              </label>
              <input
                id="solvens-rate-input"
                type="number"
                step="0.01"
                min="1"
                value={exchangeRate}
                onChange={(e) => setExchangeRate(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
              />
            </div>
          </div>
        )}

        {/* Tool-specific input & preset chips */}
        {tool === 'whatsapp_reply' && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {WHATSAPP_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setPromptInput(preset);
                    handleRunCopilot(preset);
                  }}
                  className="text-left text-xs px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-navy-900 font-medium transition-colors"
                >
                  {preset}
                </button>
              ))}
            </div>
            <div>
              <label
                htmlFor="solvens-prompt"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Pega el mensaje o duda del comprador / inquilino *
              </label>
              <textarea
                id="solvens-prompt"
                rows={3}
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                placeholder="Ej. Buenas tardes, vi el apartamento en Marketplace. ¿La planta eléctrica cubre aires? ¿Aceptan $170k?"
                className="w-full p-3.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
              />
            </div>
          </div>
        )}

        {tool === 'captacion_pitch' && (
          <div>
            <label
              htmlFor="solvens-pitch-notes"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Contexto opcional (objeción del propietario o enfoque comercial)
            </label>
            <textarea
              id="solvens-pitch-notes"
              rows={2}
              value={promptInput}
              onChange={(e) => setPromptInput(e.target.value)}
              placeholder="Ej. El propietario duda en firmar exclusividad, o necesito destacar la inversión corporativa..."
              className="w-full p-3.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
            />
          </div>
        )}

        {tool === 'broker_briefing' && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {BRIEFING_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setPromptInput(preset);
                    handleRunCopilot(preset);
                  }}
                  className="text-left text-xs px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-navy-900 font-medium transition-colors"
                >
                  {preset}
                </button>
              ))}
            </div>
            <div>
              <label
                htmlFor="solvens-briefing-input"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Consulta gerencial sobre tu cartera ({properties.length} captaciones)
              </label>
              <textarea
                id="solvens-briefing-input"
                rows={2}
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                placeholder="Ej. ¿Qué asesores tienen propiedades sin enlace en Facebook Marketplace esta semana?"
                className="w-full p-3.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
              />
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-500">
            Solvens IA solo usa datos reales cargados en la plataforma y nunca inventa servicios.
          </p>
          <button
            type="button"
            disabled={isLoading || (needsProperty && !selectedPropertyId)}
            onClick={() => handleRunCopilot()}
            className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-navy-900 hover:bg-navy-800 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold transition-colors"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
                <span>Analizando con Solvens IA...</span>
              </>
            ) : (
              <>
                <Send className="w-4 h-4 text-emerald-400" />
                <span>
                  {tool === 'broker_preaudit'
                    ? 'Ejecutar pre-auditoría IA'
                    : 'Consultar a Solvens IA'}
                </span>
              </>
            )}
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs sm:text-sm flex items-center gap-2"
          >
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Text Response Output */}
        {textOutput && (
          <div className="p-4 sm:p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex items-center justify-between gap-3 pb-2 border-b border-slate-200">
              <div className="inline-flex items-center gap-2 text-xs font-bold text-navy-900">
                <Bot className="w-4 h-4 text-emerald-600" />
                <span>Respuesta de Solvens IA</span>
              </div>
              <button
                type="button"
                onClick={() => handleCopyOutput(textOutput)}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1 rounded-lg bg-white border border-slate-300 hover:border-navy-900 text-xs font-semibold text-navy-900 transition-colors"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span className="text-emerald-700">Copiado</span>
                  </>
                ) : (
                  <>
                    <ClipboardCopy className="w-3.5 h-3.5" />
                    <span>Copiar respuesta</span>
                  </>
                )}
              </button>
            </div>
            <div className="text-sm text-slate-800 leading-relaxed whitespace-pre-line">
              {textOutput}
            </div>
          </div>
        )}

        {/* Structured Pre-Audit Output */}
        {auditOutput && (
          <div className="p-4 sm:p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
              <div className="flex items-center gap-3">
                <span className="font-display text-2xl font-bold text-navy-900 tabular-nums">
                  {auditOutput.puntajeCalidad}/100
                </span>
                <div>
                  <p className="text-xs font-semibold text-slate-500">
                    Dictamen preliminar Solvens IA
                  </p>
                  <p
                    className={`text-sm font-bold ${
                      auditOutput.veredicto === 'aprobada'
                        ? 'text-emerald-700'
                        : 'text-amber-700'
                    }`}
                  >
                    {auditOutput.veredicto === 'aprobada'
                      ? 'Recomendada para aprobación'
                      : 'Sugiere observaciones antes de aprobar'}
                  </p>
                </div>
              </div>

              {selectedProperty && onOpenAuditModal && (
                <button
                  type="button"
                  onClick={() => onOpenAuditModal(selectedProperty)}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors"
                >
                  <ClipboardCheck className="w-4 h-4" />
                  <span>Abrir dictamen en {selectedProperty.codigo}</span>
                </button>
              )}
            </div>

            {auditOutput.hallazgos.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-slate-700">
                  Hallazgos detectados:
                </p>
                <ul className="space-y-1.5">
                  {auditOutput.hallazgos.map((item, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2 text-xs sm:text-sm text-slate-700"
                    >
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {auditOutput.observacionesSugeridas && (
              <div className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700">
                    Observación sugerida para el asesor:
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopyOutput(auditOutput.observacionesSugeridas)
                    }
                    className="text-xs font-semibold text-navy-900 hover:text-emerald-700 underline underline-offset-2"
                  >
                    {copied ? 'Copiada' : 'Copiar texto'}
                  </button>
                </div>
                <p className="text-xs sm:text-sm text-slate-800">
                  {auditOutput.observacionesSugeridas}
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
