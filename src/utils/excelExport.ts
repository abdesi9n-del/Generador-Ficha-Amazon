import * as XLSX from 'xlsx';
import { ExtractedProduct } from '../types/product';

export function exportProductsToExcel(products: ExtractedProduct[], fileName: string = 'fichas_de_productos.xlsx') {
  if (!products || products.length === 0) return;

  const workbook = XLSX.utils.book_new();

  // Sheet 1: General Product Catalog
  const catalogData = products.map((p, idx) => ({
    'N°': idx + 1,
    'Marketplace': p.marketplace,
    'SKU / ASIN / MLM': p.sku,
    'Título del Producto': p.title,
    'Marca': p.brand,
    'Modelo': p.model,
    'Precio Actual (MXN)': p.currentPrice,
    'Precio Original (MXN)': p.originalPrice || '',
    'Descuento (%)': p.discountPercent ? `${p.discountPercent}%` : '',
    'Moneda': p.currency,
    'Condición': p.condition,
    'Disponibilidad': p.availability,
    'Vendedor': p.seller || 'N/A',
    'Calificación': p.rating ? `${p.rating} / 5` : '',
    'Total Reseñas': p.reviewsCount || '',
    'Foto Principal': p.mainImage,
    'Total Fotos': p.images.length,
    'Enlace al Producto': p.url,
    'Fecha de Extracción': new Date(p.extractedAt).toLocaleString('es-MX'),
    'Resumen / Viñetas': p.highlights.join(' | '),
  }));

  const catalogSheet = XLSX.utils.json_to_sheet(catalogData);
  catalogSheet['!cols'] = [
    { wch: 5 },  // N°
    { wch: 22 }, // Marketplace
    { wch: 18 }, // SKU
    { wch: 45 }, // Título
    { wch: 18 }, // Marca
    { wch: 18 }, // Modelo
    { wch: 18 }, // Precio Actual
    { wch: 18 }, // Precio Original
    { wch: 14 }, // Descuento
    { wch: 10 }, // Moneda
    { wch: 14 }, // Condición
    { wch: 20 }, // Disponibilidad
    { wch: 20 }, // Vendedor
    { wch: 14 }, // Calificación
    { wch: 14 }, // Reseñas
    { wch: 40 }, // Foto Principal
    { wch: 12 }, // Total Fotos
    { wch: 40 }, // Enlace
    { wch: 22 }, // Fecha
    { wch: 50 }, // Resumen
  ];
  XLSX.utils.book_append_sheet(workbook, catalogSheet, 'Catálogo');

  // Sheet 2: Detailed Technical Specifications (Specs Table)
  const specsRows: Array<{
    'SKU / ASIN': string;
    'Producto': string;
    'Categoría': string;
    'Especificación / Atributo': string;
    'Valor': string;
  }> = [];

  products.forEach(p => {
    p.technicalSpecs.forEach(s => {
      specsRows.push({
        'SKU / ASIN': p.sku,
        'Producto': p.title,
        'Categoría': s.category || 'Especificaciones',
        'Especificación / Atributo': s.name,
        'Valor': s.value,
      });
    });
  });

  if (specsRows.length > 0) {
    const specsSheet = XLSX.utils.json_to_sheet(specsRows);
    specsSheet['!cols'] = [
      { wch: 18 },
      { wch: 40 },
      { wch: 25 },
      { wch: 25 },
      { wch: 40 },
    ];
    XLSX.utils.book_append_sheet(workbook, specsSheet, 'Datos Técnicos');
  }

  // Sheet 3: High-Res Image Links
  const imageRows: Array<{
    'SKU / ASIN': string;
    'Producto': string;
    'Foto N°': number;
    'URL Imagen Alta Resolución': string;
  }> = [];

  products.forEach(p => {
    p.images.forEach((imgUrl, i) => {
      imageRows.push({
        'SKU / ASIN': p.sku,
        'Producto': p.title,
        'Foto N°': i + 1,
        'URL Imagen Alta Resolución': imgUrl,
      });
    });
  });

  if (imageRows.length > 0) {
    const imagesSheet = XLSX.utils.json_to_sheet(imageRows);
    imagesSheet['!cols'] = [
      { wch: 18 },
      { wch: 40 },
      { wch: 10 },
      { wch: 60 },
    ];
    XLSX.utils.book_append_sheet(workbook, imagesSheet, 'Fotos HD');
  }

  // Generate file and trigger download
  XLSX.writeFile(workbook, fileName);
}

