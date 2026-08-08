const DEFAULT_BASE_FARE = 100;
const DEFAULT_RATE_KM = 50;
const MIN_SEGMENT_KM = 0.01; // ignora ruido del GPS por debajo de 10 metros

let map, marker;
let tracking = false;
let totalDistanceKm = 0;
let lastPosition = null;
let currentPosition = null;

const distanceEl = document.getElementById('distance');
const fareEl = document.getElementById('fare');
const toggleBtn = document.getElementById('toggleBtn');
const statusEl = document.getElementById('status');
const baseFareInput = document.getElementById('baseFare');
const rateKmInput = document.getElementById('rateKm');
const destinationInput = document.getElementById('destination');

function loadConfig() {
  const baseFare = parseFloat(localStorage.getItem('viajes.baseFare'));
  const rateKm = parseFloat(localStorage.getItem('viajes.rateKm'));
  baseFareInput.value = Number.isFinite(baseFare) ? baseFare : DEFAULT_BASE_FARE;
  rateKmInput.value = Number.isFinite(rateKm) ? rateKm : DEFAULT_RATE_KM;
}

function saveConfig() {
  localStorage.setItem('viajes.baseFare', baseFareInput.value);
  localStorage.setItem('viajes.rateKm', rateKmInput.value);
  updateFare();
  statusEl.textContent = 'Configuración guardada.';
}

function getConfigValues() {
  return {
    baseFare: parseFloat(baseFareInput.value) || 0,
    rateKm: parseFloat(rateKmInput.value) || 0,
  };
}

function haversineKm(a, b) {
  const R = 6371;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function updateFare() {
  const { baseFare, rateKm } = getConfigValues();
  const fare = baseFare + rateKm * totalDistanceKm;
  distanceEl.textContent = totalDistanceKm.toFixed(2) + ' km';
  fareEl.textContent = '$' + fare.toFixed(2);
}

function initMap(lat, lng) {
  map = L.map('map').setView([lat, lng], 16);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; OpenStreetMap contributors',
    maxZoom: 19,
  }).addTo(map);
  marker = L.marker([lat, lng]).addTo(map);
}

function updateMap(lat, lng) {
  if (!map) {
    initMap(lat, lng);
    return;
  }
  marker.setLatLng([lat, lng]);
  map.panTo([lat, lng]);
}

function handlePosition(pos) {
  const { latitude, longitude } = pos.coords;
  currentPosition = { lat: latitude, lng: longitude };
  updateMap(latitude, longitude);

  if (tracking) {
    if (lastPosition) {
      const segment = haversineKm(lastPosition, currentPosition);
      if (segment > MIN_SEGMENT_KM) {
        totalDistanceKm += segment;
        lastPosition = currentPosition;
        updateFare();
      }
    } else {
      lastPosition = currentPosition;
    }
  }
}

function handleError(err) {
  statusEl.textContent = 'No se pudo acceder a la ubicación: ' + err.message;
}

function startWatch() {
  if (!navigator.geolocation) {
    statusEl.textContent = 'Este navegador no soporta geolocalización.';
    return;
  }
  navigator.geolocation.watchPosition(handlePosition, handleError, {
    enableHighAccuracy: true,
    maximumAge: 1000,
    timeout: 15000,
  });
}

toggleBtn.addEventListener('click', () => {
  if (!tracking) {
    tracking = true;
    totalDistanceKm = 0;
    lastPosition = currentPosition;
    toggleBtn.textContent = 'Finalizar viaje';
    toggleBtn.classList.add('stop');
    statusEl.textContent = 'Registrando recorrido...';
    updateFare();
  } else {
    tracking = false;
    toggleBtn.textContent = 'Iniciar viaje';
    toggleBtn.classList.remove('stop');
    statusEl.textContent = 'Viaje finalizado. Presiona Iniciar para uno nuevo.';
  }
});

document.getElementById('saveConfigBtn').addEventListener('click', saveConfig);

document.getElementById('navBtn').addEventListener('click', () => {
  const destination = destinationInput.value.trim();
  if (!destination) {
    statusEl.textContent = 'Ingresa una dirección de destino para navegar.';
    return;
  }
  let url = 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(destination);
  if (currentPosition) {
    url += '&origin=' + currentPosition.lat + ',' + currentPosition.lng;
  }
  window.open(url, '_blank');
});

loadConfig();
updateFare();
startWatch();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch((error) => {
      console.error('Service Worker registration failed:', error);
    });
  });
}
