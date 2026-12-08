// Shared geolocation permission helper for customer and driver apps.
// Browsers only show the native permission prompt on the first real
// getCurrentPosition()/watchPosition() call, and never re-prompt after a
// denial — so silently calling it in the background (as driver-dashboard.js
// used to) means a driver who dismissed it once has no way to find out
// they're invisible on the Fleet Map. This shows an explanatory banner
// with a clear "Enable Location" action, and can report current status so
// pages can warn persistently when it's blocked.
const GeoPermission = (function () {
    // Some browsers (Brave in particular) report incorrect/stale results
    // from navigator.permissions.query({name:'geolocation'}) — it can say
    // 'denied' or 'prompt' forever even when location genuinely works,
    // which showed the "enable location" banner on every single reload
    // regardless of the real state. A real (silent, cached-friendly)
    // getCurrentPosition() call is the only trustworthy signal across
    // every browser, so use that to decide, not the Permissions API.
    function checkStatus(cb) {
        if (!navigator.geolocation) { cb('unsupported'); return; }
        navigator.geolocation.getCurrentPosition(
            function () { cb('granted'); },
            function (err) { cb(err && err.code === err.PERMISSION_DENIED ? 'denied' : 'prompt'); },
            { enableHighAccuracy: false, timeout: 5000, maximumAge: 120000 }
        );
    }

    // Quick network-based fix first; if the phone can't give one (indoors,
    // Wi-Fi scanning off, app just opened) retry once with GPS and more time.
    function request() {
        function once(opts) {
            return new Promise(function (resolve, reject) {
                navigator.geolocation.getCurrentPosition(resolve, reject, opts);
            });
        }
        if (!navigator.geolocation) return Promise.reject(new Error('unsupported'));
        return once({ enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 })
            .catch(function (err) {
                if (err && err.code === 1) throw err; // permission denied: don't retry
                return once({ enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
            });
    }

    // Shows a dismissible-once-enabled banner at the top of containerEl
    // explaining why location matters, with a button that triggers the
    // real browser permission prompt. onEnable fires once granted.
    function showBanner(containerEl, message, onEnable) {
        if (!containerEl || containerEl.querySelector('.geo-permission-banner')) return;
        const bar = document.createElement('div');
        bar.className = 'geo-permission-banner';
        bar.innerHTML = '<span><span class="eq-i" data-icon="pin" aria-hidden="true"></span> ' + message + '</span><button type="button" class="geo-permission-btn">Enable Location</button>';
        containerEl.insertAdjacentElement('afterbegin', bar);
        bar.querySelector('.geo-permission-btn').addEventListener('click', function () {
            request().then(function () {
                bar.remove();
                if (onEnable) onEnable();
            }).catch(function () {
                bar.querySelector('span').innerHTML = '<span class="eq-i" data-icon="pin" aria-hidden="true"></span> Location is blocked in your browser settings — enable it for this site in your browser settings, then reload.';
            });
        });
    }

    return { checkStatus: checkStatus, request: request, showBanner: showBanner };
})();
