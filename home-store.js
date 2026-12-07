document.addEventListener('DOMContentLoaded', loadHomeStoreProducts);

// Homepage "Shop local" row. Approved Supabase products come first; until
// suppliers have listed stock (or if Supabase can't be reached) the demo
// catalogue from demo-products.js fills the row so the store never looks empty.
async function loadHomeStoreProducts() {
    var grid = document.getElementById('homeStoreGrid');
    if (!grid || !window.EQStore) return;

    var products = [];
    try {
        if (typeof supabase !== 'undefined') {
            var res = await EQStore.withTimeout(supabase
                .from('products')
                .select('*, supplier_details:supplier_id(business_name)')
                .eq('approval_status', 'approved')
                .eq('active', true)
                .gt('stock_count', 0)
                .order('created_at', { ascending: false })
                .limit(10), 5000);
            if (!res.error && res.data) products = res.data;
        }
    } catch (e) { /* fall back to demo */ }

    var useDemo = products.length === 0;
    if (useDemo) products = (window.EQ_DEMO_PRODUCTS || []).slice(0, 10);

    EQStore.render(grid, products, {
        onAddReal: function () { window.location.href = 'store.html'; },
    });
}
