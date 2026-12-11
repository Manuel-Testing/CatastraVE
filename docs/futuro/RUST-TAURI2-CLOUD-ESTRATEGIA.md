> **ESTADO: ESTRATEGIA FUTURA, NO IMPLEMENTADO.**
> Describe una posible evolución hacia Tauri 2 / Capacitor 9 / PWA
> con Supabase Auth directo. NO refleja el código actual:
> Express propio, auth propio, React sin Zustand, Bun 1.4.4.

De idea a app multiplataforma (React + Tauri 2 + Capacitor 9)
La estrategia en una frase

Construye primero una web app robusta con backend en la nube. Los shells nativos (Tauri, Capacitor) son solo contenedores ligeros que reutilizan ese mismo código. Un solo frontend, un solo backend, tres plataformas.

La regla de oro sigue intacta: la web primero, nativo después. Cada fase debe producir algo verificable antes de avanzar.
Stack base (una sola vez)
text

React + TypeScript + Vite      → Frontend
Supabase                       → Backend (PostgreSQL + Auth + Storage + RLS)
Zustand (sin persist)          → Estado en memoria (los datos viven en Supabase)
Tailwind CSS                   → UI
HashRouter                     → Rutas compatibles con shells nativos

Principio fundamental: persistencia en Supabase, nunca en localStorage u otros almacenes locales para los datos de negocio.
Fase 1 — Web app con backend

Aquí debes resolver la lógica de negocio, la autenticación y el multi-tenancy.

    Auth con PKCE desde el día 1: flowType: 'pkce' en el cliente de Supabase. Es un requisito para que OAuth funcione correctamente en los futuros shells nativos.

    Multi-tenant: cada consulta debe filtrar por tenant_id y, críticamente, debes configurar Row Level Security (RLS) en Supabase para todas las operaciones (SELECT, INSERT, UPDATE, DELETE). El frontend nunca es la única barrera de seguridad.

    Estado en memoria: Zustand sin persist para evitar datos obsoletos.

No hagas todavía: PWA, shells, plugins nativos ni lógica específica de plataforma.
Fase 2 — PWA con caché selectivo

Una Progressive Web App te obliga a resolver el offline y los assets locales en el entorno más hostil (el navegador) antes de añadir capas nativas.

    Cachea solo lecturas: las llamadas GET a la API pueden usar StaleWhileRevalidate (ej. 5 min). Las escrituras (POST, PUT, DELETE) nunca se cachean.

    Service Worker en nativo = off: un service worker dentro de un WebView nativo puede servir bundles obsoletos, añadiendo un coste de arranque tras cada actualización. En los builds para Capacitor y Tauri, el plugin PWA debe desactivarse.

    Stub para virtual:pwa-register: si desactivas el plugin, el import de este módulo virtual fallará en la compilación. Necesitarás un alias a un archivo stub vacío para que el build nativo no se rompa.

Fase 3 — Windows con Tauri 2

Tauri genera binarios nativos ligeros (~3 MB) usando el WebView2 del sistema en Windows.
bash

# 1. Inicializar (verifica los flags exactos con `npx tauri init --help`)
npx tauri init --app-name "MiApp" --frontend-dist ../dist --dev-url http://localhost:3000

# 2. Generar iconos
npx tauri icon public/icon-512.png

# 3. Compilar
npx tauri build

