import * as cheerio from 'cheerio';
import { ExtractedProduct, ProductSpec } from '../../src/types/product';
import { isExcludedTechnicalSpec } from './aiEnricher';

export function extractAmazonAsin(url: string): string | null {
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

  // Fallback check for 10-char alphanumeric ending
  const genericMatch = url.match(/\b([B0-9][A-Z0-9]{9})\b/i);
  if (genericMatch) {
    return genericMatch[1].toUpperCase();
  }

  return null;
}

export function extractAmazonAsinFromHtml(html: string): string | null {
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

export async function resolveAmazonShortUrl(url: string): Promise<string> {
  if (url.includes('a.co/') || url.includes('amzn.to/')) {
    try {
      const res = await fetch(url, {
        method: 'HEAD',
        redirect: 'follow',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        },
      });
      return res.url || url;
    } catch {
      return url;
    }
  }
  return url;
}

export function cleanAmazonImageUrl(imgUrl: string): string {
  if (!imgUrl) return '';
  // Remove sizing tokens like ._AC_SX679_ or ._AC_SL1500_ to get full resolution
  // Example: https://m.media-amazon.com/images/I/71xyz._AC_SL1500_.jpg -> https://m.media-amazon.com/images/I/71xyz._AC_SL1500_.jpg
  // If it's a small thumbnail, upgrade to SL1500
  if (imgUrl.includes('._') && !imgUrl.includes('_SL1500_')) {
    return imgUrl.replace(/\._[A-Z0-9_,]+_\./i, '._AC_SL1500_.');
  }
  return imgUrl;
}

export function extractImagesFromAmazonHtml(html: string): string[] {
  const imagesSet = new Set<string>();

  // 1. Look for colorImages JSON object
  try {
    const colorImagesMatch = html.match(/'colorImages':\s*\{\s*'initial':\s*(\[.*?\])\s*\},/s) ||
                             html.match(/"colorImages":\s*\{\s*"initial":\s*(\[.*?\])\s*\},/s);
    if (colorImagesMatch && colorImagesMatch[1]) {
      const parsed = JSON.parse(colorImagesMatch[1]);
      if (Array.isArray(parsed)) {
        parsed.forEach((item: any) => {
          if (item.hiRes) imagesSet.add(cleanAmazonImageUrl(item.hiRes));
          else if (item.large) imagesSet.add(cleanAmazonImageUrl(item.large));
          else if (item.main && item.main[0]) imagesSet.add(cleanAmazonImageUrl(item.main[0]));
        });
      }
    }
  } catch {
    // ignore json parse error
  }

  // 2. Look for data-a-dynamic-image
  try {
    const dynamicRegex = /data-a-dynamic-image="([^"]+)"/g;
    let match;
    while ((match = dynamicRegex.exec(html)) !== null) {
      try {
        const decoded = match[1].replace(/&quot;/g, '"');
        const imgObj = JSON.parse(decoded);
        Object.keys(imgObj).forEach(key => {
          if (key && key.startsWith('http')) {
            imagesSet.add(cleanAmazonImageUrl(key));
          }
        });
      } catch {
        // continue
      }
    }
  } catch {
    // continue
  }

  // 3. Fallback: Cheerio DOM query
  const $ = cheerio.load(html);
  $('#main-image, #landingImage, #imgBlkFront, .a-dynamic-image, #altImages img').each((_, el) => {
    const src = $(el).attr('data-old-hires') || $(el).attr('src');
    if (src && src.includes('media-amazon.com')) {
      imagesSet.add(cleanAmazonImageUrl(src));
    }
  });

  return Array.from(imagesSet).filter(Boolean);
}

function isValidAmazonProductHtml(html: string): boolean {
  if (!html || html.length < 2000) return false;
  const lower = html.toLowerCase();
  if (
    lower.includes('robot check') ||
    lower.includes('api-services-support@amazon.com') ||
    lower.includes('type the characters you see in this image') ||
    lower.includes('ingresa los caracteres que ves')
  ) {
    return false;
  }
  return (
    html.includes('id="productTitle"') ||
    html.includes("id='productTitle'") ||
    html.includes('colorImages') ||
    html.includes('data-a-dynamic-image') ||
    html.includes('id="landingImage"')
  );
}

