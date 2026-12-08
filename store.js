// EkoQuick Store page.
// Data: approved products from Supabase (`products` + supplier business name).
// Until suppliers have listed stock — or if Supabase can't be reached — the
// demo catalogue (demo-products.js) is shown instead and uses the demo cart.
// Real products keep the original flow: cart_items in Supabase -> cart.html.
let allStoreProducts = [];
let storeMode = 'demo'; // 'live' when real products exist
const storeState = { q: '', cat: 'All', shop: null, fast: false, cheap: false, top: false, sort: 'popular' };

const CAT_ICONS = { All: 'sparkle', Sneakers: 'sneaker', Fashion: 'shirt', Tech: 'headphones', Beauty: 'beauty', Home: 'home', Gifts: 'gift', Food: 'food', Store: 'bag' };
const SHOP_COLORS = ['#12B76A', '#FF6A2B', '#0EA5E9', '#8B5CF6', '#EC4899', '#F59E0B', '#14B8A6', '#6366F1'];

document.addEventListener('DOMContentLoaded', function () {
    const params = new URLSearchParams(location.search);
    if (params.get('q')) storeState.q = params.get('q');
    if (params.get('c')) storeState.cat = params.get('c');

    const search = document.getElementById('storeSearchInput');
    if (search) {
        search.value = storeState.q;
        search.addEventListener('input', function () { storeState.q = search.value.trim(); renderStoreGrid(); });
    }
    document.querySelectorAll('[data-filter]').forEach(function (b) {
        b.addEventListener('click', function () {
            const k = b.getAttribute('data-filter');
            storeState[k] = !storeState[k];
            b.classList.toggle('on', storeState[k]);
            renderStoreGrid();
        });
    });
    const sort = document.getElementById('storeSort');
    if (sort) sort.addEventListener('change', function () { storeState.sort = sort.value; renderStoreGrid(); });

    if (window.PricingEngine) PricingEngine.load({ allowFallback: true }).catch(function () {});
    loadStoreProducts();
});

async function loadStoreProducts() {
    let products = [];
    try {
        if (typeof supabase !== 'undefined') {
            const res = await EQStore.withTimeout(supabase
                .from('products')
                .select('*, profiles:supplier_id(full_name)')
                .eq('approval_status', 'approved')
                .eq('active', true)
                .gt('stock_count', 0)
                .order('created_at', { ascending: false }), 6000);
            if (!res.error && res.data) products = res.data;
        }
    } catch (e) { /* demo fallback below */ }

    if (products.length) {
        storeMode = 'live';
        allStoreProducts = products.map(EQStore.normalize);
        document.querySelectorAll('[data-eq-open-cart]').forEach(function (b) { b.setAttribute('data-mode', 'real'); b.setAttribute('href', 'cart.html'); });
    } else {
        storeMode = 'demo';
        allStoreProducts = (window.EQ_DEMO_PRODUCTS || []).map(EQStore.normalize);
        const flag = document.getElementById('storeDemoFlag');
        if (flag) flag.hidden = false;
    }
    renderChips();
    renderShops();
    renderStoreGrid();
    if (window.EQSlider) EQSlider.showProducts(allStoreProducts);
}

var CAT_PHOTOS = { Food: 'img/cats/food.jpg', Tech: 'img/cats/tech.jpg', Fashion: 'img/cats/fashion.jpg', Sneakers: 'img/cats/fashion.jpg', Beauty: 'img/cats/beauty.jpg', Gifts: 'img/cats/gifts.jpg' };

function renderChips() {
    const row = document.getElementById('storeChipRow');
    if (!row) return;
    const cats = ['All'].concat(Array.from(new Set(allStoreProducts.map(function (p) { return p.category; }))));
    row.innerHTML = cats.map(function (c) {
        // photo tiles for the main categories, an icon tile for the rest
        const photo = CAT_PHOTOS[c];
        const art = photo ? '<img src="' + photo + '" alt="" loading="lazy">' : '<span class="eq-cat-ic">' + (window.EQIcons ? EQIcons.svg(CAT_ICONS[c] || 'bag', 26) : '') + '</span>';
        return '<button type="button" class="eq-chip eq-cat-tile' + (c === storeState.cat ? ' on' : '') + '" data-cat="' + EQStore.esc(c) + '">' + art + '<span class="eq-cat-name">' + EQStore.esc(c) + '</span></button>';
    }).join('');
    row.onclick = function (e) {
        const b = e.target.closest('[data-cat]');
        if (!b) return;
        storeState.cat = b.getAttribute('data-cat');
        row.querySelectorAll('.eq-chip').forEach(function (x) { x.classList.toggle('on', x === b); });
        renderStoreGrid();
    };
}