Puntos clave actualizados:

    Modelo de permisos (Capabilities): Tauri 2 eliminó el antiguo allowlist y ahora usa un modelo de capabilities en src-tauri/capabilities/*.json. Nada está permitido por defecto. Debes declarar explícitamente cada permiso que necesites.

    Impresión (window.print()): en Windows (WebView2) funciona, pero en macOS (WKWebView) es un no-op silencioso. Para un comportamiento consistente en todas las plataformas, considera usar el comando nativo de impresión de Tauri (WebviewWindow::print()) o, al menos, declarar el permiso core:webview:allow-print en tu capability si usas la API de WebView.

    dangerousRemoteDomainIpcAccess ya no existe: en Tauri 2, el acceso IPC desde orígenes remotos se controla mediante el sistema de capabilities, no con esta opción de la v1.

Fase 4 — Android con Capacitor 9

Toolchain actualizado (crítico):

    Node.js 24+: es el nuevo mínimo requerido por Capacitor 9.

    JDK 21+ (Temurin recomendado).

    Android SDK (platforms + build-tools).

bash

npm i @capacitor/core @capacitor/android
npx cap add android
npm run build:cap && npx cap sync android
cd android && ./gradlew assembleDebug

El truco del build multi-target en vite.config.ts sigue siendo válido: base: './' y PWA desactivado cuando mode === 'capacitor'.

Autenticación OAuth con PKCE (el flujo correcto en 2026):

El enfoque moderno para OAuth en Capacitor no es solo androidScheme: 'https'. El flujo recomendado es:

    Usar skipBrowserRedirect: true en la llamada a signInWithOAuth.

    Abrir la URL de autorización con Browser.open() (Chrome Custom Tabs).

    Configurar un deep link (intent filter en AndroidManifest.xml y URL type en Xcode) para tu esquema personalizado (ej. myapp://auth/callback).

    Escuchar el evento appUrlOpen con @capacitor/app y, al recibir el código (?code=...), llamar a supabase.auth.exchangeCodeForSession().

typescript

// Ejemplo del listener de deep link
import { App } from '@capacitor/app';
import { supabase } from './supabase';

App.addListener('appUrlOpen', async (event) => {
  const url = new URL(event.url);
  const code = url.searchParams.get('code');
  if (code) {
    await supabase.auth.exchangeCodeForSession(event.url);
  }
});

Firma de release: sigue siendo un paso obligatorio. Genera el keystore una sola vez y guárdalo de forma segura; sin él no podrás publicar actualizaciones.
Fase 5 — Los bordes (donde una app "casi" funciona se rompe)
Problema	Solución actualizada (2026)
La status bar tapa el contenido en Android 15+	Cambio importante en Capacitor 9: el manejo de insets por defecto es ahora 'native' y ya no inyecta las variables CSS --safe-area-inset-*. Para tener control total con CSS, debes configurar SystemBars: { insetsHandling: 'css' } en capacitor.config.ts. Esto inyecta las variables --safe-area-inset-* con los valores correctos, incluso en WebViews antiguos (bug < 140). Usa padding-top: var(--safe-area-inset-top, env(safe-area-inset-top)) en tus elementos.
window.print() no hace nada en Android	El WebView de Android no implementa la API de impresión. Sigue siendo necesario un plugin como @capgo/capacitor-printer que genere el PDF a partir de HTML.
WhatsApp, tel:, mailto: no abren	El WebView no delega enlaces externos al sistema operativo. Usa @capacitor/browser y su método Browser.open() para abrir la URL en una Custom Tab o en la app correspondiente.
Botón "Instalar PWA" fantasma en nativo	El evento beforeinstallprompt nunca se dispara en un shell nativo. Detecta el entorno con isNativePlatform() y oculta el botón.
La app se rompe sin conexión	Implementa una estrategia de 3 capas: 1) caché de lecturas (PWA en web, o caché manual con IndexedDB en nativo), 2) una cola de escrituras offline persistente (Zustand + IndexedDB), y 3) un hook useConnectivity que muestre un banner y deshabilite acciones de escritura.
Fase 6 — Producción (lo que separa un demo de un producto)

    Testing: no confíes solo en el "funciona en mi máquina". Usa Vitest para la lógica de los stores, Playwright para flujos críticos de UI, y prueba tus migraciones de esquema de Supabase contra datos reales.

    Actualizaciones en Tauri: el plugin @tauri-apps/plugin-updater verifica firmas Ed25519 de forma no opcional. Nunca aceptes un parámetro allowDowngrades desde el frontend, ya que un XSS podría forzar una degradación maliciosa. El endpoint de actualizaciones debe ser un JSON estático firmado.

    CI/CD: GitHub Actions es el estándar. Almacena los secretos (TAURI_SIGNING_PRIVATE_KEY, KEYSTORE_BASE64, etc.) en los secrets del repositorio, nunca en el código.

    Seguridad:

        RLS en todas las tablas de Supabase, no solo en las de lectura.

        CSP estricto en Tauri (app.security.csp): default-src 'self'; connect-src 'self' https://*.supabase.co; img-src 'self' data: https://*.supabase.co; es un buen punto de partida.

        La anon key de Supabase es pública por diseño. Su seguridad depende exclusivamente de que RLS esté correctamente configurado en el backend.

    i18n desde el día 1: añadir react-i18next al inicio cuesta poco; migrar cientos de strings meses después es una tarea costosa y propensa a errores.

    Presupuesto de bundle: apunta a un dist/ final por debajo de 2 MB gzipped. Si crece, usa React.lazy para hacer code-splitting por rutas.

Tabla de errores comunes (actualizada)
Error	Causa raíz	Solución actualizada
invalid source release: 21 en Gradle	El toolchain de Java no es el correcto.	Capacitor 9 requiere JDK 21+. Configura JAVA_HOME a una instalación de Temurin 21.
El build nativo falla con virtual:pwa-register	El plugin PWA está desactivado en el modo capacitor.	Crea un alias en vite.config.ts que apunte a un archivo stub vacío (pwaRegister.stub.ts).
tsc falla con archivos .js en src-tauri/target/	allowJs escanea directorios de build.	Excluye src-tauri y android en el tsconfig.json de tu proyecto frontend.
El identifier de Tauri termina en .app	Es un dominio reservado por macOS.	Usa un identificador como com.empresa.appname sin el sufijo .app.
La app se ve "cortada" en Android 15+	El nuevo manejo nativo de insets en Capacitor 9 no inyecta variables CSS.	Cambia a insetsHandling: 'css' en la configuración de SystemBars y usa var(--safe-area-inset-*, env(...)) en tu CSS.
La sesión de OAuth no se recupera tras el redirect	Falta el listener de deep links o el flujo PKCE está incompleto.	Asegúrate de tener el appUrlOpen listener y de llamar a exchangeCodeForSession() con el código recibido.
Los datos se ven obsoletos tras una actualización	El Service Worker está cacheando respuestas de la API de Supabase.	Asegúrate de que las escrituras nunca se cachean y usa StaleWhileRevalidate con un maxAgeSeconds corto (ej. 300s) para las lecturas.
Checklist "lista para distribuir"

    □

    vite build (web) sin errores ni warnings de tipos.
    □

    La PWA instala y funciona offline (lecturas cacheadas).
    □

    Tauri: tauri build genera NSIS + MSI; la app abre y window.print() funciona.
    □

    Capacitor: assembleRelease genera un APK firmado y bundleRelease un AAB.
    □

    Android 15+: la status bar no tapa el contenido gracias a SystemBars con insetsHandling: 'css'.
    □

    Impresión/PDF funciona en web (navegador) y Android (plugin).
    □

    Los enlaces externos (WhatsApp, tel:, mailto:) abren las apps del sistema.
    □

    OAuth (Google, etc.) completa el flujo PKCE y devuelve al usuario a la app en web, Tauri y Capacitor.
    □

    RLS de Supabase: cada usuario solo puede leer y escribir sus propios datos.
    □

    La app no se rompe sin internet; muestra un banner y encola las escrituras.
    □

    Los datos persisten tras cerrar y reabrir la app (porque están en Supabase).
    □

    Flujo de primer uso limpio: registro → login → estado vacío (sin datos de prueba).
    □

    Iconos y splash screens correctos en todas las plataformas.
    □

    Versionado consistente entre package.json, Tauri (tauri.conf.json) y Android (build.gradle).

Las 5 lecciones que importan

    El 90% del valor está en la web app. Los shells nativos son la parte fácil y mecánica.

    Cloud-first es una decisión de producto, no un detalle técnico. Define el estado, la autenticación y la estrategia de caché.

    Los "bordes" (status bar, deep links, offline, impresión) son donde se gana o se pierde la sensación de "app nativa".

    Un código base bien abstraído es superior a dos implementaciones "nativas" a medias.

    Documenta cada error y su solución. La próxima app se construirá en la mitad de tiempo.