
const DATA_URL = "./stations.json";

let map;
let markersLayer;
let stations = [];

const statusEl = document.getElementById("status");
const listEl = document.getElementById("list");
const nearestBtn = document.getElementById("nearestBtn");
const fitTurkeyBtn = document.getElementById("fitTurkeyBtn");
const reloadBtn = document.getElementById("reloadBtn");
const latInput = document.getElementById("latInput");
const lonInput = document.getElementById("lonInput");

function setStatus(msg) {
  statusEl.textContent = msg;
}

function getLatLon(st) {
  // GeoJSON Feature formatı (geometry.coordinates: [lon, lat])
  const coords = st?.geometry?.coordinates;
  if (Array.isArray(coords) && coords.length >= 2) {
    const lon = Number(coords[0]);
    const lat = Number(coords[1]);
    if (Number.isFinite(lat) && Number.isFinite(lon)) return { lat, lon };
  }

  // düz alanlar
  const lat = Number(st?.latitude);
  const lon = Number(st?.longitude);
  if (Number.isFinite(lat) && Number.isFinite(lon)) return { lat, lon };

  return null;
}

function getName(st) {
  return st?.Title || st?.title || st?.properties?.Title || st?.properties?.title || "İstasyon";
}
function getTown(st) {
  return st?.Town || st?.city || st?.properties?.Town || st?.properties?.city || "";
}
function getAddress(st) {
  return st?.Address || st?.address || st?.properties?.Address || st?.properties?.address || "";
}

function gmapsDirectionsLink(fromLat, fromLon, toLat, toLon) {
  // Origin + Destination ile directions
  const o = `${fromLat},${fromLon}`;
  const d = `${toLat},${toLon}`;
  return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(o)}&destination=${encodeURIComponent(d)}&travelmode=driving`;
}

function gmapsPlaceLink(lat, lon) {
  return `https://www.google.com/maps?q=${lat},${lon}`;
}

function initMap() {
  map = L.map("map").setView([39.925, 32.866], 6);

  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "&copy; OpenStreetMap contributors",
  }).addTo(map);

  markersLayer = L.layerGroup().addTo(map);
}

function renderList(items, from) {
  listEl.innerHTML = "";

  items.slice(0, 200).forEach((st) => {
    const ll = getLatLon(st);
    if (!ll) return;

    const name = getName(st);
    const town = getTown(st);
    const addr = getAddress(st);

    const div = document.createElement("div");
    div.className = "item";
    div.innerHTML = `
      <div class="name">${escapeHtml(name)}</div>
      <div class="meta">${escapeHtml(town)} ${addr ? "• " + escapeHtml(addr) : ""}</div>
      <div class="actions">
        <a href="${gmapsPlaceLink(ll.lat, ll.lon)}" target="_blank" rel="noreferrer">Haritada Aç</a>
        ${from ? `<a href="${gmapsDirectionsLink(from.lat, from.lon, ll.lat, ll.lon)}" target="_blank" rel="noreferrer">Yol Tarifi</a>` : ""}
      </div>
    `;

    div.addEventListener("click", () => {
      map.setView([ll.lat, ll.lon], 14);
    });

    listEl.appendChild(div);
  });
}

function renderMarkers(items) {
  markersLayer.clearLayers();

  items.forEach((st) => {
    const ll = getLatLon(st);
    if (!ll) return;

    const name = getName(st);
    const town = getTown(st);

    const m = L.marker([ll.lat, ll.lon]);
    m.bindPopup(`<b>${escapeHtml(name)}</b><br>${escapeHtml(town)}`);
    m.addTo(markersLayer);
  });
}

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

async function loadData() {
  try {
    setStatus("Veri yükleniyor…");
    const res = await fetch(DATA_URL, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    stations = await res.json();

    // Eğer FeatureCollection geldiyse: features'ı al
    if (stations?.type === "FeatureCollection" && Array.isArray(stations.features)) {
      stations = stations.features;
    }

    const valid = stations.filter((s) => !!getLatLon(s));
    setStatus(`Yüklendi: ${valid.length} istasyon`);
    renderMarkers(valid);
    renderList(valid, null);
  } catch (e) {
    console.error(e);
    setStatus("Veri yüklenemedi. stations.json kontrol et.");
  }
}

function distanceMeters(aLat, aLon, bLat, bLon) {
  // Haversine
  const R = 6371000;
  const toRad = (x) => (x * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLon = toRad(bLon - aLon);
  const lat1 = toRad(aLat);
  const lat2 = toRad(bLat);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

function findNearest(lat, lon, k = 10) {
  const withDist = stations
    .map((st) => {
      const ll = getLatLon(st);
      if (!ll) return null;
      const d = distanceMeters(lat, lon, ll.lat, ll.lon);
      return { st, ll, d };
    })
    .filter(Boolean)
    .sort((a, b) => a.d - b.d)
    .slice(0, k);

  return withDist;
}

// Events
nearestBtn.addEventListener("click", () => {
  const lat = Number(latInput.value);
  const lon = Number(lonInput.value);

  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    alert("Lat ve Lon girmen lazım.");
    return;
  }

  const nearest = findNearest(lat, lon, 10);
  if (nearest.length === 0) {
    alert("Yakın istasyon bulunamadı.");
    return;
  }

  // Markerları sadece nearest ile yeniden çiz
  const onlyStations = nearest.map((x) => x.st);
  renderMarkers(onlyStations);
  renderList(onlyStations, { lat, lon });

  // haritayı ilk sonuca götür
  map.setView([nearest[0].ll.lat, nearest[0].ll.lon], 12);
  setStatus(`En yakın ${nearest.length} istasyon gösteriliyor.`);
});

fitTurkeyBtn.addEventListener("click", () => {
  map.setView([39.0, 35.0], 6);
});

reloadBtn.addEventListener("click", async () => {
  await loadData();
});

// Init
window.addEventListener("load", async () => {
  initMap();
  await loadData();
});
