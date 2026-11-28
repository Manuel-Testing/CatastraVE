import path from 'path';
import type {
  Operacion,
  TipoExclusividad,
  TipoInmueble,
} from '../src/types/property';

export const PORT = Number(process.env.PORT) || 3000;

export const DATA_DIR = path.resolve(process.cwd(), '.data');
export const STORE_PATH = path.join(DATA_DIR, 'store.json');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
export const VAULT_DIR = path.join(DATA_DIR, 'vault');

export const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
export const MAX_IMAGE_BYTES = 3.5 * 1024 * 1024; // 3.5 MB binary cap
export const MAX_VAULT_BYTES = 5 * 1024 * 1024; // 5 MB cap for private legal docs
export const MAX_PRICE_USD = 50_000_000;
export const AI_TIMEOUT_MS = 25_000;

export const VALID_OPERACIONES: Operacion[] = ['Venta', 'Alquiler'];

export const VALID_TIPOS: TipoInmueble[] = [
  'Apartamento',
  'Casa / Quinta',
  'Townhouse',
  'Penthouse',
  'Local Comercial',
  'Oficina',
  'Terreno / Parcela',
  'Galpón Industrial',
  'Anexo / Estudio',
  'Edificio',
];

export const VALID_EXCLUSIVIDADES: TipoExclusividad[] = [
  'Exclusiva',
  'Compartida',
  'Abierta',
];

export const CITY_CODES: Record<string, string> = {
  Caracas: 'CCS',
  Valencia: 'VLN',
  Maracaibo: 'MCB',
  Lechería: 'LCH',
  'Puerto Cabello': 'PBL',
  Barquisimeto: 'BRQ',
  'Margarita (Porlamar)': 'PMG',
  Maracay: 'MCY',
  Mérida: 'MRD',
  'San Cristóbal': 'SCT',
  'Puerto Ordaz': 'PZO',
  Maturín: 'MAT',
  Barcelona: 'BLA',
  Barinas: 'BRN',
  Cumaná: 'CUM',
  'Punto Fijo': 'PTF',
  'Guarenas / Guatire': 'GUA',
  'Los Teques': 'LTQ',
};

export function getCityCodePrefix(ciudad: string): string {
  const direct = CITY_CODES[ciudad];
  if (direct) return direct;
  const ascii = ciudad
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z]/g, '')
    .toUpperCase();
  return (ascii.slice(0, 3) || 'VEN').padEnd(3, 'X');
}
