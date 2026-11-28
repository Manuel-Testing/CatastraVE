import { jsPDF } from 'jspdf';
import type { BrandConfig, Property } from '../types/property';
import {
  DEFAULT_ACCENT_COLOR,
  DEFAULT_PRIMARY_COLOR,
  getRelativeLuminance,
  hexToRgbTuple,
  mixHexColors,
  normalizeHexColor,
} from './brandTheme';

export interface GeneratePdfOptions {
  brandName?: string;
  brandConfig?: BrandConfig;
  exchangeRate?: number;
  includeAdvisorContact?: boolean;
}

async function loadImageAsJpegDataUrl(
  src: string
): Promise<{ dataUrl: string; width: number; height: number } | null> {
  if (!src) return null;
  return new Promise((resolve) => {
    let settled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';

    const finish = (
      result: { dataUrl: string; width: number; height: number } | null
    ) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      img.onload = null;
      img.onerror = null;
      resolve(result);
    };

    const timer = setTimeout(() => finish(null), 8000);

    img.onload = () => {
      try {
        const maxW = 960;
        const maxH = 720;
        const canvas = document.createElement('canvas');
        canvas.width = maxW;
        canvas.height = maxH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          finish(null);
          return;
        }
        const scale = Math.max(
          maxW / img.naturalWidth,
          maxH / img.naturalHeight
        );
        const drawW = img.naturalWidth * scale;
        const drawH = img.naturalHeight * scale;
        const dx = (maxW - drawW) / 2;
        const dy = (maxH - drawH) / 2;
        ctx.fillStyle = '#F1F5F9';
        ctx.fillRect(0, 0, maxW, maxH);
        ctx.drawImage(img, dx, dy, drawW, drawH);
        finish({
          dataUrl: canvas.toDataURL('image/jpeg', 0.88),
          width: maxW,
          height: maxH,
        });
      } catch {
        finish(null);
      }
    };
    img.onerror = () => finish(null);
    img.src = src;
  });
}

async function loadLogoAsPngDataUrl(
  src?: string
): Promise<{ dataUrl: string; aspectRatio: number } | null> {
  if (!src) return null;
  return new Promise((resolve) => {
    let settled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';

    const finish = (
      result: { dataUrl: string; aspectRatio: number } | null
    ) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      img.onload = null;
      img.onerror = null;
      resolve(result);
    };

    const timer = setTimeout(() => finish(null), 6000);

    img.onload = () => {
      try {
        const natW = img.naturalWidth;
        const natH = img.naturalHeight;
        if (natW <= 0 || natH <= 0) {
          finish(null);
          return;
        }
        const maxDim = 360;
        const scale = Math.min(1, maxDim / Math.max(natW, natH));
        const w = Math.max(1, Math.round(natW * scale));
        const h = Math.max(1, Math.round(natH * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          finish(null);
          return;
        }
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        finish({
          dataUrl: canvas.toDataURL('image/png'),
          aspectRatio: natW / natH,
        });
      } catch {
        finish(null);
      }
    };
    img.onerror = () => finish(null);
    img.src = src;
  });
}

function asciiSafe(text: string): string {
  return text
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .replace(/\s+\n/g, '\n')
    .trim();
}

