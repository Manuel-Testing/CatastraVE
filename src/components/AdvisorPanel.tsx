import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Droplets,
  Loader2,
  PlusCircle,
  ShieldCheck,
  Sparkles,
  Wifi,
  Zap,
} from 'lucide-react';
import { CANALES_DIFUSION } from '../data/channels';
import {
  CIUDADES_VENEZUELA,
  GALLERY_PRESETS,
  TIPOS_INMUEBLE,
} from '../data/properties';
import type {
  AuthUser,
  CanalId,
  Operacion,
  Property,
  ServiciosGarantizados,
  TipoExclusividad,
  TipoInmueble,
} from '../types/property';
import { apiFetch } from '../utils/apiClient';
import { PropertyGalleryEditor } from './PropertyGalleryEditor';

interface AdvisorPanelProps {
  authToken: string;
  authUser: AuthUser;
  onPublished: (property: Property, publicProperties: Property[]) => void;
  onGoToCatalog: () => void;
  onGoToAdmin: () => void;
  onInspectProperty: (property: Property) => void;
}

export function AdvisorPanel({
  authToken,
  authUser,
  onPublished,
  onGoToCatalog,
  onGoToAdmin,
  onInspectProperty,
}: AdvisorPanelProps) {
  const [titulo, setTitulo] = useState('');
  const [operacion, setOperacion] = useState<Operacion>('Venta');
  const [tipoInmueble, setTipoInmueble] = useState<TipoInmueble>('Apartamento');
  const initialCityInList = CIUDADES_VENEZUELA.includes(authUser.city || 'Caracas');
  const [ciudadSelect, setCiudadSelect] = useState<string>(
    initialCityInList ? authUser.city || 'Caracas' : '__otra__'
  );
  const [ciudadCustom, setCiudadCustom] = useState<string>(
    initialCityInList ? '' : authUser.city || ''
  );
  const [urbanizacion, setUrbanizacion] = useState('');
  const [precioUsd, setPrecioUsd] = useState('');
  const [habitaciones, setHabitaciones] = useState('3');
  const [banos, setBanos] = useState('2');
  const [metrosCuadrados, setMetrosCuadrados] = useState('120');
  const [puestosEstacionamiento, setPuestosEstacionamiento] = useState('2');
  const [asesorNombre, setAsesorNombre] = useState(authUser.name);
  const [asesorTelefono, setAsesorTelefono] = useState(authUser.phone);
  const [galeriaUrls, setGaleriaUrls] = useState<string[]>([
    GALLERY_PRESETS[0].url,
  ]);
  const [descripcion, setDescripcion] = useState('');

  const [servicios, setServicios] = useState<ServiciosGarantizados>({
    plantaElectrica: true,
    pozoAgua: true,
    fibraOptica: true,
    vigilancia247: true,
  });

  const [fichaCatastralOk, setFichaCatastralOk] = useState(true);
  const [solvenciaMunicipalOk, setSolvenciaMunicipalOk] = useState(true);
  const [registroPublicoOk, setRegistroPublicoOk] = useState(true);

  const [exclusividad, setExclusividad] =
    useState<TipoExclusividad>('Exclusiva');
  const [porcentajeComision, setPorcentajeComision] = useState('5');
  const [propietarioNombre, setPropietarioNombre] = useState('');
  const [propietarioTelefono, setPropietarioTelefono] = useState('');
  const [canalesActivos, setCanalesActivos] = useState<CanalId[]>([
    'facebook_marketplace',
    'portal_franquicia',
  ]);

  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [publishedProperty, setPublishedProperty] = useState<Property | null>(
    null
  );

  const resolvedCiudad =
    ciudadSelect === '__otra__' ? ciudadCustom.trim() : ciudadSelect;

  const handleToggleService = (key: keyof ServiciosGarantizados) => {
    setServicios((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleGenerateDescription = async () => {
    setAiError(null);
    setIsGeneratingAi(true);
    try {
      const data = await apiFetch<{ description?: string }>(
        '/api/generate-description',
        {
          method: 'POST',
          token: authToken,
          body: JSON.stringify({
            titulo,
            operacion,
            tipoInmueble,
            ciudad: resolvedCiudad || 'Caracas',
            urbanizacion,
            precioUsd,
            habitaciones,
            banos,
            metrosCuadrados,
            puestosEstacionamiento,
            servicios,
          }),
        }
      );

      if (!data.description) {
        throw new Error('No se pudo generar la descripción con Gemini AI.');
      }

      setDescripcion(data.description);
    } catch (err: unknown) {
      setAiError(
        err instanceof Error
          ? err.message
          : 'Error al conectar con el servicio de redacción con IA.'
      );
    } finally {
      setIsGeneratingAi(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const parsedPrice = Number(precioUsd);
    if (!titulo.trim() || !urbanizacion.trim() || !resolvedCiudad) {
      setFormError(
        'Por favor completa el título del inmueble, ciudad y urbanización.'
      );
      return;
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      setFormError('Ingresa un precio válido en USD mayor a 0.');
      return;
    }
    if (!descripcion.trim()) {
      setFormError(
        'Agrega una descripción o utiliza el botón "Generar descripción con IA".'
      );
      return;
    }

    setIsPublishing(true);
    try {
      const data = await apiFetch<{
        property?: Property;
        publicProperties?: Property[];
      }>('/api/properties', {
        method: 'POST',
        token: authToken,
        body: JSON.stringify({
          titulo: titulo.trim(),
          operacion,
          tipoInmueble,
          ciudad: resolvedCiudad,
          urbanizacion: urbanizacion.trim(),
          precioUsd: parsedPrice,
          habitaciones: Math.max(1, Number(habitaciones) || 1),
          banos: Math.max(1, Number(banos) || 1),
          puestosEstacionamiento: Math.max(
            0,
            Number(puestosEstacionamiento) || 0
          ),
          metrosCuadrados: Math.max(15, Number(metrosCuadrados) || 60),
          imagenUrl: galeriaUrls[0] || GALLERY_PRESETS[0].url,
          galeriaUrls,
          servicios,
          fichaCatastralOk,
          solvenciaMunicipalOk,
          registroPublicoOk,
          descripcion: descripcion.trim(),
          asesorNombre,
          asesorTelefono,
          captacionControl: {
            exclusividad,
            porcentajeComision: Number(porcentajeComision) || 5,
            propietarioNombre,
            propietarioTelefono,
            canalesActivos,
          },
        }),
      });

      if (!data.property) {
        throw new Error('No se pudo publicar el inmueble.');
      }

      onPublished(data.property, data.publicProperties ?? []);
      setPublishedProperty(data.property);

      setTitulo('');
      setUrbanizacion('');
      setPrecioUsd('');
      setDescripcion('');
      setGaleriaUrls([GALLERY_PRESETS[0].url]);
    } catch (err: unknown) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'Error al guardar el inmueble en el servidor.'
      );
    } finally {
      setIsPublishing(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>
              Sesión verificada: {authUser.name} (
              {authUser.role === 'broker' ? 'Broker' : 'Asesor'})
            </span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-navy-900">
            Publicar propiedad verificada
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl">
            {authUser.role === 'broker'
              ? 'Como Broker, tus propiedades se publican de inmediato en el catálogo con auditoría legal activada.'
              : 'Registra tu captación con Gemini AI. El inmueble pasará a revisión del Broker para certificar su sello legal.'}
          </p>
        </div>

        <button
          type="button"
          onClick={onGoToAdmin}
          className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs sm:text-sm font-semibold text-navy-900 transition-colors whitespace-nowrap shrink-0"
        >
          Ir al Panel Administrativo
        </button>
      </div>

      {/* Published Confirmation Banner */}
      {publishedProperty && (
        <div
          role="status"
          className="p-4 sm:p-5 rounded-2xl bg-emerald-50 border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-bold text-navy-900">
                {publishedProperty.estadoPublicacion === 'publicada'
                  ? `Inmueble publicado en el catálogo (${publishedProperty.codigo})`
                  : `Inmueble enviado a revisión del Broker (${publishedProperty.codigo})`}
              </p>
              <p className="text-xs sm:text-sm text-slate-700 mt-0.5">
                {publishedProperty.titulo} · {publishedProperty.urbanizacion},{' '}
                {publishedProperty.ciudad}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onInspectProperty(publishedProperty)}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white border border-emerald-300 text-xs font-semibold text-navy-900 hover:bg-emerald-100 transition-colors"
            >
              Ver ficha
            </button>
            <button
              type="button"
              onClick={
                publishedProperty.estadoPublicacion === 'publicada'
                  ? onGoToCatalog
                  : onGoToAdmin
              }
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-navy-900 text-xs font-semibold text-white hover:bg-navy-800 transition-colors"
            >
              {publishedProperty.estadoPublicacion === 'publicada'
                ? 'Ver en catálogo'
                : 'Ver en Panel Admin'}
            </button>
          </div>
        </div>
      )}

      {/* Main Form */}
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-8 space-y-8"
      >
        {formError && (
          <div
            role="alert"
            className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm flex items-center gap-2.5"
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{formError}</span>
          </div>
        )}

        {/* Section 1: Datos Principales */}
        <div className="space-y-4">
          <h2 className="font-display text-base font-bold text-navy-900 pb-2 border-b border-slate-100">
            1. Datos principales del inmueble
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="sm:col-span-2 lg:col-span-3">
              <label
                htmlFor="titulo-input"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Título de publicación *
              </label>
              <input
                id="titulo-input"
                type="text"
                required
                value={titulo}
                onChange={(e) => setTitulo(e.target.value)}
                placeholder="Ej. Penthouse remodelado con terraza y vista panorámica"
                className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-navy-900/20 focus:border-navy-900"
              />
            </div>

            <div>
              <label
                htmlFor="operacion-select"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Operación *
              </label>
              <select
                id="operacion-select"
                value={operacion}
                onChange={(e) => setOperacion(e.target.value as Operacion)}
                className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
              >
                <option value="Venta">Venta</option>
                <option value="Alquiler">Alquiler</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="tipo-select"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Tipo de inmueble
              </label>
              <select
                id="tipo-select"
                value={tipoInmueble}
                onChange={(e) =>
                  setTipoInmueble(e.target.value as TipoInmueble)
                }
                className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
              >
                {TIPOS_INMUEBLE.map((tipo) => (
                  <option key={tipo} value={tipo}>
                    {tipo}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="precio-input"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Precio en USD {operacion === 'Alquiler' ? '(mensual)' : ''} *
              </label>
              <input
                id="precio-input"
                type="number"
                required
                min="1"
                inputMode="numeric"
                value={precioUsd}
                onChange={(e) => setPrecioUsd(e.target.value)}
                placeholder={operacion === 'Venta' ? '145000' : '1100'}
                className="w-full min-h-[44px] px-3.5 py-2 text-sm tabular-nums bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
              />
            </div>

            <div>
              <label
                htmlFor="ciudad-select"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Ciudad *
              </label>
              <select
                id="ciudad-select"
                value={ciudadSelect}
                onChange={(e) => setCiudadSelect(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
              >
                {CIUDADES_VENEZUELA.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
                <option value="__otra__">Otra ciudad de Venezuela...</option>
              </select>
            </div>

            {ciudadSelect === '__otra__' && (
              <div>
                <label
                  htmlFor="ciudad-custom-input"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Especificar ciudad *
                </label>
                <input
                  id="ciudad-custom-input"
                  type="text"
                  required
                  value={ciudadCustom}
                  onChange={(e) => setCiudadCustom(e.target.value)}
                  placeholder="Ej. El Tigre, Acarigua, Valera..."
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
                />
              </div>
            )}

            <div
              className={ciudadSelect === '__otra__' ? '' : 'sm:col-span-2'}
            >
              <label
                htmlFor="urbanizacion-input"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Urbanización / Sector *
              </label>
              <input
                id="urbanizacion-input"
                type="text"
                required
                value={urbanizacion}
                onChange={(e) => setUrbanizacion(e.target.value)}
                placeholder="Ej. Valle Arriba, El Parral, Las Mercedes, El Morro..."
                className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
              />
            </div>
          </div>

          {/* Numeric Dimensions */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-1">
            <div>
              <label
                htmlFor="hab-input"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Habitaciones
              </label>
              <input
                id="hab-input"
                type="number"
                min="1"
                value={habitaciones}
                onChange={(e) => setHabitaciones(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 text-sm tabular-nums bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
              />
            </div>
            <div>
              <label
                htmlFor="banos-input"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Baños
              </label>
              <input
                id="banos-input"
                type="number"
                min="1"
                value={banos}
                onChange={(e) => setBanos(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 text-sm tabular-nums bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
              />
            </div>
            <div>
              <label
                htmlFor="m2-input"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Metros cuadrados (m²)
              </label>
              <input
                id="m2-input"
                type="number"
                min="15"
                value={metrosCuadrados}
                onChange={(e) => setMetrosCuadrados(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 text-sm tabular-nums bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
              />
            </div>
            <div>
              <label
                htmlFor="estac-input"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Estacionamiento
              </label>
              <input
                id="estac-input"
                type="number"
                min="0"
                value={puestosEstacionamiento}
                onChange={(e) => setPuestosEstacionamiento(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 text-sm tabular-nums bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
              />
            </div>
          </div>
        </div>

        {/* Section 2: Servicios Garantizados */}
        <div className="space-y-3">
          <h2 className="font-display text-base font-bold text-navy-900 pb-2 border-b border-slate-100">
            2. Servicios Garantizados
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label
              className={`flex items-center gap-3 p-3 min-h-[44px] rounded-xl border cursor-pointer transition-colors ${
                servicios.plantaElectrica
                  ? 'bg-emerald-50 border-emerald-500 text-navy-900'
                  : 'bg-slate-50 border-slate-200 text-slate-700'
              }`}
            >
              <input
                type="checkbox"
                checked={servicios.plantaElectrica}
                onChange={() => handleToggleService('plantaElectrica')}
                className="w-4 h-4 accent-emerald-600"
              />
              <Zap className="w-4 h-4 text-emerald-600 shrink-0" />
              <span className="text-sm font-medium">Planta Eléctrica 100%</span>
            </label>

            <label
              className={`flex items-center gap-3 p-3 min-h-[44px] rounded-xl border cursor-pointer transition-colors ${
                servicios.pozoAgua
                  ? 'bg-emerald-50 border-emerald-500 text-navy-900'
                  : 'bg-slate-50 border-slate-200 text-slate-700'
              }`}
            >
              <input
                type="checkbox"
                checked={servicios.pozoAgua}
                onChange={() => handleToggleService('pozoAgua')}
                className="w-4 h-4 accent-emerald-600"
              />
              <Droplets className="w-4 h-4 text-emerald-600 shrink-0" />
              <span className="text-sm font-medium">Pozo de Agua / Tanque</span>
            </label>

            <label
              className={`flex items-center gap-3 p-3 min-h-[44px] rounded-xl border cursor-pointer transition-colors ${
                servicios.fibraOptica
                  ? 'bg-emerald-50 border-emerald-500 text-navy-900'
                  : 'bg-slate-50 border-slate-200 text-slate-700'
              }`}
            >
              <input
                type="checkbox"
                checked={servicios.fibraOptica}
                onChange={() => handleToggleService('fibraOptica')}
                className="w-4 h-4 accent-emerald-600"
              />
              <Wifi className="w-4 h-4 text-emerald-600 shrink-0" />
              <span className="text-sm font-medium">Fibra Óptica</span>
            </label>

            <label
              className={`flex items-center gap-3 p-3 min-h-[44px] rounded-xl border cursor-pointer transition-colors ${
                servicios.vigilancia247
                  ? 'bg-emerald-50 border-emerald-500 text-navy-900'
                  : 'bg-slate-50 border-slate-200 text-slate-700'
              }`}
            >
              <input
                type="checkbox"
                checked={servicios.vigilancia247}
                onChange={() => handleToggleService('vigilancia247')}
                className="w-4 h-4 accent-emerald-600"
              />
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              <span className="text-sm font-medium">Vigilancia 24/7</span>
            </label>
          </div>
        </div>

        {/* Section 3: Descripción con Gemini AI */}
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-slate-100">
            <div>
              <h2 className="font-display text-base font-bold text-navy-900">
                3. Descripción comercial optimizada
              </h2>
              <p className="text-xs text-slate-500">
                Completa los datos anteriores y usa Gemini AI para redactar el
                copy listo para portales e Instagram.
              </p>
            </div>
            <button
              type="button"
              onClick={handleGenerateDescription}
              disabled={isGeneratingAi}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-navy-900 hover:bg-navy-800 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            >
              {isGeneratingAi ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
                  <span>Redactando copy...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4 text-emerald-400" />
                  <span>Generar descripción con IA</span>
                </>
              )}
            </button>
          </div>

          {aiError && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs sm:text-sm flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 text-amber-700" />
              <span>{aiError}</span>
            </div>
          )}

          <textarea
            id="descripcion-textarea"
            rows={6}
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
            placeholder="Describe las bondades del inmueble o haz clic en 'Generar descripción con IA'..."
            className="w-full p-4 text-sm bg-slate-50 border border-slate-200 rounded-xl leading-relaxed focus:bg-white focus:outline-none focus:ring-2 focus:ring-navy-900/20 focus:border-navy-900"
          />
        </div>

        {/* Section 4: Fotografía, Auditoría Legal y Contacto */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-2">
          {/* Multi-Photo Gallery */}
          <div className="lg:col-span-12 space-y-3">
            <h2 className="font-display text-base font-bold text-navy-900 pb-2 border-b border-slate-100">
              4. Galería fotográfica del inmueble (hasta 12 fotos)
            </h2>
            <PropertyGalleryEditor
              photos={galeriaUrls}
              onChange={setGaleriaUrls}
            />
          </div>

          {/* Documentación & Asesor */}
          <div className="lg:col-span-12 space-y-4">
            <h2 className="font-display text-base font-bold text-navy-900 pb-2 border-b border-slate-100">
              5. Documentación base y contacto WhatsApp (luego puedes adjuntar PDFs en la Bóveda Privada)
            </h2>

            <div className="space-y-2">
              <label className="flex items-center gap-2.5 text-xs sm:text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={fichaCatastralOk}
                  onChange={(e) => setFichaCatastralOk(e.target.checked)}
                  className="w-4 h-4 accent-emerald-600"
                />
                <span>Ficha Catastral vigente verificada</span>
              </label>
              <label className="flex items-center gap-2.5 text-xs sm:text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={solvenciaMunicipalOk}
                  onChange={(e) => setSolvenciaMunicipalOk(e.target.checked)}
                  className="w-4 h-4 accent-emerald-600"
                />
                <span>Solvencias Municipales al día</span>
              </label>
              <label className="flex items-center gap-2.5 text-xs sm:text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={registroPublicoOk}
                  onChange={(e) => setRegistroPublicoOk(e.target.checked)}
                  className="w-4 h-4 accent-emerald-600"
                />
                <span>Documento protocolizado en Registro Público</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label
                  htmlFor="asesor-nombre"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Nombre del Asesor
                </label>
                <input
                  id="asesor-nombre"
                  type="text"
                  value={asesorNombre}
                  onChange={(e) => setAsesorNombre(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
                />
              </div>
              <div>
                <label
                  htmlFor="asesor-wa"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  WhatsApp (58 + número)
                </label>
                <input
                  id="asesor-wa"
                  type="text"
                  inputMode="tel"
                  value={asesorTelefono}
                  onChange={(e) => setAsesorTelefono(e.target.value)}
                  placeholder="584142880140"
                  className="w-full min-h-[42px] px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Section 6: Control de Captación y Difusión Multiplataforma */}
        <div className="space-y-4 pt-2">
          <div>
            <h2 className="font-display text-base font-bold text-navy-900 pb-2 border-b border-slate-100">
              6. Control de captación y canales de publicación
            </h2>
            <p className="text-xs text-slate-500 mt-1.5">
              Los datos del propietario son confidenciales: solo los ven tú y el
              Broker para auditoría.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label
                htmlFor="pub-excl"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Tipo de captación
              </label>
              <select
                id="pub-excl"
                value={exclusividad}
                onChange={(e) =>
                  setExclusividad(e.target.value as TipoExclusividad)
                }
                className="w-full min-h-[42px] px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
              >
                <option value="Exclusiva">Exclusiva</option>
                <option value="Compartida">Compartida (MLS)</option>
                <option value="Abierta">Abierta</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="pub-com"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Comisión ({operacion === 'Venta' ? '%' : 'meses'})
              </label>
              <input
                id="pub-com"
                type="number"
                step="0.5"
                min="0.5"
                max="20"
                value={porcentajeComision}
                onChange={(e) => setPorcentajeComision(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 text-sm tabular-nums bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
              />
            </div>

            <div>
              <label
                htmlFor="pub-owner"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Nombre del propietario
              </label>
              <input
                id="pub-owner"
                type="text"
                value={propietarioNombre}
                onChange={(e) => setPropietarioNombre(e.target.value)}
                placeholder="Confidencial (solo Broker)"
                className="w-full min-h-[42px] px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
              />
            </div>

            <div>
              <label
                htmlFor="pub-owner-tel"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Teléfono del propietario
              </label>
              <input
                id="pub-owner-tel"
                type="text"
                inputMode="tel"
                value={propietarioTelefono}
                onChange={(e) => setPropietarioTelefono(e.target.value)}
                placeholder="58414..."
                className="w-full min-h-[42px] px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
              />
            </div>
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-semibold text-slate-700">
              Canales donde difundirás esta captación:
            </span>
            <div className="flex flex-wrap gap-2.5">
              {CANALES_DIFUSION.map((meta) => {
                const checked = canalesActivos.includes(meta.id);
                return (
                  <label
                    key={meta.id}
                    className={`inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-medium cursor-pointer transition-colors ${
                      checked
                        ? 'bg-emerald-50 border-emerald-500 text-navy-900'
                        : 'bg-slate-50 border-slate-200 text-slate-700'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setCanalesActivos((prev) =>
                          prev.includes(meta.id)
                            ? prev.filter((c) => c !== meta.id)
                            : [...prev, meta.id]
                        )
                      }
                      className="w-4 h-4 accent-emerald-600"
                    />
                    <span>{meta.label}</span>
                  </label>
                );
              })}
            </div>
          </div>
        </div>

        {/* Submit Bar */}
        <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-3">
          <button
            type="button"
            onClick={onGoToCatalog}
            className="min-h-[48px] px-5 py-3 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={isPublishing}
            className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-sm sm:text-base font-semibold shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2"
          >
            {isPublishing ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                <span>Guardando inmueble...</span>
              </>
            ) : (
              <>
                <PlusCircle className="w-5 h-5" />
                <span>Publicar Propiedad</span>
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
