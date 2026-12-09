// EkoQuick store UI — shared by index.html and store.html.
// Renders product cards, quick view, and a cart drawer with a transparent
// fee breakdown. Real Supabase products keep using the real cart
// (cart_items -> cart.html checkout). Demo products (demo-products.js) use a
// local cart and a simulated "driver assigned" tracking screen so the store
// feels complete before suppliers have listed stock.
(function () {
    var PLATFORM_FEE = 2; // matches store_orders.platform_fee in cart.js
    var CART_KEY = 'eq-demo-cart';

    function esc(s) { var d = document.createElement('div'); d.textContent = s == null ? '' : String(s); return d.innerHTML; }
    function ic(name, size) { return window.EQIcons ? EQIcons.svg(name, size) : ''; }
    function money(n) { return 'R' + Number(n).toLocaleString('en-ZA', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }).replace(/ /g, ','); }

    // The first test products were listed with random picsum.photos pictures.
    // Until schema-patch-39.sql points them at their real photos, swap them here.
    var PLACEHOLDER_PHOTOS = {
        eqstore1: 'snack-box', eqstore2: 'cold-drinks', eqstore3: 'braai-pack', eqstore4: 'cupcakes', eqstore5: 'bunny-chow',
        eqstore6: 'milk-tart', eqstore7: 'usb-charger', eqstore8: 'earbuds', eqstore9: 'screen-protector',
    };
    function photoFor(url) {
        var m = /picsum\.photos\/seed\/(eqstore\d+)/.exec(url || '');
        return m && PLACEHOLDER_PHOTOS[m[1]] ? 'img/products/live/' + PLACEHOLDER_PHOTOS[m[1]] + '.jpg' : (url || '');
    }
    // products has no category column yet, so sort them into store chips by name
    function guessCategory(p) {
        if (p.category) return p.category;
        var t = (p.title + ' ' + (p.description || '')).toLowerCase();
        if (/charger|earbud|headphone|cable|screen protector|phone|usb|speaker|power ?bank/.test(t)) return 'Tech';
        if (/snack|drink|braai|boerewors|chops|cupcake|cake|bunny|chow|tart|biltong|food|meal|pack of|juice|bread/.test(t)) return 'Food';
        if (/sneaker|shoe|trainer/.test(t)) return 'Sneakers';
        if (/shirt|hoodie|jacket|dress|jeans|cap/.test(t)) return 'Fashion';
        if (/serum|cream|lotion|perfume|beauty|skin/.test(t)) return 'Beauty';
        if (/flower|bouquet|gift/.test(t)) return 'Gifts';
        return 'Store';
    }

    // Business names come from the public shops view (approved stores only).
    async function attachShopNames(products) {
        const ids = [...new Set((products || []).map(function (p) { return p.supplier_id; }).filter(Boolean))];
        if (!ids.length || typeof supabase === "undefined") return products;
        try {
            const res = await supabase.from("shops").select("id, business_name").in("id", ids);
            const names = {};
            (res.data || []).forEach(function (s) { names[s.id] = s.business_name; });
            products.forEach(function (p) { p.shop_name = names[p.supplier_id] || null; });
        } catch (e) { /* names are optional */ }
        return products;
    }

    function normalize(p) {
        if (p.isDemo || String(p.id).indexOf('demo-') === 0) return Object.assign({ isDemo: true }, p);
        return {
            id: p.id, isDemo: false, raw: p,
            title: p.title, price: Number(p.price), description: p.description || '',
            supplier: p.shop_name || 'EkoQuick partner store',
            area: 'Durban', eta: null, category: guessCategory(p), rating: null,
            photo_url: photoFor(p.photo_url),
        };
    }

    // ---------- demo cart (localStorage, wrapped: storage may be blocked) ----------
    function readCart() { try { return JSON.parse(localStorage.getItem(CART_KEY)) || []; } catch (e) { return memCart; } }
    var memCart = [];
    function writeCart(c) { memCart = c; try { localStorage.setItem(CART_KEY, JSON.stringify(c)); } catch (e) {} updateBadge(); }
    function cartCount() { return readCart().reduce(function (s, i) { return s + i.qty; }, 0); }

    var catalogue = {}; // id -> normalized product (everything rendered so far)

    function cardHTML(p) {
        var eta = p.eta ? '<span class="eq-eta"><i></i>' + p.eta + ' min</span>' : '<span class="eq-eta"><i></i>Same day</span>';
        var rating = p.rating ? '<span class="eq-rating">★ ' + p.rating.toFixed(1) + '</span>' : '';
        return '<article class="eq-card" data-id="' + esc(p.id) + '">' +
            '<button class="eq-card-media" type="button" data-action="view" aria-label="Quick view ' + esc(p.title) + '">' +
                '<img src="' + esc(p.photo_url) + '" alt="' + esc(p.title) + '" loading="lazy" onerror="this.style.visibility=\'hidden\'">' +
                eta +
                '<span class="eq-quick">Quick view</span>' +
            '</button>' +
            '<div class="eq-card-body">' +
                '<div class="eq-shop"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 9l1.5-5h15L21 9M3 9h18v11H3zM9 20v-6h6v6"/></svg>' + esc(p.supplier) + rating + '</div>' +
                '<h3 class="eq-title">' + esc(p.title) + '</h3>' +
                '<div class="eq-row"><span class="eq-price">' + money(p.price) + '</span>' +
                '<button class="eq-add" type="button" data-action="add" aria-label="Add ' + esc(p.title) + ' to cart">' +
                    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>' +
                '</button></div>' +
            '</div>' +
        '</article>';
    }

    function render(container, products, opts) {
        opts = opts || {};
        var list = products.map(normalize);
        list.forEach(function (p) { catalogue[p.id] = p; });
        container.innerHTML = list.map(cardHTML).join('');
        if (window.EQMotion) EQMotion.scan(container);
        container.onclick = function (e) {
            var btn = e.target.closest('[data-action]');
            if (!btn) return;
            var card = btn.closest('.eq-card');
            var p = catalogue[card.getAttribute('data-id')];
            if (btn.getAttribute('data-action') === 'view') return openQuickView(p, opts);
            addProduct(p, btn, opts);
        };
        return list;
    }

    async function addProduct(p, btn, opts, flyFrom) {
        if (window.EQMotion) EQMotion.flyToCart(flyFrom || (btn && btn.closest('.eq-card')));
        if (!p.isDemo && opts.onAddReal) { return opts.onAddReal(p.raw, btn); }
        var c = readCart();
        var line = c.find(function (i) { return i.id === p.id; });
        if (line) line.qty += 1; else c.push({ id: p.id, qty: 1 });
        writeCart(c);
        if (btn) { btn.classList.add('added'); setTimeout(function () { btn.classList.remove('added'); }, 700); }
        toast(p.title + ' added', 'View cart', openCart);
    }

    // ---------- fees ----------
    function deliveryFee(items) {
        var km = items.reduce(function (m, i) { var p = catalogue[i.id] || {}; return Math.max(m, p.km || 5); }, 0) || 5;
        try {
            if (window.PricingEngine && PricingEngine.getConfig && PricingEngine.getConfig()) {
                var q = PricingEngine.calculateQuote({ vehicleId: 'bike', distanceKm: km, weightKg: 1, parcelCategory: 'parcel', priority: 'normal', trafficLevel: 'light', routeType: 'urban' });
                if (q && q.customerTotal) return { amount: Number(q.customerTotal), km: km };
            }
        } catch (e) {}
        return { amount: Math.round(Math.max(25, 15 + 5 * km)), km: km }; // public tariff: bike R15 + R5/km, min R25
    }

    // ---------- cart drawer ----------
    function ensureShell() {
        if (document.getElementById('eqCart')) return;
        var shell = document.createElement('div');
        shell.innerHTML =
            '<div class="eq-scrim" id="eqScrim" hidden></div>' +
            '<aside class="eq-drawer" id="eqCart" aria-label="Your order" aria-hidden="true">' +
                '<header><h2>Your order</h2><button type="button" class="eq-x" data-close aria-label="Close">×</button></header>' +
                '<div class="eq-drawer-body" id="eqCartBody"></div>' +
                '<footer id="eqCartFoot"></footer>' +
            '</aside>' +
            '<div class="eq-modal" id="eqModal" hidden><div class="eq-modal-card" role="dialog" aria-modal="true" id="eqModalCard"></div></div>' +
            '<div class="eq-toast" id="eqToast" hidden></div>';
        document.body.appendChild(shell);
        document.getElementById('eqScrim').onclick = closeAll;
        document.getElementById('eqCart').addEventListener('click', function (e) {
            if (e.target.closest('[data-close]')) return closeAll();
            var q = e.target.closest('[data-qty]');
            if (q) {
                var c = readCart(), id = q.getAttribute('data-id'), d = +q.getAttribute('data-qty');
                c = c.map(function (i) { if (i.id === id) i.qty += d; return i; }).filter(function (i) { return i.qty > 0; });
                writeCart(c); drawCart();
            }
            if (e.target.closest('#eqCheckout')) startTracking();
        });
        document.getElementById('eqModal').addEventListener('click', function (e) {
            if (e.target.id === 'eqModal' || e.target.closest('[data-close]')) closeAll();
        });
        document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeAll(); });
    }

    function drawCart() {
        var body = document.getElementById('eqCartBody'), foot = document.getElementById('eqCartFoot');
        var items = readCart().filter(function (i) { return catalogue[i.id]; });
        if (!items.length) {
            body.innerHTML = '<div class="eq-empty-art"><img src="img/empty/cart.jpg" alt="" width="160" height="160" loading="lazy"><b>Your cart is empty</b><p>Add something from a local store and a driver brings it in minutes.</p></div>';
            foot.innerHTML = '';
            return;
        }
        body.innerHTML = items.map(function (i) {
            var p = catalogue[i.id];
            return '<div class="eq-line"><img src="' + esc(p.photo_url) + '" alt=""><div class="eq-line-main"><b>' + esc(p.title) + '</b><span>' + esc(p.supplier) + '</span><em>' + money(p.price * i.qty) + '</em></div>' +
                '<div class="eq-stepper"><button type="button" data-qty="-1" data-id="' + esc(p.id) + '" aria-label="Remove one">−</button><span>' + i.qty + '</span><button type="button" data-qty="1" data-id="' + esc(p.id) + '" aria-label="Add one">+</button></div></div>';
        }).join('');
        var sub = items.reduce(function (s, i) { return s + catalogue[i.id].price * i.qty; }, 0);
        var del = deliveryFee(items);
        var total = sub + del.amount + PLATFORM_FEE;
        foot.innerHTML =
            '<div class="eq-fees">' +
                '<div><span>Items</span><span>' + money(sub) + '</span></div>' +
                '<div><span>Delivery (bike · ' + del.km.toFixed(1) + ' km)</span><span>' + money(del.amount) + '</span></div>' +
                '<div><span>EkoQuick platform fee</span><span>' + money(PLATFORM_FEE) + '</span></div>' +
                '<div class="eq-total"><span>Total</span><span>' + money(total) + '</span></div>' +
            '</div>' +
            '<p class="eq-note">' + ic('bolt', 15) + ' Same price as in store. Follow your driver live from the shop to your door.</p>' +
            '<button type="button" class="eq-cta" id="eqCheckout">Pay &amp; send driver →</button>' +
            '<p class="eq-demo-flag">Demo store — no payment is taken.</p>';
    }

    function openCart() { ensureShell(); drawCart(); closeModal(); document.body.classList.add('eq-overlay-open'); document.getElementById('eqScrim').hidden = false; var d = document.getElementById('eqCart'); d.classList.add('open'); d.setAttribute('aria-hidden', 'false'); }
    function closeModal() { var m = document.getElementById('eqModal'); if (m) m.hidden = true; document.body.classList.remove('eq-overlay-open'); if (window.__eqTrackTimer) clearInterval(window.__eqTrackTimer); }
    function closeAll() { closeModal(); document.body.classList.remove('eq-overlay-open'); var d = document.getElementById('eqCart'); if (d) { d.classList.remove('open'); d.setAttribute('aria-hidden', 'true'); } var s = document.getElementById('eqScrim'); if (s) s.hidden = true; }

    function openQuickView(p, opts) {
        ensureShell();
        var card = document.getElementById('eqModalCard');
        card.className = 'eq-modal-card eq-qv';
        card.innerHTML =
            '<button type="button" class="eq-x" data-close aria-label="Close">×</button>' +
            '<div class="eq-qv-media"><img src="' + esc(p.photo_url) + '" alt="' + esc(p.title) + '"></div>' +
            '<div class="eq-qv-info">' +
                '<span class="eq-pill">' + esc(p.category) + '</span>' +
                '<h2>' + esc(p.title) + '</h2>' +
                '<p class="eq-qv-shop">Sold by <b>' + esc(p.supplier) + '</b>' + (p.area ? ' · ' + esc(p.area) : '') + '</p>' +
                '<div class="eq-qv-price">' + money(p.price) + '</div>' +
                '<p class="eq-qv-desc">' + esc(p.description) + '</p>' +
                '<div class="eq-qv-eta"><svg viewBox="0 0 20 26" width="14" height="18"><path fill="currentColor" d="M12.5 0 0 15h7.5L5.5 26 20 10h-8z"/></svg> Arrives by <b>' + arrivalTime(p.eta || 25) + '</b> if you order now</div>' +
                '<button type="button" class="eq-cta" id="eqQvAdd">Add to cart</button>' +
            '</div>';
        document.getElementById('eqModal').hidden = false; document.body.classList.add('eq-overlay-open');
        document.getElementById('eqQvAdd').onclick = function () { var img = card.querySelector('.eq-qv-media img'); if (window.EQMotion) EQMotion.flyToCart(img); closeModal(); addProduct(p, null, opts || {}, 'none'); };
    }

    function arrivalTime(min) { var d = new Date(Date.now() + min * 60000); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }

    // ---------- simulated live tracking (demo checkout) ----------
    function startTracking() {
        var items = readCart().filter(function (i) { return catalogue[i.id]; });
        if (!items.length) return;
        var first = catalogue[items[0].id];
        var eta = Math.max.apply(null, items.map(function (i) { return catalogue[i.id].eta || 20; }));
        closeAll(); ensureShell();
        var card = document.getElementById('eqModalCard');
        card.className = 'eq-modal-card eq-track';
        card.innerHTML =
            '<button type="button" class="eq-x" data-close aria-label="Close">×</button>' +
            '<div class="eq-track-head"><span class="eq-live"><i></i>Live</span><h2 id="eqTrackTitle">Payment received</h2><p id="eqTrackSub">Finding the nearest driver…</p></div>' +
            '<div class="eq-track-map">' +
                '<svg viewBox="0 0 400 180" preserveAspectRatio="none" aria-hidden="true"><path d="M30 150 C 110 150, 120 60, 200 70 S 320 40, 370 30" fill="none" stroke="#D1FADF" stroke-width="10" stroke-linecap="round"/><path id="eqRoute" d="M30 150 C 110 150, 120 60, 200 70 S 320 40, 370 30" fill="none" stroke="#12B76A" stroke-width="5" stroke-linecap="round" stroke-dasharray="1 999"/></svg>' +
                '<span class="eq-pin eq-pin-a">' + ic('store', 18) + '</span><span class="eq-pin eq-pin-b">' + ic('home', 18) + '</span><span class="eq-rider" id="eqRider">' + ic('scooter', 20) + '</span>' +
            '</div>' +
            '<ol class="eq-steps" id="eqSteps">' + ['Paid', 'Driver assigned', 'Picked up', 'On the way', 'Delivered'].map(function (l, i) { return '<li' + (i ? '' : ' class="on"') + '><i class="eq-step-dot"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7"/></svg></i>' + l + '</li>'; }).join('') + '</ol>' +
            '<div class="eq-driver"><div class="eq-avatar">' + ic('scooter', 18) + '</div><div><b>Your driver</b><span>Example only</span></div><div class="eq-count"><b id="eqCount">' + eta + '</b><span>min</span></div></div>' +
            '<p class="eq-demo-flag">Demo tracking — the real app follows your driver on Google Maps.</p>';
        document.getElementById('eqModal').hidden = false; document.body.classList.add('eq-overlay-open');

        var route = document.getElementById('eqRoute'), rider = document.getElementById('eqRider');
        var len = route.getTotalLength();
        var steps = document.querySelectorAll('#eqSteps li');
        var stage = 0, t = 0, ticks = 60;
        var copy = [
            ['Payment received', 'Finding the nearest driver…'],
            ['Your driver is on the way to ' + first.supplier, 'Driver assigned'],
            ['Picked up at ' + first.supplier, 'Your order is in the box'],
            ['On the way to you', 'Riding through Durban now'],
            ['Delivered', 'Enjoy! Rate your driver in the app.'],
        ];
        function setStage(s) {
            stage = s;
            steps.forEach(function (li, i) { li.classList.toggle('on', i <= s); });
            document.getElementById('eqTrackTitle').textContent = copy[s][0];
            document.getElementById('eqTrackSub').textContent = copy[s][1];
        }
        window.__eqTrackTimer = setInterval(function () {
            t++;
            if (t === 4) setStage(1);
            if (t === 16) setStage(2);
            if (t === 20) setStage(3);
            var prog = Math.min(1, Math.max(0, (t - 16) / (ticks - 16)));
            var pt = route.getPointAtLength(len * prog);
            var box = route.ownerSVGElement.getBoundingClientRect();
            rider.style.left = (pt.x / 400 * box.width) + 'px';
            rider.style.top = (pt.y / 180 * box.height) + 'px';
            route.setAttribute('stroke-dasharray', (len * prog) + ' 999');
            document.getElementById('eqCount').textContent = Math.max(0, Math.round(eta * (1 - prog)));
            if (t >= ticks) {
                setStage(4); clearInterval(window.__eqTrackTimer); writeCart([]);
                card.classList.add('delivered');
                if (window.EQMotion) { var r = rider.getBoundingClientRect(); EQMotion.burst(r.left + r.width / 2, r.top + r.height / 2, { count: 22, spread: 70 }); }
            }
        }, 250);
    }

    // ---------- toast + badge ----------
    var toastTimer;
    function toast(text, actionLabel, action) {
        ensureShell();
        var el = document.getElementById('eqToast');
        el.innerHTML = '<span>' + ic('check', 16) + ' ' + esc(text) + '</span>' + (actionLabel ? '<button type="button">' + esc(actionLabel) + '</button>' : '');
        el.hidden = false;
        if (action) el.querySelector('button').onclick = function () { el.hidden = true; action(); };
        clearTimeout(toastTimer);
        toastTimer = setTimeout(function () { el.hidden = true; }, 3200);
    }
    function updateBadge() {
        var n = cartCount();
        document.querySelectorAll('[data-eq-cart-count]').forEach(function (b) { b.textContent = n; b.hidden = n === 0; });
    }

    document.addEventListener('DOMContentLoaded', function () {
        document.querySelectorAll('[data-eq-open-cart]').forEach(function (b) {
            b.addEventListener('click', function (e) { if (b.getAttribute('data-mode') !== 'real') { e.preventDefault(); openCart(); } });
        });
        updateBadge();
    });

    // Resolve to { error } instead of hanging forever when Supabase is slow or unreachable.
    function withTimeout(promise, ms) {
        return Promise.race([
            Promise.resolve(promise),
            new Promise(function (resolve) { setTimeout(function () { resolve({ data: null, error: new Error('timeout') }); }, ms); }),
        ]);
    }

    window.EQStore = { attachShopNames: attachShopNames, withTimeout: withTimeout, render: render, normalize: normalize, openCart: openCart, toast: toast, money: money, esc: esc, updateBadge: updateBadge };
})();
