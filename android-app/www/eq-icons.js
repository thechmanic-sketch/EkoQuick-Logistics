// EkoQuick line icons — one consistent 24px stroke set that replaces emoji
// across the homepage, store, cart and tracking screens.
//   EQIcons.svg('truck', 22)            -> '<svg …>' string
//   <span data-icon="truck"></span>      -> filled in automatically on load
(function () {
    var P = {
        bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
        bag: '<path d="M5.5 7.5h13l1 13h-15z"/><path d="M9 7.5V6a3 3 0 0 1 6 0v1.5"/>',
        receipt: '<path d="M6 2.5h12v19l-3-2-3 2-3-2-3 2z"/><path d="M9 7.5h6M9 11h6M9 14.5h3.5"/>',
        scooter: '<circle cx="5" cy="17" r="2.8"/><circle cx="19" cy="17" r="2.8"/><path d="M7.8 17H14l3.2-10.5"/><path d="M15.2 6.5h4.3"/><path d="M17.4 7.5 19 14.2"/><path d="M2.4 14.2c.7-2.2 2.4-3.4 4.8-3.4h4.6l1.2 3.4"/>',
        pin: '<path d="M12 21s-7-6.1-7-11.4A7 7 0 0 1 19 9.6C19 14.9 12 21 12 21z"/><circle cx="12" cy="9.6" r="2.6"/>',
        car: '<path d="M3 16.5v-3.5l2-5.2A2 2 0 0 1 6.9 6.5h10.2a2 2 0 0 1 1.9 1.3l2 5.2v3.5h-2"/><path d="M5 16.5H3M9.5 16.5h5M3 13h18"/><circle cx="7.5" cy="17" r="2"/><circle cx="16.5" cy="17" r="2"/>',
        bakkie: '<path d="M1.5 16v-5h11v5"/><path d="M12.5 6.5h5l4 5v4.5h-1.6"/><path d="M12.5 6.5V16"/><path d="M15 9.5h3.3l1.6 2"/><path d="M1.5 16h1.6M8.9 16h5.2"/><circle cx="6" cy="16.8" r="2.4"/><circle cx="17" cy="16.8" r="2.4"/>',
        truck: '<path d="M2 5.5h11.5v11H2z"/><path d="M13.5 9h4l3.5 4v3.5h-1.5"/><path d="M8.5 16.5H15"/><circle cx="6" cy="17.5" r="2"/><circle cx="17.5" cy="17.5" r="2"/>',
        bigtruck: '<path d="M1.5 4.5h14v12h-14z"/><path d="M15.5 8.5h4l3 4v4h-1"/><circle cx="4.8" cy="18" r="1.8"/><circle cx="9.2" cy="18" r="1.8"/><circle cx="18.5" cy="18" r="1.8"/>',
        store: '<path d="M3 9l1.5-5h15L21 9"/><path d="M3 9h18"/><path d="M4.5 9v11h15V9"/><path d="M9.5 20v-6h5v6"/>',
        check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
        package: '<path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/>',
        sneaker: '<path d="M2 16.5v-4.2l5-.8 3-3.8 3.2 3c2 1.6 4.7 2.1 6.6 2.6 1.4.4 2.2 1.4 2.2 2.6v.6z"/><path d="M2 16.5V19h20v-2.5"/><path d="M9.3 10.7l1.4 1.4M11.4 9.2l1.4 1.4"/>',
        shirt: '<path d="M8.5 3 3 6l2 4.2 2.3-1V21h9.4V9.2l2.3 1L21 6l-5.5-3a3.5 3.5 0 0 1-7 0z"/>',
        headphones: '<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><path d="M4 14.5h3.5V21H5.5a1.5 1.5 0 0 1-1.5-1.5zM20 14.5h-3.5V21h2a1.5 1.5 0 0 0 1.5-1.5z"/>',
        gift: '<path d="M3 8.5h18v4H3zM4.5 12.5h15V21h-15zM12 8.5V21"/><path d="M12 8.5C9.5 8.5 7 7.8 7 6s2.6-2.6 5 2.5zM12 8.5c2.5 0 5-.7 5-2.5s-2.6-2.6-5 2.5z"/>',
        sparkle: '<path d="M11 3l1.9 5.1L18 10l-5.1 1.9L11 17l-1.9-5.1L4 10l5.1-1.9z"/><path d="M18.5 14.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"/>',
        beauty: '<path d="M8.5 11h7v10h-7z"/><path d="M10 11V6.5L14 3v8"/>',
        home: '<path d="M3 11l9-7 9 7"/><path d="M5 9.5V20h14V9.5"/><path d="M10 20v-6h4v6"/>',
        food: '<path d="M5 3v7.5a2.5 2.5 0 0 0 5 0V3M7.5 3v18"/><path d="M18 3c-2 2-3 4.6-3 7.5h3V21"/>',
        clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2"/>',
        shield: '<path d="M12 2.8l8 3v6.2c0 4.9-3.4 8.1-8 9.2-4.6-1.1-8-4.3-8-9.2V5.8z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
        key: '<circle cx="8" cy="15" r="4.5"/><path d="M11.2 11.8 20 3M16.5 6.5l2.5 2.5M14 9l2 2"/>',
        route: '<circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M8.5 18H15a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h6.5"/>',
        tag: '<path d="M3 12.2V3.5h8.7L21 12.8 12.8 21z"/><circle cx="7.6" cy="7.6" r="1.5"/>',
        quote: '<path d="M4 11.5C4 8 6 5.5 9.5 5v2.3C7.8 7.8 7 9 7 10.5h3V18H4zM14 11.5C14 8 16 5.5 19.5 5v2.3C17.8 7.8 17 9 17 10.5h3V18h-6z"/>',
        star: '<path d="M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6-5.4-2.9-5.4 2.9 1.1-6L3.2 9.6l6.1-.8z"/>',
    };
    var FILLED = { star: 1, quote: 1 };

    function svg(name, size, cls) {
        var body = P[name];
        if (!body) return '';
        size = size || 20;
        var paint = FILLED[name] ? 'fill="currentColor" stroke="none"' : 'fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"';
        return '<svg class="eq-ic' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" width="' + size + '" height="' + size + '" ' + paint + ' aria-hidden="true" focusable="false">' + body + '</svg>';
    }

    function hydrate(root) {
        (root || document).querySelectorAll('[data-icon]').forEach(function (el) {
            if (el.firstElementChild && el.firstElementChild.tagName === 'svg') return;
            el.innerHTML = svg(el.getAttribute('data-icon'), +el.getAttribute('data-size') || 0);
        });
    }

    window.EQIcons = { svg: svg, hydrate: hydrate, has: function (n) { return !!P[n]; } };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { hydrate(); });
    else hydrate();
})();
