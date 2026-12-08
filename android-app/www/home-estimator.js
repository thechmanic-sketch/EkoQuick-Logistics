let homeEstPickupCoords = null, homeEstDropoffCoords = null;
let homeEstPickupMap = null, homeEstDropoffMap = null, homeEstPickupMarker = null, homeEstDropoffMarker = null;

document.addEventListener('DOMContentLoaded', function () {
    const btn = document.getElementById('homeEstimateBtn');
    if (!btn) return; // section not present on this page

    // Wire the button up first — if PricingEngine.load() below fails or
    // times out, the page must not end up with a dead "Get Estimate"
    // button that silently does nothing when clicked.
    btn.addEventListener('click', getHomeEstimate);

    GoogleMaps.attachAutocomplete(document.getElementById('homeEstPickup'), function (place) {
        homeEstPickupCoords = { lat: place.lat, lng: place.lng };
    }).catch(function () {});
    GoogleMaps.attachAutocomplete(document.getElementById('homeEstDropoff'), function (place) {
        homeEstDropoffCoords = { lat: place.lat, lng: place.lng };
    }).catch(function () {});

    wireHomeEstMapPickers();

    PricingEngine.load({ allowFallback: true }).then(function () {
        const vehicles = PricingEngine.getConfig().vehicles;
        const vehicleSelect = document.getElementById('homeEstVehicle');
        vehicleSelect.innerHTML = vehicles.map(function (v) {
            return '<option value="' + v.vehicle_id + '">' + v.label + '</option>';
        }).join('');
    }).catch(function (err) {
        console.error('PricingEngine.load() failed', err);
        document.getElementById('homeEstimateMsg').textContent = 'Pricing is temporarily unavailable — please try again shortly.';
    });
});

function wireHomeEstMapPickers() {
    document.getElementById('homeEstPickMapBtn').addEventListener('click', async function () {
        const mapEl = document.getElementById('homeEstPickupMap');
        mapEl.classList.toggle('hidden');
        if (!mapEl.classList.contains('hidden') && !homeEstPickupMap) {
            homeEstPickupMap = await GoogleMaps.createMap('homeEstPickupMap', [-29.6, 30.9], 8);
            homeEstPickupMap.addListener('click', async function (e) {
                const lat = e.latLng.lat(), lng = e.latLng.lng();
                homeEstPickupCoords = { lat: lat, lng: lng };
                if (homeEstPickupMarker) homeEstPickupMarker.setLatLng([lat, lng]); else homeEstPickupMarker = GoogleMaps.createMarker(homeEstPickupMap, [lat, lng], 'pin');
                const addr = await GoogleMaps.reverseGeocode(lat, lng);
                if (addr) GoogleMaps.showAddressInInput('homeEstPickup', addr);
            });
        }
    });

    document.getElementById('homeEstPickMapBtn2').addEventListener('click', async function () {
        const mapEl = document.getElementById('homeEstDropoffMap');
        mapEl.classList.toggle('hidden');
        if (!mapEl.classList.contains('hidden') && !homeEstDropoffMap) {
            homeEstDropoffMap = await GoogleMaps.createMap('homeEstDropoffMap', [-29.6, 30.9], 8);
            homeEstDropoffMap.addListener('click', async function (e) {
                const lat = e.latLng.lat(), lng = e.latLng.lng();
                homeEstDropoffCoords = { lat: lat, lng: lng };
                if (homeEstDropoffMarker) homeEstDropoffMarker.setLatLng([lat, lng]); else homeEstDropoffMarker = GoogleMaps.createMarker(homeEstDropoffMap, [lat, lng], 'pin');
                const addr = await GoogleMaps.reverseGeocode(lat, lng);
                if (addr) GoogleMaps.showAddressInInput('homeEstDropoff', addr);
            });
        }
    });
}

