// ✅ Veri kaynağı
// GitHub Pages için: stations.json (aynı klasörde olmalı)
// Local backend için: "http://localhost:3000/stations"
const DATA_URL = "./stations.json";

let map, markersLayer;
let stations = [];
let userMarker = null;
let userLatLng = null;
let selectedStation = null;
let selectedMarker = null;

const $ = (id) => document.getElementById(id);
const statusEl = $("status");
const selectedEl = $("selected");
const listEl = $("list");
const btnLocate = $("btnLocate");
const btnNearest = $("btnNearest");
const btnRoute = $("btnRoute");

function setStatus(msg){ statusEl.textContent = msg; }

function getLatLon(st){
  // 1) GeoJSON Feature: geometry.coordinates = [lon, lat]
  const c = st?.geometry?.coordinates;
  if (Array.isArray(c) && c.length >= 2) {
    const lon = Number(c[0]), lat = Number(c[1]);
    if (Number.isFinite(lat) && Number.isFinite(lon)) return { lat, lon };
  }
  // 2) düz alanlar
  const lat = Number(st?.latitude);
  const lon = Number(st?.longitude);
  if (Number.isFinite(lat) && Number.isFinite(lon)) return { lat, lon };
  return null;
}

function getName(st){
  return st?.Title || st?.title || st?.properties?.Title || st?.properties?.title || "İstasyon";
}
function getTown(st){
  return st?.Town || st?.city || st?.properties?.Town || st?.properties?.city || "";
}
function getAddress(st){
  return st?.Address || st?.address || st?.properties?.Address || st?.properties?.address || "";
}

