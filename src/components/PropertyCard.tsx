import { memo } from 'react';
import {
  ArrowUpRight,
  Bath,
  BedDouble,
  Camera,
  Droplets,
  MapPin,
  Maximize2,
  ShieldCheck,
  Wifi,
  Zap,
} from 'lucide-react';
import type { Property } from '../types/property';
import { PropertyImage } from './PropertyImage';

interface PropertyCardProps {
  property: Property;
  onSelect: (property: Property) => void;
  priority?: boolean;
}

export const PropertyCard = memo(function PropertyCard({
  property,
  onSelect,
  priority = false,
}: PropertyCardProps) {
  const formattedPrice = `$${property.precioUsd.toLocaleString('en-US')}`;
  const servicesVerified = property.documentosVerificados;
  const serviceLabel = servicesVerified
    ? 'Servicios verificados por el Broker'
    : 'Servicios declarados por el asesor, pendientes de verificación';

  return (
    <article className="group bg-white rounded-2xl border border-slate-200 overflow-hidden flex flex-col transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg hover:border-slate-300">
      <button
        type="button"
        onClick={() => onSelect(property)}
        className="text-left flex flex-col flex-1 w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-navy-900"
      >
        {/* Reference Photo (4:3) */}
        <div className="relative aspect-[4/3] w-full bg-slate-100 overflow-hidden">
          <PropertyImage
            src={property.imagenUrl}
            alt={`${property.titulo} en ${property.urbanizacion}, ${property.ciudad}`}
            priority={priority}
            className="transition-transform duration-300 group-hover:scale-[1.03]"
          />
          <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-navy-950/75 via-navy-950/25 to-transparent pointer-events-none" />

          {property.isDemo && (
            <span className="absolute top-3 left-3 inline-flex items-center rounded-lg border border-amber-300 bg-amber-400 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-amber-950 shadow-sm">
              <span className="sr-only">Propiedad de demostración: </span>
              Demo
            </span>
          )}

          {/* Clean Bottom-Left Price Anchor inside Photo */}
          <div className="absolute bottom-3 left-3.5 right-3.5 flex items-end justify-between gap-2 text-white">
            <div>
              <p className="font-display text-xl sm:text-2xl font-bold tracking-tight tabular-nums leading-none">
                {formattedPrice}
                <span className="text-xs font-medium text-slate-200 ml-1">
                  USD{property.operacion === 'Alquiler' ? ' / mes' : ''}
                </span>
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              {property.galeriaUrls && property.galeriaUrls.length > 1 && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-white bg-navy-950/65 backdrop-blur-sm px-2 py-0.5 rounded">
                  <Camera className="w-3 h-3" />
                  <span>{property.galeriaUrls.length}</span>
                </span>
              )}
              <span className="font-mono text-[11px] font-medium text-slate-200 bg-navy-950/65 backdrop-blur-sm px-2 py-0.5 rounded">
                {property.codigo}
              </span>
            </div>
          </div>
        </div>

        {/* Card Content */}
        <div className="p-4 sm:p-5 flex flex-col flex-1 justify-between gap-4">
          <div className="space-y-2.5">
            {/* Clean Unboxed Metadata + Verified Label */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                <span className="font-semibold text-navy-900">
                  {property.operacion}
                </span>
                <span aria-hidden="true">·</span>
                <span>{property.tipoInmueble}</span>
              </div>

              {property.documentosVerificados && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>Documentos Verificados</span>
                </span>
              )}
            </div>

            {/* Title */}
            <h3 className="font-display text-base sm:text-[17px] font-semibold text-navy-900 leading-snug line-clamp-2 group-hover:text-emerald-800 transition-colors">
              {property.titulo}
            </h3>

            {/* Exact Location */}
            <p className="flex items-center gap-1.5 text-xs sm:text-sm text-slate-600">
              <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="truncate">
                {property.urbanizacion}, {property.ciudad}
              </span>
            </p>
          </div>

          {/* Specs & Active Utilities Footer */}
          <div className="pt-3.5 border-t border-slate-100 space-y-3">
            {/* Dimensions */}
            <div className="flex items-center gap-4 text-xs text-slate-600 tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <BedDouble className="w-3.5 h-3.5 text-slate-400" />
                {property.habitaciones} hab
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Bath className="w-3.5 h-3.5 text-slate-400" />
                {property.banos} baños
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Maximize2 className="w-3.5 h-3.5 text-slate-400" />
                {property.metrosCuadrados} m²
              </span>
            </div>

            {/* Active Utility Icons */}
            <div className="flex items-center justify-between gap-2">
              <div
                className="flex items-center gap-2 flex-wrap"
                aria-label={serviceLabel}
              >
                {property.servicios.plantaElectrica && (
                  <span
                    title="Planta eléctrica"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-navy-900 bg-slate-100 px-2 py-1 rounded-md"
                  >
                    <Zap className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>Planta</span>
                  </span>
                )}
                {property.servicios.pozoAgua && (
                  <span
                    title="Pozo de Agua / Tanque"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-navy-900 bg-slate-100 px-2 py-1 rounded-md"
                  >
                    <Droplets className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>Agua</span>
                  </span>
                )}
                {property.servicios.fibraOptica && (
                  <span
                    title="Fibra Óptica"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-navy-900 bg-slate-100 px-2 py-1 rounded-md"
                  >
                    <Wifi className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>Fibra</span>
                  </span>
                )}
                {property.servicios.vigilancia247 && (
                  <span
                    title="Vigilancia 24/7"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-navy-900 bg-slate-100 px-2 py-1 rounded-md"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>24/7</span>
                  </span>
                )}
              </div>

              <span className="inline-flex items-center text-xs font-semibold text-navy-900 group-hover:text-emerald-700 shrink-0">
                Ver ficha
                <ArrowUpRight className="w-3.5 h-3.5 ml-0.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </span>
            </div>
          </div>
        </div>
      </button>
    </article>
  );
});
