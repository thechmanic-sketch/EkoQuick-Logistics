// EkoQuick motion layer — scroll reveals, number count-ups, fly-to-cart and a
// small "delivered" burst. Everything is skipped for visitors who have
// "reduce motion" switched on, and nothing is hidden unless this script runs
// (elements only get the hidden start state once JS adds .eq-rv).
(function () {
    // html.eq-reduce is set by transitions.js (device setting, or ?motion=on/off).
    // Pages without transitions.js fall back to the device setting here.
    var root = document.documentElement;
    var reduce = root.classList.contains('eq-reduce');
    if (!reduce) {
        var pref = null; try { pref = sessionStorage.getItem('eq-motion'); } catch (e) {}
        if (pref !== 'on' && window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) { reduce = true; root.classList.add('eq-reduce'); }
    }

    // ---------- scroll reveal ----------
    var REVEAL = [
        '.eq-section-head', '.eq-step', '.eq-vehicle', '.eq-band > div', '.eq-towns > span',
        '.eq-cta-card', '.eq-compare > div', '.eq-trust-badge', '.eq-quote', '.eq-logos',
        '#storeGrid .eq-card', '#homeStoreGrid .eq-card', '.eq-shopcard',
    ];
    var io = ('IntersectionObserver' in window) ? new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
            if (!e.isIntersecting) return;
            var el = e.target;
            el.classList.add('eq-in');
            io.unobserve(el);
            // drop the reveal transition afterwards so hover effects stay snappy
            setTimeout(function () { el.classList.remove('eq-rv', 'eq-in'); el.style.removeProperty('--eq-d'); }, 700 + (parseInt(el.style.getPropertyValue('--eq-d'), 10) || 0));
        });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 }) : null;

    function scan(root) {
        if (reduce || !io) return;
        root = root || document;
        REVEAL.forEach(function (sel) {
            var els = root.querySelectorAll(sel);
            els.forEach(function (el) {
                if (el.classList.contains('eq-rv')) return;
                // stagger siblings: position among same-parent matches, capped
                var sibs = Array.prototype.filter.call(el.parentNode.children, function (c) { return c.matches(sel); });
                el.style.setProperty('--eq-d', Math.min(sibs.indexOf(el), 7) * 70 + 'ms');
                el.classList.add('eq-rv');
                io.observe(el);
            });
        });
        countScan(root);
    }

    // ---------- count-ups ----------
    function countTo(el, to, opts) {
        opts = opts || {};
        var prefix = opts.prefix || '', suffix = opts.suffix || '', dec = opts.decimals || 0;
        var fmt = function (n) { return prefix + Number(n).toLocaleString('en-ZA', { minimumFractionDigits: dec, maximumFractionDigits: dec }).replace(/ | /g, ',') + suffix; };
        if (reduce || !to) { el.textContent = fmt(to); return; }
        var dur = opts.duration || 900, start = performance.now();
        (function frame(now) {
            var k = Math.min(1, (now - start) / dur);
            var e = 1 - Math.pow(1 - k, 3);
            el.textContent = fmt(to * e);
            if (k < 1) requestAnimationFrame(frame);
            else el.textContent = fmt(to);
        })(start);
    }

    var cio = ('IntersectionObserver' in window) ? new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
            if (!e.isIntersecting) return;
            cio.unobserve(e.target);
            var d = e.target.__eqCount;
            countTo(e.target, d.n, { prefix: d.prefix, suffix: d.suffix, duration: 1100 });
        });
    }, { threshold: 0.6 }) : null;

    function countScan(root) {
        if (reduce || !cio) return;
        root.querySelectorAll('[data-count], .eq-stats b, .eq-band b').forEach(function (el) {
            if (el.__eqCount) return;
            var m = el.textContent.trim().match(/^(\D*?)([\d,]+)(.*)$/);
            if (!m) return;
            var n = parseInt(m[2].replace(/,/g, ''), 10);
            if (!n) return;
            el.__eqCount = { n: n, prefix: m[1], suffix: m[3] };
            el.textContent = m[1] + '0' + m[3];
            cio.observe(el);
        });
    }

    // ---------- fly to cart ----------
    function visibleCart() {
        var btns = document.querySelectorAll('.eq-cart-btn');
        for (var i = 0; i < btns.length; i++) if (btns[i].offsetParent) return btns[i];
        return null;
    }
    function bump(el) {
        if (!el) return;
        el.classList.remove('eq-bump'); void el.offsetWidth; el.classList.add('eq-bump');
    }
    function flyToCart(fromEl) {
        var cart = visibleCart();
        var img = fromEl && (fromEl.tagName === 'IMG' ? fromEl : fromEl.querySelector('img'));
        if (!cart) return;
        if (reduce || !img || !img.animate) { bump(cart); return; }
        var a = img.getBoundingClientRect(), b = cart.getBoundingClientRect();
        if (!a.width) { bump(cart); return; }
        var size = Math.min(a.width, a.height, 160);
        var ghost = img.cloneNode();
        ghost.removeAttribute('loading');
        ghost.className = 'eq-fly';
        ghost.style.cssText = 'left:' + (a.left + a.width / 2 - size / 2) + 'px;top:' + (a.top + a.height / 2 - size / 2) + 'px;width:' + size + 'px;height:' + size + 'px;';
        document.body.appendChild(ghost);
        var dx = (b.left + b.width / 2) - (a.left + a.width / 2), dy = (b.top + b.height / 2) - (a.top + a.height / 2);
        var anim = ghost.animate([
            { transform: 'translate(0,0) scale(1)', opacity: 1 },
            { transform: 'translate(' + dx * 0.45 + 'px,' + (dy * 0.45 - 90) + 'px) scale(.55) rotate(-8deg)', opacity: 1, offset: 0.5 },
            { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(.12) rotate(0deg)', opacity: 0.4 },
        ], { duration: 720, easing: 'cubic-bezier(.45,0,.55,1)' });
        var landed = false;
        var land = function () { if (landed) return; landed = true; ghost.remove(); bump(cart); };
        anim.onfinish = land;
        setTimeout(land, 1100); // never leave the picture hanging if animations stall
    }

    // ---------- burst (delivered / added) ----------
    function burst(x, y, opts) {
        if (reduce || !document.body.animate) return;
        opts = opts || {};
        var colors = ['#12B76A', '#FF6A2B', '#FDB022', '#34D399', '#60A5FA'];
        var n = opts.count || 16, host = opts.host || document.body, fixed = !opts.host;
        for (var i = 0; i < n; i++) {
            var d = document.createElement('i');
            d.className = 'eq-confetti';
            d.style.cssText = (fixed ? 'position:fixed;' : 'position:absolute;') + 'left:' + x + 'px;top:' + y + 'px;background:' + colors[i % colors.length] + ';' + (i % 3 ? '' : 'border-radius:2px;width:6px;height:10px;');
            host.appendChild(d);
            var ang = (Math.PI * 2 * i) / n + Math.random() * 0.4, dist = 40 + Math.random() * (opts.spread || 50);
            d.animate([
                { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 },
                { transform: 'translate(calc(-50% + ' + Math.cos(ang) * dist + 'px), calc(-50% + ' + (Math.sin(ang) * dist + 18) + 'px)) scale(.6) rotate(' + (ang * 120) + 'deg)', opacity: 0 },
            ], { duration: 800 + Math.random() * 300, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'forwards' }).onfinish = (function (el) { return function () { el.remove(); }; })(d);
            setTimeout((function (el) { return function () { el.remove(); }; })(d), 1600);
        }
    }

    window.EQMotion = { scan: scan, countTo: countTo, flyToCart: flyToCart, bump: bump, burst: burst, reduce: reduce };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { scan(); });
    else scan();
})();