export function exportProductsToCsv(products: ExtractedProduct[], fileName: string = 'fichas_productos.csv') {
  if (!products || products.length === 0) return;

  const headers = [
    'Marketplace',
    'SKU',
    'Título',
    'Marca',
    'Modelo',
    'Precio_Actual_MXN',
    'Precio_Original_MXN',
    'Descuento_Porcentaje',
    'Disponibilidad',
    'URL_Foto_Principal',
    'Total_Fotos',
    'URL_Producto',
    'Especificaciones_Principales',
  ];

  const escapeCsv = (str: any) => {
    if (str === null || str === undefined) return '""';
    const clean = String(str).replace(/"/g, '""');
    return `"${clean}"`;
  };

  const rows = products.map(p => {
    const specsSummary = p.technicalSpecs.map(s => `${s.name}: ${s.value}`).slice(0, 8).join(' | ');
    return [
      escapeCsv(p.marketplace),
      escapeCsv(p.sku),
      escapeCsv(p.title),
      escapeCsv(p.brand),
      escapeCsv(p.model),
      p.currentPrice,
      p.originalPrice || '',
      p.discountPercent || '',
      escapeCsv(p.availability),
      escapeCsv(p.mainImage),
      p.images.length,
      escapeCsv(p.url),
      escapeCsv(specsSummary),
    ].join(',');
  });

  // Include UTF-8 BOM (\uFEFF) for proper Spanish character rendering in Microsoft Excel
  const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

const VENTI_HEADERS = [
  'ID Venti',
  'ID Variación',
  'ID grupo',
  'Título',
  'Título Publicación',
  'Precio',
  'Precio Publicación',
  'Moneda',
  'SKU',
  'Sku Base',
  'Stock',
  'Stock Base',
  'AvailableDays',
  'Clave Fiscal',
  'Unidad Fiscal',
  'Descripcion LiverpoolEntradaUnica Liverpool Entada Unica',
  'Descripcion ElektraV2 STORAGE MEDIA SOLUTIONS',
  'Descripcion WalmartEDI Walmart - SMS',
  'Descripcion MercadoLibre COMPRAAHORA.MX',
  'Descripcion Amazon Amazon SMS',
  'Descripcion Coppel Coppel',
  'Descripcion T1ComerciosClaroshop Compra Ahora',
  'Alto',
  'Ancho',
  'Profundidad',
  'Peso',
  'Garantía',
  'Tipo de Garantía de Mercado Libre',
  'Tiempo de Garantía de Mercado Libre',
  'EAN',
  'UPC',
  'Marca',
  'Imágenes',
  'Vídeo Url Externa',
  'Alto Producto',
  'Ancho Producto',
  'Profundidad Producto',
  'Peso Producto',
  'Modelo',
  'Paquetes de envio',
  'Nombre Variación 1',
  'Variación 1',
  'Nombre Variación 2',
  'Variación 2',
  'Nombre Variación 3',
  'Variación 3',
] as const;

interface ParsedMeasurements {
  alto: number | '';
  ancho: number | '';
  profundidad: number | '';
  pesoGramos: number | '';
}

function parseWeightToGrams(raw: string): number | '' {
  if (!raw) return '';
  const match = raw.match(/(\d+(?:[.,]\d+)?)\s*(kg|kilogramos?|g|gr|gramos?|lb|libras?|oz|onzas?)/i);
  if (!match) return '';
  const num = parseFloat(match[1].replace(',', '.'));
  if (Number.isNaN(num) || num <= 0) return '';
  const unit = match[2].toLowerCase();
  if (unit.startsWith('kg') || unit.startsWith('kilo')) return Math.round(num * 1000);
  if (unit.startsWith('lb') || unit.startsWith('libra')) return Math.round(num * 453.592);
  if (unit.startsWith('oz') || unit.startsWith('onza')) return Math.round(num * 28.3495);
  return Math.round(num);
}

function parseSingleDimensionCm(raw: string): number | '' {
  if (!raw) return '';
  const match = raw.match(/(\d+(?:[.,]\d+)?)\s*(mm|mil[ií]metros?|cm|cent[ií]metros?|m|metros?|in|pulgadas?|")?/i);
  if (!match) return '';
  const num = parseFloat(match[1].replace(',', '.'));
  if (Number.isNaN(num) || num <= 0) return '';
  const unit = (match[2] || 'cm').toLowerCase();
  if (unit === 'mm' || unit.startsWith('mil')) return Math.round((num / 10) * 100) / 100;
  if (unit === 'm' || unit.startsWith('metro')) return Math.round(num * 100);
  if (unit === 'in' || unit.startsWith('pulg') || unit === '"') return Math.round(num * 2.54 * 10) / 10;
  return Math.round(num * 10) / 10;
}

function parseDimensionsTriplet(raw: string): { alto: number | ''; ancho: number | ''; profundidad: number | '' } | null {
  if (!raw) return null;
  const tripletMatch = raw.match(
    /(\d+(?:[.,]\d+)?)\s*[x×*]\s*(\d+(?:[.,]\d+)?)\s*[x×*]\s*(\d+(?:[.,]\d+)?)\s*(mm|cm|m|in|pulgadas?|cent[ií]metros?)?/i
  );
  if (!tripletMatch) return null;

  const factor = (() => {
    const unit = (tripletMatch[4] || 'cm').toLowerCase();
    if (unit === 'mm') return 0.1;
    if (unit === 'm') return 100;
    if (unit === 'in' || unit.startsWith('pulg')) return 2.54;
    return 1;
  })();

  const d1 = Math.round(parseFloat(tripletMatch[1].replace(',', '.')) * factor * 10) / 10;
  const d2 = Math.round(parseFloat(tripletMatch[2].replace(',', '.')) * factor * 10) / 10;
  const d3 = Math.round(parseFloat(tripletMatch[3].replace(',', '.')) * factor * 10) / 10;

  // Amazon México frequently lists Largo x Ancho x Alto
  return {
    profundidad: Number.isNaN(d1) ? '' : d1,
    ancho: Number.isNaN(d2) ? '' : d2,
    alto: Number.isNaN(d3) ? '' : d3,
  };
}

function extractVentiMeasurements(product: ExtractedProduct): {
  packageDims: ParsedMeasurements;
  productDims: ParsedMeasurements;
  ean: string;
  upc: string;
  warranty: string;
} {
  const specs = product.technicalSpecs || [];
  let pkg: ParsedMeasurements = { alto: '', ancho: '', profundidad: '', pesoGramos: '' };
  let prod: ParsedMeasurements = { alto: '', ancho: '', profundidad: '', pesoGramos: '' };
  let ean = /^\d{12,14}$/.test(product.sku.trim()) ? product.sku.trim() : '';
  let upc = '';
  let warranty = '';

  for (const spec of specs) {
    const name = (spec.name || '').toLowerCase();
    const val = (spec.value || '').trim();
    if (!val) continue;

    if (!ean && (name.includes('ean') || name.includes('gtin') || name.includes('código de barras') || name.includes('codigo de barras'))) {
      const digits = val.replace(/\D/g, '');
      if (digits.length >= 8 && digits.length <= 14) ean = digits;
    }

    if (!upc && name.includes('upc')) {
      const digits = val.replace(/\D/g, '');
      if (digits.length >= 8 && digits.length <= 14) upc = digits;
    }

    if (!warranty && (name.includes('garantía') || name.includes('garantia'))) {
      warranty = val;
    }

    const isPackageSpec = name.includes('paquete') || name.includes('empaque') || name.includes('envío') || name.includes('envio') || name.includes('caja');
    const target = isPackageSpec ? pkg : prod;

    if (name.includes('dimension') || name.includes('medida') || name.includes('tamaño') || name.includes('tamano')) {
      const triplet = parseDimensionsTriplet(val);
      if (triplet) {
        if (target.alto === '') target.alto = triplet.alto;
        if (target.ancho === '') target.ancho = triplet.ancho;
        if (target.profundidad === '') target.profundidad = triplet.profundidad;
      }
      if (target.pesoGramos === '') {
        const w = parseWeightToGrams(val);
        if (w !== '') target.pesoGramos = w;
      }
    }

    if (target.alto === '' && (name === 'alto' || name.includes('altura') || name.includes('alto del'))) {
      const v = parseSingleDimensionCm(val);
      if (v !== '') target.alto = v;
    }
    if (target.ancho === '' && (name === 'ancho' || name.includes('anchura') || name.includes('ancho del'))) {
      const v = parseSingleDimensionCm(val);
      if (v !== '') target.ancho = v;
    }
    if (target.profundidad === '' && (name.includes('profundidad') || name.includes('largo') || name.includes('longitud'))) {
      const v = parseSingleDimensionCm(val);
      if (v !== '') target.profundidad = v;
    }
    if (target.pesoGramos === '' && name.includes('peso')) {
      const w = parseWeightToGrams(val);
      if (w !== '') target.pesoGramos = w;
    }
  }

  // Fallback between package and product measurements so shipping/product columns stay populated when one set exists
  const resolvedPackage: ParsedMeasurements = {
    alto: pkg.alto !== '' ? pkg.alto : prod.alto,
    ancho: pkg.ancho !== '' ? pkg.ancho : prod.ancho,
    profundidad: pkg.profundidad !== '' ? pkg.profundidad : prod.profundidad,
    pesoGramos: pkg.pesoGramos !== '' ? pkg.pesoGramos : prod.pesoGramos,
  };

  const resolvedProduct: ParsedMeasurements = {
    alto: prod.alto !== '' ? prod.alto : pkg.alto,
    ancho: prod.ancho !== '' ? prod.ancho : pkg.ancho,
    profundidad: prod.profundidad !== '' ? prod.profundidad : pkg.profundidad,
    pesoGramos: prod.pesoGramos !== '' ? prod.pesoGramos : pkg.pesoGramos,
  };

  return {
    packageDims: resolvedPackage,
    productDims: resolvedProduct,
    ean,
    upc,
    warranty,
  };
}

function buildVentiDescription(product: ExtractedProduct): string {
  const parts: string[] = [];
  if (product.title) {
    parts.push(product.title.trim());
  }
  if (product.highlights && product.highlights.length > 0) {
    parts.push(product.highlights.map(h => h.trim()).filter(Boolean).join('\n'));
  }
  if (product.description && product.description.trim()) {
    const cleanDesc = product.description.trim();
    if (!parts.some(part => part.includes(cleanDesc))) {
      parts.push(cleanDesc);
    }
  }
  return parts.join('\n\n');
}

export function exportProductsToVentiExcel(
  products: ExtractedProduct[],
  fileName: string = 'exportacion_venti.xlsx'
) {
  if (!products || products.length === 0) return;

  const rows = products.map((p, idx) => {
    const { packageDims, productDims, ean, upc, warranty } = extractVentiMeasurements(p);
    const cleanDescription = buildVentiDescription(p);
    const imagesList = (p.images && p.images.length > 0 ? p.images : [p.mainImage].filter(Boolean)).join(', ');
    const priceValue = typeof p.currentPrice === 'number' && !Number.isNaN(p.currentPrice) ? p.currentPrice : 0;
    const cleanModel = p.model && p.model !== 'N/A' ? p.model : '';
    const cleanBrand = p.brand && p.brand !== 'N/A' ? p.brand : '';

    return {
      'ID Venti': '',
      'ID Variación': '',
      'ID grupo': idx + 1,
      'Título': p.title,
      'Título Publicación': p.title,
      'Precio': priceValue,
      'Precio Publicación': priceValue,
      'Moneda': p.currency || 'MXN',
      'SKU': p.sku,
      'Sku Base': p.sku,
      'Stock': 0,
      'Stock Base': 1,
      'AvailableDays': '',
      'Clave Fiscal': '',
      'Unidad Fiscal': '',
      'Descripcion LiverpoolEntradaUnica Liverpool Entada Unica': '',
      'Descripcion ElektraV2 STORAGE MEDIA SOLUTIONS': '',
      'Descripcion WalmartEDI Walmart - SMS': '',
      'Descripcion MercadoLibre COMPRAAHORA.MX': cleanDescription,
      'Descripcion Amazon Amazon SMS': cleanDescription,
      'Descripcion Coppel Coppel': '',
      'Descripcion T1ComerciosClaroshop Compra Ahora': '',
      'Alto': packageDims.alto,
      'Ancho': packageDims.ancho,
      'Profundidad': packageDims.profundidad,
      'Peso': packageDims.pesoGramos,
      'Garantía': warranty,
      'Tipo de Garantía de Mercado Libre': 'Garantía del vendedor',
      'Tiempo de Garantía de Mercado Libre': warranty || '30 días',
      'EAN': ean,
      'UPC': upc,
      'Marca': cleanBrand,
      'Imágenes': imagesList,
      'Vídeo Url Externa': '',
      'Alto Producto': productDims.alto,
      'Ancho Producto': productDims.ancho,
      'Profundidad Producto': productDims.profundidad,
      'Peso Producto': productDims.pesoGramos,
      'Modelo': cleanModel,
      'Paquetes de envio': '',
      'Nombre Variación 1': '',
      'Variación 1': '',
      'Nombre Variación 2': '',
      'Variación 2': '',
      'Nombre Variación 3': '',
      'Variación 3': '',
    };
  });

  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.json_to_sheet(rows, { header: [...VENTI_HEADERS] });
  sheet['!cols'] = VENTI_HEADERS.map(header => {
    if (header.includes('Título')) return { wch: 42 };
    if (header.startsWith('Descripcion')) return { wch: 45 };
    if (header === 'Imágenes') return { wch: 55 };
    if (header === 'SKU' || header === 'Sku Base' || header === 'EAN' || header === 'UPC') return { wch: 18 };
    return { wch: Math.max(14, Math.min(26, header.length + 3)) };
  });

  XLSX.utils.book_append_sheet(workbook, sheet, 'Productos');
  XLSX.writeFile(workbook, fileName);
}
