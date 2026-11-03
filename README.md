# Extractor de Fichas de Producto - Amazon México

Herramienta profesional para extraer fichas técnicas completas, imágenes en alta resolución, puntos clave y especificaciones de Amazon México, listas para exportar a **PDF** y **Excel (.xlsx / .csv)**.

---

## 🚀 Despliegue en Vercel (Paso a Paso)

Este repositorio ya está 100% configurado para funcionar en Vercel sin configuraciones complejas adicionales.

### 1. Importar el Proyecto en Vercel
1. Ve a [vercel.com](https://vercel.com) e inicia sesión.
2. Haz clic en **Add New...** > **Project**.
3. Selecciona tu repositorio de GitHub o GitLab.
4. Vercel detectará automáticamente la configuración gracias al archivo `vercel.json`:
   - **Framework Preset**: `Vite`
   - **Build Command**: `npm run build` (o `vite build`)
   - **Output Directory**: `dist`
   - **Install Command**: `npm install`

### 2. Variables de Entorno (Environment Variables)
En la sección **Environment Variables** en Vercel, agrega:

| Variable | Descripción | ¿Requerida? |
|---|---|---|
| `GEMINI_API_KEY` | Clave API de Google Gemini (obtenida en [Google AI Studio](https://aistudio.google.com/)) para enriquecimiento y respaldo con IA. | Opcional (si no se coloca, la app utiliza el extractor directo y el extractor cliente). |

*(No es necesario configurar `NODE_ENV`, Vercel lo asigna automáticamente a `production`).*

### 3. Clic en **Deploy**
Una vez desplegado, Vercel proveerá una URL pública (ej. `https://tu-proyecto.vercel.app`).

---

## 🛠️ Estructura del Proyecto en Vercel

```
├── api/                        # Funciones Serverless de Vercel (Node.js)
│   ├── extract.ts              # Endpoint POST /api/extract
│   ├── proxy-image.ts          # Endpoint GET /api/proxy-image (CORS para PDFs y ZIPs)
│   ├── organize-specs.ts       # Endpoint POST /api/organize-specs (Gemini AI)
│   └── health.ts               # Endpoint GET /api/health
├── src/                        # Código fuente React (Vite SPA)
│   ├── components/             # Componentes UI (Extractor, Catálogo, Ficha, PDF)
│   └── utils/
│       ├── clientAmazonExtractor.ts # Extractor en navegador (Fallback 100% Client-Side)
│       ├── excelExport.ts      # Exportación a Excel y CSV
│       └── imageDownloader.ts  # Descarga individual y empaquetado ZIP
├── vercel.json                 # Configuración de routing y rewrites de Vercel
├── vite.config.ts              # Configuración de Vite + Tailwind CSS
└── package.json
```

---

## 💡 Métodos de Extracción Soportados

1. **URL Directa / ASIN**: Pega cualquier enlace de Amazon México (`amazon.com.mx/dp/...`, `a.co/...`, `amzn.to/...` o código ASIN de 10 caracteres).
2. **Lote Multi-URLs**: Pega múltiples enlaces de Amazon México (uno por línea) para extraer catálogos completos en un clic.
3. **Pegar Código HTML (Bypass 100%)**: Si Amazon activa verificación temporal hacia servidores en la nube, simplemente abre la página del producto en tu navegador, presiona `Ctrl + U` (Ver código fuente), `Ctrl + A` (Seleccionar todo), `Ctrl + C` (Copiar) y pégalo en la pestaña **Pegar Código HTML**. El extractor del navegador procesará inmediatamente todas las fotos HD, precios y especificaciones técnicas.
