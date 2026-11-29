import type { CommercialMode } from '../types/property';

export interface WhiteLabelPackage {
  id: CommercialMode;
  name: string;
  audience: string;
  priceLabel: string;
  billingNote: string;
  summary: string;
  deliverables: Array<{
    title: string;
    detail: string;
  }>;
}

export const CATASTRAVE_STORY = {
  brandName: 'CatastraVE',
  etymology:
    'De "Catastro" (orden territorial, titularidad limpia y registro municipal) + "VE" (infraestructura pensada para la realidad operativa de Venezuela).',
  vaultTitle: 'Bóveda Privada + Cero Puenteo',
  vaultDetail:
    'Los recaudos legales (ficha catastral, solvencias y documento de propiedad) se auditan en privado antes de otorgar el sello verificado, y el teléfono del propietario jamás se expone al público ni en fichas PDF.',
  headline:
    'Nacimos para resolver el verdadero cuello de botella inmobiliario en Venezuela: la desconfianza antes de visitar.',
  narrative: [
    'En el mercado inmobiliario venezolano conviven clientes e inversionistas exigentes con portales llenos de anuncios duplicados, precios desfasados e incertidumbre sobre si un inmueble realmente cuenta con planta eléctrica, pozo de agua, fibra óptica o documentos listos para Registro.',
    'CatastraVE ordena primero el expediente catastral y certifica los servicios esenciales del inmueble; luego facilita la difusión en Facebook Marketplace, redes sociales y WhatsApp con calculadora Bs/USD dinámica y ficha PDF corporativa sin exponer al propietario.',
    'Toda la plataforma opera bajo el esquema Marca Blanca Llave en Mano: cada agencia inmobiliaria luce su propio logotipo, paleta de colores, datos de contacto, fichas PDF con su sello y control total de su equipo de asesores.',
  ],
};

export const WHITE_LABEL_PACKAGE: WhiteLabelPackage = {
  id: 'marca_blanca',
  name: 'Plan Marca Blanca Llave en Mano',
  audience: 'Agencias inmobiliarias, brokers directores y redes regionales',
  priceLabel: '$290 USD inicio + $49/mes',
  billingNote: 'Identidad 100% propia · Entrega operativa en 48 horas',
  summary:
    'Tu propia plataforma tecnológica inmobiliaria con tu logo, colores corporativos, dominio aislado, bóveda privada de recaudos y fichas PDF con tu marca sin contratar equipo técnico.',
  deliverables: [
    {
      title: 'Estudio Marca Blanca Completo',
      detail:
        'Logo propio, paleta de color primaria y de acento en vivo, tasa Bs/USD editable al día, textos de portada, correo, web, Instagram y dirección corporativa.',
    },
    {
      title: 'Fichas PDF Corporativas (Cliente y MLS)',
      detail:
        'Descarga en 1 clic con el logotipo y colores de tu agencia, calculadora Bs/USD y modo blanco para compartir con colegas sin datos del propietario.',
    },
    {
      title: 'Bóveda Privada y Sello Verificado',
      detail:
        'Resguardo privado de ficha catastral, solvencias municipales, cédula y registro para que el Broker audite cada expediente antes de publicar.',
    },
    {
      title: 'Control Multiplataforma y Auditoría Broker',
      detail:
        'Matriz de enlaces en Facebook Marketplace, franquicia, Instagram y MercadoLibre, copy limpio en 1 clic, aprobación del Broker y autogestión de contraseñas para asesores.',
    },
    {
      title: 'Modo Demostración Bajo Demanda',
      detail:
        'Catálogo limpio sin datos ficticios por defecto y botón exclusivo para cargar o limpiar propiedades de muestra al instante en presentaciones comerciales.',
    },
    {
      title: 'Base de Datos Dedicada y Respaldo Portable',
      detail:
        'Espacio separado por agencia con almacenamiento en la nube y exportación JSON en 1 clic para conservar siempre el control total de tu cartera.',
    },
  ],
};
