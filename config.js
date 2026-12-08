const SUPABASE_URL = 'https://vgzkpugjdyqggpunoxod.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZnemtwdWdqZHlxZ2dwdW5veG9kIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODMxODc4NzgsImV4cCI6MjA5ODc2Mzg3OH0.0vqvpFIk5V_uUMMNDluK2jdfoE6xtVOGHePXVA0CCFo';

window.supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const VEHICLES = [
    { id: 'bike', label: 'Bike', icon: 'scooter', rate: 5.00, base: 15, min: 25 },
    { id: 'smallcar', label: 'Small Car', icon: 'car', rate: 6.70, base: 5, min: 45 },
    { id: 'bakkie', label: 'Bakkie', icon: 'bakkie', rate: 11.00, base: 40, min: 70 },
    { id: 'truck12', label: '1–2 Ton Truck', icon: 'truck', rate: 18.00, base: 150 },
    { id: 'truck7', label: '7 Ton Truck', icon: 'bigtruck', rate: 25.00, base: 250 },
];

const DISTANCE_MATRIX_API_KEY = 'BE2w7PoMQ4xmiDE0VXaN2zHdTqiOpy8ECtEStW9QCdW7O68yH33SOwZ31ASLDZ67';

// Google Maps Platform. Restricted to Maps JavaScript API, Places API (New),
// Routes API, and Geocoding API, and to this site's HTTP referrers — safe to
// ship in client-side code under those restrictions. See google-maps.js.
const GOOGLE_MAPS_API_KEY = 'AIzaSyBzYC3vBgCuE8ZlPVYdXn_LhjH1_5Axsiw';

// Driver keeps this share of the quoted fare; Ekoquick's commission is the
// rest. Defaults to 85% but is overridden by the `settings` table (editable
// from the admin Commissions page) as soon as it loads.
let DRIVER_SHARE = 0.85;
function driverEarning(quote) { return Math.round((Number(quote) || 0) * DRIVER_SHARE * 100) / 100; }
function platformFee(quote) { return Math.round((Number(quote) || 0) * (1 - DRIVER_SHARE) * 100) / 100; }

async function loadDriverShare() {
    const { data } = await supabase.from('settings').select('value').eq('key', 'driver_share').single();
    if (data && data.value) DRIVER_SHARE = parseFloat(data.value);
}

// Vehicle-class / driver / campaign overrides on top of DRIVER_SHARE, set
// from the admin Commissions page. Loaded once per page via
// loadCommissionRules(); driverEarningForJob()/platformFeeForJob() apply
// the most specific active rule (driver > vehicle class > campaign > default).
let COMMISSION_RULES = [];

async function loadCommissionRules() {
    const { data } = await supabase.from('commission_rules').select('*').eq('active', true);
    COMMISSION_RULES = data || [];
}

function effectiveDriverShare(job) {
    if (!job) return DRIVER_SHARE;
    const driverRule = COMMISSION_RULES.find(function (r) { return r.rule_type === 'driver' && r.driver_id === job.driver_id; });
    if (driverRule) return driverRule.driver_share;
    const vehicleRule = COMMISSION_RULES.find(function (r) { return r.rule_type === 'vehicle_class' && r.vehicle_class === job.vehicle; });
    if (vehicleRule) return vehicleRule.driver_share;
    const jobDate = job.created_at ? new Date(job.created_at) : null;
    const campaignRule = COMMISSION_RULES.find(function (r) {
        return r.rule_type === 'campaign' && jobDate && r.start_date && r.end_date &&
            jobDate >= new Date(r.start_date) && jobDate <= new Date(r.end_date + 'T23:59:59');
    });
    if (campaignRule) return campaignRule.driver_share;
    return DRIVER_SHARE;
}

function driverEarningForJob(job) { return Math.round((Number(job.quote) || 0) * effectiveDriverShare(job) * 100) / 100; }
function platformFeeForJob(job) { return Math.round((Number(job.quote) || 0) * (1 - effectiveDriverShare(job)) * 100) / 100; }