// Haversine (metre)
function distanceMeters(aLat, aLon, bLat, bLon){
  const R = 6371000;
  const toRad = (x) => x * Math.PI / 180;
  const dLat = toRad(bLat - aLat);
  const dLon = toRad(bLon - aLon);
  const lat1 = toRad(aLat);
  const lat2 = toRad(bLat);

  const s = Math.sin(dLat/2)**2 + Math.cos(lat1)*Math.cos(lat2)*Math.sin(dLon/2)**2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

function googleDirectionsUrl(from, to){
  const origin = `${from.lat},${from.lng}`;
  const dest   = `${to.lat},${to.lng}`;
  return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(dest)}&travelmode=driving`;
}

function escapeHtml(str){
  return String(str)
    .replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;")
    .replaceAll('"',"&quot;").replaceAll("'","&#039;");
}

function initMap(){
  map = L.map("map").setView([39.925, 32.866], 6);

  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "&copy; OpenStreetMap contributors",
  }).addTo(map);

  markersLayer = L.layerGroup().addTo(map);
}

async function loadStations(){
  setStatus("İstasyon verileri yükleniyor…");
  const res = await fetch(DATA_URL, { cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  let data = await res.json();

  // GeoJSON FeatureCollection ise features al
  if (data?.type === "FeatureCollection" && Array.isArray(data.features)) data = data.features;

  stations = (Array.isArray(data) ? data : []).filter(s => !!getLatLon(s));
  setStatus(`Yüklendi: ${stations.length} istasyon`);
}

function renderStations(){
  markersLayer.clearLayers();
  listEl.innerHTML = "";

  // Markerlar
  stations.forEach((st) => {
    const ll = getLatLon(st);
    const name = getName(st);
    const town = getTown(st);

    const m = L.marker([ll.lat, ll.lon]).addTo(markersLayer);
    m.bindPopup(`<b>${escapeHtml(name)}</b><br>${escapeHtml(town)}`);

    m.on("click", () => selectStation(st, ll, m));
  });

  // Liste (ilk 20)
  stations.slice(0, 20).forEach((st) => {
    const ll = getLatLon(st);
    const div = document.createElement("div");
    div.className = "item";
    div.innerHTML = `
      <div class="name">${escapeHtml(getName(st))}</div>
      <div class="meta">${escapeHtml(getTown(st))} • ${escapeHtml(getAddress(st))}</div>
    `;
    div.addEventListener("click", () => {
      map.setView([ll.lat, ll.lon], 14);
      selectStation(st, ll, null);
    });
    listEl.appendChild(div);
  });
}

function selectStation(st, ll, markerOrNull){
  selectedStation = { st, ll };
  if (markerOrNull) selectedMarker = markerOrNull;

  const name = getName(st);
  const town = getTown(st);
  const addr = getAddress(st);

  selectedEl.innerHTML = `
    <div style="font-weight:900">${escapeHtml(name)}</div>
    <div style="color:rgba(234,241,255,.7);font-size:12px;margin-top:4px;">
      ${escapeHtml(town)} ${addr ? "• " + escapeHtml(addr) : ""}
    </div>
    <div style="color:rgba(234,241,255,.7);font-size:12px;margin-top:6px;">
      Koordinat: ${ll.lat.toFixed(6)}, ${ll.lon.toFixed(6)}
    </div>
  `;

  btnRoute.disabled = !(userLatLng && selectedStation);
}

function setUserLocation(lat, lon){
  userLatLng = L.latLng(lat, lon);

  if (userMarker) map.removeLayer(userMarker);
  userMarker = L.marker([lat, lon]).addTo(map).bindPopup("Senin konumun").openPopup();

  map.setView([lat, lon], 12);
  setStatus("Konum alındı.");
  btnRoute.disabled = !(userLatLng && selectedStation);
}

function findNearest(){
  if (!userLatLng) {
    alert("Önce Konumumu Bul'a basmalısın.");
    return;
  }

  let best = null;
  let bestD = Infinity;

  for (const st of stations) {
    const ll = getLatLon(st);
    const d = distanceMeters(userLatLng.lat, userLatLng.lng, ll.lat, ll.lon);
    if (d < bestD) { bestD = d; best = { st, ll, d }; }
  }

  if (!best) {
    alert("İstasyon bulunamadı.");
    return;
  }

  selectStation(best.st, best.ll, null);
  map.setView([best.ll.lat, best.ll.lon], 14);
  setStatus(`En yakın istasyon bulundu: ${(best.d/1000).toFixed(2)} km`);
}

function openRoute(){
  if (!userLatLng || !selectedStation) {
    alert("Konum ve istasyon seçimi gerekli.");
    return;
  }
  const url = googleDirectionsUrl(userLatLng, L.latLng(selectedStation.ll.lat, selectedStation.ll.lon));
  window.open(url, "_blank", "noopener,noreferrer");
}

async function locateUser(){
  setStatus("Konum isteniyor…");
  if (!navigator.geolocation) {
    alert("Tarayıcı konum desteklemiyor.");
    return;
  }

  navigator.geolocation.getCurrentPosition(
    (pos) => {
      setUserLocation(pos.coords.latitude, pos.coords.longitude);
    },
    (err) => {
      console.error(err);
      alert("Konum alınamadı. HTTPS gerekli olabilir veya izin verilmemiş olabilir.");
      setStatus("Konum alınamadı.");
    },
    { enableHighAccuracy: true, timeout: 10000 }
  );
}

// UI events
btnLocate.addEventListener("click", locateUser);
btnNearest.addEventListener("click", findNearest);
btnRoute.addEventListener("click", openRoute);

// Init
window.addEventListener("load", async () => {
  try {
    initMap();
    await loadStations();
    renderStations();
    setStatus("Hazır. Konumumu Bul’a basabilirsin.");
  } catch (e) {
    console.error(e);
    setStatus("Hata: stations.json yüklenemedi.");
  }
});
async function locateUser() {
  setStatus("Konum isteniyor…");

  // HTTPS kontrolü
  const isLocalhost =
    location.hostname === "localhost" ||
    location.hostname === "127.0.0.1";

  if (location.protocol !== "https:" && !isLocalhost) {
    setStatus("Konum için HTTPS gerekli. (GitHub Pages/localhost kullan)");
    alert("Konum için HTTPS gerekli. IP ile http üzerinde konum çalışmaz.");
    return;
  }

  if (!navigator.geolocation) {
    setStatus("Tarayıcı konum özelliğini desteklemiyor.");
    alert("Tarayıcı konum desteklemiyor.");
    return;
  }

  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const lat = pos.coords.latitude;
      const lon = pos.coords.longitude;
      setUserLocation(lat, lon);
      setStatus(`Konum alındı: ${lat.toFixed(5)}, ${lon.toFixed(5)}`);
    },
    (err) => {
      // Net hata mesajları
      const msg =
        err.code === 1 ? "İzin reddedildi (Allow yapmalısın)." :
        err.code === 2 ? "Konum bulunamadı (GPS/Wi-Fi kapalı olabilir)." :
        err.code === 3 ? "Konum zaman aşımı (tekrar dene)." :
        "Bilinmeyen hata.";
      console.error(err);
      setStatus("Konum alınamadı: " + msg);
      alert("Konum alınamadı: " + msg);
    },
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
  );
}
