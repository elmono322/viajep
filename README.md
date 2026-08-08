# Viajes - Contador para Motomensajería

App Android en Kotlin para calcular tarifas de entregas en moto.

## Funcionalidades
- Muestra un mapa de Google Maps.
- Inicia y detiene una ruta de entrega.
- Calcula distancia recorrida y tarifa usando base + tarifa por km.
- Abre Google Maps para navegación.
- Usa geolocalización en segundo plano con un servicio.

## Configuración
1. Abre el proyecto en Android Studio.
2. Añade una clave de API de Google Maps en `app/src/main/res/values/strings.xml`.
3. Compila y ejecuta en un dispositivo o emulador con Google Play Services.

## Requisitos
- Android SDK
- Google Play Services
- Android Studio con soporte para Kotlin

## Publicación como PWA
En `docs/` se ha agregado una versión web instalable (PWA), con mapa (Leaflet + OpenStreetMap), sección de direcciones para trazar rutas (geocodificación con Nominatim y ruteo con OSRM) y envío/apertura de ubicaciones de WhatsApp:
- `docs/index.html`
- `docs/css/style.css`
- `docs/js/app.js`
- `docs/manifest.json`
- `docs/sw.js`

### Cómo usarla desde el celular
3. Sube este repositorio a GitHub o despliega directamente el contenido de `docs/` en Netlify.
4. Para Netlify, usa el archivo `netlify.toml` que publica `docs/` sin build.
3. Abre la URL generada desde tu móvil.
4. En el navegador, espera a que aparezca el botón "Instalar aplicación" o usa el menú y selecciona "Añadir a la pantalla de inicio".

Una vez instalada, la página se ejecutará localmente en el celular y podrá funcionar sin depender de un servidor remoto.

> Nota: Esta opción no es un APK de Android, sino una aplicación web instalable que se guarda en el dispositivo y usa cache local para ejecutarse offline.
