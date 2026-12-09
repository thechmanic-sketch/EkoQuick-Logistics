// Hero fills the screen below the ticker + menu: measure how tall they are.
(function () {
    var hero = document.querySelector('.eq-hero--services');
    if (!hero) return;
    function fit() { hero.style.setProperty('--eq-top', Math.max(0, Math.round(hero.getBoundingClientRect().top + window.scrollY)) + 'px'); }
    fit();
    window.addEventListener('load', fit);
    window.addEventListener('resize', fit);
})();

// Homepage hero map: tells the EkoQuick story on a loop (about 10 s).
// Pickup pin pulses -> rider follows the route while the trail draws in and
// the ETA counts down -> "Delivered" with a small burst -> reset.
// Reduced motion: a still frame mid-route. Pauses when scrolled out of view.
(function () {
    var route = document.getElementById('eqHeroRoute');
    var trail = document.getElementById('eqHeroTrail');
    var rider = document.getElementById('eqHeroRider');
    var card = document.querySelector('.eq-map-card');
    if (!route || !rider || !card) return;

    var mins = document.getElementById('eqHeroMin');
    var driverTitle = document.getElementById('eqHeroDriverTitle');
    var orderSub = document.getElementById('eqHeroOrderSub');
    var orderCard = document.querySelector('.eq-float-order');
    var reduce = window.EQMotion ? EQMotion.reduce : document.documentElement.classList.contains('eq-reduce');

    var len = route.getTotalLength();
    var RIDE = 7000, HOLD = 2600, FADE = 500, CYCLE = RIDE + HOLD + FADE;
    if (trail) { trail.style.strokeDasharray = len + ' ' + len; trail.style.strokeDashoffset = len; }

    var geom = null;
    function measure() {
        var svg = route.ownerSVGElement, box = svg.getBoundingClientRect(), vb = svg.viewBox.baseVal;
        var scale = Math.max(box.width / vb.width, box.height / vb.height);
        geom = { scale: scale, ox: (box.width - vb.width * scale) / 2, oy: (box.height - vb.height * scale) / 2 };
    }
    function toPx(pt) { return { x: geom.ox + pt.x * geom.scale, y: geom.oy + pt.y * geom.scale }; }

    var lastX = null;
    function placeAt(t) {
        var p = toPx(route.getPointAtLength(len * t));
        rider.style.left = p.x + 'px';
        rider.style.top = p.y + 'px';
        if (lastX !== null && Math.abs(p.x - lastX) > 0.3) rider.classList.toggle('flip', p.x < lastX);
        lastX = p.x;
        if (trail) trail.style.strokeDashoffset = len * (1 - t);
    }

    var phase = '';
    function setPhase(name) {
        if (phase === name) return;
        phase = name;
        if (name === 'ride') {
            if (driverTitle) driverTitle.innerHTML = 'Your driver is <span class="eq-hl" id="eqHeroMin">9</span> min away';
            mins = document.getElementById('eqHeroMin');
            if (orderSub) orderSub.textContent = 'Picked up at Sole Store';
            if (orderCard) orderCard.classList.remove('done');
            rider.style.opacity = 1;
        } else if (name === 'arrived') {
            if (driverTitle) driverTitle.textContent = 'Your driver has arrived';
            if (orderSub) orderSub.textContent = 'Delivered to Berea · 7 min';
            if (orderCard) orderCard.classList.add('done');
            if (window.EQMotion) {
                var end = toPx(route.getPointAtLength(len));
                EQMotion.burst(end.x, end.y, { host: card, count: 18, spread: 40 });
            }
        } else if (name === 'fade') {
            rider.style.opacity = 0;
        }
    }

    function ease(k) { return k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; }

    measure();
    window.addEventListener('resize', function () { measure(); });

    if (reduce) {
        setPhase('ride');
        placeAt(0.55);
        if (mins) mins.textContent = '4';
        return;
    }

    var visible = true, start = null, raf = 0;
    function frame(now) {
        if (start === null) start = now;
        var el = (now - start) % CYCLE;
        if (el < RIDE) {
            setPhase('ride');
            var t = ease(el / RIDE);
            placeAt(t);
            if (mins) mins.textContent = Math.max(1, Math.ceil(9 * (1 - t)));
        } else if (el < RIDE + HOLD) {
            placeAt(1);
            setPhase('arrived');
        } else {
            setPhase('fade');
        }
        raf = visible ? requestAnimationFrame(frame) : 0;
    }

    if ('IntersectionObserver' in window) {
        new IntersectionObserver(function (es) {
            visible = es[0].isIntersecting;
            if (visible && !raf) { start = null; raf = requestAnimationFrame(frame); }
        }).observe(card);
    }
    raf = requestAnimationFrame(frame);
})();