// Pickup/delivery codes live in job_codes, which only the customer and
// admin can read (drivers must not see them). attachJobCodes() loads them
// for a list of jobs; applyJobCodes() re-applies cached codes to a job
// object that came from a realtime update.
const JOB_CODES = {};
function applyJobCodes(job) {
    const c = job && JOB_CODES[job.id];
    if (c) { job.collection_code = c.collection_code; job.delivery_code = c.delivery_code; }
    return job;
}
async function attachJobCodes(jobs) {
    const list = (Array.isArray(jobs) ? jobs : [jobs]).filter(Boolean);
    const ids = list.map(function (j) { return j.id; });
    if (ids.length) {
        const { data } = await supabase.from('job_codes').select('job_id, collection_code, delivery_code').in('job_id', ids);
        (data || []).forEach(function (c) { JOB_CODES[c.job_id] = c; });
    }
    list.forEach(applyJobCodes);
    return jobs;
}

// Drivers confirm the pickup/delivery code with the database, which checks
// it (5 tries) and moves the job on. Returns null on success or a message.
async function confirmJobCode(kind, jobId, code) {
    const fn = kind === 'pickup' ? 'confirm_pickup' : 'confirm_delivery';
    const { data, error } = await supabase.rpc(fn, { p_job: jobId, p_code: (code || '').trim() });
    if (error) return 'Could not check the code: ' + error.message;
    if (data === 'ok') return null;
    const who = kind === 'pickup' ? 'sender' : 'receiver';
    return {
        wrong_code: 'Incorrect ' + kind + ' code — ask the ' + who + ' to confirm it.',
        locked: 'Too many wrong codes. Contact support to unlock this job.',
        wrong_status: 'This job is not at the ' + kind + ' step any more. Refresh the page.',
        not_your_job: 'This job is not assigned to you.',
    }[data] || 'Could not confirm the code.';
}

function mapsDirectionsUrl(lat, lng) {
    return 'https://www.google.com/maps/dir/?api=1&destination=' + lat + ',' + lng;
}

const KZN_DISTANCES = {
    durban: { pietermaritzburg: 78, umhlanga: 16, ballito: 40, richardsbay: 180, newcastle: 270, ladysmith: 190, portshepstone: 120 },
    pietermaritzburg: { durban: 78, umhlanga: 85, ballito: 100, richardsbay: 240, newcastle: 200, ladysmith: 120, portshepstone: 170 },
    umhlanga: { durban: 16, ballito: 24, pietermaritzburg: 85, richardsbay: 195 },
    ballito: { durban: 40, umhlanga: 24, pietermaritzburg: 100, richardsbay: 170 },
    richardsbay: { durban: 180, pietermaritzburg: 240, newcastle: 250 },
    newcastle: { durban: 270, pietermaritzburg: 200, ladysmith: 85 },
    ladysmith: { durban: 190, pietermaritzburg: 120, newcastle: 85 },
    portshepstone: { durban: 120, pietermaritzburg: 170, margate: 12 },
};

function normalizeLocation(s) { return s.toLowerCase().replace(/[^a-z]/g, ''); }

function fallbackDistance(from, to) {
    var nf = normalizeLocation(from), nt = normalizeLocation(to);
    if (KZN_DISTANCES[nf] && KZN_DISTANCES[nf][nt]) return KZN_DISTANCES[nf][nt];
    if (KZN_DISTANCES[nt] && KZN_DISTANCES[nt][nf]) return KZN_DISTANCES[nt][nf];
    return null;
}

function formatDuration(seconds) {
    var h = Math.floor(seconds / 3600), m = Math.floor((seconds % 3600) / 60);
    return h > 0 ? (h + 'h ' + m + 'm') : (m + ' min');
}

async function requireSession(redirectTo) {
    var { data } = await supabase.auth.getSession();
    if (!data.session) {
        window.location.href = redirectTo || 'login.html';
        return null;
    }
    return data.session.user;
}

async function getProfile(userId) {
    var { data } = await supabase.from('profiles').select('*').eq('id', userId).single();
    return data;
}

// General (non-sensitive) platform settings from the Settings page, keyed
// by setting name. Loaded on demand — call loadAppSettings() then read
// APP_SETTINGS['key'] (string values; parse as needed).
let APP_SETTINGS = {};

async function loadAppSettings() {
    const { data } = await supabase.from('settings').select('key, value');
    APP_SETTINGS = {};
    (data || []).forEach(function (row) { APP_SETTINGS[row.key] = row.value; });
}

function appSetting(key, fallback) {
    return (APP_SETTINGS[key] !== undefined && APP_SETTINGS[key] !== '') ? APP_SETTINGS[key] : fallback;
}

async function logAudit(action, module) {
    try {
        await supabase.from('audit_log').insert({ admin_name: window.currentAdminName || 'Admin', action: action, module: module });
    } catch (err) { /* best effort — never block the actual action on audit logging */ }
}
