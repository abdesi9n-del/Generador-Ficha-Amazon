/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { Header } from './components/Header';
import { ExtractorInput } from './components/ExtractorInput';
import { ProductDetailView } from './components/ProductDetailView';
import { CatalogTableView } from './components/CatalogTableView';
import { PrintSheetModal } from './components/PrintSheetModal';
import { BrandingSettingsModal } from './components/BrandingSettingsModal';
import { SAMPLE_PRODUCTS } from './data/sampleProducts';
import { ExtractedProduct, BrandingConfig } from './types/product';
import { AlertCircle, CheckCircle2, Trash2, X } from 'lucide-react';

const DEFAULT_BRANDING: BrandingConfig = {
  companyName: 'Comercializadora & Catálogos MX',
  tagline: 'Distribución Mayorista y Fichas Técnicas Oficiales',
  logoUrl: '',
  logoPosition: 'left',
  contactPhone: '+52 55 1234 5678',
  contactEmail: 'ventas@distribuidoramexico.com',
  website: 'www.distribuidoramexico.com',
  accentColor: '#4f46e5',
  footerNote: 'Precios en MXN sujetos a cambios sin previo aviso. Ficha técnica generada para fines comerciales y de cotización.',
};

export default function App() {
  const [products, setProducts] = useState<ExtractedProduct[]>(() => {
    try {
      const stored = localStorage.getItem('fichamaster_products');
      if (stored !== null) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    return [SAMPLE_PRODUCTS[0], SAMPLE_PRODUCTS[1]];
  });

  const [branding, setBranding] = useState<BrandingConfig>(() => {
    try {
      const stored = localStorage.getItem('fichamaster_branding');
      if (stored) {
        const parsed = JSON.parse(stored);
        return { ...DEFAULT_BRANDING, ...parsed };
      }
    } catch {
      // ignore
    }
    return DEFAULT_BRANDING;
  });

  const [activeProductId, setActiveProductId] = useState<string>(() => {
    return SAMPLE_PRODUCTS[0].id;
  });

  const [activeView, setActiveView] = useState<'single' | 'catalog'>('single');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<{ text: string; showHtmlHint?: boolean } | null>(null);
  const [successToast, setSuccessToast] = useState<string | null>(null);
  const [printProduct, setPrintProduct] = useState<ExtractedProduct | null>(null);
  const [isBrandingModalOpen, setIsBrandingModalOpen] = useState(false);
  const [isClearConfirmOpen, setIsClearConfirmOpen] = useState(false);

  // Sync products to localStorage with quota fallback
  useEffect(() => {
    try {
      localStorage.setItem('fichamaster_products', JSON.stringify(products));
    } catch (e) {
      console.warn('LocalStorage products save error, attempting compact save:', e);
      try {
        const compacted = products.map(p => ({
          ...p,
          description: (p.description || '').slice(0, 1500),
          technicalSpecs: (p.technicalSpecs || []).slice(0, 40),
        }));
        localStorage.setItem('fichamaster_products', JSON.stringify(compacted));
      } catch {
        // ignore if still exceeding quota
      }
    }
  }, [products]);

  // Sync branding to localStorage
  useEffect(() => {
    try {
      localStorage.setItem('fichamaster_branding', JSON.stringify(branding));
    } catch (e) {
      console.warn('LocalStorage branding save error:', e);
    }
  }, [branding]);

  const activeProduct = products.find(p => p.id === activeProductId) || products[0] || null;

  const handleProductExtracted = (newProduct: ExtractedProduct) => {
    const skuClean = (newProduct.sku || '').trim();
    const isRealAmazonAsin = /^[B0-9][A-Z0-9]{9}$/i.test(skuClean) && skuClean.toUpperCase() !== 'B000000000';

    const productToSave: ExtractedProduct = {
      ...newProduct,
      id: newProduct.id || `prod-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      extractedAt: newProduct.extractedAt || new Date().toISOString(),
    };

    setProducts(prev => {
      if (isRealAmazonAsin) {
        const index = prev.findIndex(p => {
          const sameSku = (p.sku || '').trim().toUpperCase() === skuClean.toUpperCase();
          if (!sameSku) return false;
          const sameUrl = (p.url || '').trim() === (productToSave.url || '').trim();
          const sameTitle =
            (p.title || '').trim().toLowerCase() === (productToSave.title || '').trim().toLowerCase();
          return sameUrl || sameTitle;
        });
        if (index >= 0) {
          const updated = [...prev];
          updated[index] = productToSave;
          return updated;
        }
      }
      return [productToSave, ...prev];
    });

    setActiveProductId(productToSave.id);
    setSuccessToast(
      `¡Ficha de "${(productToSave.title || 'Producto').slice(0, 45)}..." agregada al Catálogo Consolidado (${productToSave.images.length} fotos HD)!`
    );
    setTimeout(() => setSuccessToast(null), 4000);
  };

  const handleUpdateProduct = (updated: ExtractedProduct) => {
    setProducts(prev => prev.map(p => (p.id === updated.id ? updated : p)));
  };

  const handleDeleteProduct = (id: string) => {
    setProducts(prev => prev.filter(p => p.id !== id));
  };

  const handleClearAll = () => {
    setIsClearConfirmOpen(true);
  };

  const confirmClearAll = () => {
    setProducts([]);
    setActiveProductId('');
    setPrintProduct(null);
    setErrorMessage(null);
    try {
      localStorage.setItem('fichamaster_products', '[]');
    } catch {
      // ignore
    }
    setIsClearConfirmOpen(false);
    setSuccessToast('Se han limpiado todos los datos del catálogo.');
    setTimeout(() => setSuccessToast(null), 3500);
  };

  const handleError = (msg: string, showHtmlHint?: boolean) => {
    setErrorMessage({ text: msg, showHtmlHint });
  };

  return (
    <div className="min-h-screen bg-slate-100/70 text-slate-900 flex flex-col font-sans">
      {/* Sticky Header */}
      <Header
        products={products}
        branding={branding}
        onOpenBrandingSettings={() => setIsBrandingModalOpen(true)}
        onClearAll={handleClearAll}
        activeView={activeView}
        setActiveView={setActiveView}
      />

      {/* Main Container */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex-1 w-full">
        {/* Banner: Toast / Error message */}
        {errorMessage && (
          <div className="mb-6 p-4 bg-rose-50 border border-rose-200 rounded-2xl flex items-start justify-between gap-3 text-xs sm:text-sm text-rose-800 shadow-xs animate-in fade-in">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">{errorMessage.text}</p>
                {errorMessage.showHtmlHint && (
                  <p className="mt-1 text-rose-700 text-xs">
                    💡 <strong>Tip para Amazon:</strong> Si Amazon México activa verificación temporal contra servidores cloud, puedes abrir la página del producto en tu navegador, presionar <kbd className="bg-white px-1 py-0.5 rounded font-mono border border-rose-300">Ctrl + U</kbd>, copiar todo y pegarlo en la pestaña <strong>"Pegar Código HTML"</strong> para extraer el 100% de las fotos HD y especificaciones al instante.
                  </p>
                )}
              </div>
            </div>
            <button
              onClick={() => setErrorMessage(null)}
              className="text-rose-500 hover:text-rose-800 p-1 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {successToast && (
          <div className="mb-6 p-3.5 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-center justify-between gap-3 text-xs sm:text-sm text-emerald-800 shadow-xs">
            <div className="flex items-center gap-2 flex-wrap">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span className="font-medium">{successToast}</span>
              {activeView === 'single' && products.length > 0 && (
                <button
                  onClick={() => setActiveView('catalog')}
                  className="ml-1 px-2.5 py-0.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                >
                  Ver Catálogo ({products.length})
                </button>
              )}
            </div>
            <button
              onClick={() => setSuccessToast(null)}
              className="text-emerald-600 hover:text-emerald-900 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* URL / Batch / HTML Input Form */}
        <ExtractorInput
          onProductExtracted={handleProductExtracted}
          isLoading={isLoading}
          setIsLoading={setIsLoading}
          onError={handleError}
        />

        {/* View Switch: Single Product Detail + Live Consolidated Catalog vs Full Catalog Table */}
        {activeView === 'single' ? (
          <div className="space-y-8">
            {activeProduct ? (
              <ProductDetailView
                key={activeProduct.id}
                product={activeProduct}
                onUpdateProduct={handleUpdateProduct}
                onPrintRequest={p => setPrintProduct(p)}
                onDeleteProduct={handleDeleteProduct}
              />
            ) : (
              <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center shadow-xs">
                <p className="text-slate-600 text-sm font-semibold mb-2">
                  No hay productos en el catálogo actualmente.
                </p>
                <p className="text-xs text-slate-400 max-w-md mx-auto mb-5">
                  Ingresa una URL o ASIN de Amazon México arriba para extraer una ficha, o restaura los ejemplos para explorar la aplicación.
                </p>
                <button
                  onClick={() => {
                    setProducts([SAMPLE_PRODUCTS[0], SAMPLE_PRODUCTS[1]]);
                    setActiveProductId(SAMPLE_PRODUCTS[0].id);
                    setSuccessToast('Se han restaurado los productos de muestra.');
                    setTimeout(() => setSuccessToast(null), 3000);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold shadow-xs transition-colors cursor-pointer"
                >
                  <span>Restaurar Productos de Muestra</span>
                </button>
              </div>
            )}

            {products.length > 0 && (
              <CatalogTableView
                products={products}
                onSelectProduct={p => {
                  setActiveProductId(p.id);
                  setActiveView('single');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                onDeleteProduct={handleDeleteProduct}
                onClearAll={handleClearAll}
                onPrintProduct={p => setPrintProduct(p)}
              />
            )}
          </div>
        ) : (
          <CatalogTableView
            products={products}
            onSelectProduct={p => {
              setActiveProductId(p.id);
              setActiveView('single');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onDeleteProduct={handleDeleteProduct}
            onClearAll={handleClearAll}
            onPrintProduct={p => setPrintProduct(p)}
          />
        )}
      </main>

      {/* Printable / PDF Modal with Corner Logo and Complete Product Sheet */}
      {printProduct && (
        <PrintSheetModal
          product={printProduct}
          branding={branding}
          onOpenBrandingSettings={() => setIsBrandingModalOpen(true)}
          onClose={() => setPrintProduct(null)}
        />
      )}

      {/* Branding & Logo Settings Modal */}
      {isBrandingModalOpen && (
        <BrandingSettingsModal
          branding={branding}
          onSaveBranding={updated => setBranding(updated)}
          onClose={() => setIsBrandingModalOpen(false)}
        />
      )}

      {/* Clear All Confirmation Modal */}
      {isClearConfirmOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setIsClearConfirmOpen(false)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-6 space-y-4"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  ¿Limpiar todos los datos del catálogo?
                </h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Se eliminarán las {products.length} {products.length === 1 ? 'ficha guardada' : 'fichas guardadas'} actualmente para empezar un catálogo desde cero. Esta acción no afecta tu logo ni configuración de empresa.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                onClick={() => setIsClearConfirmOpen(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                onClick={confirmClearAll}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-xl shadow-xs transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Sí, Limpiar Datos</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Footer */}
      <footer className="mt-auto border-t border-slate-200 bg-white py-6 text-xs text-slate-500">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-700">FichaMaster MX</span>
            <span>•</span>
            <span>Amazon México 🇲🇽</span>
          </div>

          <div className="flex items-center gap-4 text-slate-600">
            <span>Ficha PDF con Logo Personalizado</span>
            <span>•</span>
            <span>Exportación a Excel (.xlsx)</span>
            <span>•</span>
            <span>Descarga Fotos HD (.zip)</span>
            <span>•</span>
            <span>100% Sin APIs</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