function renderShops() {
    const row = document.getElementById('storeShops');
    if (!row) return;
    const shops = {};
    allStoreProducts.forEach(function (p) {
        if (!shops[p.supplier]) shops[p.supplier] = { name: p.supplier, area: p.area, eta: p.eta, count: 0, rating: p.rating };
        shops[p.supplier].count++;
        if (p.eta && (!shops[p.supplier].eta || p.eta < shops[p.supplier].eta)) shops[p.supplier].eta = p.eta;
    });
    const list = Object.values(shops);
    row.innerHTML = list.map(function (s, i) {
        const initials = s.name.split(/\s|&/).filter(Boolean).slice(0, 2).map(function (w) { return w[0]; }).join('').toUpperCase();
        return '<button type="button" class="eq-shopcard" data-shop="' + EQStore.esc(s.name) + '">' +
            '<span class="eq-shoplogo" style="background:' + SHOP_COLORS[i % SHOP_COLORS.length] + '">' + EQStore.esc(initials) + '</span>' +
            '<span><b>' + EQStore.esc(s.name) + '</b><span>' + EQStore.esc(s.area || 'Durban') + ' · ' + s.count + ' item' + (s.count === 1 ? '' : 's') + '</span><br><em><span class="eq-i" data-icon="bolt" aria-hidden="true"></span> ~' + (s.eta || 25) + ' min</em></span>' +
        '</button>';
    }).join('');
    row.onclick = function (e) {
        const b = e.target.closest('[data-shop]');
        if (!b) return;
        const name = b.getAttribute('data-shop');
        storeState.shop = storeState.shop === name ? null : name;
        row.querySelectorAll('.eq-shopcard').forEach(function (x) { x.classList.toggle('on', x.getAttribute('data-shop') === storeState.shop); });
        renderStoreGrid();
    };
}

function renderStoreGrid() {
    const grid = document.getElementById('storeGrid');
    const countEl = document.getElementById('productCount');
    if (!grid) return;
    const q = storeState.q.toLowerCase();

    let list = allStoreProducts.filter(function (p) {
        if (storeState.cat !== 'All' && p.category !== storeState.cat) return false;
        if (storeState.shop && p.supplier !== storeState.shop) return false;
        if (storeState.fast && !(p.eta && p.eta <= 20)) return false;
        if (storeState.cheap && p.price > 500) return false;
        if (storeState.top && !(p.rating && p.rating >= 4.8)) return false;
        if (q && (p.title + ' ' + p.supplier + ' ' + p.category).toLowerCase().indexOf(q) === -1) return false;
        return true;
    });
    if (storeState.sort === 'price-asc') list.sort(function (a, b) { return a.price - b.price; });
    if (storeState.sort === 'price-desc') list.sort(function (a, b) { return b.price - a.price; });
    if (storeState.sort === 'fastest') list.sort(function (a, b) { return (a.eta || 99) - (b.eta || 99); });

    if (countEl) countEl.textContent = list.length + ' product' + (list.length === 1 ? '' : 's') + (storeState.shop ? ' from ' + storeState.shop : '');

    if (!list.length) {
        grid.innerHTML = '<div class="eq-empty-row">Nothing matches that yet — try another search or category.</div>';
        return;
    }
    EQStore.render(grid, list, { onAddReal: addToCart });
}

async function addToCart(product, btn) {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) {
        window.location.href = 'login.html?redirect=store.html';
        return;
    }
    const profile = await getProfile(session.user.id);
    if (!profile || profile.role !== 'customer') {
        alert('Only customer accounts can shop. Please log in as a customer.');
        return;
    }

    if (btn) btn.disabled = true;

    const { data: existing } = await supabase.from('cart_items').select('*').eq('customer_id', session.user.id).eq('product_id', product.id).maybeSingle();
    if (existing) {
        await supabase.from('cart_items').update({ qty: existing.qty + 1 }).eq('id', existing.id);
    } else {
        await supabase.from('cart_items').insert({ customer_id: session.user.id, product_id: product.id, qty: 1 });
    }

    if (btn) { btn.disabled = false; btn.classList.add('added'); setTimeout(function () { btn.classList.remove('added'); }, 700); }
    EQStore.toast(product.title + ' added to your cart', 'Checkout', function () { window.location.href = 'cart.html'; });
}
