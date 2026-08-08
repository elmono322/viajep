(() => {
  "use strict";

  const EARTH_RADIUS_KM = 6371;
  const DEFAULT_CENTER = [-34.6037, -58.3816]; // Buenos Aires, punto de partida genérico
  const NOMINATIM_URL = "https://nominatim.openstreetmap.org/search";
  const OSRM_URL = "https://router.project-osrm.org/route/v1/driving";

  const state = {
    map: null,
    currentMarker: null,
    routeLayer: null,
    stopMarkers: [],
    watchId: null,
    tracking: false,
    distanceKm: 0,
    lastPosition: null,
    lastKnownCoords: null,
    destinationCoords: null,
    destinationLabel: "",
  };

  const el = (id) => document.getElementById(id);

  function haversineKm(a, b) {
    const toRad = (deg) => (deg * Math.PI) / 180;
    const dLat = toRad(b.lat - a.lat);
    const dLon = toRad(b.lon - a.lon);
    const lat1 = toRad(a.lat);
    const lat2 = toRad(b.lat);
    const h =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
    return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
  }

  function initMap() {
    state.map = L.map("map").setView(DEFAULT_CENTER, 13);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap",
    }).addTo(state.map);

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const coords = { lat: pos.coords.latitude, lon: pos.coords.longitude };
          state.lastKnownCoords = coords;
          state.map.setView([coords.lat, coords.lon], 15);
        },
        () => {},
        { enableHighAccuracy: true, timeout: 8000 }
      );
    }
  }

  // ---------- Recorrido (tracking + tarifa) ----------

  function updateStats() {
    const base = parseFloat(el("base-fare").value) || 0;
    const rate = parseFloat(el("rate-per-km").value) || 0;
    const fare = base + rate * state.distanceKm;
    el("distance-value").textContent = `${state.distanceKm.toFixed(2)} km`;
    el("fare-value").textContent = `$${fare.toFixed(2)}`;
  }

  function onPositionUpdate(pos) {
    const coords = { lat: pos.coords.latitude, lon: pos.coords.longitude };
    state.lastKnownCoords = coords;

    if (state.lastPosition) {
      state.distanceKm += haversineKm(state.lastPosition, coords);
    }
    state.lastPosition = coords;
    updateStats();

    if (!state.currentMarker) {
      state.currentMarker = L.marker([coords.lat, coords.lon]).addTo(state.map);
    } else {
      state.currentMarker.setLatLng([coords.lat, coords.lon]);
    }
    state.map.panTo([coords.lat, coords.lon]);
  }

  function startTrip() {
    if (!navigator.geolocation) {
      alert("La geolocalización no está disponible en este dispositivo.");
      return;
    }
    state.tracking = true;
    state.distanceKm = 0;
    state.lastPosition = null;
    updateStats();
    state.watchId = navigator.geolocation.watchPosition(onPositionUpdate, console.error, {
      enableHighAccuracy: true,
      maximumAge: 1000,
      timeout: 15000,
    });
    el("start-btn").disabled = true;
    el("stop-btn").disabled = false;
  }

  function stopTrip() {
    state.tracking = false;
    if (state.watchId !== null) {
      navigator.geolocation.clearWatch(state.watchId);
      state.watchId = null;
    }
    el("start-btn").disabled = false;
    el("stop-btn").disabled = true;
  }

  // ---------- Direcciones y trazado de ruta ----------

  function addressRows() {
    return Array.from(document.querySelectorAll("#address-list .address-row"));
  }

  function addStopRow() {
    const list = el("address-list");
    const row = document.createElement("div");
    row.className = "address-row";
    row.dataset.role = "stop";
    row.innerHTML = `
      <span class="address-icon">•</span>
      <input type="text" class="address-input" placeholder="Parada intermedia" />
      <button type="button" class="remove-stop-btn" aria-label="Quitar parada">&times;</button>
    `;
    const destinationRow = list.querySelector('[data-role="destination"]');
    list.insertBefore(row, destinationRow);
    row.querySelector(".remove-stop-btn").addEventListener("click", () => row.remove());
  }

  function setAddressStatus(message, kind) {
    const node = el("address-status");
    node.textContent = message;
    node.className = "status-msg" + (kind ? ` ${kind}` : "");
  }

  async function geocodeAddress(query) {
    const url = `${NOMINATIM_URL}?format=json&limit=1&q=${encodeURIComponent(query)}`;
    const res = await fetch(url, { headers: { Accept: "application/json" } });
    if (!res.ok) throw new Error("No se pudo geocodificar la dirección");
    const data = await res.json();
    if (!data.length) throw new Error(`No se encontró: ${query}`);
    return { lat: parseFloat(data[0].lat), lon: parseFloat(data[0].lon), label: query };
  }

  function clearRoute() {
    if (state.routeLayer) {
      state.map.removeLayer(state.routeLayer);
      state.routeLayer = null;
    }
    state.stopMarkers.forEach((m) => state.map.removeLayer(m));
    state.stopMarkers = [];
    state.destinationCoords = null;
    state.destinationLabel = "";
    el("route-summary").hidden = true;
    setAddressStatus("");
  }

  async function traceRoute() {
    const rows = addressRows();
    const queries = rows
      .map((row) => ({ role: row.dataset.role, value: row.querySelector("input").value.trim() }))
      .filter((r) => r.value.length > 0);

    if (queries.length < 2) {
      setAddressStatus("Ingresá al menos origen y destino.", "error");
      return;
    }

    setAddressStatus("Buscando direcciones...");
    clearRoute();

    let points;
    try {
      points = [];
      for (const q of queries) {
        // Se resuelve en serie para respetar el límite de uso de Nominatim
        const point = await geocodeAddress(q.value);
        points.push({ ...point, role: q.role });
      }
    } catch (err) {
      setAddressStatus(err.message, "error");
      return;
    }

    const last = points[points.length - 1];
    state.destinationCoords = { lat: last.lat, lon: last.lon };
    state.destinationLabel = last.label;

    points.forEach((p, i) => {
      const marker = L.marker([p.lat, p.lon]).addTo(state.map).bindPopup(p.label);
      state.stopMarkers.push(marker);
    });

    setAddressStatus("Trazando ruta...");
    try {
      const coordStr = points.map((p) => `${p.lon},${p.lat}`).join(";");
      const url = `${OSRM_URL}/${coordStr}?overview=full&geometries=geojson`;
      const res = await fetch(url);
      if (!res.ok) throw new Error("No se pudo calcular la ruta");
      const data = await res.json();
      if (!data.routes || !data.routes.length) throw new Error("No se encontró una ruta");

      const route = data.routes[0];
      const latlngs = route.geometry.coordinates.map(([lon, lat]) => [lat, lon]);
      state.routeLayer = L.polyline(latlngs, { color: "#128C7E", weight: 5 }).addTo(state.map);
      state.map.fitBounds(state.routeLayer.getBounds(), { padding: [30, 30] });

      const km = (route.distance / 1000).toFixed(2);
      const minutes = Math.round(route.duration / 60);
      const summary = el("route-summary");
      summary.hidden = false;
      summary.textContent = `Ruta trazada: ${km} km · ${minutes} min aprox.`;
      setAddressStatus("Ruta trazada correctamente.", "success");
    } catch (err) {
      setAddressStatus(err.message, "error");
    }
  }

  function useCurrentAsOrigin() {
    if (!state.lastKnownCoords) {
      setAddressStatus("Aún no se detectó tu ubicación actual.", "error");
      return;
    }
    const originInput = document.querySelector('[data-role="origin"] input');
    originInput.value = `${state.lastKnownCoords.lat.toFixed(6)}, ${state.lastKnownCoords.lon.toFixed(6)}`;
  }

  // ---------- WhatsApp ----------

  function setWhatsappStatus(message, kind) {
    const node = el("whatsapp-status");
    node.textContent = message;
    node.className = "status-msg" + (kind ? ` ${kind}` : "");
  }

  function parseLocationFromText(text) {
    if (!text) return null;

    // geo:LAT,LON
    let match = text.match(/geo:(-?\d+\.\d+),(-?\d+\.\d+)/);
    if (match) return { lat: parseFloat(match[1]), lon: parseFloat(match[2]) };

    // .../maps?q=LAT,LON  o  maps.google.com/?q=LAT,LON
    match = text.match(/[?&]q=(-?\d+\.\d+),(-?\d+\.\d+)/);
    if (match) return { lat: parseFloat(match[1]), lon: parseFloat(match[2]) };

    // .../maps/@LAT,LON,zoom
    match = text.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
    if (match) return { lat: parseFloat(match[1]), lon: parseFloat(match[2]) };

    // Texto plano "LAT, LON"
    match = text.match(/(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/);
    if (match) return { lat: parseFloat(match[1]), lon: parseFloat(match[2]) };

    return null;
  }

  function showLocationOnMap(coords, label) {
    const marker = L.marker([coords.lat, coords.lon]).addTo(state.map);
    if (label) marker.bindPopup(label).openPopup();
    state.stopMarkers.push(marker);
    state.map.setView([coords.lat, coords.lon], 16);
    state.destinationCoords = coords;
    state.destinationLabel = label || "Ubicación compartida por WhatsApp";
  }

  function openWhatsappLocationInput() {
    const text = el("whatsapp-input").value.trim();
    const coords = parseLocationFromText(text);
    if (!coords) {
      setWhatsappStatus("No se encontró una ubicación válida en el texto pegado.", "error");
      return;
    }
    showLocationOnMap(coords, "Ubicación de WhatsApp");
    setWhatsappStatus("Ubicación abierta en el mapa.", "success");
  }

  function shareViaWhatsapp(coords, label) {
    if (!coords) {
      setWhatsappStatus("No hay una ubicación disponible para enviar todavía.", "error");
      return;
    }
    const mapsLink = `https://www.google.com/maps?q=${coords.lat},${coords.lon}`;
    const text = encodeURIComponent(`${label || "Ubicación"}: ${mapsLink}`);
    window.open(`https://wa.me/?text=${text}`, "_blank", "noopener");
  }

  function handleShareTarget() {
    const params = new URLSearchParams(window.location.search);
    const sharedText = params.get("text") || params.get("url") || params.get("title");
    if (!sharedText) return;
    const coords = parseLocationFromText(sharedText);
    if (coords) {
      showLocationOnMap(coords, "Ubicación recibida desde WhatsApp");
      setWhatsappStatus("Se abrió la ubicación compartida desde WhatsApp.", "success");
    }
    // Limpia los parámetros de la URL para no reprocesar en recargas
    window.history.replaceState({}, document.title, window.location.pathname);
  }

  // ---------- PWA: instalación y service worker ----------

  function setupInstallPrompt() {
    let deferredPrompt = null;
    window.addEventListener("beforeinstallprompt", (event) => {
      event.preventDefault();
      deferredPrompt = event;
      el("install-panel").hidden = false;
    });
    el("install-btn").addEventListener("click", async () => {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      await deferredPrompt.userChoice;
      deferredPrompt = null;
      el("install-panel").hidden = true;
    });
    window.addEventListener("appinstalled", () => {
      el("install-panel").hidden = true;
    });
  }

  function registerServiceWorker() {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("sw.js").catch(console.error);
    }
  }

  // ---------- Inicialización ----------

  function init() {
    initMap();

    el("start-btn").addEventListener("click", startTrip);
    el("stop-btn").addEventListener("click", stopTrip);
    el("base-fare").addEventListener("input", updateStats);
    el("rate-per-km").addEventListener("input", updateStats);

    el("add-stop-btn").addEventListener("click", addStopRow);
    el("use-current-btn").addEventListener("click", useCurrentAsOrigin);
    el("trace-route-btn").addEventListener("click", traceRoute);
    el("clear-route-btn").addEventListener("click", clearRoute);

    el("open-whatsapp-location-btn").addEventListener("click", openWhatsappLocationInput);
    el("share-current-btn").addEventListener("click", () =>
      shareViaWhatsapp(state.lastKnownCoords, "Mi ubicación")
    );
    el("share-destination-btn").addEventListener("click", () =>
      shareViaWhatsapp(state.destinationCoords, state.destinationLabel || "Destino")
    );

    setupInstallPrompt();
    registerServiceWorker();
    handleShareTarget();
    updateStats();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
