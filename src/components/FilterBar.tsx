import { memo } from 'react';
import {
  Building2,
  Droplets,
  MapPin,
  RotateCcw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Wifi,
  Zap,
} from 'lucide-react';
import { CIUDADES_VENEZUELA, TIPOS_INMUEBLE } from '../data/properties';
import type {
  CatalogFilters,
  Ciudad,
  Operacion,
  PriceRangePreset,
  ServiciosGarantizados,
  TipoInmueble,
} from '../types/property';

interface FilterBarProps {
  filters: CatalogFilters;
  onChange: (next: CatalogFilters) => void;
  onReset: () => void;
  resultsCount: number;
  totalCount: number;
  availableCities?: Ciudad[];
}

const OPERATION_OPTIONS: Array<'Todas' | Operacion> = [
  'Todas',
  'Venta',
  'Alquiler',
];

const PRICE_PRESETS: Array<{ value: PriceRangePreset; label: string }> = [
  { value: 'todos', label: 'Cualquier precio (USD)' },
  { value: 'hasta_1500', label: 'Hasta $1,500 (Alquiler)' },
  { value: '1500_3000', label: '$1,500 – $3,000 (Alquiler)' },
  { value: '50k_150k', label: '$50,000 – $150,000 (Venta)' },
  { value: 'mas_150k', label: 'Más de $150,000 (Venta)' },
];