async function fetchHtmlWithTimeout(targetUrl: string, headers: Record<string, string>, timeoutMs = 7000): Promise<{ html: string; finalUrl: string } | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(targetUrl, {
      headers,
      redirect: 'follow',
      signal: controller.signal,
    });
    if (!response.ok && response.status === 503) return null;
    const html = await response.text();
    return { html, finalUrl: response.url || targetUrl };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchAmazonHtmlWithBypass(url: string): Promise<{ html: string; secondaryHtml?: string; finalUrl: string } | null> {
  const resolvedUrl = await resolveAmazonShortUrl(url);
  const asin = extractAmazonAsin(resolvedUrl);

  const desktopUrl = asin
    ? `https://www.amazon.com.mx/dp/${asin}?th=1&psc=1&language=es_MX`
    : resolvedUrl;
  const mobileUrl = asin
    ? `https://www.amazon.com.mx/gp/aw/d/${asin}?th=1&psc=1`
    : resolvedUrl;

  const desktopHeaders: Record<string, string> = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
    'Accept-Language': 'es-MX,es;q=0.9,en-US;q=0.8',
    'Cookie': 'i18n-prefs=MXN; lc-acbmex=es_MX;',
  };

  const mobileHeaders: Record<string, string> = {
    'User-Agent': 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'es-MX,es;q=0.9',
    'Cookie': 'i18n-prefs=MXN; lc-acbmex=es_MX;',
  };

  // Run Desktop & Mobile in parallel (fast 5.5s window so total stays well below Vercel 10s timeout)
  const [desktopRes, mobileRes] = await Promise.all([
    fetchHtmlWithTimeout(desktopUrl, desktopHeaders, 5500),
    fetchHtmlWithTimeout(mobileUrl, mobileHeaders, 5500),
  ]);

  const validDesktop = desktopRes && isValidAmazonProductHtml(desktopRes.html) ? desktopRes : null;
  const validMobile = mobileRes && isValidAmazonProductHtml(mobileRes.html) ? mobileRes : null;

  if (validDesktop && validMobile) {
    return {
      html: validDesktop.html,
      secondaryHtml: validMobile.html,
      finalUrl: validDesktop.finalUrl || desktopUrl,
    };
  }
  if (validDesktop) {
    return { html: validDesktop.html, finalUrl: validDesktop.finalUrl || desktopUrl };
  }
  if (validMobile) {
    return { html: validMobile.html, finalUrl: validMobile.finalUrl || mobileUrl };
  }

  // Strategy 2: Jina Reader full rendered HTML bypass (bypasses cloud IP blocks)
  const jinaRes = await fetchHtmlWithTimeout(
    `https://r.jina.ai/${desktopUrl}`,
    {
      'X-Return-Format': 'html',
      'Accept': 'text/html,*/*',
    },
    6500
  );
  if (jinaRes && isValidAmazonProductHtml(jinaRes.html)) {
    return { html: jinaRes.html, finalUrl: desktopUrl };
  }

  // Strategy 3: AllOrigins fallback
  const allOriginsRes = await fetchHtmlWithTimeout(
    `https://api.allorigins.win/raw?url=${encodeURIComponent(desktopUrl)}`,
    { 'User-Agent': desktopHeaders['User-Agent'] },
    4500
  );
  if (allOriginsRes && isValidAmazonProductHtml(allOriginsRes.html)) {
    return { html: allOriginsRes.html, finalUrl: desktopUrl };
  }

  return null;
}

function parsePriceFromDom($: cheerio.CheerioAPI): { currentPrice: number; originalPrice: number | null } {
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

  for (const selector of priceSelectors) {
    const text = $(selector).first().text().replace(/[^0-9.]/g, '').trim();
    if (text) {
      const parsed = parseFloat(text);
      if (!isNaN(parsed) && parsed > 0) {
        currentPrice = parsed;
        break;
      }
    }
  }

  if (currentPrice === 0) {
    $('.a-price .a-offscreen').each((_, el) => {
      if (currentPrice > 0) return;
      if ($(el).closest('.a-carousel-card, #sp_detail, [id*="sims"], [id*="sponsored"], [id*="desktop-dp-sims"], [id*="twister"], #usedBuySection, #olp_feature_div').length > 0) {
        return;
      }
      const text = $(el).text().replace(/[^0-9.]/g, '').trim();
      const parsed = parseFloat(text);
      if (!isNaN(parsed) && parsed > 0) {
        currentPrice = parsed;
      }
    });
  }

  const listPriceSelectors = [
    '#corePriceDisplay_desktop_feature_div .basisPrice .a-offscreen',
    '#basisPrice .a-offscreen',
    '.basisPrice .a-offscreen',
    '.a-text-price .a-offscreen',
    '#priceblock_ourprice_row .a-text-strike',
  ];

  for (const selector of listPriceSelectors) {
    const text = $(selector).first().text().replace(/[^0-9.]/g, '').trim();
    if (text) {
      const parsed = parseFloat(text);
      if (!isNaN(parsed) && parsed > currentPrice) {
        originalPrice = parsed;
        break;
      }
    }
  }

  return { currentPrice, originalPrice };
}

