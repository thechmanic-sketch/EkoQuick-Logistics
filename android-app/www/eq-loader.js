// EkoQuick loading screen: a hot coffee -> a car cruising down the road ->
// a driver handing a parcel over at the door. Shown once per visit (site and
// app), plays one full story (~3 s) or until the page has loaded, whichever
// is later (capped at 6 s). Tap to skip. Skipped entirely for reduced motion.
(function () {
    try {
        if (sessionStorage.getItem('eq-loader-seen')) return;
        // transitions.js (loaded just before) sets eq-reduce from the device's
        // reduce-motion setting or a ?motion= override
        if (document.documentElement.classList.contains('eq-reduce')) return;
        sessionStorage.setItem('eq-loader-seen', '1');
    } catch (e) { return; }

    var G = '#12B76A', GD = '#0B7A4B', O = '#FF6A2B', CREAM = '#FAFAF7', TAN = '#D9A066', INK = '#1F2937';

    var coffee =
        '<svg viewBox="0 0 200 150" aria-hidden="true">' +
        '<ellipse cx="100" cy="128" rx="62" ry="9" fill="#E6EFE9"/>' +
        '<g class="eql-steam" fill="none" stroke="' + G + '" stroke-width="5" stroke-linecap="round" opacity=".7">' +
        '<path d="M80 52c-8-10 8-16 0-28"/><path d="M100 48c-8-10 8-16 0-28"/><path d="M120 52c-8-10 8-16 0-28"/></g>' +
        '<path d="M58 66h84v26a34 34 0 0 1-34 34h-16a34 34 0 0 1-34-34z" fill="' + O + '"/>' +
        '<rect x="58" y="74" width="84" height="10" fill="' + G + '"/>' +
        '<path d="M142 74h8a16 16 0 0 1 0 32h-10" fill="none" stroke="' + O + '" stroke-width="9" stroke-linecap="round"/>' +
        '<ellipse cx="100" cy="66" rx="42" ry="7" fill="#7A3E1D"/>' +
        '</svg>';

    var car =
        '<svg viewBox="0 0 200 150" aria-hidden="true">' +
        '<g fill="#E6EFE9"><rect x="18" y="40" width="16" height="50" rx="3"/><rect x="38" y="26" width="18" height="64" rx="3"/><rect x="150" y="34" width="20" height="56" rx="3"/><rect x="172" y="48" width="12" height="42" rx="3"/></g>' +
        '<rect x="0" y="104" width="200" height="22" fill="#374151"/>' +
        '<g class="eql-road"><rect x="0" y="113" width="22" height="4" rx="2" fill="#fff"/><rect x="44" y="113" width="22" height="4" rx="2" fill="#fff"/><rect x="88" y="113" width="22" height="4" rx="2" fill="#fff"/><rect x="132" y="113" width="22" height="4" rx="2" fill="#fff"/><rect x="176" y="113" width="22" height="4" rx="2" fill="#fff"/><rect x="220" y="113" width="22" height="4" rx="2" fill="#fff"/></g>' +
        '<g class="eql-car">' +
        '<path d="M52 98V82c0-6 4-10 10-10h10l14-16h36c5 0 9 2 12 6l12 14h8c6 0 10 4 10 10v12z" fill="' + G + '"/>' +
        '<path d="M90 60h30c3 0 5 1 7 3l10 12H78z" fill="#CFF5E1"/><rect x="104" y="60" width="4" height="15" fill="' + G + '"/>' +
        '<rect x="146" y="84" width="10" height="5" rx="2" fill="#FFE08A"/>' +
        '<circle cx="76" cy="100" r="12" fill="' + INK + '"/><circle cx="76" cy="100" r="5" fill="#E5E7EB"/>' +
        '<circle cx="138" cy="100" r="12" fill="' + INK + '"/><circle cx="138" cy="100" r="5" fill="#E5E7EB"/>' +
        '<g class="eql-wind" stroke="' + O + '" stroke-width="4" stroke-linecap="round" opacity=".8"><path d="M26 72h16"/><path d="M18 84h22"/></g>' +
        '</g></svg>';

    var door =
        '<svg viewBox="0 0 200 150" aria-hidden="true">' +
        '<rect x="104" y="20" width="78" height="112" rx="4" fill="#E6EFE9"/>' +
        '<rect x="118" y="34" width="50" height="98" rx="3" fill="' + GD + '"/>' +
        '<circle cx="158" cy="86" r="3.5" fill="#FFE08A"/>' +
        '<rect x="96" y="128" width="100" height="6" rx="2" fill="#CBD5CF"/>' +
        '<g class="eql-driver">' +
        '<circle cx="58" cy="44" r="13" fill="#7A4A2A"/>' +
        '<path d="M44 40a14 14 0 0 1 28 0v3H44z" fill="' + G + '"/>' +
        '<path d="M36 70c0-9 9-14 22-14s22 5 22 14v34H36z" fill="' + G + '"/>' +
        '<rect x="40" y="104" width="12" height="26" rx="3" fill="' + INK + '"/><rect x="62" y="104" width="12" height="26" rx="3" fill="' + INK + '"/>' +
        '<g class="eql-box"><rect x="70" y="68" width="34" height="28" rx="3" fill="' + TAN + '"/><rect x="70" y="78" width="34" height="5" fill="#C48A52"/></g>' +
        '<path d="M72 74h6" stroke="#7A4A2A" stroke-width="8" stroke-linecap="round"/>' +
        '</g>' +
        '<g class="eql-tick"><circle cx="150" cy="18" r="14" fill="' + O + '"/><path d="M143 18l5 5 9-10" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></g>' +
        '</svg>';

    var css =
        '#eqLoader{position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;background:radial-gradient(520px 420px at 50% 38%,#ECFDF3,' + CREAM + ' 70%);font-family:"Plus Jakarta Sans",system-ui,sans-serif;transition:opacity .45s ease,visibility .45s;cursor:pointer}' +
        '#eqLoader.eql-out{opacity:0;visibility:hidden}' +
        '#eqLoader .eql-box-wrap{display:flex;flex-direction:column;align-items:center;gap:14px}' +
        '#eqLoader .eql-logo{font-weight:800;font-size:28px;letter-spacing:-.03em;color:#111827}#eqLoader .eql-logo span{color:' + G + '}' +
        '#eqLoader .eql-stage{position:relative;width:220px;height:165px}' +
        '#eqLoader .eql-scene{position:absolute;inset:0;opacity:0;animation:eql-show 3s ease-in-out infinite}' +
        '#eqLoader .eql-scene svg{width:100%;height:100%}' +
        '#eqLoader .eql-s2{animation-delay:1s}#eqLoader .eql-s3{animation-delay:2s}' +
        '@keyframes eql-show{0%{opacity:0;transform:translateY(8px)}6%,30%{opacity:1;transform:none}36%,100%{opacity:0;transform:translateY(-6px)}}' +
        '#eqLoader .eql-caption{position:relative;height:22px;width:240px;text-align:center;font-weight:700;font-size:15px;color:#4B5563}' +
        '#eqLoader .eql-caption span{position:absolute;inset:0;opacity:0;animation:eql-show 3s ease-in-out infinite}' +
        '#eqLoader .eql-caption span:nth-child(2){animation-delay:1s}#eqLoader .eql-caption span:nth-child(3){animation-delay:2s}' +
        '#eqLoader .eql-steam path{animation:eql-steam 1s ease-in-out infinite}#eqLoader .eql-steam path:nth-child(2){animation-delay:.2s}#eqLoader .eql-steam path:nth-child(3){animation-delay:.4s}' +
        '@keyframes eql-steam{0%{transform:translateY(6px);opacity:0}50%{opacity:1}100%{transform:translateY(-8px);opacity:0}}' +
        '#eqLoader .eql-road{animation:eql-road .45s linear infinite}@keyframes eql-road{to{transform:translateX(-44px)}}' +
        '#eqLoader .eql-car{animation:eql-bob .3s ease-in-out infinite alternate}@keyframes eql-bob{to{transform:translateY(-2px)}}' +
        '#eqLoader .eql-driver{animation:eql-walk 3s ease-out infinite;animation-delay:2s}@keyframes eql-walk{0%{transform:translateX(-30px)}25%,100%{transform:none}}' +
        '#eqLoader .eql-tick{transform-origin:150px 18px;animation:eql-pop 3s ease-out infinite;animation-delay:2s}@keyframes eql-pop{0%,15%{transform:scale(0)}22%{transform:scale(1.15)}26%,100%{transform:scale(1)}}' +
        '#eqLoader .eql-dots{display:flex;gap:6px}#eqLoader .eql-dots i{width:7px;height:7px;border-radius:50%;background:#CFE9DA;animation:eql-dot 3s infinite}' +
        '#eqLoader .eql-dots i:nth-child(2){animation-delay:1s}#eqLoader .eql-dots i:nth-child(3){animation-delay:2s}' +
        '@keyframes eql-dot{0%,33%{background:' + O + ';transform:scale(1.2)}34%,100%{background:#CFE9DA;transform:none}}';

    var el = document.createElement('div');
    el.id = 'eqLoader';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-label', 'Loading EkoQuick');
    el.innerHTML =
        '<style>' + css + '</style>' +
        '<div class="eql-box-wrap">' +
        '<div class="eql-logo">Eko<span>Quick</span></div>' +
        '<div class="eql-stage"><div class="eql-scene eql-s1">' + coffee + '</div><div class="eql-scene eql-s2">' + car + '</div><div class="eql-scene eql-s3">' + door + '</div></div>' +
        '<div class="eql-caption"><span>Brewing your order…</span><span>On the road…</span><span>At your door!</span></div>' +
        '<div class="eql-dots"><i></i><i></i><i></i></div>' +
        '</div>';
    document.documentElement.appendChild(el);

    var start = Date.now(), done = false;
    function hide() {
        if (done) return; done = true;
        el.classList.add('eql-out');
        setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 500);
    }
    function whenLoaded() { setTimeout(hide, Math.max(0, 3000 - (Date.now() - start))); }
    if (document.readyState === 'complete') whenLoaded(); else window.addEventListener('load', whenLoaded);
    setTimeout(hide, 6000);
    el.addEventListener('click', hide);
})();
