// Store banner slider: 4 swipeable slides (products + EkoQuick promises).
// Native horizontal scroll-snap does the swiping; this script adds dots,
// arrows, autoplay (paused on touch/hover/focus, off-screen, or when the
// visitor prefers reduced motion) and fills slide 1 with real product photos.
(function () {
    var slider = document.getElementById('eqSlider');
    var track = document.getElementById('eqSlides');
    if (!slider || !track) return;
    var slides = Array.prototype.slice.call(track.querySelectorAll('.eq-slide'));
    var dotsBox = document.getElementById('eqSlideDots');
    var reduce = document.documentElement.classList.contains('eq-reduce');
    var DELAY = 5500, timer = 0, paused = false, onScreen = true, index = 0;

    slides.forEach(function (s, i) { s.setAttribute('aria-label', (i + 1) + ' of ' + slides.length); });
    var dots = slides.map(function (s, i) {
        var b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('role', 'tab');
        b.setAttribute('aria-label', 'Slide ' + (i + 1));
        b.addEventListener('click', function () { go(i); restart(); });
        dotsBox.appendChild(b);
        return b;
    });

    function go(i) {
        index = (i + slides.length) % slides.length;
        track.scrollTo({ left: slides[index].offsetLeft - track.offsetLeft, behavior: reduce ? 'auto' : 'smooth' });
        mark();
    }
    function mark() {
        dots.forEach(function (d, i) {
            d.classList.toggle('on', i === index);
            d.setAttribute('aria-selected', i === index ? 'true' : 'false');
        });
        slides.forEach(function (s, i) { s.classList.toggle('is-active', i === index); });
    }

    // keep the dots in step when the visitor swipes
    var raf = 0;
    track.addEventListener('scroll', function () {
        if (raf) return;
        raf = requestAnimationFrame(function () {
            raf = 0;
            var i = Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
            if (i !== index && i >= 0 && i < slides.length) { index = i; mark(); }
        });
    }, { passive: true });

    function tick() { if (!paused && onScreen && !document.hidden) go(index + 1); }
    function restart() {
        clearInterval(timer);
        if (!reduce) timer = setInterval(tick, DELAY);
    }
    function pause() { paused = true; }
    function resume() { paused = false; }
    slider.addEventListener('mouseenter', pause);
    slider.addEventListener('mouseleave', resume);
    slider.addEventListener('focusin', pause);
    slider.addEventListener('focusout', resume);
    // a swipe means "let me look": wait a full cycle before moving on
    track.addEventListener('touchstart', function () { pause(); }, { passive: true });
    track.addEventListener('touchend', function () { resume(); restart(); }, { passive: true });
    track.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowRight') { e.preventDefault(); go(index + 1); }
        if (e.key === 'ArrowLeft') { e.preventDefault(); go(index - 1); }
    });

    slider.querySelector('.eq-slide-prev').addEventListener('click', function () { go(index - 1); restart(); });
    slider.querySelector('.eq-slide-next').addEventListener('click', function () { go(index + 1); restart(); });

    if ('IntersectionObserver' in window) {
        new IntersectionObserver(function (es) { onScreen = es[0].isIntersecting; }, { threshold: 0.3 }).observe(slider);
    }

    // "Shop now" buttons scroll to the products instead of jumping
    slider.querySelectorAll('[data-eq-scroll]').forEach(function (a) {
        a.addEventListener('click', function (e) {
            var target = document.querySelector(a.getAttribute('href'));
            if (!target) return;
            e.preventDefault();
            var cat = a.getAttribute('data-eq-cat');
            var chip = cat && document.querySelector('#storeChipRow [data-cat="' + cat + '"]');
            if (chip && !chip.classList.contains('on')) chip.click();
            target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
        });
    });

    window.addEventListener('resize', function () {
        track.scrollTo({ left: slides[index].offsetLeft - track.offsetLeft, behavior: 'auto' });
    });

    mark();
    restart();

    // Slide 1 shows real products once the store has loaded them.
    window.EQSlider = {
        showProducts: function (products) {
            // food photos first: they sell the store best
            var withPhoto = (products || []).filter(function (p) { return p && p.photo_url && !/picsum.photos/.test(p.photo_url); })
                .sort(function (a, b) { return (b.category === 'Food') - (a.category === 'Food'); }).slice(0, 3);
            if (withPhoto.length < 3) return;
            var box = document.getElementById('eqSlideCollage');
            if (box) {
                box.innerHTML = '';
                withPhoto.forEach(function (p) {
                    var img = document.createElement('img');
                    img.src = p.photo_url;
                    img.alt = p.title || '';
                    img.onerror = function () { img.remove(); };
                    box.appendChild(img);
                });
            }
            var line = document.getElementById('eqSlideProductsLine');
            if (line) {
                var names = withPhoto.slice(0, 2).map(function (p) { return p.title; });
                line.textContent = names.join(', ') + ' and more, at the shop’s own price.';
            }
        },
    };
})();
