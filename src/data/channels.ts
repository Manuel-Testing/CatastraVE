import type { CanalId } from '../types/property';

export interface CanalMeta {
  id: CanalId;
  label: string;
  shortLabel: string;
  placeholderUrl: string;
  hint: string;
}

export const CANALES_DIFUSION: CanalMeta[] = [
  {
    id: 'facebook_marketplace',
    label: 'Facebook Marketplace',
    shortLabel: 'FB Marketplace',
    placeholderUrl: 'https://www.facebook.com/marketplace/item/...',
    hint: 'Canal de mayor flujo en Venezuela. Conviene renovar cada 7 días.',
  },
  {
    id: 'portal_franquicia',
    label: 'Portal / Intranet de Franquicia',
    shortLabel: 'Franquicia',
    placeholderUrl: 'https://franquicia.tuinmobiliaria.com/ficha/...',
    hint: 'Registro interno en la red MLS o portal oficial de la franquicia.',
  },
  {
    id: 'instagram',
    label: 'Instagram (Post / Reels)',
    shortLabel: 'Instagram',
    placeholderUrl: 'https://www.instagram.com/p/...',
    hint: 'Publicación visual o Reel en la cuenta del asesor o de la oficina.',
  },
  {
    id: 'mercadolibre',
    label: 'MercadoLibre Inmuebles',
    shortLabel: 'MercadoLibre',
    placeholderUrl: 'https://inmueble.mercadolibre.com.ve/...',
    hint: 'Clasificado tradicional con alto posicionamiento en búsquedas.',
  },
  {
    id: 'whatsapp_status',
    label: 'WhatsApp Business / Estados',
    shortLabel: 'WhatsApp',
    placeholderUrl: '',
    hint: 'Difusión en catálogo de WhatsApp Business y grupos de colegas.',
  },
];

export function formatMarketplaceCopy(property: {
  codigo: string;
  titulo: string;
  operacion: string;
  tipoInmueble: string;
  ciudad: string;
  urbanizacion: string;
  precioUsd: number;
  habitaciones: number;
  banos: number;
  metrosCuadrados: number;
  puestosEstacionamiento: number;
  servicios: {
    plantaElectrica: boolean;
    pozoAgua: boolean;
    fibraOptica: boolean;
    vigilancia247: boolean;
  };
  descripcion: string;
}): string {
  const services: string[] = [];
  if (property.servicios.plantaElectrica) services.push('Planta Eléctrica 100%');
  if (property.servicios.pozoAgua) services.push('Pozo de Agua / Tanque');
  if (property.servicios.fibraOptica) services.push('Fibra Óptica');
  if (property.servicios.vigilancia247) services.push('Vigilancia 24/7');

  return [
    `${property.operacion.toUpperCase()} | ${property.titulo}`,
    `📍 ${property.urbanizacion}, ${property.ciudad}`,
    `💵 $${property.precioUsd.toLocaleString('en-US')} USD${property.operacion === 'Alquiler' ? ' / mes' : ''}`,
    `📐 ${property.metrosCuadrados} m² · ${property.habitaciones} Hab · ${property.banos} Baños · ${property.puestosEstacionamiento} Estac.`,
    services.length > 0 ? `✅ Servicios garantizados: ${services.join(' · ')}` : '',
    '',
    property.descripcion,
    '',
    `Código de referencia: ${property.codigo}`,
  ]
    .filter((line) => line !== undefined)
    .join('\n')
    .trim();
}
