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

  const footerContactText = includeAdvisorContact
    ? `Contacto para agendar visita: ${property.asesorNombre} · WhatsApp +${property.asesorTelefono}`
    : 'Ficha técnica compartida (Operación MLS / Colegas · Sin teléfono de contacto directo)';
  const brandMetaParts = [
    activeBrandName,
    brandConfig?.websiteUrl?.replace(/^https?:\/\//i, ''),
    brandConfig?.instagramHandle,
    brandConfig?.contactEmail,
    brandConfig?.officeAddress,
  ].filter((part): part is string => Boolean(part && part.trim()));
  const footerMetaText = `${brandMetaParts.join(' · ')} · Código ${property.codigo}`;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.4);
  const footerContactLines = doc.splitTextToSize(
    asciiSafe(footerContactText),
    contentWidth - 30
  ) as string[];
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  const footerMetaLines = doc.splitTextToSize(
    asciiSafe(footerMetaText),
    contentWidth
  ) as string[];
  doc.setFontSize(6.8);
  const footerNoteLines = brandConfig?.footerNote
    ? (doc.splitTextToSize(
        asciiSafe(brandConfig.footerNote),
        contentWidth
      ) as string[])
    : [];

  const footerContactLineHeight = 4.2;
  const footerMetaLineHeight = 3.4;
  const footerNoteLineHeight = 3.2;
  const footerBaseHeight =
    4.5 +
    footerContactLines.length * footerContactLineHeight +
    (footerMetaLines.length > 0 ? 2 + footerMetaLines.length * footerMetaLineHeight : 0);
  const footerWithNoteHeight =
    footerBaseHeight +
    (footerNoteLines.length > 0 ? 2 + footerNoteLines.length * footerNoteLineHeight : 0);
  const maxRepeatedFooterHeight = 44;
  const includeNoteInFooter = footerWithNoteHeight <= maxRepeatedFooterHeight;
  const footerHeight = includeNoteInFooter ? footerWithNoteHeight : footerBaseHeight;
  const footerTop = pageHeight - footerHeight;
  const contentBottom = footerTop - 5;
  const appendixFooterNoteLines = includeNoteInFooter ? [] : footerNoteLines;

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

  const startContentPage = () => {
    doc.addPage();
    y = 20;
  };

  const ensureContentSpace = (requiredHeight: number) => {
    if (y + requiredHeight > contentBottom) {
      startContentPage();
      return true;
    }
    return false;
  };

  // 2. Title + Location (Left) & Price Box (Right)
  const titleMaxWidth = 114;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(...PRIMARY_INK);
  const titleLines = doc.splitTextToSize(
    asciiSafe(property.titulo),
    titleMaxWidth
  ) as string[];
  doc.text(titleLines, margin, y);

  const titleBottomY = y + titleLines.length * 5.8;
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

  ensureContentSpace(imgH);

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
  const drawDescriptionHeading = (isContinuation = false) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...PRIMARY_INK);
    doc.text(
      isContinuation
        ? 'Descripción del inmueble (continuación)'
        : 'Descripción del inmueble',
      margin,
      y
    );
    y += 2;
    doc.setDrawColor(...BORDER);
    doc.line(margin, y, pageWidth - margin, y);
    y += 5;
  };

  ensureContentSpace(18);
  drawDescriptionHeading();

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.2);
  doc.setTextColor(...SLATE_700);
  const descLines = doc.splitTextToSize(
    asciiSafe(property.descripcion),
    contentWidth
  ) as string[];
  for (const descLine of descLines) {
    if (y + 4.3 > contentBottom) {
      startContentPage();
      drawDescriptionHeading(true);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.2);
      doc.setTextColor(...SLATE_700);
    }
    doc.text(descLine, margin, y);
    y += 4.3;
  }

  y += 4;

  // 5. Estado Legal Verificado (Left 92mm) & Estimado Financiero (Right 82mm)
  const legalW = 92;
  const finX = margin + legalW + 6;
  const finW = contentWidth - legalW - 6;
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

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  const legalLayouts = legalItems.map(([label, value]) => {
    const safeValue = asciiSafe(value) || 'Pendiente de verificación';
    const valueLines = doc.splitTextToSize(
      safeValue,
      legalW - 34
    ) as string[];
    return {
      label,
      valueLines,
      rowHeight: Math.max(7.2, valueLines.length * 3.6 + 2.4),
    };
  });
  const boxH = Math.max(
    44,
    12 + legalLayouts.reduce((total, item) => total + item.rowHeight, 0) + 2
  );

  ensureContentSpace(boxH);

  doc.setFillColor(...SLATE_100);
  doc.setDrawColor(...BORDER);
  doc.roundedRect(margin, y, legalW, boxH, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...PRIMARY_INK);
  doc.text('ESTADO LEGAL AUDITADO', margin + 4, y + 6);

  let legalY = y + 12;
  doc.setFontSize(7.8);
  legalLayouts.forEach(({ label, valueLines, rowHeight }) => {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...SLATE_700);
    doc.text(label, margin + 4, legalY);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...SLATE_500);
    valueLines.forEach((valueLine, index) => {
      doc.text(valueLine, margin + 30, legalY + index * 3.6);
    });
    legalY += rowHeight;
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

  y += boxH + 6;

  if (appendixFooterNoteLines.length > 0) {
    ensureContentSpace(16);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...PRIMARY_INK);
    doc.text('Información adicional de la marca', margin, y);
    y += 5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...SLATE_700);
    appendixFooterNoteLines.forEach((noteLine) => {
      if (y + 3.8 > contentBottom) {
        startContentPage();
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.setTextColor(...PRIMARY_INK);
        doc.text('Información adicional de la marca (continuación)', margin, y);
        y += 6;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(...SLATE_700);
      }
      doc.text(noteLine, margin, y);
      y += 3.8;
    });
  }

  // 6. Corporate Branded Footer (never includes owner PII or commissions)
  // Render it after all content so every additional page receives the same
  // footer and the total page count is always accurate.
  const totalPages = doc.getNumberOfPages();
  for (let pageNumber = 1; pageNumber <= totalPages; pageNumber++) {
    doc.setPage(pageNumber);
    doc.setDrawColor(...BORDER);
    doc.line(margin, footerTop, pageWidth - margin, footerTop);

    let footerY = footerTop + 4.5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.4);
    doc.setTextColor(...PRIMARY_INK);
    footerContactLines.forEach((line) => {
      doc.text(line, margin, footerY);
      footerY += footerContactLineHeight;
    });

    if (footerMetaLines.length > 0) {
      footerY += 2;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(...SLATE_500);
      footerMetaLines.forEach((line) => {
        doc.text(line, margin, footerY);
        footerY += footerMetaLineHeight;
      });
    }

    if (includeNoteInFooter && footerNoteLines.length > 0) {
      footerY += 2;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.8);
      doc.setTextColor(...SLATE_500);
      footerNoteLines.forEach((line) => {
        doc.text(line, margin, footerY);
        footerY += footerNoteLineHeight;
      });
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(...SLATE_500);
    doc.text(
      `Página ${pageNumber} de ${totalPages}`,
      pageWidth - margin,
      footerTop + 4.5,
      { align: 'right' }
    );
  }

  const safeCity = property.ciudad.replace(/\s+/g, '');
  doc.save(`Ficha-${property.codigo}-${safeCity}.pdf`);
}