export async function generatePropertyPdf(
  property: Property,
  options: GeneratePdfOptions = {}
): Promise<void> {
  const {
    brandConfig,
    brandName: fallbackBrandName = 'CatastraVE',
    exchangeRate = 46.5,
    includeAdvisorContact = true,
  } = options;

  const activeBrandName = brandConfig?.brandName || fallbackBrandName;
  const primaryHex = normalizeHexColor(
    brandConfig?.primaryColor,
    DEFAULT_PRIMARY_COLOR
  );
  const accentHex = normalizeHexColor(
    brandConfig?.accentColor,
    DEFAULT_ACCENT_COLOR
  );
  const accentSoftHex = mixHexColors(accentHex, '#FFFFFF', 0.9);
  const accentBorderHex = mixHexColors(accentHex, '#FFFFFF', 0.65);
  const accentDarkHex = mixHexColors(accentHex, '#000000', 0.15);
  const accentOnPrimaryHex =
    getRelativeLuminance(accentHex) < 0.3
      ? mixHexColors(accentHex, '#FFFFFF', 0.55)
      : accentHex;

  const isLightPrimary = getRelativeLuminance(primaryHex) > 0.45;
  const PRIMARY = hexToRgbTuple(primaryHex);
  const PRIMARY_INK: [number, number, number] = isLightPrimary
    ? [15, 23, 42]
    : PRIMARY;
  const HEADER_TEXT: [number, number, number] = isLightPrimary
    ? [15, 23, 42]
    : [255, 255, 255];
  const HEADER_MUTED: [number, number, number] = isLightPrimary
    ? [71, 85, 105]
    : [203, 213, 225];
  const ACCENT = hexToRgbTuple(accentDarkHex);
  const ACCENT_ON_DARK = hexToRgbTuple(
    isLightPrimary ? accentDarkHex : accentOnPrimaryHex
  );
  const ACCENT_BG = hexToRgbTuple(accentSoftHex);
  const ACCENT_BORDER = hexToRgbTuple(accentBorderHex);

  const validRate =
    Number.isFinite(exchangeRate) && exchangeRate > 0 ? exchangeRate : 46.5;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = 210;
  const pageHeight = 297;
  const margin = 15;
  const contentWidth = pageWidth - margin * 2; // 180mm

  const SLATE_900: [number, number, number] = [15, 23, 42];
  const SLATE_700: [number, number, number] = [51, 65, 85];
  const SLATE_500: [number, number, number] = [100, 116, 139];
  const SLATE_100: [number, number, number] = [248, 250, 252];
  const BORDER: [number, number, number] = [226, 232, 240];

  const [loadedImage, loadedLogo] = await Promise.all([
    loadImageAsJpegDataUrl(property.imagenUrl),
    loadLogoAsPngDataUrl(brandConfig?.logoUrl),
  ]);

  // 1. Top Branded Header Bar
  doc.setFillColor(...PRIMARY);
  doc.rect(0, 0, pageWidth, 25, 'F');

  let brandTextX = margin;
  if (loadedLogo) {
    const maxLogoH = 14;
    const maxLogoW = 28;
    let drawW = maxLogoH * loadedLogo.aspectRatio;
    let drawH = maxLogoH;
    if (drawW > maxLogoW) {
      drawW = maxLogoW;
      drawH = drawW / loadedLogo.aspectRatio;
    }
    const logoY = (25 - drawH) / 2;
    doc.addImage(loadedLogo.dataUrl, 'PNG', margin, logoY, drawW, drawH);
    brandTextX = margin + drawW + 4;
  }

  doc.setTextColor(...HEADER_TEXT);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.text(asciiSafe(activeBrandName), brandTextX, 11.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(...HEADER_MUTED);
  doc.text(
    'FICHA TECNICA COMERCIAL · SIN DATOS SENSIBLES',
    brandTextX,
    17.5
  );

  // Right side of header: Operation + Code
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...ACCENT_ON_DARK);
  doc.text(
    `${property.operacion.toUpperCase()}  |  ${property.codigo}`,
    pageWidth - margin,
    11.5,
    { align: 'right' }
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(...HEADER_MUTED);
  doc.text(
    property.documentosVerificados
      ? 'DOCUMENTOS VERIFICADOS'
      : 'FICHA INFORMATIVA',
    pageWidth - margin,
    17.5,
    { align: 'right' }
  );

  let y = 33;

  // 2. Title + Location (Left) & Price Box (Right)
  const titleMaxWidth = 114;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(...PRIMARY_INK);
  const titleLines = doc.splitTextToSize(
    asciiSafe(property.titulo),
    titleMaxWidth
  ) as string[];
  const clippedTitleLines = titleLines.slice(0, 3);
  doc.text(clippedTitleLines, margin, y);

  const titleBottomY = y + clippedTitleLines.length * 5.8;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...SLATE_500);
  doc.text(
    asciiSafe(
      `${property.tipoInmueble} · ${property.urbanizacion}, ${property.ciudad}, Venezuela`
    ),
    margin,
    titleBottomY + 1.5
  );

  // Price Box on Right
  const priceBoxW = 60;
  const priceBoxX = pageWidth - margin - priceBoxW;
  const priceBoxY = 30;
  const priceBoxH = 24;
  doc.setFillColor(...SLATE_100);
  doc.setDrawColor(...BORDER);
  doc.roundedRect(priceBoxX, priceBoxY, priceBoxW, priceBoxH, 2.5, 2.5, 'FD');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...SLATE_500);
  doc.text(
    property.operacion === 'Venta' ? 'PRECIO DE VENTA' : 'CANON MENSUAL',
    priceBoxX + 4,
    priceBoxY + 5.5
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(...PRIMARY_INK);
  const usdText = `$${property.precioUsd.toLocaleString('en-US')} USD`;
  doc.text(usdText, priceBoxX + 4, priceBoxY + 13);

  const bsAmount = property.precioUsd * validRate;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...ACCENT);
  doc.text(
    `Ref. Bs. ${bsAmount.toLocaleString('es-VE', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`,
    priceBoxX + 4,
    priceBoxY + 19.5
  );

  y = Math.max(titleBottomY + 8, priceBoxY + priceBoxH + 6);

  // 3. Property Photo (Left 96x72mm) + Specs & Guaranteed Services (Right 78mm)
  const imgW = 96;
  const imgH = 72;

  if (loadedImage) {
    doc.addImage(loadedImage.dataUrl, 'JPEG', margin, y, imgW, imgH);
    doc.setDrawColor(...BORDER);
    doc.rect(margin, y, imgW, imgH);
  } else {
    doc.setFillColor(...PRIMARY);
    doc.rect(margin, y, imgW, imgH, 'F');
    doc.setTextColor(...HEADER_TEXT);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(asciiSafe(property.ciudad), margin + imgW / 2, y + imgH / 2, {
      align: 'center',
    });
  }

  // Right Column beside Photo
  const sideX = margin + imgW + 6;
  const sideW = contentWidth - imgW - 6; // 78mm

  // Specs Box
  doc.setFillColor(...SLATE_100);
  doc.setDrawColor(...BORDER);
  doc.roundedRect(sideX, y, sideW, 32, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...PRIMARY_INK);
  doc.text('ESPECIFICACIONES', sideX + 4, y + 6);

  const specs: Array<[string, string]> = [
    ['Habitaciones:', `${property.habitaciones}`],
    ['Baños:', `${property.banos}`],
    ['Superficie:', `${property.metrosCuadrados} m2`],
    ['Estacionamiento:', `${property.puestosEstacionamiento} puestos`],
  ];
  doc.setFontSize(8.5);
  specs.forEach(([label, val], idx) => {
    const rowY = y + 12.5 + idx * 5.2;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...SLATE_500);
    doc.text(label, sideX + 4, rowY);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...SLATE_900);
    doc.text(val, sideX + sideW - 4, rowY, { align: 'right' });
  });

  // Guaranteed Services Box
  const servY = y + 36;
  doc.setFillColor(...ACCENT_BG);
  doc.setDrawColor(...ACCENT_BORDER);
  doc.roundedRect(sideX, servY, sideW, 36, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...ACCENT);
  doc.text('SERVICIOS GARANTIZADOS', sideX + 4, servY + 6);

  const serviceRows: Array<[string, boolean]> = [
    ['Planta Eléctrica 100%', property.servicios.plantaElectrica],
    ['Pozo de Agua / Tanque', property.servicios.pozoAgua],
    ['Fibra Óptica Activa', property.servicios.fibraOptica],
    ['Vigilancia 24/7', property.servicios.vigilancia247],
  ];

  doc.setFontSize(8.5);
  serviceRows.forEach(([label, active], idx) => {
    const rowY = servY + 13 + idx * 5.6;
    doc.setFont('helvetica', active ? 'bold' : 'normal');
    if (active) {
      doc.setTextColor(...PRIMARY_INK);
      doc.text(`[SI]  ${label}`, sideX + 4, rowY);
    } else {
      doc.setTextColor(...SLATE_500);
      doc.text(`[--]  ${label} (No aplica)`, sideX + 4, rowY);
    }
  });

  y += imgH + 8;

  // 4. Descripción Comercial
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...PRIMARY_INK);
  doc.text('Descripción del inmueble', margin, y);
  y += 2;
  doc.setDrawColor(...BORDER);
  doc.line(margin, y, pageWidth - margin, y);
  y += 5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.2);
  doc.setTextColor(...SLATE_700);
  const descLines = doc.splitTextToSize(
    asciiSafe(property.descripcion),
    contentWidth
  ) as string[];
  const maxDescLines = Math.min(descLines.length, 13);
  for (let i = 0; i < maxDescLines; i++) {
    doc.text(descLines[i], margin, y);
    y += 4.3;
  }

  y += 4;

  if (y > 214) {
    doc.addPage();
    y = 20;
  }

  // 5. Estado Legal Verificado (Left 92mm) & Estimado Financiero (Right 82mm)
  const legalW = 92;
  const finX = margin + legalW + 6;
  const finW = contentWidth - legalW - 6;
  const boxH = 44;

  doc.setFillColor(...SLATE_100);
  doc.setDrawColor(...BORDER);
  doc.roundedRect(margin, y, legalW, boxH, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...PRIMARY_INK);
  doc.text('ESTADO LEGAL AUDITADO', margin + 4, y + 6);

  const legalItems: Array<[string, string]> = [
    ['Ficha Catastral:', property.estadoLegal.fichaCatastral],
    ['Solvencias:', property.estadoLegal.solvenciaMunicipal],
    ['Registro Público:', property.estadoLegal.registroPublico],
    [
      'Condominio:',
      property.estadoLegal.condominioSolvente
        ? 'Solvente al día'
        : 'En conciliación',
    ],
  ];

  let legalY = y + 12;
  doc.setFontSize(7.8);
  legalItems.forEach(([lbl, val]) => {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...SLATE_700);
    doc.text(lbl, margin + 4, legalY);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...SLATE_500);
    const trimmedVal =
      asciiSafe(val).length > 36
        ? `${asciiSafe(val).slice(0, 35)}...`
        : asciiSafe(val);
    doc.text(trimmedVal, margin + 30, legalY);
    legalY += 7.2;
  });

  // Financial Summary Box
  doc.setFillColor(...PRIMARY);
  doc.roundedRect(finX, y, finW, boxH, 2, 2, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...ACCENT_ON_DARK);
  doc.text(
    `ESTIMADO FINANCIERO (${validRate.toFixed(2)} Bs/USD)`,
    finX + 4,
    y + 6
  );

  const isVenta = property.operacion === 'Venta';
  const baseUsd = property.precioUsd;
  const reservaUsd = isVenta ? baseUsd * 0.1 : baseUsd * 3;
  const gastosUsd = isVenta ? baseUsd * 0.035 : baseUsd * 1;
  const totalInicialUsd = isVenta
    ? reservaUsd + gastosUsd
    : baseUsd + reservaUsd + gastosUsd;

  const finRows: Array<[string, string]> = [
    [
      isVenta ? 'Reserva (10%):' : 'Depósito (3 meses):',
      `$${Math.round(reservaUsd).toLocaleString('en-US')} USD`,
    ],
    [
      isVenta ? 'Gastos legales (~3.5%):' : 'Honorarios / contrato:',
      `$${Math.round(gastosUsd).toLocaleString('en-US')} USD`,
    ],
    [
      isVenta ? 'Total cierre estimado:' : 'Inicial total (inc. 1er mes):',
      `$${Math.round(totalInicialUsd).toLocaleString('en-US')} USD`,
    ],
  ];

  let finY = y + 14;
  finRows.forEach(([lbl, val], idx) => {
    doc.setFont('helvetica', idx === 2 ? 'bold' : 'normal');
    doc.setFontSize(8);
    if (idx === 2) {
      doc.setTextColor(...ACCENT_ON_DARK);
    } else {
      doc.setTextColor(...HEADER_MUTED);
    }
    doc.text(lbl, finX + 4, finY);
    doc.setTextColor(...HEADER_TEXT);
    doc.text(val, finX + finW - 4, finY, { align: 'right' });
    finY += 8.5;
  });

  // 6. Corporate Branded Footer (never includes owner PII or commissions)
  const footerY = pageHeight - 21;
  doc.setDrawColor(...BORDER);
  doc.line(margin, footerY - 3, pageWidth - margin, footerY - 3);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...PRIMARY_INK);
  if (includeAdvisorContact) {
    doc.text(
      asciiSafe(
        `Contacto para agendar visita: ${property.asesorNombre} · WhatsApp +${property.asesorTelefono}`
      ),
      margin,
      footerY + 2
    );
  } else {
    doc.text(
      'Ficha técnica compartida (Operación MLS / Colegas · Sin teléfono de contacto directo)',
      margin,
      footerY + 2
    );
  }

  const brandMetaParts = [
    activeBrandName,
    brandConfig?.websiteUrl?.replace(/^https?:\/\//i, ''),
    brandConfig?.instagramHandle,
    brandConfig?.contactEmail,
    brandConfig?.officeAddress,
  ].filter((part): part is string => Boolean(part && part.trim()));

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...SLATE_500);
  doc.text(
    asciiSafe(
      `${brandMetaParts.join(' · ')} · Código ${property.codigo}`
    ).slice(0, 115),
    margin,
    footerY + 7.2
  );

  if (brandConfig?.footerNote) {
    doc.setFontSize(7);
    doc.text(
      asciiSafe(brandConfig.footerNote).slice(0, 118),
      margin,
      footerY + 11.4
    );
  }

  const safeCity = property.ciudad.replace(/\s+/g, '');
  doc.save(`Ficha-${property.codigo}-${safeCity}.pdf`);
}