async function getHomeEstimate() {
    const pickup = document.getElementById('homeEstPickup').value.trim();
    const dropoff = document.getElementById('homeEstDropoff').value.trim();
    const vehicleId = document.getElementById('homeEstVehicle').value;
    const parcelType = document.getElementById('homeEstParcelType').value;
    const btn = document.getElementById('homeEstimateBtn');
    const msgEl = document.getElementById('homeEstimateMsg');
    const resultEl = document.getElementById('homeEstimateResult');

    msgEl.textContent = '';
    resultEl.classList.remove('show');

    if (!PricingEngine.getConfig()) {
        msgEl.textContent = 'Pricing is still loading — please try again in a moment.';
        return;
    }

    if (!pickup || !dropoff) {
        msgEl.textContent = 'Enter both a pickup and a destination.';
        return;
    }

    const vehicles = PricingEngine.getConfig().vehicles;
    const vehicle = vehicles.find(function (v) { return v.vehicle_id === vehicleId; }) || vehicles[0];

    btn.disabled = true;
    btn.textContent = 'Calculating...';

    let distanceKm = null;
    let trafficLevel = 'light';
    let routeType = 'urban';
    try {
        const route = await GoogleMaps.computeRoute(pickup, dropoff);
        if (route) {
            distanceKm = route.distanceKm;
            trafficLevel = route.trafficLevel || 'light';
            routeType = route.routeType || 'urban';
        }
    } catch (err) { /* fall through to fallback table */ }

    if (distanceKm === null) distanceKm = fallbackDistance(pickup, dropoff);

    btn.disabled = false;
    btn.textContent = 'Get Estimate';

    if (distanceKm === null) {
        msgEl.textContent = 'Could not estimate that route — try naming a specific KZN town (e.g. Durban, Pietermaritzburg, Ballito).';
        return;
    }

    const breakdown = PricingEngine.calculateQuote({
        vehicleId: vehicle.vehicle_id,
        distanceKm: distanceKm,
        weightKg: 0,
        parcelCategory: parcelType,
        extraStops: 0,
        waitingMinutes: 0,
        priority: 'normal',
        trafficLevel: trafficLevel,
        routeType: routeType,
    });

    const amtEl = document.getElementById('homeEstAmount');
    if (window.EQMotion) EQMotion.countTo(amtEl, breakdown.customerTotal, { prefix: 'R', decimals: breakdown.customerTotal % 1 ? 2 : 0, duration: 750 });
    else amtEl.textContent = 'R' + breakdown.customerTotal;
    document.getElementById('homeEstDetail').textContent = vehicle.label + ' • ' + distanceKm + ' km • ' + parcelType.charAt(0).toUpperCase() + parcelType.slice(1) + ' • R' + vehicle.base_fare + ' base + R' + parseFloat(vehicle.price_per_km).toFixed(2) + '/km' + PricingEngine.addOnsNote(breakdown);
    resultEl.classList.add('show');
    drawHomeEstRoute(pickup, dropoff);
}

// Draws the real Google route between pickup and drop-off under the price,
// animating the line in. Quietly stays hidden if Maps or Routes can't answer.
let homeEstRouteMap = null, homeEstRouteLine = null, homeEstRouteMarks = [], homeEstRouteRun = 0;
async function drawHomeEstRoute(pickup, dropoff) {
    const el = document.getElementById('homeEstRouteMap');
    if (!el || typeof GoogleMaps === 'undefined') return;
    const run = ++homeEstRouteRun;
    try {
        const a = homeEstPickupCoords || await GoogleMaps.geocodeAddress(pickup);
        const b = homeEstDropoffCoords || await GoogleMaps.geocodeAddress(dropoff);
        if (!a || !b || run !== homeEstRouteRun) return;
        const details = await GoogleMaps.computeRouteDetails(a.lat, a.lng, b.lat, b.lng);
        if (!details || !details.path || details.path.length < 2 || run !== homeEstRouteRun) { el.hidden = true; return; }

        el.hidden = false;
        if (!homeEstRouteMap) {
            homeEstRouteMap = await GoogleMaps.createMap('homeEstRouteMap', [a.lat, a.lng], 11);
            homeEstRouteMap.setOptions && homeEstRouteMap.setOptions({ zoomControl: false, gestureHandling: 'cooperative', clickableIcons: false });
        }
        if (homeEstRouteMap.__failed || typeof google === 'undefined') { el.hidden = true; return; }

        homeEstRouteMarks.forEach(function (m) { m.setMap(null); });
        if (homeEstRouteLine) homeEstRouteLine.setMap(null);
        const path = details.path.map(function (p) { return { lat: p[0], lng: p[1] }; });
        const dot = function (pos, fill, stroke) {
            return new google.maps.Marker({ position: pos, map: homeEstRouteMap, clickable: false,
                icon: { path: google.maps.SymbolPath.CIRCLE, scale: 7, fillColor: fill, fillOpacity: 1, strokeColor: stroke, strokeWeight: 3 } });
        };
        homeEstRouteMarks = [dot(path[0], '#FFFFFF', '#12B76A'), dot(path[path.length - 1], '#FF6A2B', '#FFFFFF')];
        GoogleMaps.fitBounds(homeEstRouteMap, details.path, 28);

        homeEstRouteLine = new google.maps.Polyline({ path: [], map: homeEstRouteMap, strokeColor: '#12B76A', strokeWeight: 5, strokeOpacity: 0.95 });
        const reduce = window.EQMotion ? EQMotion.reduce : document.documentElement.classList.contains('eq-reduce');
        if (reduce) { homeEstRouteLine.setPath(path); return; }
        const start = performance.now(), dur = 1100, line = homeEstRouteLine;
        (function step(now) {
            if (run !== homeEstRouteRun) return;
            const k = Math.min(1, (now - start) / dur), e = 1 - Math.pow(1 - k, 3);
            line.setPath(path.slice(0, Math.max(2, Math.round(path.length * e))));
            if (k < 1) requestAnimationFrame(step);
        })(start);
    } catch (err) {
        el.hidden = true;
    }
}