export const FilterBar = memo(function FilterBar({
  filters,
  onChange,
  onReset,
  resultsCount,
  totalCount,
  availableCities,
}: FilterBarProps) {
  const toggleService = (key: keyof ServiciosGarantizados) => {
    onChange({
      ...filters,
      servicios: {
        ...filters.servicios,
        [key]: !filters.servicios[key],
      },
    });
  };

  const cityList =
    availableCities && availableCities.length > 0
      ? availableCities
      : CIUDADES_VENEZUELA;

  const hasActiveFilters =
    filters.search.trim() !== '' ||
    filters.operacion !== 'Todas' ||
    (filters.tipoInmueble && filters.tipoInmueble !== 'Todos') ||
    filters.ciudad !== 'Todas' ||
    filters.pricePreset !== 'todos' ||
    filters.minPrecio !== '' ||
    filters.maxPrecio !== '' ||
    Object.values(filters.servicios).some(Boolean);

  return (
    <section
      aria-label="Buscador y filtros de propiedades"
      className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-6"
    >
      {/* Top Row: Search, Operation, Type, City, Price */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3.5">
        {/* Search Input */}
        <div className="lg:col-span-3">
          <label
            htmlFor="search-input"
            className="block text-xs font-semibold text-slate-600 mb-1.5"
          >
            Buscar zona, urbanización o código
          </label>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="search-input"
              type="text"
              value={filters.search}
              onChange={(e) => onChange({ ...filters, search: e.target.value })}
              placeholder="Ej. Altamira, El Morro, IV-CCS..."
              className="w-full min-h-[44px] pl-10 pr-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-navy-900/20 focus:border-navy-900 transition-colors"
            />
          </div>
        </div>

        {/* Operación Segmented Buttons */}
        <div className="lg:col-span-3">
          <span className="block text-xs font-semibold text-slate-600 mb-1.5">
            Operación
          </span>
          <div
            role="group"
            aria-label="Tipo de operación"
            className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl min-h-[44px]"
          >
            {OPERATION_OPTIONS.map((op) => {
              const active = filters.operacion === op;
              return (
                <button
                  key={op}
                  type="button"
                  onClick={() => onChange({ ...filters, operacion: op })}
                  className={`px-2 py-1.5 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-navy-900 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {op}
                </button>
              );
            })}
          </div>
        </div>

        {/* Tipo de inmueble */}
        <div className="lg:col-span-2">
          <label
            htmlFor="type-select"
            className="block text-xs font-semibold text-slate-600 mb-1.5"
          >
            Tipo
          </label>
          <div className="relative">
            <Building2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              id="type-select"
              value={filters.tipoInmueble || 'Todos'}
              onChange={(e) =>
                onChange({
                  ...filters,
                  tipoInmueble: e.target.value as 'Todos' | TipoInmueble,
                })
              }
              className="w-full min-h-[44px] pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-navy-900/20 focus:border-navy-900 transition-colors"
            >
              <option value="Todos">Todos</option>
              {TIPOS_INMUEBLE.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Ciudad */}
        <div className="lg:col-span-2">
          <label
            htmlFor="city-select"
            className="block text-xs font-semibold text-slate-600 mb-1.5"
          >
            Ciudad
          </label>
          <div className="relative">
            <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              id="city-select"
              value={filters.ciudad}
              onChange={(e) =>
                onChange({
                  ...filters,
                  ciudad: e.target.value as 'Todas' | Ciudad,
                })
              }
              className="w-full min-h-[44px] pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-navy-900/20 focus:border-navy-900 transition-colors"
            >
              <option value="Todas">Todas</option>
              {cityList.map((city) => (
                <option key={city} value={city}>
                  {city}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Rango de precio en USD */}
        <div className="lg:col-span-2">
          <label
            htmlFor="price-preset"
            className="block text-xs font-semibold text-slate-600 mb-1.5"
          >
            Precio (USD)
          </label>
          <div className="relative">
            <SlidersHorizontal className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              id="price-preset"
              value={filters.pricePreset}
              onChange={(e) =>
                onChange({
                  ...filters,
                  pricePreset: e.target.value as PriceRangePreset,
                  minPrecio: '',
                  maxPrecio: '',
                })
              }
              className="w-full min-h-[44px] pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-navy-900/20 focus:border-navy-900 transition-colors"
            >
              {PRICE_PRESETS.map((preset) => (
                <option key={preset.value} value={preset.value}>
                  {preset.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Custom Min / Max USD row + Highlighted Servicios Garantizados */}
      <div
        id="servicios-garantizados"
        className="mt-5 pt-5 border-t border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-5"
      >
        <div className="flex-1">
          <div className="flex items-center gap-2 mb-2.5">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <h2 className="text-sm font-bold text-navy-900">
              Servicios Garantizados
            </h2>
            <span className="text-xs text-slate-500 hidden sm:inline">
              · Filtra inmuebles con continuidad operativa comprobada
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5">
            <label
              className={`flex items-center gap-3 px-3.5 py-2.5 min-h-[44px] rounded-xl border cursor-pointer transition-colors select-none ${
                filters.servicios.plantaElectrica
                  ? 'bg-emerald-50 border-emerald-500 text-navy-900'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300'
              }`}
            >
              <input
                type="checkbox"
                checked={filters.servicios.plantaElectrica}
                onChange={() => toggleService('plantaElectrica')}
                className="w-4 h-4 accent-emerald-600 rounded shrink-0"
              />
              <Zap
                className={`w-4 h-4 shrink-0 ${
                  filters.servicios.plantaElectrica
                    ? 'text-emerald-600'
                    : 'text-slate-400'
                }`}
              />
              <span className="text-xs sm:text-sm font-medium whitespace-nowrap">
                Planta Eléctrica 100%
              </span>
            </label>

            <label
              className={`flex items-center gap-3 px-3.5 py-2.5 min-h-[44px] rounded-xl border cursor-pointer transition-colors select-none ${
                filters.servicios.pozoAgua
                  ? 'bg-emerald-50 border-emerald-500 text-navy-900'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300'
              }`}
            >
              <input
                type="checkbox"
                checked={filters.servicios.pozoAgua}
                onChange={() => toggleService('pozoAgua')}
                className="w-4 h-4 accent-emerald-600 rounded shrink-0"
              />
              <Droplets
                className={`w-4 h-4 shrink-0 ${
                  filters.servicios.pozoAgua
                    ? 'text-emerald-600'
                    : 'text-slate-400'
                }`}
              />
              <span className="text-xs sm:text-sm font-medium whitespace-nowrap">
                Pozo de Agua / Tanque
              </span>
            </label>

            <label
              className={`flex items-center gap-3 px-3.5 py-2.5 min-h-[44px] rounded-xl border cursor-pointer transition-colors select-none ${
                filters.servicios.fibraOptica
                  ? 'bg-emerald-50 border-emerald-500 text-navy-900'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300'
              }`}
            >
              <input
                type="checkbox"
                checked={filters.servicios.fibraOptica}
                onChange={() => toggleService('fibraOptica')}
                className="w-4 h-4 accent-emerald-600 rounded shrink-0"
              />
              <Wifi
                className={`w-4 h-4 shrink-0 ${
                  filters.servicios.fibraOptica
                    ? 'text-emerald-600'
                    : 'text-slate-400'
                }`}
              />
              <span className="text-xs sm:text-sm font-medium whitespace-nowrap">
                Fibra Óptica
              </span>
            </label>

            <label
              className={`flex items-center gap-3 px-3.5 py-2.5 min-h-[44px] rounded-xl border cursor-pointer transition-colors select-none ${
                filters.servicios.vigilancia247
                  ? 'bg-emerald-50 border-emerald-500 text-navy-900'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300'
              }`}
            >
              <input
                type="checkbox"
                checked={filters.servicios.vigilancia247}
                onChange={() => toggleService('vigilancia247')}
                className="w-4 h-4 accent-emerald-600 rounded shrink-0"
              />
              <ShieldCheck
                className={`w-4 h-4 shrink-0 ${
                  filters.servicios.vigilancia247
                    ? 'text-emerald-600'
                    : 'text-slate-400'
                }`}
              />
              <span className="text-xs sm:text-sm font-medium whitespace-nowrap">
                Vigilancia 24/7
              </span>
            </label>
          </div>
        </div>
      </div>

      {/* Custom USD range + Results status bar */}
      <div className="mt-4 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
          <span className="font-medium text-slate-700">Presupuesto exacto (USD):</span>
          <input
            type="number"
            min="0"
            inputMode="numeric"
            value={filters.minPrecio}
            onChange={(e) =>
              onChange({
                ...filters,
                minPrecio: e.target.value,
                pricePreset: 'todos',
              })
            }
            placeholder="Mín $"
            aria-label="Precio mínimo en USD"
            className="w-24 min-h-[36px] px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-lg text-xs tabular-nums focus:bg-white focus:outline-none focus:border-navy-900"
          />
          <span className="text-slate-400">–</span>
          <input
            type="number"
            min="0"
            inputMode="numeric"
            value={filters.maxPrecio}
            onChange={(e) =>
              onChange({
                ...filters,
                maxPrecio: e.target.value,
                pricePreset: 'todos',
              })
            }
            placeholder="Máx $"
            aria-label="Precio máximo en USD"
            className="w-24 min-h-[36px] px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-lg text-xs tabular-nums focus:bg-white focus:outline-none focus:border-navy-900"
          />
        </div>

        <div className="flex items-center gap-4">
          <p className="text-xs sm:text-sm text-slate-600 tabular-nums">
            Mostrando <strong className="text-navy-900">{resultsCount}</strong> de{' '}
            {totalCount} propiedades
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-navy-900 hover:text-emerald-700 py-1.5 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Limpiar filtros</span>
            </button>
          )}
        </div>
      </div>
    </section>
  );
});