export async function extractAmazonProduct(url: string, rawHtml?: string): Promise<{ product: ExtractedProduct | null; isBlocked?: boolean }> {
  let resolvedUrl = await resolveAmazonShortUrl(url);

  let html = rawHtml || '';
  let secondaryHtml = '';
  let isBlocked = false;

  if (!html) {
    const bypassed = await fetchAmazonHtmlWithBypass(resolvedUrl);
    if (bypassed) {
      html = bypassed.html;
      secondaryHtml = bypassed.secondaryHtml || '';
      resolvedUrl = bypassed.finalUrl || resolvedUrl;
    } else {
      isBlocked = true;
    }
  }

  // If blocked and no raw HTML was provided, return blocked flag so client/AI fallback or HTML paste can step in
  if (isBlocked && !rawHtml) {
    return { product: null, isBlocked: true };
  }

  const asin = extractAmazonAsin(resolvedUrl) || extractAmazonAsinFromHtml(html) || `AMZ-${Date.now().toString(36).toUpperCase()}`;

  const $ = cheerio.load(html || '<div></div>');
  const $sec = secondaryHtml ? cheerio.load(secondaryHtml) : null;

  // Title
  const title = $('#productTitle').text().trim() ||
    $('#title').text().trim() ||
    $sec?.('#title, #productTitle').first().text().trim() ||
    $('meta[name="title"]').attr('content')?.trim() ||
    $('title').text().replace(/Amazon\.com\.mx.*$/i, '').trim();

  // Price (merge secondary mobile/desktop HTML if primary lacked buybox price)
  const currency = 'MXN';
  let { currentPrice, originalPrice } = parsePriceFromDom($);
  if (currentPrice === 0 && $sec) {
    const secPrices = parsePriceFromDom($sec);
    currentPrice = secPrices.currentPrice;
    if (!originalPrice) originalPrice = secPrices.originalPrice;
  }

  // Discount
  let discountPercent: number | null = null;
  const discountText = ($('.savingsPercentage, .savingPriceOverride').first().text() || $sec?.('.savingsPercentage, .savingPriceOverride').first().text() || '').replace(/[-%\s]/g, '').trim();
  if (discountText) {
    discountPercent = parseInt(discountText, 10) || null;
  } else if (originalPrice && currentPrice && originalPrice > currentPrice) {
    discountPercent = Math.round(((originalPrice - currentPrice) / originalPrice) * 100);
  }

  // Images
  const images = extractImagesFromAmazonHtml(html);
  if (images.length === 0 && secondaryHtml) {
    images.push(...extractImagesFromAmazonHtml(secondaryHtml));
  }
  const mainImage = images[0] || $('#landingImage').attr('src') || $('meta[property="og:image"]').attr('content') || '';

  // Brand & Model
  let brand = ($('#bylineInfo').text() || $sec?.('#bylineInfo').text() || '').replace(/Marca:\s*|Visita la tienda de\s*/i, '').trim();
  let model = '';

  // Bullets / Highlights
  const highlights: string[] = [];
  const collectHighlights = ($dom: cheerio.CheerioAPI) => {
    $dom('#feature-bullets li span.a-list-item, #feature-bullets li').each((_, el) => {
      const text = $dom(el).text().replace(/\s+/g, ' ').trim();
      if (text && text.length > 8 && !highlights.includes(text) && !text.startsWith('Para más información') && !text.includes('P.when(')) {
        highlights.push(text);
      }
    });
  };
  collectHighlights($);
  if (highlights.length === 0 && $sec) {
    collectHighlights($sec);
  }

  // Technical Specs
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

  const collectSpecsFromDom = ($dom: cheerio.CheerioAPI) => {
    // 1. All structured product tables (desktop + mobile + dynamic Amazon tables)
    $dom(
      '#productDetails_techSpec_section_1 tr, #productDetails_techSpec_section_2 tr, #technicalSpecifications_section_1 tr, .prodDetTable tr, #productDetails_detailBullets_sections1 tr, #productOverview_feature_div tr, #prodDetails table tr, #productDetails_feature_div table tr, table.a-keyvalue tr, table.a-normal tr'
    ).each((_, row) => {
      if ($dom(row).closest('#sp_detail, [id*="sims"], .a-carousel-card').length > 0) return;
      const name = $dom(row).find('th, td.a-span3, td:first-child').first().text();
      const value = $dom(row).find('td:not(:first-child), td.a-span9, td:last-child').first().text();
      if (name.trim() && value.trim() && name.trim() !== value.trim()) {
        pushSpec('Especificaciones Técnicas', name, value);
      }
    });

    // 2. Detail bullets (desktop + mobile)
    $dom(
      '#detailBullets_feature_div li, #detailBulletsWrapper_feature_div li, ul.detail-bullet-list li, #productDetails_feature_div li'
    ).each((_, el) => {
      const line = $dom(el).text().replace(/\s+/g, ' ').trim();
      const colonIdx = line.indexOf(':');
      if (colonIdx > 0) {
        pushSpec('Detalles del Producto', line.slice(0, colonIdx), line.slice(colonIdx + 1));
      }
    });

    // 3. Mobile detail bullet lists that lack wrapper IDs (find list containing ASIN or Dimensiones)
    if (technicalSpecs.length < 3) {
      $dom('ul.a-unordered-list li').each((_, el) => {
        const line = $dom(el).text().replace(/\s+/g, ' ').trim();
        if (
          line.length < 240 &&
          /^(Dimensiones|Pilas|ASIN|Número de modelo|Numero de modelo|Fabricante|Marca|Peso|Color|Material|Idioma|Fecha de lanzamiento|Clasificado)\b/i.test(line)
        ) {
          const colonIdx = line.indexOf(':');
          if (colonIdx > 0) {
            pushSpec('Detalles del Producto', line.slice(0, colonIdx), line.slice(colonIdx + 1));
          }
        }
      });
    }
  };

  collectSpecsFromDom($);
  if ($sec && technicalSpecs.length < 3) {
    collectSpecsFromDom($sec);
  }

  // Ensure ASIN in specs if real ASIN
  if (/^[B0-9][A-Z0-9]{9}$/i.test(asin) && !technicalSpecs.some(s => s.name.toUpperCase() === 'ASIN')) {
    technicalSpecs.unshift({ category: 'Identificadores', name: 'ASIN', value: asin });
  }

  // Description (capped to prevent storage bloat)
  const rawDesc = $('#productDescription p').text().trim() ||
    $('#productDescription').text().trim() ||
    $sec?.('#productDescription').text().trim() ||
    $('#aplus').text().replace(/\s+/g, ' ').trim() ||
    highlights.join('\n\n');
  const description = rawDesc.length > 4000 ? `${rawDesc.slice(0, 4000)}...` : rawDesc;

  // Rating & Reviews
  let rating: number | null = null;
  const ratingText = $('.a-icon-alt').first().text().match(/([0-9.]+)\s*de\s*5/i);
  if (ratingText && ratingText[1]) {
    rating = parseFloat(ratingText[1]) || null;
  }

  let reviewsCount: number | null = null;
  const reviewsText = $('#acrCustomerReviewText').first().text().replace(/[^0-9]/g, '');
  if (reviewsText) {
    reviewsCount = parseInt(reviewsText, 10) || null;
  }

  // Availability & Seller
  const availability = $('#availability span').first().text().trim() || $sec?.('#availability span').first().text().trim() || 'Disponible en Amazon México';
  const seller = $('#merchant-info').text().trim() || $sec?.('#merchant-info').text().trim() || 'Amazon México';

  return {
    product: {
      id: `amz-${asin}-${Date.now()}`,
      url: resolvedUrl,
      marketplace: 'Amazon México',
      sku: asin,
      title: title || `Producto Amazon México (ASIN: ${asin})`,
      brand: brand || 'Amazon',
      model: model || 'N/A',
      currentPrice,
      originalPrice,
      currency,
      discountPercent,
      rating,
      reviewsCount,
      availability,
      seller,
      condition: 'Nuevo',
      mainImage: mainImage || images[0] || '',
      images: images.length > 0 ? images : (mainImage ? [mainImage] : []),
      highlights,
      description: description || 'Sin descripción detallada disponible.',
      technicalSpecs,
      extractedAt: new Date().toISOString(),
      sourceType: rawHtml ? 'html-paste' : 'auto',
    },
    isBlocked: false,
  };
}
