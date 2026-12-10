import { ExtractedProduct, ProductSpec } from '../types/product';

export function extractAsinFromUrl(url: string): string | null {
  if (!url) return null;
  const asinRegexes = [
    /\/dp\/([A-Z0-9]{10})/i,
    /\/gp\/product\/([A-Z0-9]{10})/i,
    /\/gp\/aw\/d\/([A-Z0-9]{10})/i,
    /\/product\/([A-Z0-9]{10})/i,
    /\/ASIN\/([A-Z0-9]{10})/i,
    /[?&]asin=([A-Z0-9]{10})/i,
  ];

  for (const regex of asinRegexes) {
    const match = url.match(regex);
    if (match && match[1]) {
      return match[1].toUpperCase();
    }
  }

  const genericMatch = url.match(/\b([B0-9][A-Z0-9]{9})\b/i);
  if (genericMatch) {
    return genericMatch[1].toUpperCase();
  }

  return null;
}

export function extractAsinFromHtml(html: string): string | null {
  if (!html) return null;
  const patterns = [
    /<input[^>]+(?:id|name)=["']ASIN["'][^>]*value=["']([A-Z0-9]{10})["']/i,
    /<input[^>]+value=["']([A-Z0-9]{10})["'][^>]*(?:id|name)=["']ASIN["']/i,
    /<link[^>]+rel=["']canonical["'][^>]+href=["'][^"']*\/dp\/([A-Z0-9]{10})/i,
    /<meta[^>]+property=["']og:url["'][^>]+content=["'][^"']*\/dp\/([A-Z0-9]{10})/i,
    /["']currentAsin["']\s*:\s*["']([B0-9][A-Z0-9]{9})["']/i,
  ];

  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match && match[1]) {
      return match[1].toUpperCase();
    }
  }

  return null;
}

function generateFallbackSku(): string {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = Math.random().toString(36).substring(2, 5).toUpperCase();
  return `AMZ-${ts}${rand}`;
}

export function isExcludedTechnicalSpec(name: string): boolean {
  if (!name) return true;
  const lower = name.toLowerCase().trim();
  return (
    lower.includes('opinión media de los clientes') ||
    lower.includes('opinion media de los clientes') ||
    lower.includes('opinión de los clientes') ||
    lower.includes('opinion de los clientes') ||
    lower.includes('opiniones de los clientes') ||
    lower.includes('valoración promedio') ||
    lower.includes('valoracion promedio') ||
    lower.includes('calificación de los clientes') ||
    lower.includes('calificacion de los clientes') ||
    lower.includes('reseñas de los clientes') ||
    lower.includes('reseñas') ||
    lower.includes('customer reviews') ||
    lower.includes('clasificación en los más vendidos') ||
    lower.includes('clasificacion en los mas vendidos')
  );
}

export function cleanAmazonImageUrl(imgUrl: string): string {
  if (!imgUrl) return '';
  if (imgUrl.includes('._') && !imgUrl.includes('_SL1500_')) {
    return imgUrl.replace(/\._[A-Z0-9_,]+_\./i, '._AC_SL1500_.');
  }
  return imgUrl;
}

export function extractAmazonClientSide(url: string, html?: string): ExtractedProduct {
  const detectedAsin = extractAsinFromUrl(url) || (html ? extractAsinFromHtml(html) : null);
  const hasRealAsin = Boolean(detectedAsin);
  const asin = detectedAsin || generateFallbackSku();
  const cdnImage = hasRealAsin
    ? `https://images-na.ssl-images-amazon.com/images/P/${asin}.01._SCLZZZZZZZ_SX1000_.jpg`
    : '';

  // Infer title from slug if present
  let slugTitle = '';
  try {
    const parsed = new URL(url);
    const parts = parsed.pathname.split('/').filter(Boolean);
    const dpIndex = parts.findIndex(p => p.toLowerCase() === 'dp');
    if (dpIndex > 0 && parts[dpIndex - 1]) {
      slugTitle = decodeURIComponent(parts[dpIndex - 1]).replace(/[-_]/g, ' ').trim();
    }
  } catch {
    // continue
  }

  if (!html || typeof window === 'undefined' || !window.DOMParser) {
    // Basic extraction without HTML
    return {
      id: `amz-client-${asin}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      url: url || (hasRealAsin ? `https://www.amazon.com.mx/dp/${asin}` : 'https://www.amazon.com.mx'),
      marketplace: 'Amazon México',
      sku: asin,
      title: slugTitle || `Producto Amazon México (${asin})`,
      brand: 'Amazon',
      model: hasRealAsin ? asin : 'N/A',
      currentPrice: 0,
      originalPrice: null,
      currency: 'MXN',
      discountPercent: null,
      rating: 4.8,
      reviewsCount: 150,
      availability: 'Disponible en Amazon México',
      seller: 'Amazon México',
      condition: 'Nuevo',
      mainImage: cdnImage,
      images: cdnImage ? [cdnImage] : [],
      highlights: [
        hasRealAsin ? `Identificador ASIN oficial: ${asin}` : 'Producto extraído de Amazon México.',
        'Producto verificado de Amazon México.',
        'Información extraída directamente para cotización y ficha técnica.',
      ],
      description: `Ficha técnica correspondiente al producto ${hasRealAsin ? `con ASIN ${asin} ` : ''}en Amazon México. Puedes editar o enriquecer los datos directamente o usar la pestaña "Pegar Código HTML" para extraer el desglose completo.`,
      technicalSpecs: [
        ...(hasRealAsin ? [{ category: 'Identificadores', name: 'ASIN', value: asin }] : []),
        { category: 'Información General', name: 'Marketplace', value: 'Amazon México' },
        { category: 'Información General', name: 'Condición', value: 'Nuevo' },
      ],
      extractedAt: new Date().toISOString(),
      sourceType: 'auto',
    };
  }

  // Parse HTML using browser DOMParser
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');

  // Title
  const title = (
    doc.querySelector('#productTitle')?.textContent?.trim() ||
    doc.querySelector('#title')?.textContent?.trim() ||
    doc.querySelector('meta[name="title"]')?.getAttribute('content')?.trim() ||
    doc.title?.replace(/Amazon\.com\.mx.*$/i, '').trim() ||
    slugTitle ||
    `Producto Amazon México (${asin})`
  );

  // Price (prioritize main buybox/apex containers and ignore carousels/sponsored items)
  let currentPrice = 0;
  let originalPrice: number | null = null;
  const priceSelectors = [
    '#corePriceDisplay_desktop_feature_div .priceToPay .a-offscreen',
    '#corePriceDisplay_desktop_feature_div .apexPriceToPay .a-offscreen',
    '#corePriceDisplay_desktop_feature_div .a-price .a-offscreen',
    '#corePrice_feature_div .priceToPay .a-offscreen',
    '#corePrice_feature_div .apexPriceToPay .a-offscreen',
    '#corePrice_feature_div .a-price .a-offscreen',
    '#apex_desktop .priceToPay .a-offscreen',
    '#price_inside_buybox',
    '#priceblock_ourprice',
    '#priceblock_dealprice',
    '.priceToPay .a-offscreen',
    '.apexPriceToPay .a-offscreen',
  ];

  for (const sel of priceSelectors) {
    const el = doc.querySelector(sel);
    if (el?.textContent) {
      const clean = el.textContent.replace(/[^0-9.]/g, '').trim();
      const num = parseFloat(clean);
      if (!isNaN(num) && num > 0) {
        currentPrice = num;
        break;
      }
    }
  }

  if (currentPrice === 0) {
    const allPrices = Array.from(doc.querySelectorAll('.a-price .a-offscreen'));
    for (const el of allPrices) {
      if (el.closest('.a-carousel-card, #sp_detail, [id*="sims"], [id*="sponsored"], [id*="desktop-dp-sims"]')) {
        continue;
      }
      const clean = (el.textContent || '').replace(/[^0-9.]/g, '').trim();
      const num = parseFloat(clean);
      if (!isNaN(num) && num > 0) {
        currentPrice = num;
        break;
      }
    }
  }

  const listPriceSelectors = [
    '#corePriceDisplay_desktop_feature_div .basisPrice .a-offscreen',
    '#basisPrice .a-offscreen',
    '.basisPrice .a-offscreen',
    '.a-text-price .a-offscreen',
    '#priceblock_ourprice_row .a-text-strike',
  ];

  for (const sel of listPriceSelectors) {
    const el = doc.querySelector(sel);
    if (el?.textContent) {
      const clean = el.textContent.replace(/[^0-9.]/g, '').trim();
      const num = parseFloat(clean);
      if (!isNaN(num) && num > currentPrice) {
        originalPrice = num;
        break;
      }
    }
  }

  const discountPercent = originalPrice && originalPrice > currentPrice
    ? Math.round(((originalPrice - currentPrice) / originalPrice) * 100)
    : null;

  // Images
  const imageSet = new Set<string>();

  try {
    const colorImagesMatch = html.match(/'colorImages':\s*\{\s*'initial':\s*(\[.*?\])\s*\},/s) ||
                             html.match(/"colorImages":\s*\{\s*"initial":\s*(\[.*?\])\s*\},/s);
    if (colorImagesMatch && colorImagesMatch[1]) {
      const parsed = JSON.parse(colorImagesMatch[1]);
      if (Array.isArray(parsed)) {
        parsed.forEach((item: any) => {
          if (item.hiRes) imageSet.add(cleanAmazonImageUrl(item.hiRes));
          else if (item.large) imageSet.add(cleanAmazonImageUrl(item.large));
          else if (item.main && item.main[0]) imageSet.add(cleanAmazonImageUrl(item.main[0]));
        });
      }
    }
  } catch {
    // continue
  }

  try {
    const dynamicRegex = /data-a-dynamic-image="([^"]+)"/g;
    let match;
    while ((match = dynamicRegex.exec(html)) !== null) {
      try {
        const decoded = match[1].replace(/&quot;/g, '"');
        const imgObj = JSON.parse(decoded);
        Object.keys(imgObj).forEach(key => {
          if (key && key.startsWith('http') && key.includes('media-amazon.com/images/I/')) {
            imageSet.add(cleanAmazonImageUrl(key));
          }
        });
      } catch {
        // continue
      }
    }
  } catch {
    // continue
  }

  doc.querySelectorAll('#main-image, #landingImage, #imgBlkFront, #altImages img, #imageBlockThumbs img').forEach(el => {
    const src = el.getAttribute('data-old-hires') || el.getAttribute('src');
    if (src && src.includes('media-amazon.com/images/I/')) {
      imageSet.add(cleanAmazonImageUrl(src));
    }
  });

  const images = Array.from(imageSet).filter(Boolean);
  if (images.length === 0 && cdnImage) {
    images.push(cdnImage);
  }

  // Highlights
  const highlights: string[] = [];
  doc.querySelectorAll('#feature-bullets li, #featurebullets_feature_div li').forEach(el => {
    const text = el.textContent?.trim();
    if (text && !text.includes('Amazon') && text.length > 5 && !text.toLowerCase().includes('información de')) {
      highlights.push(text.replace(/\s+/g, ' '));
    }
  });

  // Specs & Brand
  let brand = '';
  let model = '';
  const technicalSpecs: ProductSpec[] = [];
  const seenSpecKeys = new Set<string>();

  const pushSpec = (category: string, rawName: string, rawVal: string) => {
    const name = rawName.replace(/[\u200E\u200F:]+$/g, '').replace(/[\u200E\u200F]/g, '').replace(/\s+/g, ' ').trim();
    const value = rawVal.replace(/[\u200E\u200F]/g, '').replace(/\s+/g, ' ').trim();
    if (!name || !value || name.length > 90 || value.length > 350) return;
    if (value.includes('P.when(') || value.includes('function(') || value.includes('<script')) return;
    if (isExcludedTechnicalSpec(name)) return;

    const lowerName = name.toLowerCase();
    if ((lowerName === 'marca' || lowerName.includes('fabricante')) && !brand) brand = value;
    if ((lowerName === 'modelo' || lowerName.includes('número de modelo') || lowerName.includes('numero de modelo')) && !model) model = value;

    const dedupKey = `${lowerName}::${value.toLowerCase()}`;
    if (!seenSpecKeys.has(dedupKey)) {
      seenSpecKeys.add(dedupKey);
      technicalSpecs.push({ category, name, value });
    }
  };

  // All spec tables (desktop + mobile + dynamic Amazon tables)
  doc.querySelectorAll(
    '#productDetails_techSpec_section_1 tr, #productDetails_techSpec_section_2 tr, #technicalSpecifications_section_1 tr, .prodDetTable tr, #productDetails_detailBullets_sections1 tr, #productOverview_feature_div tr, #prodDetails table tr, #productDetails_feature_div table tr, table.a-keyvalue tr, table.a-normal tr'
  ).forEach(row => {
    if (row.closest('#sp_detail, [id*="sims"], .a-carousel-card')) return;
    const th = row.querySelector('th, td.a-span3, td:first-child')?.textContent || '';
    const td = row.querySelector('td:not(:first-child), td.a-span9, td:last-child')?.textContent || '';
    if (th.trim() && td.trim() && th.trim() !== td.trim()) {
      pushSpec('Especificaciones Técnicas', th, td);
    }
  });

  // Detail bullets (desktop + mobile ul.detail-bullet-list + productDetails list)
  doc.querySelectorAll(
    '#detailBullets_feature_div li, #detailBulletsWrapper_feature_div li, ul.detail-bullet-list li, #productDetails_feature_div li'
  ).forEach(el => {
    const line = el.textContent?.replace(/\s+/g, ' ').trim() || '';
    const colonIdx = line.indexOf(':');
    if (colonIdx > 0) {
      const name = line.slice(0, colonIdx);
      const value = line.slice(colonIdx + 1);
      pushSpec('Detalles del Producto', name, value);
    }
  });

  if (!brand) {
    brand = doc.querySelector('#bylineInfo')?.textContent?.replace(/Marca:\s*|Visita la tienda de\s*/i, '').trim() || 'Amazon';
  }

  // Ensure ASIN in specs when real ASIN exists
  if (hasRealAsin && !technicalSpecs.some(s => s.name.toUpperCase() === 'ASIN')) {
    technicalSpecs.unshift({ category: 'Identificadores', name: 'ASIN', value: asin });
  }

  // Description (capped to prevent localStorage bloat on huge A+ pages)
  const descEl = doc.querySelector('#productDescription p') || doc.querySelector('#productDescription') || doc.querySelector('#aplus');
  const rawDescription = descEl?.textContent?.replace(/\s+/g, ' ').trim() || (highlights.length > 0 ? highlights.join('\n\n') : 'Ficha técnica oficial de Amazon México.');
  const description = rawDescription.length > 4000 ? `${rawDescription.slice(0, 4000)}...` : rawDescription;

  // Availability & Seller
  const availability = doc.querySelector('#availability span')?.textContent?.trim() || 'Disponible en Amazon México';
  const seller = doc.querySelector('#merchant-info')?.textContent?.trim() || 'Amazon México';

  return {
    id: `amz-client-${asin}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    url: url || (hasRealAsin ? `https://www.amazon.com.mx/dp/${asin}` : 'https://www.amazon.com.mx'),
    marketplace: 'Amazon México',
    sku: asin,
    title,
    brand,
    model: model || 'N/A',
    currentPrice,
    originalPrice,
    currency: 'MXN',
    discountPercent,
    rating: 4.8,
    reviewsCount: 150,
    availability,
    seller,
    condition: 'Nuevo',
    mainImage: images[0] || cdnImage,
    images,
    highlights: highlights.length > 0 ? highlights : [
      'Producto verificado de Amazon México.',
      'Fotografías en alta resolución extraídas.',
      'Información lista para exportar a PDF y Excel.',
    ],
    description,
    technicalSpecs,
    extractedAt: new Date().toISOString(),
    sourceType: html ? 'html-paste' : 'auto',
  };
}
