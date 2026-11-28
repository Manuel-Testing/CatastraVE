import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Droplets,
  Loader2,
  Save,
  ShieldCheck,
  Sparkles,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import {
  CIUDADES_VENEZUELA,
  GALLERY_PRESETS,
  TIPOS_INMUEBLE,
} from '../data/properties';
import type {
  Operacion,
  Property,
  ServiciosGarantizados,
  TipoExclusividad,
  TipoInmueble,
} from '../types/property';
import { apiFetch } from '../utils/apiClient';
import { PropertyGalleryEditor } from './PropertyGalleryEditor';
import { PropertyVaultSection } from './PropertyVaultSection';

interface PropertyEditModalProps {
  property: Property | null;
  authToken: string;
  onClose: () => void;
  onUpdated: (updated: Property, publicProperties?: Property[]) => void;
}

export function PropertyEditModal({
  property,
  authToken,
  onClose,
  onUpdated,
}: PropertyEditModalProps) {
  const [titulo, setTitulo] = useState('');
  const [operacion, setOperacion] = useState<Operacion>('Venta');
  const [tipoInmueble, setTipoInmueble] = useState<TipoInmueble>('Apartamento');
  const [ciudadSelect, setCiudadSelect] = useState('Caracas');
  const [ciudadCustom, setCiudadCustom] = useState('');
  const [urbanizacion, setUrbanizacion] = useState('');
  const [precioUsd, setPrecioUsd] = useState('');
  const [habitaciones, setHabitaciones] = useState('3');
  const [banos, setBanos] = useState('2');
  const [metrosCuadrados, setMetrosCuadrados] = useState('120');
  const [puestosEstacionamiento, setPuestosEstacionamiento] = useState('2');
  const [asesorNombre, setAsesorNombre] = useState('');
  const [asesorTelefono, setAsesorTelefono] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [galeriaUrls, setGaleriaUrls] = useState<string[]>([
    GALLERY_PRESETS[0].url,
  ]);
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

  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!property) return;
    setTitulo(property.titulo);
    setOperacion(property.operacion);
    setTipoInmueble(property.tipoInmueble);
    if (CIUDADES_VENEZUELA.includes(property.ciudad)) {
      setCiudadSelect(property.ciudad);
      setCiudadCustom('');
    } else {
      setCiudadSelect('__otra__');
      setCiudadCustom(property.ciudad);
    }
    setUrbanizacion(property.urbanizacion);
    setPrecioUsd(String(property.precioUsd));
    setHabitaciones(String(property.habitaciones));
    setBanos(String(property.banos));
    setMetrosCuadrados(String(property.metrosCuadrados));
    setPuestosEstacionamiento(String(property.puestosEstacionamiento));
    setAsesorNombre(property.asesorNombre);
    setAsesorTelefono(property.asesorTelefono);
    setDescripcion(property.descripcion);
    setGaleriaUrls(
      property.galeriaUrls && property.galeriaUrls.length > 0
        ? property.galeriaUrls
        : [property.imagenUrl || GALLERY_PRESETS[0].url]
    );
    setServicios(property.servicios);
    setFichaCatastralOk(
      !/actualizaci[oó]n|pendiente/i.test(property.estadoLegal.fichaCatastral)
    );
    setSolvenciaMunicipalOk(
      !/tr[aá]mite|pendiente/i.test(property.estadoLegal.solvenciaMunicipal)
    );
    setRegistroPublicoOk(
      !/revisi[oó]n|pendiente/i.test(property.estadoLegal.registroPublico)
    );
    setExclusividad(property.captacionControl?.exclusividad ?? 'Exclusiva');
    setPorcentajeComision(
      String(property.captacionControl?.porcentajeComision ?? 5)
    );
    setPropietarioNombre(
      property.captacionControl?.propietarioNombre ?? ''
    );
    setPropietarioTelefono(
      property.captacionControl?.propietarioTelefono ?? ''
    );
    setError(null);
    setSuccessMsg(null);
  }, [property]);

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

  const resolvedCity =
    ciudadSelect === '__otra__' ? ciudadCustom.trim() : ciudadSelect;

  const handleGenerateAi = async () => {
    setError(null);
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
            ciudad: resolvedCity || 'Caracas',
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
      if (data.description) {
        setDescripcion(data.description);
      }
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo regenerar la descripción con Solvens IA.'
      );
    } finally {
      setIsGeneratingAi(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    const parsedPrice = Number(precioUsd);
    if (!titulo.trim() || !urbanizacion.trim() || !resolvedCity) {
      setError('Completa el título, ciudad y urbanización del inmueble.');
      return;
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      setError('Ingresa un precio en USD válido mayor a 0.');
      return;
    }
    if (!descripcion.trim()) {
      setError('Agrega una descripción comercial para la propiedad.');
      return;
    }

    setIsSaving(true);
    try {
      const res = await apiFetch<{
        property?: Property;
        publicProperties?: Property[];
      }>(`/api/properties/${property.id}`, {
        method: 'PATCH',
        token: authToken,
        body: JSON.stringify({
          titulo: titulo.trim(),
          operacion,
          tipoInmueble,
          ciudad: resolvedCity,
          urbanizacion: urbanizacion.trim(),
          precioUsd: parsedPrice,
          habitaciones: Math.max(1, Number(habitaciones) || 1),
          banos: Math.max(1, Number(banos) || 1),
          metrosCuadrados: Math.max(15, Number(metrosCuadrados) || 60),
          puestosEstacionamiento: Math.max(
            0,
            Number(puestosEstacionamiento) || 0
          ),
          asesorNombre: asesorNombre.trim(),
          asesorTelefono: asesorTelefono.trim(),
          descripcion: descripcion.trim(),
          imagenUrl: galeriaUrls[0] || GALLERY_PRESETS[0].url,
          galeriaUrls,
          servicios,
          fichaCatastralOk,
          solvenciaMunicipalOk,
          registroPublicoOk,
          captacionControl: {
            exclusividad,
            porcentajeComision: Number(porcentajeComision) || 5,
            propietarioNombre: propietarioNombre.trim(),
            propietarioTelefono: propietarioTelefono.trim(),
          },
        }),
      });

      if (res.property) {
        onUpdated(res.property, res.publicProperties);
        setSuccessMsg('Cambios guardados y sincronizados correctamente.');
      }
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudieron guardar los cambios del inmueble.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-navy-950/70 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-prop-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[94dvh] sm:max-h-[90vh] bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 bg-navy-900 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <span className="font-mono text-xs text-emerald-300 font-semibold">
              {property.codigo} · Edición de inmueble
            </span>
            <h2
              id="edit-prop-title"
              className="font-display text-base sm:text-lg font-bold truncate"
            >
              {property.titulo}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar editor"
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <form
          id="edit-property-form"
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6"
        >
          {error && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs sm:text-sm flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {successMsg && (
            <div
              role="status"
              className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs sm:text-sm flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Core Data */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Título de publicación *
              </label>
              <input
                type="text"
                required
                value={titulo}
                onChange={(e) => setTitulo(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Operación *
              </label>
              <select
                value={operacion}
                onChange={(e) => setOperacion(e.target.value as Operacion)}
                className="w-full min-h-[42px] px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
              >
                <option value="Venta">Venta</option>
                <option value="Alquiler">Alquiler</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tipo de inmueble *
              </label>
              <select
                value={tipoInmueble}
                onChange={(e) =>
                  setTipoInmueble(e.target.value as TipoInmueble)
                }
                className="w-full min-h-[42px] px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
              >
                {TIPOS_INMUEBLE.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Precio en USD *
              </label>
              <input
                type="number"
                required
                min="1"
                inputMode="numeric"
                value={precioUsd}
                onChange={(e) => setPrecioUsd(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 text-sm font-semibold tabular-nums bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Ciudad *
              </label>
              <select
                value={ciudadSelect}
                onChange={(e) => setCiudadSelect(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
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
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Especificar ciudad *
                </label>
                <input
                  type="text"
                  required
                  value={ciudadCustom}
                  onChange={(e) => setCiudadCustom(e.target.value)}
                  placeholder="Ej. El Tigre, Valera, Acarigua..."
                  className="w-full min-h-[42px] px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
                />
              </div>
            )}

            <div className={ciudadSelect === '__otra__' ? '' : 'sm:col-span-2'}>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Urbanización / Sector *
              </label>
              <input
                type="text"
                required
                value={urbanizacion}
                onChange={(e) => setUrbanizacion(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-navy-900"
              />
            </div>
          </div>

          {/* Dimensions */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Habitaciones / Espacios
              </label>
              <input
                type="number"
                min="1"
                value={habitaciones}
                onChange={(e) => setHabitaciones(e.target.value)}
                className="w-full min-h-[40px] px-3 py-1.5 text-sm tabular-nums bg-slate-50 border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Baños
              </label>
              <input
                type="number"
                min="1"
                value={banos}
                onChange={(e) => setBanos(e.target.value)}
                className="w-full min-h-[40px] px-3 py-1.5 text-sm tabular-nums bg-slate-50 border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Metros² (m²)
              </label>
              <input
                type="number"
                min="15"
                value={metrosCuadrados}
                onChange={(e) => setMetrosCuadrados(e.target.value)}
                className="w-full min-h-[40px] px-3 py-1.5 text-sm tabular-nums bg-slate-50 border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Estacionamiento
              </label>
              <input
                type="number"
                min="0"
                value={puestosEstacionamiento}
                onChange={(e) => setPuestosEstacionamiento(e.target.value)}
                className="w-full min-h-[40px] px-3 py-1.5 text-sm tabular-nums bg-slate-50 border border-slate-200 rounded-xl"
              />
            </div>
          </div>

          {/* Multi-Photo Gallery */}
          <div className="space-y-2 pt-2 border-t border-slate-100">
            <h3 className="font-display text-sm font-bold text-navy-900">
              Galería fotográfica (hasta 12 fotos)
            </h3>
            <PropertyGalleryEditor
              photos={galeriaUrls}
              onChange={setGaleriaUrls}
            />
          </div>

          {/* Services */}
          <div className="space-y-2 pt-2 border-t border-slate-100">
            <h3 className="font-display text-sm font-bold text-navy-900">
              Servicios Garantizados
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {(
                [
                  ['plantaElectrica', 'Planta Eléctrica 100%', Zap],
                  ['pozoAgua', 'Pozo / Tanque', Droplets],
                  ['fibraOptica', 'Fibra Óptica', Wifi],
                  ['vigilancia247', 'Vigilancia 24/7', ShieldCheck],
                ] as const
              ).map(([key, label, Icon]) => (
                <label
                  key={key}
                  className={`flex items-center gap-2.5 p-2.5 rounded-xl border cursor-pointer text-xs font-medium ${
                    servicios[key]
                      ? 'bg-emerald-50 border-emerald-500 text-navy-900'
                      : 'bg-slate-50 border-slate-200 text-slate-600'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={servicios[key]}
                    onChange={() =>
                      setServicios((prev) => ({
                        ...prev,
                        [key]: !prev[key],
                      }))
                    }
                    className="w-4 h-4 accent-emerald-600"
                  />
                  <Icon className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Description + AI */}
          <div className="space-y-2 pt-2 border-t border-slate-100">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="font-display text-sm font-bold text-navy-900">
                Descripción comercial
              </label>
              <button
                type="button"
                disabled={isGeneratingAi}
                onClick={handleGenerateAi}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl bg-navy-900 hover:bg-navy-800 disabled:opacity-60 text-white text-xs font-semibold"
              >
                {isGeneratingAi ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                )}
                <span>Regenerar con Solvens IA</span>
              </button>
            </div>
            <textarea
              rows={4}
              value={descripcion}
              onChange={(e) => setDescripcion(e.target.value)}
              className="w-full p-3.5 text-sm bg-slate-50 border border-slate-200 rounded-xl leading-relaxed focus:bg-white focus:outline-none focus:border-navy-900"
            />
          </div>

          {/* Legal checkboxes + Confidential Owner + Advisor */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
            <div className="space-y-2">
              <h3 className="font-display text-sm font-bold text-navy-900">
                Estatus documental y asesor
              </h3>
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={fichaCatastralOk}
                  onChange={(e) => setFichaCatastralOk(e.target.checked)}
                  className="w-4 h-4 accent-emerald-600"
                />
                <span>Ficha Catastral vigente</span>
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={solvenciaMunicipalOk}
                  onChange={(e) => setSolvenciaMunicipalOk(e.target.checked)}
                  className="w-4 h-4 accent-emerald-600"
                />
                <span>Solvencias Municipales al día</span>
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={registroPublicoOk}
                  onChange={(e) => setRegistroPublicoOk(e.target.checked)}
                  className="w-4 h-4 accent-emerald-600"
                />
                <span>Documento protocolizado en Registro</span>
              </label>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <input
                  type="text"
                  value={asesorNombre}
                  onChange={(e) => setAsesorNombre(e.target.value)}
                  placeholder="Asesor"
                  className="w-full min-h-[38px] px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                />
                <input
                  type="text"
                  value={asesorTelefono}
                  onChange={(e) => setAsesorTelefono(e.target.value)}
                  placeholder="WhatsApp 58..."
                  className="w-full min-h-[38px] px-3 py-1.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>
            </div>

            <div className="space-y-2">
              <h3 className="font-display text-sm font-bold text-navy-900">
                Datos privados de captación
              </h3>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={exclusividad}
                  onChange={(e) =>
                    setExclusividad(e.target.value as TipoExclusividad)
                  }
                  className="w-full min-h-[38px] px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                >
                  <option value="Exclusiva">Exclusiva</option>
                  <option value="Compartida">Compartida (MLS)</option>
                  <option value="Abierta">Abierta</option>
                </select>
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  max="20"
                  value={porcentajeComision}
                  onChange={(e) => setPorcentajeComision(e.target.value)}
                  placeholder="Comisión %"
                  className="w-full min-h-[38px] px-3 py-1.5 text-xs tabular-nums bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>
              <input
                type="text"
                value={propietarioNombre}
                onChange={(e) => setPropietarioNombre(e.target.value)}
                placeholder="Nombre del propietario (confidencial)"
                className="w-full min-h-[38px] px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl"
              />
              <input
                type="text"
                value={propietarioTelefono}
                onChange={(e) => setPropietarioTelefono(e.target.value)}
                placeholder="Teléfono propietario (58...)"
                className="w-full min-h-[38px] px-3 py-1.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded-xl"
              />
            </div>
          </div>

          {/* Private Legal Document Vault */}
          <PropertyVaultSection
            property={property}
            authToken={authToken}
            onPropertyUpdated={(updated) => onUpdated(updated)}
          />
        </form>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-100"
          >
            Cerrar
          </button>
          <button
            type="submit"
            form="edit-property-form"
            disabled={isSaving}
            className="inline-flex items-center gap-2 min-h-[42px] px-5 py-2 rounded-xl bg-navy-900 hover:bg-navy-800 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold transition-colors"
          >
            {isSaving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
                <span>Guardando...</span>
              </>
            ) : (
              <>
                <Save className="w-4 h-4 text-emerald-400" />
                <span>Guardar cambios del inmueble</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
