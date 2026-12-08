let map = null;
let driverMarker = null;
let pickupMarker = null;
let dropoffMarker = null;
let routeLine = null;
let currentJob = null;
let currentUser = null;
let lastRouteAt = 0;
let lastRouteLeg = '';
let tripLine = null;          // pickup -> drop-off on real roads (grey)
let tripLineFor = '';
let nearbyMarkers = [];       // online drivers shown while we look for one
let assignedDriverPos = null; // driver's last known spot before they open navigation
let driverShownAt = null;     // [lat, lng] the marker is currently drawn at

// Where the driver is right now: their live trip position if their phone is
// sending it, otherwise the last spot their app reported while online.
function driverPosition(job) {
    if (job.driver_lat && job.driver_lng) return [job.driver_lat, job.driver_lng];
    return assignedDriverPos;
}

// Glide the driver marker to its new spot instead of jumping.
function glideDriver(to) {
    if (!driverShownAt) { driverShownAt = to; driverMarker.setLatLng(to); return; }
    const from = driverShownAt.slice();
    driverShownAt = to;
    const start = performance.now(), ms = 1500;
    function step(now) {
        const t = Math.min(1, (now - start) / ms), e = t * (2 - t);
        driverMarker.setLatLng([from[0] + (to[0] - from[0]) * e, from[1] + (to[1] - from[1]) * e]);
        if (t < 1 && driverShownAt === to) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
}

// The whole trip on real roads, drawn once (grey). Straight line only if
// Google can't give a route.
function drawTripLine(job) {
    if (!job.pickup_lat || !job.dropoff_lat) return;
    const key = [job.pickup_lat, job.pickup_lng, job.dropoff_lat, job.dropoff_lng].join(',');
    if (tripLineFor === key) return;
    tripLineFor = key;
    const straight = [[job.pickup_lat, job.pickup_lng], [job.dropoff_lat, job.dropoff_lng]];
    if (tripLine) tripLine.remove();
    tripLine = GoogleMaps.createPolyline(map, straight, '#9AA4B2', 3);
    GoogleMaps.computeRouteDetails(job.pickup_lat, job.pickup_lng, job.dropoff_lat, job.dropoff_lng).then(function (details) {
        if (details && details.path && details.path.length && tripLineFor === key) tripLine.setLatLngs(details.path);
    });
}

// The driver's own road route to their next stop (green), refreshed every ~20s.
function refreshRoute(job, from) {
    const toPickup = job.status !== 'to_dropoff';
    const destLat = toPickup ? job.pickup_lat : job.dropoff_lat;
    const destLng = toPickup ? job.pickup_lng : job.dropoff_lng;
    if (!destLat || !destLng || !from) return;
    const leg = job.status;
    const now = Date.now();
    if (leg === lastRouteLeg && now - lastRouteAt < 20000) return;
    lastRouteAt = now;
    lastRouteLeg = leg;
    GoogleMaps.computeRouteDetails(from[0], from[1], destLat, destLng).then(function (details) {
        if (!details) return;
        if (routeLine) routeLine.remove();
        routeLine = GoogleMaps.createPolyline(map, details.path, '#12B76A', 5);
        const eta = Math.max(1, Math.round(details.durationSeconds / 60)) + ' min';
        if (!job.eta_seconds) {
            document.getElementById('etaText').textContent = eta;
            document.getElementById('etaText2').textContent = eta;
        }
    });
}

function clearNearby() {
    nearbyMarkers.forEach(function (m) { m.remove(); });
    nearbyMarkers = [];
}

// While no driver has taken the order, show online drivers near the pickup.
async function showNearbyDrivers(job) {
    if (!job.pickup_lat || !job.pickup_lng) return;
    const { data: near } = await supabase.rpc('nearby_drivers', { p_lat: job.pickup_lat, p_lng: job.pickup_lng });
    const data = (near || []).map(function (d) { return { last_lat: d.lat, last_lng: d.lng }; });
    clearNearby();
    let count = 0;
    (data || []).forEach(function (d) {
        if (haversineKm(job.pickup_lat, job.pickup_lng, d.last_lat, d.last_lng) > 25) return;
        count++;
        nearbyMarkers.push(GoogleMaps.createMarker(map, [d.last_lat, d.last_lng], 'dot:#12B76A', { title: 'Driver nearby' }));
    });
    const note = document.getElementById('trackNote');
    note.textContent = count
        ? 'Finding your driver… ' + count + ' driver' + (count === 1 ? '' : 's') + ' online nearby.'
        : 'Finding your driver… we\u2019ll show them here the moment they accept.';
    note.classList.remove('hidden');
}

async function loadAssignedDriverPos(job) {
    if (!job.driver_id || (job.driver_lat && job.driver_lng)) { assignedDriverPos = null; return; }
    const { data } = await supabase.from('profile_cards').select('last_lat, last_lng').eq('id', job.driver_id).single();
    assignedDriverPos = data && data.last_lat && data.last_lng ? [data.last_lat, data.last_lng] : null;
}

const STATUS_LABELS = {
    pending: 'Pending',
    offered: 'Driver Assigned',
    to_pickup: 'Heading to Pickup',
    to_dropoff: 'Heading to Destination',
    delivered: 'Delivered',
};
const STATUS_PROGRESS = { pending: 10, offered: 25, to_pickup: 50, to_dropoff: 75, delivered: 100 };
const ACTIVE_STATUSES = ['pending', 'offered', 'to_pickup', 'to_dropoff'];

function escapeHtml(s) {
    const d = document.createElement('div');
    d.textContent = s || '';
    return d.innerHTML;
}

function formatTime(iso) {
    return iso ? new Date(iso).toLocaleString('en-ZA', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
}

function haversineKm(lat1, lng1, lat2, lng2) {
    const R = 6371;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLng = (lng2 - lng1) * Math.PI / 180;
    const a = Math.sin(dLat / 2) ** 2 +
        Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function computeEta(job) {
    if (job.status !== 'to_pickup' && job.status !== 'to_dropoff') return '—';
    // Prefer the driver's real driving ETA (job.eta_seconds, from Google Routes,
    // refreshed every ~20s) over a straight-line guess.
    if (job.eta_seconds) return Math.round(job.eta_seconds / 60) + ' min';
    const destLat = job.status === 'to_pickup' ? job.pickup_lat : job.dropoff_lat;
    const destLng = job.status === 'to_pickup' ? job.pickup_lng : job.dropoff_lng;
    if (!job.driver_lat || !job.driver_lng || !destLat || !destLng) return '—';
    const km = haversineKm(job.driver_lat, job.driver_lng, destLat, destLng);
    return Math.round((km / 30) * 60) + ' min';
}

function vehicleLabel(id) {
    const v = (typeof VEHICLES !== 'undefined' ? VEHICLES : []).find(function (v) { return v.id === id; });
    return v ? v.label : (id || '—');
}

document.addEventListener('DOMContentLoaded', async function () {
    currentUser = await requireSession('login.html');
    if (!currentUser) return;

    const jobIdParam = new URLSearchParams(window.location.search).get('job');

    document.getElementById('recenterBtn').addEventListener('click', function () {
        if (!map || !currentJob) return;
        recenterMap();
    });
    document.getElementById('fullscreenBtn').addEventListener('click', function () {
        const el = document.getElementById('trackMap');
        if (document.fullscreenElement) document.exitFullscreen();
        else el.requestFullscreen && el.requestFullscreen();
    });

    async function loadJob() {
        let job = null;
        if (jobIdParam) {
            const { data } = await supabase.from('jobs').select('*').eq('id', jobIdParam).eq('customer_id', currentUser.id).single();
            job = data;
        } else {
            const { data } = await supabase.from('jobs').select('*').eq('customer_id', currentUser.id).in('status', ACTIVE_STATUSES).order('created_at', { ascending: false }).limit(1);
            job = data && data[0];
        }
        if (job) await attachJobCodes(job);

        if (!job || !ACTIVE_STATUSES.includes(job.status)) {
            document.getElementById('emptyState').classList.remove('hidden');
            document.getElementById('trackingContent').classList.add('hidden');
            return;
        }

        document.getElementById('emptyState').classList.add('hidden');
        document.getElementById('trackingContent').classList.remove('hidden');
        currentJob = job;
        render(job);
    }

    let mapReadyPromise = null;
    let userPannedMap = false;
    let programmaticMapChange = false;
    function initMap() {
        if (!mapReadyPromise) {
            mapReadyPromise = GoogleMaps.createMap('trackMap', [-29.6, 30.9], 8).then(function (m) {
                map = m;
                // recenterMap() ran on every job update (every few seconds
                // while a driver is live), overriding any manual pan/zoom —
                // track real user interaction (dragstart only ever fires
                // for an actual drag, never programmatically) and stop
                // auto-recentering once they've taken over.
                if (map.addListener) {
                    map.addListener('dragstart', function () { userPannedMap = true; });
                    map.addListener('zoom_changed', function () { if (!programmaticMapChange) userPannedMap = true; });
                }
                return m;
            });
        }
        return mapReadyPromise;
    }

    function recenterMap() {
        if (userPannedMap) return;
        const pts = [];
        if (currentJob.pickup_lat && currentJob.pickup_lng) pts.push([currentJob.pickup_lat, currentJob.pickup_lng]);
        if (currentJob.dropoff_lat && currentJob.dropoff_lng) pts.push([currentJob.dropoff_lat, currentJob.dropoff_lng]);
        const dp = driverPosition(currentJob);
        if (dp) pts.push(dp);
        programmaticMapChange = true;
        GoogleMaps.fitBounds(map, pts);
        setTimeout(function () { programmaticMapChange = false; }, 300);
    }

    async function render(job) {
        document.getElementById('orderIdLine').textContent = 'Order ' + job.id.slice(0, 8) + ' · ' + (STATUS_LABELS[job.status] || job.status);
        document.getElementById('statusTitle').textContent = STATUS_LABELS[job.status] || job.status;
        document.getElementById('progressFill').style.width = (STATUS_PROGRESS[job.status] || 0) + '%';
        document.getElementById('etaText').textContent = computeEta(job);
        document.getElementById('etaText2').textContent = computeEta(job);
        document.getElementById('lastUpdated').textContent = new Date().toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit' });
        document.getElementById('pickupAddr').textContent = job.pickup || '—';
        document.getElementById('dropoffAddr').textContent = job.dropoff || '—';
        document.getElementById('distanceText').textContent = job.distance ? Number(job.distance).toFixed(1) + ' km' : '—';
        document.getElementById('feeText').textContent = job.quote ? 'R' + Number(job.quote).toFixed(2) : '—';

        await initMap();
        drawTripLine(job);
        if (job.pickup_lat && job.pickup_lng) {
            const pos = [job.pickup_lat, job.pickup_lng];
            if (!pickupMarker) pickupMarker = GoogleMaps.createMarker(map, pos, 'package', { title: 'Pickup' }).bindPopup('Pickup');
            else pickupMarker.setLatLng(pos);
        }
        if (job.dropoff_lat && job.dropoff_lng) {
            const pos = [job.dropoff_lat, job.dropoff_lng];
            if (!dropoffMarker) dropoffMarker = GoogleMaps.createMarker(map, pos, 'flag', { title: 'Drop-off' }).bindPopup('Drop-off');
            else dropoffMarker.setLatLng(pos);
        }
        const note = document.getElementById('trackNote');
        if (job.status === 'pending' && !job.driver_id) {
            await showNearbyDrivers(job);
        } else {
            clearNearby();
            await loadAssignedDriverPos(job);
            const pos = driverPosition(job);
            if (pos) {
                if (!driverMarker) { driverMarker = GoogleMaps.createMarker(map, pos, 'truck', { title: 'Your driver' }); driverShownAt = pos; }
                else glideDriver(pos);
                const live = !!(job.driver_lat && job.driver_lng);
                note.textContent = live
                    ? (job.status === 'to_dropoff' ? 'Your driver has your parcel and is on the way.' : 'Your driver is on the way to the pickup.')
                    : 'Driver assigned. Live tracking starts when they set off.';
                note.classList.remove('hidden');
                refreshRoute(job, pos);
            } else {
                note.textContent = 'Driver assigned. Their live location will appear as soon as they set off.';
                note.classList.remove('hidden');
            }
        }
        recenterMap();

        renderDriver(job);
        renderTimeline(job);
        renderOtp(job);

        const supportBtn = document.getElementById('contactSupportBtn');
        supportBtn.href = 'https://wa.me/27676659966?text=' + encodeURIComponent('Hi Ekoquick, I need help with order ' + job.id.slice(0, 8) + '.');
    }

    async function renderDriver(job) {
        const card = document.getElementById('driverCard');
        if (!job.driver_id) { card.classList.add('hidden'); return; }
        const { data: driver } = await supabase.from('profile_cards').select('full_name, phone, avatar_url, vehicle_class').eq('id', job.driver_id).single();
        if (!driver) { card.classList.add('hidden'); return; }
        card.classList.remove('hidden');
        document.getElementById('driverName').textContent = driver.full_name;
        document.getElementById('driverVehicle').textContent = vehicleLabel(driver.vehicle_class);
        if (driver.avatar_url) {
            const img = document.getElementById('driverAvatar');
            img.src = driver.avatar_url;
            img.classList.remove('hidden');
        }

        const { data: ratedJobs } = await supabase.from('jobs').select('rating').eq('driver_id', job.driver_id).not('rating', 'is', null);
        if (ratedJobs && ratedJobs.length) {
            const avg = ratedJobs.reduce(function (s, j) { return s + j.rating; }, 0) / ratedJobs.length;
            document.getElementById('driverRating').textContent = avg.toFixed(1) + ' ★ (' + ratedJobs.length + ' ratings)';
        } else {
            document.getElementById('driverRating').textContent = 'No ratings yet';
        }

        const digits = (driver.phone || '').replace(/\D/g, '');
        const waLink = digits ? 'https://wa.me/' + digits + '?text=' + encodeURIComponent('Hi, regarding my Ekoquick order ' + job.id.slice(0, 8) + '.') : '#';
        document.getElementById('callDriverBtn').href = driver.phone ? 'tel:' + driver.phone : '#';
        document.getElementById('msgDriverBtn').href = waLink;
        document.getElementById('contactDriverBtn2').href = waLink;
        document.getElementById('chatDriverBtn').href = 'chat.html?job=' + job.id;
    }

    function renderTimeline(job) {
        const stages = [
            { key: 'created_at', label: 'Order Created', time: job.created_at },
            { key: 'assigned_at', label: 'Driver Assigned', time: job.assigned_at },
            { key: 'to_pickup_at', label: 'Heading to Pickup', time: job.to_pickup_at },
            { key: 'to_dropoff_at', label: 'Parcel Picked Up', time: job.to_dropoff_at },
            { key: 'to_dropoff_at2', label: 'Heading to Destination', time: job.to_dropoff_at },
            { key: 'delivered_at', label: 'Delivered', time: job.delivered_at },
            { key: 'delivered_at2', label: 'Completed', time: job.delivered_at },
        ];
        document.getElementById('timelineList').innerHTML = stages.map(function (s) {
            const done = !!s.time;
            return '<li class="' + (done ? 'done' : '') + '"><div class="t-label">' + s.label + '</div>' +
                '<div class="t-time">' + (done ? formatTime(s.time) : 'Pending') + '</div></li>';
        }).join('');
    }

    function renderOtp(job) {
        const card = document.getElementById('otpCard');
        if (!job.collection_code && !job.delivery_code) { card.classList.add('hidden'); return; }
        card.classList.remove('hidden');

        // Same four-state logic as the dashboard's codes box: pickup isn't
        // "done" until the driver has actually collected it, and delivery
        // only becomes the active code once pickup is done.
        const pickupDone = job.status === 'to_dropoff' || job.status === 'delivered';
        const deliveryDone = job.status === 'delivered';
        const pickupActive = job.status === 'pending' || job.status === 'offered' || job.status === 'to_pickup';
        const deliveryActive = job.status === 'to_dropoff';

        document.getElementById('collectionCode').textContent = job.collection_code || '—';
        document.getElementById('deliveryCode').textContent = job.delivery_code || '—';
        document.getElementById('collectionStatus').textContent = pickupDone ? 'Verified' : pickupActive ? 'Give this to your driver at pickup' : 'Pending';
        document.getElementById('deliveryStatus').textContent = deliveryDone ? 'Verified' : deliveryActive ? 'Give this to your driver on arrival' : 'Pending';
    }

    await loadJob();

    // Safety net if a realtime update is missed (phones sleeping, weak
    // signal): re-check the order every 15 s while it's active.
    setInterval(function () {
        if (document.hidden || !currentJob || !ACTIVE_STATUSES.includes(currentJob.status)) return;
        loadJob();
    }, 15000);

    if (jobIdParam) {
        supabase
            .channel('job-track-' + jobIdParam)
            .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'jobs', filter: 'id=eq.' + jobIdParam }, function (payload) {
                if (!ACTIVE_STATUSES.includes(payload.new.status)) { loadJob(); return; }
                currentJob = applyJobCodes(payload.new);
                render(currentJob);
            })
            .subscribe();
    } else {
        supabase
            .channel('customer-live-tracking')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'jobs', filter: 'customer_id=eq.' + currentUser.id }, loadJob)
            .subscribe();
    }
});
