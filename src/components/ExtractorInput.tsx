import React, { useState } from 'react';
import { Search, Globe, FileCode, ListPlus, ArrowRight, Loader2, Sparkles, HelpCircle, Zap } from 'lucide-react';
import { ExtractedProduct } from '../types/product';
import { SAMPLE_PRODUCTS } from '../data/sampleProducts';
import { extractAmazonClientSide, extractAsinFromUrl } from '../utils/clientAmazonExtractor';

interface ExtractorInputProps {
  onProductExtracted: (product: ExtractedProduct) => void;
  isLoading: boolean;
  setIsLoading: (loading: boolean) => void;
  onError: (msg: string, needsHtmlPaste?: boolean) => void;
}

export const ExtractorInput: React.FC<ExtractorInputProps> = ({
  onProductExtracted,
  isLoading,
  setIsLoading,
  onError,
}) => {
  const [activeTab, setActiveTab] = useState<'single' | 'auto-html' | 'batch' | 'html'>('single');
  const [url, setUrl] = useState('');
  const [batchUrls, setBatchUrls] = useState('');
  const [htmlContent, setHtmlContent] = useState('');
  const [useAutoHtmlBypass, setUseAutoHtmlBypass] = useState(true);
  const [batchProgress, setBatchProgress] = useState<{ current: number; total: number; currentUrl?: string } | null>(null);
  const [loadingStep, setLoadingStep] = useState<string>('');

  const detectedMarketplace = (inputUrl: string) => {
    if (inputUrl.includes('amazon') || inputUrl.includes('a.co') || inputUrl.includes('amzn.to') || /[B0-9][A-Z0-9]{9}/i.test(inputUrl)) {
      return 'Amazon México';
    }
    return null;
  };

  const handlePasteUrl = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text && text.startsWith('http')) {
        setUrl(text.trim());
      }
    } catch {
      // ignore
    }
  };

  const isValidAmazonHtml = (html: string): boolean => {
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
  };

  const fetchHtmlViaBrowserBypass = async (targetUrl: string): Promise<string | null> => {
    const asin = extractAsinFromUrl(targetUrl);
    const canonicalUrl = asin
      ? `https://www.amazon.com.mx/dp/${asin}?th=1&psc=1&language=es_MX`
      : targetUrl;

    // Relay 1: AllOrigins JSON wrapper
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(`https://api.allorigins.win/get?url=${encodeURIComponent(canonicalUrl)}`, {
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.ok) {
        const json = await res.json();
        if (json?.contents && isValidAmazonHtml(json.contents)) {
          return json.contents;
        }
      }
    } catch {
      // continue to next relay
    }

    // Relay 2: CorsProxy raw HTML
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(`https://corsproxy.io/?${encodeURIComponent(canonicalUrl)}`, {
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.ok) {
        const html = await res.text();
        if (isValidAmazonHtml(html)) {
          return html;
        }
      }
    } catch {
      // ignore
    }

    return null;
  };

  const normalizeInputUrl = (raw: string): string => {
    const trimmed = raw.trim();
    if (!trimmed) return '';
    if (/^[B0-9][A-Z0-9]{9}$/i.test(trimmed)) {
      return `https://www.amazon.com.mx/dp/${trimmed.toUpperCase()}`;
    }
    if (!/^https?:\/\//i.test(trimmed)) {
      return `https://${trimmed}`;
    }
    return trimmed;
  };

  const extractSingleUrl = async (
    targetUrl: string,
    rawHtml?: string,
    bypassHtmlMode: boolean = useAutoHtmlBypass
  ): Promise<ExtractedProduct> => {
    const normalizedUrl = normalizeInputUrl(targetUrl);

    // If rawHtml is provided, execute client-side extraction immediately
    if (rawHtml && rawHtml.trim().length > 100) {
      setLoadingStep('Analizando código HTML localmente (Bypass 100%)...');
      try {
        const clientProduct = extractAmazonClientSide(normalizedUrl, rawHtml);
        if (clientProduct && clientProduct.title) {
          return clientProduct;
        }
      } catch (err) {
        console.warn('Client-side HTML parsing attempt warning:', err);
      }
    }

    setLoadingStep(
      bypassHtmlMode
        ? 'Entrando en automático vía código HTML (Bypass 100%)...'
        : 'Conectando con Amazon México...'
    );
    let data: any = null;

    try {
      const response = await fetch('/api/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: normalizedUrl,
          html: rawHtml,
          bypassHtml: bypassHtmlMode,
        }),
      });

      const rawText = await response.text();
      if (rawText && (rawText.trim().startsWith('{') || rawText.trim().startsWith('['))) {
        data = JSON.parse(rawText);
      } else {
        console.warn('API returned non-JSON response (e.g. static host/Vercel):', rawText?.slice(0, 100));
      }
    } catch (fetchErr: any) {
      console.warn('Fetch to /api/extract failed:', fetchErr);
    }

    // If server returned full HTML-extracted product, return immediately
    if (
      data &&
      data.success &&
      data.product &&
      (!data.needsHtmlPaste || data.product.sourceType === 'html-paste' || data.product.images?.length > 1)
    ) {
      return data.product as ExtractedProduct;
    }

    // Browser-side automatic HTML Bypass when server scraping was blocked or unavailable
    if (bypassHtmlMode) {
      setLoadingStep('Obteniendo código HTML completo desde navegador (Bypass 100%)...');
      const fetchedHtml = await fetchHtmlViaBrowserBypass(normalizedUrl);
      if (fetchedHtml) {
        setLoadingStep('Extrayendo fotos HD y especificaciones del código HTML...');
        const htmlProduct = extractAmazonClientSide(normalizedUrl, fetchedHtml);
        if (htmlProduct && htmlProduct.title) {
          return htmlProduct;
        }
      }
    }

    // Return AI/server product if available and not in strict bypassHtml mode
    if (data && data.success && data.product) {
      return data.product as ExtractedProduct;
    }

    // Never silently inject fake/empty stub data when real HTML Bypass was requested
    if (bypassHtmlMode) {
      const err: any = new Error(
        (data && data.error) ||
          'Amazon activó verificación automática para esta URL. Abre el enlace, presiona Ctrl+U, copia todo y pégalo aquí abajo para extraer los datos reales al 100%.'
      );
      err.needsHtmlPaste = true;
      err.normalizedUrl = normalizedUrl;
      throw err;
    }

    // Non-bypass fallback if server API is unavailable
    try {
      setLoadingStep('Generando ficha base de Amazon México...');
      const fallback = extractAmazonClientSide(normalizedUrl, rawHtml);
      if (fallback) {
        return fallback;
      }
    } catch (clientErr: any) {
      console.error('Client fallback failed:', clientErr);
    }

    throw new Error(
      (data && data.error) ||
      'No se pudo extraer la información automáticamente. Abre la página del producto en tu navegador, presiona Ctrl+U (Ver código fuente), copia todo y pégalo en la pestaña "Pegar Código HTML".'
    );
  };

  const runUrlExtraction = async (rawInputUrl: string, forceBypassHtml: boolean) => {
    const cleanUrl = rawInputUrl.trim();
    if (!cleanUrl) {
      onError('Por favor ingresa una URL válida o código ASIN de Amazon México.');
      return;
    }

    setIsLoading(true);
    try {
      setLoadingStep(
        forceBypassHtml
          ? 'Extrayendo ficha automáticamente vía HTML (Bypass 100%)...'
          : 'Extrayendo título, fotos en alta resolución y precios...'
      );
      const product = await extractSingleUrl(cleanUrl, undefined, forceBypassHtml);
      setLoadingStep('Finalizando estructuración de la ficha...');
      onProductExtracted(product);
      setUrl('');
    } catch (err: any) {
      console.error(err);
      if (err?.needsHtmlPaste) {
        setUrl(err.normalizedUrl || cleanUrl);
        setActiveTab('html');
      }
      onError(
        err.message || 'Error al extraer la ficha.',
        Boolean(err?.needsHtmlPaste || cleanUrl.includes('amazon') || cleanUrl.includes('a.co'))
      );
    } finally {
      setIsLoading(false);
      setLoadingStep('');
    }
  };

  const handleSingleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    await runUrlExtraction(url, useAutoHtmlBypass);
  };

  const handleAutoHtmlPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData?.getData('text')?.trim();
    if (pasted && (pasted.startsWith('http') || /[B0-9][A-Z0-9]{9}/i.test(pasted))) {
      e.preventDefault();
      setUrl(pasted);
      runUrlExtraction(pasted, true);
    }
  };

  const handlePasteAndAutoExtract = async () => {
    try {
      const text = (await navigator.clipboard.readText())?.trim();
      if (text) {
        setUrl(text);
        if (text.startsWith('http') || /[B0-9][A-Z0-9]{9}/i.test(text)) {
          await runUrlExtraction(text, true);
        }
      }
    } catch {
      onError('No se pudo leer el portapapeles. Pega la URL directamente en el campo.');
    }
  };

  const handleBatchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const urls = batchUrls
      .split('\n')
      .map(u => u.trim())
      .filter(u => u.startsWith('http'));

    if (urls.length === 0) {
      onError('Por favor ingresa al menos una URL válida (una por línea).');
      return;
    }

    setIsLoading(true);
    let successCount = 0;
    setBatchProgress({ current: 0, total: urls.length });

    for (let i = 0; i < urls.length; i++) {
      const currentUrl = urls[i];
      setBatchProgress({ current: i + 1, total: urls.length, currentUrl });
      setLoadingStep(`Extrayendo producto ${i + 1} de ${urls.length}...`);

      try {
        const product = await extractSingleUrl(currentUrl);
        onProductExtracted(product);
        successCount++;
      } catch (err) {
        console.warn(`Error al extraer ${currentUrl}:`, err);
      }
    }

    setIsLoading(false);
    setBatchProgress(null);
    setLoadingStep('');
    setBatchUrls('');

    if (successCount === 0) {
      onError('No se pudo extraer ningún producto del lote. Revisa las URLs ingresadas.');
    }
  };

  const handleHtmlSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!htmlContent.trim()) {
      onError('Por favor pega el código HTML fuente del producto.');
      return;
    }

    setIsLoading(true);
    setLoadingStep('Analizando código HTML y extrayendo fotos HD...');
    try {
      const product = await extractSingleUrl(url.trim() || 'https://www.amazon.com.mx/dp/custom', htmlContent);
      onProductExtracted(product);
      setHtmlContent('');
      setUrl('');
      setActiveTab('single');
    } catch (err: any) {
      onError(err.message || 'Error al procesar el código HTML.');
    } finally {
      setIsLoading(false);
      setLoadingStep('');
    }
  };

  const handleLoadSample = (sample: ExtractedProduct) => {
    setIsLoading(true);
    setLoadingStep(`Cargando ficha de muestra: ${sample.brand}...`);
    setTimeout(() => {
      onProductExtracted({
        ...sample,
        extractedAt: new Date().toISOString(),
      });
      setIsLoading(false);
      setLoadingStep('');
    }, 400);
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4 sm:p-6 mb-8">
      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-100 pb-3 mb-4 overflow-x-auto">
        <button
          onClick={() => setActiveTab('single')}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
            activeTab === 'single'
              ? 'bg-indigo-50 text-indigo-700 border border-indigo-200/60'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <Globe className="w-3.5 h-3.5" />
          <span>Extraer por URL Directa</span>
        </button>

        <button
          onClick={() => setActiveTab('auto-html')}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
            activeTab === 'auto-html'
              ? 'bg-sky-50 text-sky-700 border border-sky-200'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <Zap className="w-3.5 h-3.5" />
          <span>URL → HTML Automático (Bypass 100%)</span>
        </button>

        <button
          onClick={() => setActiveTab('batch')}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
            activeTab === 'batch'
              ? 'bg-indigo-50 text-indigo-700 border border-indigo-200/60'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <ListPlus className="w-3.5 h-3.5" />
          <span>Extracción por Lote (Multi-URLs)</span>
        </button>

        <button
          onClick={() => setActiveTab('html')}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
            activeTab === 'html'
              ? 'bg-indigo-50 text-indigo-700 border border-indigo-200/60'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <FileCode className="w-3.5 h-3.5" />
          <span>Pegar Código HTML (Bypass 100%)</span>
        </button>
      </div>

      {/* Single URL Form */}
      {activeTab === 'single' && (
        <form onSubmit={handleSingleSubmit} className="space-y-3">
          <div className="relative">
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <input
                  type="text"
                  value={url}
                  onChange={e => setUrl(e.target.value)}
                  placeholder="Pega la URL de Amazon México (amazon.com.mx / a.co / amzn.to o ASIN)..."
                  disabled={isLoading}
                  className="w-full pl-11 pr-24 py-3 bg-slate-50 hover:bg-slate-50/80 focus:bg-white border border-slate-200 focus:border-indigo-500 focus:ring-3 focus:ring-indigo-100 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-all"
                />
                <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-3.5" />

                <button
                  type="button"
                  onClick={handlePasteUrl}
                  disabled={isLoading}
                  className="absolute right-2.5 top-2.5 text-xs text-slate-500 hover:text-indigo-600 bg-white hover:bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-lg transition-colors cursor-pointer font-medium"
                >
                  Pegar
                </button>
              </div>

              <button
                type="submit"
                disabled={isLoading || !url.trim()}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 text-white text-sm font-semibold rounded-xl shadow-xs transition-all cursor-pointer disabled:cursor-not-allowed shrink-0"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-white" />
                    <span>Extrayendo...</span>
                  </>
                ) : (
                  <>
                    <span>Extraer Ficha</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 font-medium cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={useAutoHtmlBypass}
                  onChange={e => setUseAutoHtmlBypass(e.target.checked)}
                  className="rounded border-slate-300 text-sky-600 focus:ring-sky-500 cursor-pointer"
                />
                <span>Entrar en automático por código HTML (Bypass 100%) al extraer URL</span>
              </label>

              {url && (
                <div className="flex items-center gap-2 text-xs font-medium text-slate-600">
                  <span>Detectado:</span>
                  {detectedMarketplace(url) ? (
                    <span className="inline-flex items-center gap-1 bg-amber-50 text-amber-800 border border-amber-200/80 px-2 py-0.5 rounded-md font-semibold">
                      {detectedMarketplace(url)}
                    </span>
                  ) : (
                    <span className="text-slate-400">Enlace de Amazon</span>
                  )}
                </div>
              )}
            </div>
          </div>
        </form>
      )}

      {/* Auto URL -> HTML Bypass 100% Tab */}
      {activeTab === 'auto-html' && (
        <form
          onSubmit={e => {
            e.preventDefault();
            runUrlExtraction(url, true);
          }}
          className="space-y-3"
        >
          <div className="bg-sky-50/90 border border-sky-200 rounded-xl p-3 text-xs text-sky-900 flex items-start gap-2.5">
            <Zap className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold">Extracción Automática por Código HTML (Bypass 100%):</span>{' '}
              Solo pega la URL del producto abajo y el sistema entrará automáticamente por código HTML para extraer fotos HD, precio, medidas y especificaciones completas al instante.
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <input
                type="text"
                value={url}
                onChange={e => setUrl(e.target.value)}
                onPaste={handleAutoHtmlPaste}
                placeholder="Pega aquí la URL de Amazon México y se extraerá automáticamente vía HTML..."
                disabled={isLoading}
                className="w-full pl-11 pr-36 py-3 bg-slate-50 hover:bg-slate-50/80 focus:bg-white border border-sky-200 focus:border-sky-500 focus:ring-3 focus:ring-sky-100 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-all"
              />
              <Zap className="w-4 h-4 text-sky-600 absolute left-3.5 top-3.5" />

              <button
                type="button"
                onClick={handlePasteAndAutoExtract}
                disabled={isLoading}
                className="absolute right-2 top-2 text-xs text-sky-700 hover:text-sky-900 bg-sky-100 hover:bg-sky-200 border border-sky-200 px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer font-semibold"
              >
                Pegar y Extraer
              </button>
            </div>

            <button
              type="submit"
              disabled={isLoading || !url.trim()}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 bg-sky-600 hover:bg-sky-700 disabled:bg-slate-300 text-white text-sm font-semibold rounded-xl shadow-xs transition-all cursor-pointer disabled:cursor-not-allowed shrink-0"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-white" />
                  <span>Extrayendo HTML...</span>
                </>
              ) : (
                <>
                  <FileCode className="w-4 h-4" />
                  <span>Extraer vía HTML (Bypass 100%)</span>
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {/* Batch Form */}
      {activeTab === 'batch' && (
        <form onSubmit={handleBatchSubmit} className="space-y-3">
          <label className="block text-xs font-semibold text-slate-700">
            Ingresa una URL de Amazon México por línea:
          </label>
          <textarea
            rows={4}
            value={batchUrls}
            onChange={e => setBatchUrls(e.target.value)}
            disabled={isLoading}
            placeholder={`https://www.amazon.com.mx/dp/B098RKWHHZ\nhttps://www.amazon.com.mx/dp/B09TMN58KL\nhttps://www.amazon.com.mx/dp/B09XS7JWHH`}
            className="w-full p-3 bg-slate-50 focus:bg-white border border-slate-200 focus:border-indigo-500 focus:ring-3 focus:ring-indigo-100 rounded-xl text-xs sm:text-sm font-mono text-slate-900 placeholder:text-slate-400 outline-none transition-all"
          />

          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-500">
              {batchUrls.split('\n').filter(u => u.trim().startsWith('http')).length} URLs detectadas
            </span>
            <button
              type="submit"
              disabled={isLoading || !batchUrls.trim()}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 text-white text-xs font-semibold rounded-xl shadow-xs transition-colors cursor-pointer"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Procesando lote...</span>
                </>
              ) : (
                <>
                  <span>Extraer Lote Completo</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {/* HTML Paste Form */}
      {activeTab === 'html' && (
        <form onSubmit={handleHtmlSubmit} className="space-y-3">
          <div className="bg-amber-50/80 border border-amber-200/80 rounded-xl p-3 text-xs text-amber-900 flex items-start gap-2.5">
            <HelpCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold">¿Por qué usar este método?</span> Si Amazon activa un captcha temporal hacia servidores en la nube, puedes abrir la página en tu navegador, presionar <kbd className="px-1 py-0.5 bg-white border border-amber-200 rounded font-mono font-bold text-[10px]">Ctrl + U</kbd> (Ver código fuente), seleccionar todo (<kbd className="px-1 py-0.5 bg-white border border-amber-200 rounded font-mono font-bold text-[10px]">Ctrl + A</kbd>), copiar y pegar aquí. Nuestro extractor extraerá al instante todas las fotos en alta resolución, precio y ficha técnica.
            </div>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={url}
              onChange={e => setUrl(e.target.value)}
              placeholder="URL del producto (opcional, para guardar enlace de origen)"
              className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs outline-none"
            />
            {url.trim() && (
              <a
                href={normalizeInputUrl(url)}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-2 bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-200 rounded-lg text-xs font-semibold shrink-0 transition-colors"
              >
                Abrir Producto
              </a>
            )}
          </div>

          <textarea
            rows={5}
            value={htmlContent}
            onChange={e => setHtmlContent(e.target.value)}
            disabled={isLoading}
            placeholder="Pega aquí el código HTML (<html...>...</html>)..."
            className="w-full p-3 bg-slate-50 focus:bg-white border border-slate-200 focus:border-indigo-500 rounded-xl text-xs font-mono text-slate-800 placeholder:text-slate-400 outline-none"
          />

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isLoading || !htmlContent.trim()}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white text-xs font-semibold rounded-xl shadow-xs transition-colors cursor-pointer"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Procesando HTML...</span>
                </>
              ) : (
                <>
                  <span>Extraer Ficha desde HTML</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {/* Loading Step Banner */}
      {isLoading && loadingStep && (
        <div className="mt-4 p-3 bg-indigo-50/70 border border-indigo-100 rounded-xl flex items-center gap-3 text-xs text-indigo-900 animate-pulse">
          <Loader2 className="w-4 h-4 animate-spin text-indigo-600 shrink-0" />
          <span className="font-medium">{loadingStep}</span>
          {batchProgress && (
            <span className="ml-auto font-mono font-semibold bg-indigo-200/60 px-2 py-0.5 rounded text-indigo-800">
              {batchProgress.current} / {batchProgress.total}
            </span>
          )}
        </div>
      )}

      {/* 1-Click Test Samples */}
      <div className="mt-5 pt-4 border-t border-slate-100">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs text-slate-500 font-medium">
            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            <span>Probar con 1 clic (ejemplos reales con fotos HD y especificaciones):</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {SAMPLE_PRODUCTS.map(sample => (
              <button
                key={sample.id}
                onClick={() => handleLoadSample(sample)}
                disabled={isLoading}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg border border-slate-200/80 transition-colors cursor-pointer disabled:opacity-50"
              >
                <span className="text-amber-600 font-bold">
                  AMZ
                </span>
                <span className="truncate max-w-[140px]">{sample.title.split('-')[0].trim()}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
