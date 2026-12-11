/**
 * ======================================================================================
 * FILE JAVASCRIPT RIÊNG CHO WEB MUA HÀNG KHÁCH HÀNG (ĐIỆN MÁY VIỆT)
 * Đường dẫn: public/js/store.js (được nhúng vào public/index.html)
 * --------------------------------------------------------------------------------------
 * CÁC CHỨC NĂNG CHÍNH:
 *  1. Mua hàng không cần đăng nhập (Guest Checkout) & Đăng nhập / Đăng ký tài khoản
 *  2. Giỏ hàng tách đơn giống Shopee (tick chọn từng món muốn thanh toán, giữ lại món chưa mua)
 *  3. Áp dụng Voucher 3 kiểu khuyến mãi (Tổng tiền đơn / Sản phẩm / Combo & Toàn sàn)
 *  4. Tra cứu đơn hàng, hủy đơn hoàn tồn kho, xuất PDF & In hóa đơn chuẩn khổ A4
 * ======================================================================================
 */

const vnd = (n) => Number(n || 0).toLocaleString('vi-VN') + ' ₫';
const safeImgUrl = (url) => (url || 'https://images.unsplash.com/photo-1544244015-0df4b3ffc6b0?w=600&fm=jpg&fit=crop&q=80')
    .replace('auto=format', 'fm=jpg')
    .replace('photo-1695048133142-1a20484d2569', 'photo-1510557880182-3d4d3cba35a5');

let currentUser = null;
let cachedProducts = [];
let cachedPromotions = [];
let cachedReviews = [];
let cachedAddresses = [];
let cachedServerCart = [];
let cachedMyOrders = [];

// Giỏ hàng & mã đơn cho KHÁCH KHÔNG CẦN ĐĂNG NHẬP (lưu localStorage)
let guestCart = JSON.parse(localStorage.getItem('dmv_guest_cart') || '[]');
let guestOrderCodes = JSON.parse(localStorage.getItem('dmv_guest_orders') || '[]');
let selectedCartKeys = new Set();
let uncheckedCartKeys = new Set();
let selectedVoucherCode = '';
let activeCategory = '';
let currentDetailProduct = null;

/** [CHỨC NĂNG] Lưu giỏ hàng & mã đơn của khách vãng lai (không cần đăng nhập) vào localStorage */
function luuTrangThaiKhachVangLai() {
    localStorage.setItem('dmv_guest_cart', JSON.stringify(guestCart));
    localStorage.setItem('dmv_guest_orders', JSON.stringify(guestOrderCodes));
}

/** [CHỨC NĂNG] Lấy danh sách sản phẩm trong giỏ hàng (từ SQLite nếu đã đăng nhập hoặc từ localStorage nếu là khách vãng lai) */
function layDanhSachGioHangHienTai() {
    if (currentUser) {
        return (cachedServerCart || []).map(c => ({
            key: 's_' + c.cart_id,
            cart_id: c.cart_id,
            product_id: c.product_id,
            product_name: c.product_name,
            category: c.category,
            price: Number(c.price),
            stock_quantity: Number(c.stock_quantity),
            quantity: Number(c.quantity),
            image_url: c.image_url
        }));
    }
    return (guestCart || []).map(g => {
        const prod = cachedProducts.find(p => p.product_id === g.product_id);
        if (!prod) return null;
        return {
            key: 'g_' + g.product_id,
            cart_id: 0,
            product_id: prod.product_id,
            product_name: prod.product_name,
            category: prod.category,
            price: Number(prod.price),
            stock_quantity: Number(prod.stock_quantity),
            quantity: Math.min(Number(g.quantity) || 1, Math.max(1, Number(prod.stock_quantity) || 1)),
            image_url: prod.image_url
        };
    }).filter(Boolean);
}

// HIỆU ỨNG THÔNG BÁO NHẤP NHÁY (CÓ NÚT TẮT + TỰ ĐỘNG TẮT SAU 4 GIÂY)
/** [CHỨC NĂNG] Hiển thị thông báo nhấp nháy nổi bật khi thêm vào giỏ hàng / đặt hàng thành công */
function hienThongBaoNhayThemGio({ title, message, imageUrl = '', showCartBtn = false, isError = false, durationMs = 4000 }) {
    const stack = document.getElementById('pulseToastStack');
    if (!stack) return;

    // Nhấp nháy icon giỏ hàng trên Header
    if (showCartBtn && !isError) {
        const btnCart = document.getElementById('btnHeaderCart');
        if (btnCart) {
            btnCart.classList.remove('cart-flash');
            void btnCart.offsetWidth;
            btnCart.classList.add('cart-flash');
        }
    }

    const toast = document.createElement('div');
    toast.className = 'pulse-toast' + (isError ? ' toast-error' : '');
    toast.style.setProperty('--toast-duration', (durationMs / 1000) + 's');
    toast.innerHTML = `
<div class="p-3 d-flex gap-2 align-items-start">
    ${imageUrl ? `<img src="${safeImgUrl(imageUrl)}" style="width:46px;height:46px;object-fit:contain;" class="rounded border bg-white p-1 flex-shrink-0">` : `<div class="rounded-circle d-flex align-items-center justify-content-center flex-shrink-0" style="width:36px;height:36px;background:${isError ? '#fee2e2' : '#dcfce7'};color:${isError ? '#e11d48' : '#15803d'};"><i class="fa-solid ${isError ? 'fa-circle-exclamation' : 'fa-bell'}"></i></div>`}
    <div class="flex-grow-1 overflow-hidden">
        <div class="d-flex justify-content-between align-items-start gap-2">
            <strong class="small ${isError ? 'text-danger' : 'text-success'}">${title}</strong>
            <button type="button" class="btn-close" style="font-size:0.65rem;" title="Tắt thông báo" onclick="this.closest('.pulse-toast').remove()"></button>
        </div>
        <div class="small text-dark mt-1" style="font-size:0.8rem;line-height:1.35;">${message}</div>
        ${showCartBtn ? `
            <div class="mt-2 d-flex gap-2">
                <button class="btn btn-success btn-sm py-0 px-2 rounded-pill fw-bold" style="font-size:0.74rem;" onclick="this.closest('.pulse-toast').remove(); moGioHangVaThanhToan();">
                    <i class="fa-solid fa-cart-shopping me-1"></i>Xem giỏ hàng
                </button>
                <button class="btn btn-light border btn-sm py-0 px-2 rounded-pill" style="font-size:0.74rem;" onclick="this.closest('.pulse-toast').remove();">
                    Đóng
                </button>
            </div>` : ''}
    </div>
</div>
<div class="pulse-toast-progress"></div>
`;
    stack.appendChild(toast);

    let timer = setTimeout(() => { if (toast.parentElement) toast.remove(); }, durationMs);
    toast.addEventListener('mouseenter', () => clearTimeout(timer));
    toast.addEventListener('mouseleave', () => {
        timer = setTimeout(() => { if (toast.parentElement) toast.remove(); }, 1800);
    });
}

/** [CHỨC NĂNG] Kiểm tra phiên đăng nhập khách hàng trên Web Mua Hàng */
function kiemTraPhienDangNhapKhach() {
    const raw = sessionStorage.getItem('webCustomerSession');
    if (raw) {
        try {
            const u = JSON.parse(raw);
            if (u && u.role === 'Customer') currentUser = u;
        } catch { currentUser = null; }
    }
    hienThiThanhTaiKhoanWeb();
}

/** [CHỨC NĂNG] Cập nhật giao diện nút Đăng nhập / Tên khách hàng trên thanh menu trên cùng */
function hienThiThanhTaiKhoanWeb() {
    const sec = document.getElementById('userAccountSection');
    if (currentUser) {
        sec.innerHTML = `
    <div class="dropdown">
        <button class="btn btn-success btn-sm rounded-pill px-3 py-2 fw-bold dropdown-toggle" data-bs-toggle="dropdown">
            <i class="fa-solid fa-circle-user me-1"></i>${currentUser.full_name}
        </button>
        <ul class="dropdown-menu dropdown-menu-end shadow-sm">
            <li><a class="dropdown-item small fw-semibold" href="javascript:void(0)" onclick="moLichSuDonHangWeb()"><i class="fa-solid fa-box-open me-2 text-success"></i>Đơn hàng của tôi</a></li>
            <li><hr class="dropdown-divider"></li>
            <li><a class="dropdown-item small text-danger fw-bold" href="javascript:void(0)" onclick="dangXuatKhachHangWeb()"><i class="fa-solid fa-right-from-bracket me-2"></i>Đăng xuất (Về chế độ khách)</a></li>
        </ul>
    </div>`;
    } else {
        sec.innerHTML = `
    <button class="btn btn-outline-success btn-sm rounded-pill px-3 py-2 fw-bold" onclick="moHopThoaiDangNhapWeb('login')">
        <i class="fa-regular fa-user me-1"></i>Đăng nhập
    </button>`;
    }
}

/** [CHỨC NĂNG] Đăng xuất tài khoản khách hàng trên Web Mua Hàng */
function dangXuatKhachHangWeb() {
    sessionStorage.removeItem('webCustomerSession');
    currentUser = null;
    cachedServerCart = [];
    selectedCartKeys.clear();
    uncheckedCartKeys.clear();
    hienThiThanhTaiKhoanWeb();
    taiDuLieuCuaHangWeb();
    hienThongBaoNhayThemGio({ title: 'Đã đăng xuất', message: 'Bạn vẫn có thể mua sắm & đặt hàng bình thường không cần đăng nhập!', durationMs: 3000 });
}

/** [CHỨC NĂNG] Gọi API GET /api/app/data lấy Sản phẩm, Voucher, Giỏ hàng, Đơn hàng từ SQLite */
async function taiDuLieuCuaHangWeb() {
    try {
        const uid = currentUser ? currentUser.user_id : 0;
        const res = await fetch(`/api/app/data/${uid}`);
        const json = await res.json();
        if (!json.success) return;
        const d = json.data;

        cachedProducts = d.products || [];
        cachedCampaigns = d.campaigns || [];
        cachedPromotions = d.promotions || [];
        cachedReviews = d.reviews || [];
        cachedAddresses = d.addresses || [];
        cachedServerCart = d.cart || [];
        cachedWebNotifs = d.notifications || [];
        if (currentUser) cachedMyOrders = d.myOrders || [];

        // Đồng bộ thông báo thời gian thực từ Admin (VD: khi Admin bấm C1 duyệt đơn!)
        if (cachedWebNotifs.length > 0) {
            const topNotif = cachedWebNotifs[0];
            if (lastWebNotifId !== null && topNotif.notif_id > lastWebNotifId) {
                hienThongBaoNhayThemGio({ title: `🔔 ${topNotif.title}`, message: topNotif.message, durationMs: 4500 });
            }
            lastWebNotifId = topNotif.notif_id;
        }
        const unread = cachedWebNotifs.filter(n => !n.is_read).length;
        const nBadge = document.getElementById('webNotifBadge');
        if (nBadge) {
            nBadge.innerText = unread;
            nBadge.style.display = unread > 0 ? 'inline-block' : 'none';
        }

        // Cập nhật Hero Banner Chương trình Khuyến mãi đang diễn ra từ Admin
        const heroCamp = document.getElementById('heroCampaignHighlight');
        if (heroCamp) {
            if (cachedCampaigns.length > 0) {
                const cp = cachedCampaigns[0];
                heroCamp.innerHTML = `
            <div class="small fw-bold text-warning mb-1">🎉 CHƯƠNG TRÌNH ĐANG DIỄN RA</div>
            <div class="fw-bold">${cp.campaign_name}</div>
            <div class="small">${cp.campaign_code} (${cp.start_date} → ${cp.end_date}) • ${cachedPromotions.length} mã ưu đãi</div>`;
            } else {
                heroCamp.innerHTML = `<div class="small fw-bold text-warning mb-1">🔔 THÔNG BÁO</div><div class="fw-bold">Mua sắm chính hãng giá tốt</div>`;
            }
        }

        capNhatSoLuongGioHang();
        hienThiKhoVoucherTrangChu();
        timKiemSanPhamWeb();

        const cartModalEl = document.getElementById('modalCart');
        if (cartModalEl && cartModalEl.classList.contains('show')) {
            hienThiNoiDungGioHang();
        }
    } catch (err) {
        console.error('Lỗi tải dữ liệu cửa hàng:', err);
    }
}

/** [CHỨC NĂNG] Cập nhật số đếm badge giỏ hàng và thanh quay về Hóa đơn chọn hàng */
function capNhatSoLuongGioHang() {
    const items = layDanhSachGioHangHienTai();
    const totalQty = items.reduce((s, i) => s + i.quantity, 0);
    const totalSub = items.reduce((s, i) => s + (i.price * i.quantity), 0);
    document.getElementById('cartCountBadge').innerText = totalQty;

    // Cập nhật thanh tiện dụng "Quay về Hóa đơn chọn hàng" khi đang duyệt danh sách
    const stickyBar = document.getElementById('stickyReturnInvoiceBar');
    if (stickyBar) {
        if (totalQty > 0) {
            stickyBar.style.display = 'flex';
            document.getElementById('barReturnCount').innerText = `${totalQty} món`;
            document.getElementById('barReturnSubtotal').innerText = vnd(totalSub);
        } else {
            stickyBar.style.display = 'none';
        }
    }
}

/** [CHỨC NĂNG] Lấy tên hiển thị tiếng Việt cho 3 kiểu khuyến mãi của Voucher */
function layNhanKieuVoucher(pr) {
    const t = (pr.promo_type || (Number(pr.min_order_value) > 0 ? 'ORDER_TOTAL' : 'NO_CONDITION')).toUpperCase();
    if (t === 'ORDER_TOTAL') return { key: 'ORDER_TOTAL', group: 'Kiểu 1: Theo Tổng tiền đơn hàng', badge: `Đơn từ ${(Number(pr.min_order_value) / 1000000).toLocaleString('vi-VN')}tr`, cls: 'bg-warning-subtle text-warning-emphasis border border-warning' };
    if (t === 'PRODUCT') return { key: 'PRODUCT', group: 'Kiểu 2: Theo Sản phẩm / Danh mục', badge: pr.target_product_name || pr.target_category || 'Theo SP', cls: 'bg-primary-subtle text-primary border border-primary' };
    if (t === 'COMBO_QTY') return { key: 'COMBO_QTY', group: 'Kiểu 3: Combo số lượng & Toàn sàn', badge: `Combo từ ${pr.min_qty || 2} SP`, cls: 'bg-danger-subtle text-danger border border-danger' };
    return { key: 'NO_CONDITION', group: 'Kiểu 3: Combo số lượng & Toàn sàn', badge: 'Toàn sàn', cls: 'bg-success-subtle text-success border border-success' };
}

let cachedCampaigns = [];
let cachedWebNotifs = [];
let lastWebNotifId = null;

/** [CHỨC NĂNG] Mở hộp thoại Thông báo đơn hàng & khuyến mãi đồng bộ từ Admin */
function moThongBaoWeb() {
    const box = document.getElementById('webNotifsListContainer');
    if (box) {
        box.innerHTML = cachedWebNotifs.length === 0
            ? '<div class="text-center text-muted py-4">Chưa có thông báo mới nào.</div>'
            : cachedWebNotifs.map(n => `
        <div class="p-3 rounded-3 border mb-2 ${n.is_read ? 'bg-white' : 'bg-success-subtle border-success'}">
            <div class="d-flex justify-content-between align-items-center mb-1">
                <strong class="text-dark">${n.title}</strong>
                <small class="text-muted">${n.created_at || ''}</small>
            </div>
            <div class="small text-secondary">${n.message}</div>
        </div>`).join('');
    }
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalWebNotifs')).show();
}

/** [CHỨC NĂNG] Đánh dấu đã đọc tất cả thông báo khách hàng (SQL: UPDATE notifications SET is_read = 1) */
async function danhDauDaDocThongBaoWeb() {
    await fetch('/api/notifications/read', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target_role: 'Customer', user_id: currentUser ? currentUser.user_id : 0 })
    });
    await taiDuLieuCuaHangWeb();
    moThongBaoWeb();
}

/** [CHỨC NĂNG] Hiển thị Chương trình Khuyến mãi đang diễn ra & 3 kiểu Voucher đồng bộ từ Admin (SQL INNER JOIN) */
function hienThiKhoVoucherTrangChu() {
    const el = document.getElementById('homeVoucherStrip');
    if (!el) return;
    const topLbl = document.getElementById('lblSelectedVoucherTop');
    const activeCamp = (cachedCampaigns || [])[0];
    if (topLbl) {
        const campTag = activeCamp
            ? `<span class="badge bg-success-subtle text-success border border-success me-2"><i class="fa-solid fa-bullhorn me-1"></i>${activeCamp.campaign_name} (${activeCamp.start_date} → ${activeCamp.end_date})</span>`
            : '';
        topLbl.innerHTML = campTag + (selectedVoucherCode ? `Đang chọn sẵn: <b class="text-success">${selectedVoucherCode}</b>` : 'Chọn nhanh Voucher thuộc chương trình đang diễn ra');
    }

    if (!cachedPromotions || cachedPromotions.length === 0) {
        el.innerHTML = '<div class="text-muted small py-2">Hiện chưa có chương trình khuyến mãi nào đang diễn ra từ hệ thống Admin.</div>';
        return;
    }

    el.innerHTML = cachedPromotions.map(pr => {
        const meta = layNhanKieuVoucher(pr);
        const active = selectedVoucherCode === pr.promo_code;
        return `
    <div class="voucher-card ${active ? 'active' : ''}" onclick="chonVoucherTuTrangChu('${pr.promo_code}')">
        <div class="text-muted text-truncate mb-1" style="font-size:0.64rem; font-weight:700;">${meta.group}</div>
        <div class="d-flex justify-content-between align-items-center mb-1">
            <span class="fw-bold font-monospace text-success">${pr.promo_code}</span>
            <span class="badge rounded-pill ${meta.cls}" style="font-size:0.65rem;">${meta.badge}</span>
        </div>
        <div class="fw-bold text-danger" style="font-size:0.95rem;">Giảm ${pr.discount_percent}%</div>
        <div class="small text-muted text-truncate" style="font-size:0.74rem;" title="${pr.description}">${pr.description}</div>
    </div>
`;
    }).join('');
}

/** [CHỨC NĂNG] Chọn nhanh 1 Voucher ngay từ trang chủ và tự động áp dụng vào giỏ hàng */
function chonVoucherTuTrangChu(code) {
    selectedVoucherCode = selectedVoucherCode === code ? '' : code;
    hienThiKhoVoucherTrangChu();
    hienThongBaoNhayThemGio({
        title: selectedVoucherCode ? `🎟️ Đã lưu Voucher ${selectedVoucherCode}` : 'Đã bỏ chọn Voucher',
        message: selectedVoucherCode ? 'Mã giảm giá sẽ tự động áp dụng trong Giỏ hàng của bạn!' : 'Bạn có thể chọn mã khuyến mãi khác bất cứ lúc nào.',
        durationMs: 3000
    });
}

/** [CHỨC NĂNG] Lọc sản phẩm theo tab danh mục trên Web Mua Hàng */
function chonTabDanhMucWeb(el, cat) {
    document.querySelectorAll('#categoryTabs .cat-pill').forEach(p => p.classList.remove('active'));
    if (el) el.classList.add('active');
    activeCategory = cat;
    timKiemSanPhamWeb();
}

/** [CHỨC NĂNG] Chọn danh mục sản phẩm theo tên cụ thể */
function chonDanhMucTheoTen(cat) {
    const pills = Array.from(document.querySelectorAll('#categoryTabs .cat-pill'));
    const matched = pills.find(p => p.innerText.includes(cat));
    chonTabDanhMucWeb(matched, cat);
    document.getElementById('storeProductGrid')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/** [CHỨC NĂNG] Điền nhanh từ khóa tìm kiếm gợi ý trên Web Mua Hàng */
function dienNhanhTuKhoaWeb(q) {
    document.getElementById('mainSearchInput').value = q;
    if (!q) chonTabDanhMucWeb(document.querySelector('#categoryTabs .cat-pill'), '');
    else timKiemSanPhamWeb();
}

/**
 * [CHỨC NĂNG] Tìm kiếm sản phẩm trên Web Mua Hàng bằng SQL trực tiếp
 * Gọi API GET /api/admin/search/sql?entity=products&q=... (SQL: SELECT * FROM products WHERE ...)
 */
async function timKiemSanPhamWeb() {
    const raw = (document.getElementById('mainSearchInput')?.value || '').trim();
    let list = [...cachedProducts];
    if (raw) {
        try {
            const res = await fetch(`/api/admin/search/sql?entity=products&q=${encodeURIComponent(raw)}`);
            const json = await res.json();
            if (json && json.success && json.data && Array.isArray(json.data.rows)) {
                const idSet = new Set(json.data.rows.map(x => Number(x.product_id)));
                list = cachedProducts.filter(p => idSet.has(Number(p.product_id)));
            }
        } catch (e) {
            const kw = raw.toLowerCase();
            list = list.filter(p => `${p.product_name} ${p.category} ${p.brand}`.toLowerCase().includes(kw));
        }
    }
    if (activeCategory) {
        list = list.filter(p => (p.category || '').toLowerCase() === activeCategory.toLowerCase());
    }
    const sortVal = document.getElementById('sortOption')?.value || 'bestseller';
    if (sortVal === 'bestseller') list.sort((a, b) => (b.sold_count || 0) - (a.sold_count || 0));
    else if (sortVal === 'priceAsc') list.sort((a, b) => (a.price || 0) - (b.price || 0));
    else if (sortVal === 'priceDesc') list.sort((a, b) => (b.price || 0) - (a.price || 0));
    else if (sortVal === 'rating') list.sort((a, b) => (b.avg_rating || 5) - (a.avg_rating || 5));
    else list.sort((a, b) => b.product_id - a.product_id);

    document.getElementById('storeProductCount').innerText = `${list.length} sản phẩm`;
    const grid = document.getElementById('storeProductGrid');
    if (list.length === 0) {
        grid.innerHTML = `<div class="bg-white rounded-4 border p-5 text-center text-muted" style="grid-column:1/-1;">Không tìm thấy sản phẩm phù hợp. Hãy thử từ khóa khác!</div>`;
        return;
    }
    grid.innerHTML = list.map(p => {
        const sellable = p.price > 0 && p.stock_quantity > 0;
        return `
    <div class="p-card" onclick="moChiTietSanPhamWeb(${p.product_id})">
        <div class="p-thumb">
            ${p.price > 0 ? '<span class="p-disc-tag">-15%</span>' : ''}
            <img src="${safeImgUrl(p.image_url)}" alt="${p.product_name}" onerror="this.src='https://images.unsplash.com/photo-1544244015-0df4b3ffc6b0?w=600&fm=jpg&fit=crop&q=80'">
        </div>
        <div class="p-body">
            <span class="badge bg-success-subtle text-success align-self-start mb-1" style="font-size:0.68rem;">${p.category}</span>
            <div class="p-title" title="${p.product_name}">${p.product_name}</div>
            <div>
                <span class="p-price">${p.price > 0 ? vnd(p.price) : 'Chờ định giá'}</span>
                ${p.price > 0 ? `<span class="p-old-price ms-1">${vnd(Math.round(p.price * 1.15))}</span>` : ''}
            </div>
            <div class="p-meta">
                <span class="text-warning fw-bold">★ ${p.avg_rating || 5.0}</span> • Đã bán ${p.sold_count || 0} • ${p.stock_quantity > 0 ? `Còn ${p.stock_quantity}` : 'Sắp mở bán'}
            </div>
            <div class="p-actions">
                <button class="btn-add-cart" ${!sellable ? 'disabled' : ''} onclick="event.stopPropagation(); themVaoGioHangWeb(${p.product_id}, 1, false)">
                    <i class="fa-solid fa-cart-plus me-1"></i>Thêm giỏ
                </button>
                <button class="btn-buy-now" ${!sellable ? 'disabled' : ''} onclick="event.stopPropagation(); themVaoGioHangWeb(${p.product_id}, 1, true)">
                    Mua ngay
                </button>
            </div>
        </div>
    </div>
`;
    }).join('');
}

/** [CHỨC NĂNG] Mở hộp thoại xem chi tiết sản phẩm, thông số & đánh giá khách hàng */
function moChiTietSanPhamWeb(productId) {
    const p = cachedProducts.find(x => x.product_id === productId);
    if (!p) return;
    currentDetailProduct = p;
    document.getElementById('dtCategory').innerText = p.category;
    document.getElementById('dtSku').innerText = `Mã: #DMV-${String(p.product_id).padStart(3, '0')} • ${p.supplier_name}`;
    document.getElementById('dtImg').src = safeImgUrl(p.image_url);
    document.getElementById('dtName').innerText = p.product_name;
    document.getElementById('dtRating').innerText = `★ ${p.avg_rating || 5.0} (${p.review_count || 0} đánh giá)`;
    document.getElementById('dtSold').innerText = `Đã bán ${p.sold_count || 0}`;
    document.getElementById('dtWarranty').innerText = `✓ Bảo hành ${p.warranty_months || 12} tháng`;
    const sellable = p.price > 0 && p.stock_quantity > 0;
    document.getElementById('dtStock').innerText = p.stock_quantity > 0 ? `Còn ${p.stock_quantity} sản phẩm` : 'Tạm hết hàng';
    document.getElementById('dtPrice').innerText = p.price > 0 ? vnd(p.price) : 'Chờ nhập kho định giá';
    document.getElementById('dtOldPrice').innerText = p.price > 0 ? vnd(Math.round(p.price * 1.15)) : '';
    document.getElementById('dtDesc').innerText = p.description || '';
    document.getElementById('dtQtyInput').value = 1;
    document.getElementById('btnDtAddCart').disabled = !sellable;
    document.getElementById('btnDtBuyNow').disabled = !sellable;

    hienThiDanhGiaSanPhamWeb(p.product_id);
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalProductDetail')).show();
}

/** [CHỨC NĂNG] Hiển thị danh sách nhận xét sao từ bảng SQL product_reviews */
function hienThiDanhGiaSanPhamWeb(pid) {
    const revs = cachedReviews.filter(r => r.product_id === pid);
    const box = document.getElementById('dtReviewsList');
    box.innerHTML = revs.length === 0
        ? '<div class="small text-muted">Chưa có đánh giá nào. Hãy là người đầu tiên nhận xét!</div>'
        : revs.map(r => `
    <div class="p-2 mb-2 rounded-3 bg-light border small">
        <div class="d-flex justify-content-between">
            <b>${r.customer_name}</b>
            <span class="text-warning fw-bold">${'★'.repeat(r.rating || 5)}</span>
        </div>
        <div class="text-secondary mt-1">${r.comment}</div>
    </div>`).join('');
}

/** [CHỨC NĂNG] Gửi đánh giá sản phẩm mới qua API POST /api/app/reviews (SQL: INSERT INTO product_reviews) */
async function guiDanhGiaSanPhamWeb() {
    if (!currentDetailProduct) return;
    const comment = document.getElementById('dtRevComment').value.trim();
    if (!comment) return hienThongBaoNhayThemGio({ title: 'Thiếu nội dung', message: 'Vui lòng nhập nhận xét sản phẩm.', isError: true });
    const res = await fetch('/api/app/reviews', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            product_id: currentDetailProduct.product_id,
            user_id: currentUser ? currentUser.user_id : 0,
            customer_name: currentUser ? currentUser.full_name : 'Khách mua hàng',
            rating: Number(document.getElementById('dtRevStars').value) || 5,
            comment
        })
    });
    const d = await res.json();
    if (d.success) {
        document.getElementById('dtRevComment').value = '';
        await taiDuLieuCuaHangWeb();
        hienThiDanhGiaSanPhamWeb(currentDetailProduct.product_id);
        hienThongBaoNhayThemGio({ title: '⭐ Cảm ơn đánh giá của bạn!', message: d.message, durationMs: 3200 });
    }
}

/** [CHỨC NĂNG] Tăng hoặc giảm số lượng sản phẩm muốn mua trong hộp thoại chi tiết */
function tangGiamSoLuongChiTiet(delta) {
    const el = document.getElementById('dtQtyInput');
    let v = (parseInt(el.value, 10) || 1) + delta;
    if (v < 1) v = 1;
    if (currentDetailProduct && v > currentDetailProduct.stock_quantity) v = currentDetailProduct.stock_quantity;
    el.value = v;
}

/** [CHỨC NĂNG] Thêm sản phẩm với số lượng đã chọn từ trang chi tiết vào giỏ hàng */
async function themGioTuChiTietSanPham(isBuyNow) {
    if (!currentDetailProduct) return;
    const qty = parseInt(document.getElementById('dtQtyInput').value, 10) || 1;
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalProductDetail')).hide();
    await themVaoGioHangWeb(currentDetailProduct.product_id, qty, isBuyNow);
}

// THÊM GIỎ HÀNG KHÔNG CẦN LOGIN + HIỆU ỨNG NHẤP NHÁY
/** [CHỨC NĂNG] Thêm sản phẩm vào giỏ hàng (SQL: INSERT/UPDATE cart_items) kèm hiệu ứng thông báo nhấp nháy */
async function themVaoGioHangWeb(productId, quantity = 1, isBuyNow = false) {
    const prod = cachedProducts.find(p => p.product_id === productId);
    if (!prod || prod.price <= 0 || prod.stock_quantity <= 0) {
        return hienThongBaoNhayThemGio({ title: 'Chưa thể mua', message: 'Sản phẩm hiện chưa mở bán hoặc hết hàng.', isError: true });
    }

    if (currentUser) {
        const res = await fetch('/api/app/cart', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ user_id: currentUser.user_id, product_id: productId, quantity })
        });
        const d = await res.json();
        if (!d.success) return hienThongBaoNhayThemGio({ title: 'Không thể thêm giỏ', message: d.message, isError: true });
        await taiDuLieuCuaHangWeb();
        const addedKey = d.data?.cart_id ? ('s_' + d.data.cart_id) : null;
        tuDongTickChonSanPhamVuaThem(addedKey, isBuyNow);
    } else {
        // Khách không cần đăng nhập -> lưu giỏ cục bộ
        const existing = guestCart.find(g => g.product_id === productId);
        const nextQty = (existing ? existing.quantity : 0) + quantity;
        if (nextQty > prod.stock_quantity) {
            return hienThongBaoNhayThemGio({ title: 'Vượt quá tồn kho', message: `Kho chỉ còn ${prod.stock_quantity} sản phẩm "${prod.product_name}".`, isError: true });
        }
        if (existing) existing.quantity = nextQty;
        else guestCart.push({ product_id: productId, quantity });
        luuTrangThaiKhachVangLai();
        capNhatSoLuongGioHang();
        tuDongTickChonSanPhamVuaThem('g_' + productId, isBuyNow);
    }

    if (isBuyNow) {
        moGioHangVaThanhToan();
    } else {
        hienThongBaoNhayThemGio({
            title: '🛒 Đã thêm vào giỏ hàng!',
            message: `<b>${prod.product_name}</b> (x${quantity}) — ${vnd(prod.price * quantity)}`,
            imageUrl: prod.image_url,
            showCartBtn: true,
            durationMs: 4200
        });
    }
}

/** [CHỨC NĂNG] Tự động đánh dấu chọn sản phẩm vừa thêm vào giỏ (hỗ trợ mua tách đơn giống Shopee) */
function tuDongTickChonSanPhamVuaThem(addedKey, isBuyNow) {
    const allItems = layDanhSachGioHangHienTai();
    if (isBuyNow && addedKey) {
        selectedCartKeys.clear();
        uncheckedCartKeys.clear();
        allItems.forEach(item => {
            if (item.key === addedKey) selectedCartKeys.add(item.key);
            else uncheckedCartKeys.add(item.key);
        });
    } else if (addedKey) {
        uncheckedCartKeys.delete(addedKey);
        selectedCartKeys.add(addedKey);
    }
}

/** [CHỨC NĂNG] Đồng bộ trạng thái checkbox các món được chọn thanh toán trong giỏ hàng */
function dongBoDanhSachTickGioHang() {
    const items = layDanhSachGioHangHienTai();
    const valid = new Set(items.map(i => i.key));
    selectedCartKeys.forEach(k => { if (!valid.has(k)) selectedCartKeys.delete(k); });
    uncheckedCartKeys.forEach(k => { if (!valid.has(k)) uncheckedCartKeys.delete(k); });
    items.forEach(i => { if (!uncheckedCartKeys.has(i.key)) selectedCartKeys.add(i.key); });
    return items;
}

/** [CHỨC NĂNG] Mở hộp thoại Giỏ hàng & Thanh toán (hỗ trợ tách đơn và áp dụng Voucher) */
function moGioHangVaThanhToan() {
    hienThiNoiDungGioHang();
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalCart')).show();
}

/** [CHỨC NĂNG] Tick chọn hoặc bỏ chọn 1 món hàng trong giỏ để thanh toán tách đơn */
function batTatChonMonTrongGio(key, checked) {
    if (checked) { uncheckedCartKeys.delete(key); selectedCartKeys.add(key); }
    else { selectedCartKeys.delete(key); uncheckedCartKeys.add(key); }
    hienThiNoiDungGioHang();
}

/** [CHỨC NĂNG] Chọn hoặc bỏ chọn toàn bộ sản phẩm trong giỏ hàng */
function chonTatCaMonTrongGio(checked) {
    const items = layDanhSachGioHangHienTai();
    selectedCartKeys.clear();
    uncheckedCartKeys.clear();
    items.forEach(i => { if (checked) selectedCartKeys.add(i.key); else uncheckedCartKeys.add(i.key); });
    hienThiNoiDungGioHang();
}

/** [CHỨC NĂNG] Cập nhật số lượng sản phẩm trong giỏ hàng (SQL: UPDATE cart_items) */
async function capNhatSoLuongTrongGio(itemKey, delta) {
    const items = layDanhSachGioHangHienTai();
    const item = items.find(i => i.key === itemKey);
    if (!item) return;
    const newQty = item.quantity + delta;
    if (newQty > item.stock_quantity) {
        return hienThongBaoNhayThemGio({ title: 'Đạt giới hạn tồn kho', message: `Chỉ còn ${item.stock_quantity} máy trong kho.`, isError: true });
    }
    if (currentUser) {
        if (newQty <= 0) await fetch(`/api/app/cart/${item.cart_id}`, { method: 'DELETE' });
        else await fetch(`/api/app/cart/${item.cart_id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ quantity: newQty }) });
        await taiDuLieuCuaHangWeb();
    } else {
        if (newQty <= 0) guestCart = guestCart.filter(g => g.product_id !== item.product_id);
        else {
            const g = guestCart.find(x => x.product_id === item.product_id);
            if (g) g.quantity = newQty;
        }
        luuTrangThaiKhachVangLai();
        capNhatSoLuongGioHang();
    }
    hienThiNoiDungGioHang();
}

/** [CHỨC NĂNG] Xóa các sản phẩm đã tick khỏi giỏ hàng (SQL: DELETE FROM cart_items) */
async function xoaCacMonDaChonTrongGio() {
    const items = layDanhSachGioHangHienTai().filter(i => selectedCartKeys.has(i.key));
    if (items.length === 0) return;
    if (currentUser) {
        for (const it of items) await fetch(`/api/app/cart/${it.cart_id}`, { method: 'DELETE' });
        await taiDuLieuCuaHangWeb();
    } else {
        const rmPids = new Set(items.map(i => i.product_id));
        guestCart = guestCart.filter(g => !rmPids.has(g.product_id));
        luuTrangThaiKhachVangLai();
        capNhatSoLuongGioHang();
    }
    items.forEach(i => { selectedCartKeys.delete(i.key); uncheckedCartKeys.delete(i.key); });
    hienThiNoiDungGioHang();
}

/** [CHỨC NĂNG] Tính toán xem trước mức giảm giá Voucher hợp lệ cho các món đang tick chọn */
function tinhTamTinhGiamGiaVoucher(promo, selectedItems) {
    const subtotal = selectedItems.reduce((s, i) => s + i.price * i.quantity, 0);
    if (!promo) return { ok: true, discount: 0, msg: 'Chọn Voucher không điều kiện, theo tổng đơn, theo sản phẩm hoặc combo số lượng.' };
    if (subtotal === 0) return { ok: false, discount: 0, msg: `Đã chọn ${promo.promo_code} (-${promo.discount_percent}%). Tích sản phẩm bên trái để áp dụng.` };

    const pct = Number(promo.discount_percent) || 0;
    const pType = (promo.promo_type || (Number(promo.min_order_value) > 0 ? 'ORDER_TOTAL' : 'NO_CONDITION')).toUpperCase();
    const minVal = Number(promo.min_order_value) || 0;
    const minQty = Math.max(1, Number(promo.min_qty) || 1);

    if (pType === 'COMBO_QTY') {
        const totalQty = selectedItems.reduce((s, i) => s + i.quantity, 0);
        if (totalQty < minQty) {
            return { ok: false, discount: 0, msg: `Mã ${promo.promo_code} yêu cầu mua gộp từ ${minQty} sản phẩm (hiện chọn ${totalQty} SP).` };
        }
        const disc = Math.round(subtotal * pct / 100);
        return { ok: true, discount: disc, msg: `✓ Đủ combo >= ${minQty} sản phẩm: Giảm ${vnd(disc)}` };
    }

    if (pType === 'PRODUCT') {
        const tPid = Number(promo.target_product_id) || 0;
        const tCat = (promo.target_category || '').toLowerCase();
        const detailSet = Array.isArray(promo.details) && promo.details.length > 0 ? new Set(promo.details.map(d => Number(d.product_id))) : null;
        const matched = selectedItems.filter(i => {
            if (tPid > 0) return i.product_id === tPid;
            if (tCat) return (i.category || '').toLowerCase() === tCat;
            if (detailSet && detailSet.size > 0) return detailSet.has(Number(i.product_id));
            return true;
        });
        if (matched.length === 0) {
            return { ok: false, discount: 0, msg: `Mã ${promo.promo_code} chỉ áp dụng cho ${promo.target_product_name || promo.target_category || 'sản phẩm chỉ định'}.` };
        }
        const eligSum = matched.reduce((s, i) => s + i.price * i.quantity, 0);
        const disc = Math.round(eligSum * pct / 100);
        return { ok: true, discount: disc, msg: `✓ Giảm ${pct}% riêng cho ${promo.target_product_name || promo.target_category || 'SP ưu đãi'}: -${vnd(disc)}` };
    }
    if (pType === 'ORDER_TOTAL' || minVal > 0) {
        if (subtotal < minVal) {
            return { ok: false, discount: 0, msg: `Mã ${promo.promo_code} cần tổng đơn từ ${vnd(minVal)} (còn thiếu ${vnd(minVal - subtotal)}).` };
        }
        const disc = Math.round(subtotal * pct / 100);
        return { ok: true, discount: disc, msg: `✓ Đủ điều kiện đơn >= ${vnd(minVal)}: Giảm ${vnd(disc)}` };
    }
    const disc = Math.round(subtotal * pct / 100);
    return { ok: true, discount: disc, msg: `✓ Voucher không điều kiện ${promo.promo_code}: Giảm ${vnd(disc)}` };
}

/** [CHỨC NĂNG] Chọn mã Voucher áp dụng khi thanh toán và cập nhật lại số tiền thực trả */
function chonMaVoucherThanhToan(code) {
    selectedVoucherCode = code || '';
    hienThiKhoVoucherTrangChu();
    hienThiNoiDungGioHang();
}

/** [CHỨC NĂNG] Dựng giao diện danh sách món hàng, tổng tiền gốc, trừ Voucher và thực phải trả */
function hienThiNoiDungGioHang() {
    const items = dongBoDanhSachTickGioHang();
    const listEl = document.getElementById('cartItemsList');
    const toolbar = document.getElementById('cartSelectToolbar');
    const chkBox = document.getElementById('checkoutPanelBox');

    if (items.length === 0) {
        toolbar.style.setProperty('display', 'none', 'important');
        chkBox.style.opacity = '0.6';
        listEl.innerHTML = `
    <div class="text-center py-5 border rounded-4 bg-light">
        <i class="fa-solid fa-cart-shopping fa-3x text-muted mb-2"></i>
        <h6 class="fw-bold">Giỏ hàng đang trống</h6>
        <p class="small text-muted mb-3">Bạn có thể thêm sản phẩm và đặt hàng ngay mà không cần đăng nhập!</p>
        <button class="btn btn-success btn-sm rounded-pill px-4 fw-bold" data-bs-dismiss="modal">Tiếp tục mua sắm</button>
    </div>`;
    } else {
        toolbar.style.setProperty('display', 'flex', 'important');
        chkBox.style.opacity = '1';
        const selectedItems = items.filter(i => selectedCartKeys.has(i.key));
        document.getElementById('chkCartSelectAll').checked = selectedItems.length === items.length;
        document.getElementById('lblCartSelectAll').innerText = `Chọn tất cả (${selectedItems.length}/${items.length} sản phẩm)`;

        listEl.innerHTML = items.map(item => {
            const checked = selectedCartKeys.has(item.key);
            return `
        <div class="cart-row-card ${checked ? 'selected' : ''} d-flex align-items-center justify-content-between gap-2">
            <div class="d-flex align-items-center gap-2 overflow-hidden">
                <input type="checkbox" class="form-check-input mt-0 flex-shrink-0" ${checked ? 'checked' : ''} onchange="batTatChonMonTrongGio('${item.key}', this.checked)">
                <img src="${safeImgUrl(item.image_url)}" style="width:52px;height:52px;object-fit:contain;" class="rounded border bg-white p-1 flex-shrink-0">
                <div class="overflow-hidden">
                    <div class="fw-bold small text-truncate">${item.product_name}</div>
                    <div class="small text-muted">${item.category} • Đơn giá: <b class="text-danger">${vnd(item.price)}</b></div>
                </div>
            </div>
            <div class="d-flex align-items-center gap-2 flex-shrink-0">
                <div class="input-group input-group-sm" style="width:86px;">
                    <button class="btn btn-outline-secondary px-2 py-0" onclick="capNhatSoLuongTrongGio('${item.key}', -1)">−</button>
                    <input type="text" class="form-control text-center px-0 py-0 fw-bold" value="${item.quantity}" readonly>
                    <button class="btn btn-outline-secondary px-2 py-0" onclick="capNhatSoLuongTrongGio('${item.key}', 1)">+</button>
                </div>
                <div class="fw-bold text-danger text-end" style="min-width:95px;font-size:0.84rem;">${vnd(item.price * item.quantity)}</div>
                <button class="btn btn-outline-danger btn-sm py-0 px-2" onclick="capNhatSoLuongTrongGio('${item.key}', -${item.quantity})"><i class="fa-solid fa-xmark"></i></button>
            </div>
        </div>`;
        }).join('');
    }

    // Trạng thái khách đăng nhập vs khách đặt nhanh
    const modeTag = document.getElementById('lblCheckoutModeTag');
    const savedAddrWrap = document.getElementById('savedAddressWrap');
    if (currentUser) {
        modeTag.innerText = 'Thành viên: ' + currentUser.full_name;
        if (!document.getElementById('chkCustName').value) document.getElementById('chkCustName').value = currentUser.full_name || '';
        if (!document.getElementById('chkCustPhone').value) document.getElementById('chkCustPhone').value = currentUser.phone || '';
        savedAddrWrap.style.display = cachedAddresses.length > 0 ? 'block' : 'none';
        const addrSel = document.getElementById('cartAddressSelect');
        if (document.activeElement !== addrSel) {
            addrSel.innerHTML = cachedAddresses.map(a => `<option value="${a.shipping_address}">[${a.label || 'Địa chỉ'}] ${a.recipient_name} (${a.phone}) - ${a.shipping_address}</option>`).join('');
        }
    } else {
        modeTag.innerText = 'Đặt nhanh không cần đăng nhập';
        savedAddrWrap.style.display = 'none';
    }

    // Voucher 3 loại (đồng bộ theo selectedVoucherCode, không bao giờ tự reset về SALE10)
    const selectedItems = items.filter(i => selectedCartKeys.has(i.key));
    const promoSel = document.getElementById('cartPromoSelect');
    if (selectedVoucherCode && !cachedPromotions.some(p => p.promo_code === selectedVoucherCode)) {
        selectedVoucherCode = '';
    }
    if (document.activeElement !== promoSel) {
        const gOrder = cachedPromotions.filter(p => layNhanKieuVoucher(p).key === 'ORDER_TOTAL');
        const gProd = cachedPromotions.filter(p => layNhanKieuVoucher(p).key === 'PRODUCT');
        const gCombo = cachedPromotions.filter(p => ['COMBO_QTY', 'NO_CONDITION'].includes(layNhanKieuVoucher(p).key));
        const renderOptGroup = (label, arr) => {
            if (arr.length === 0) return '';
            return `<optgroup label="${label}">` + arr.map(pr => {
                const meta = layNhanKieuVoucher(pr);
                const ev = tinhTamTinhGiamGiaVoucher(pr, selectedItems);
                return `<option value="${pr.promo_code}" ${selectedVoucherCode === pr.promo_code ? 'selected' : ''}>${pr.promo_code} (-${pr.discount_percent}%) • ${meta.badge} ${ev.ok ? '✓' : '(Chưa đủ ĐK)'}</option>`;
            }).join('') + `</optgroup>`;
        };
        const campLabel = (cachedCampaigns && cachedCampaigns[0]) ? ` [${cachedCampaigns[0].campaign_code}]` : '';
        promoSel.innerHTML = `<option value="">-- Không áp dụng Voucher${campLabel} --</option>` +
            renderOptGroup('Kiểu 1: Theo Tổng tiền đơn hàng', gOrder) +
            renderOptGroup('Kiểu 2: Theo Sản phẩm / Danh mục', gProd) +
            renderOptGroup('Kiểu 3: Combo số lượng & Toàn sàn', gCombo);
    }
    document.getElementById('btnClearWebVoucher').style.display = selectedVoucherCode ? 'inline-block' : 'none';
    document.getElementById('cartQuickVoucherChips').innerHTML = cachedPromotions.map(pr => {
        const active = selectedVoucherCode === pr.promo_code;
        const ev = tinhTamTinhGiamGiaVoucher(pr, selectedItems);
        return `<button type="button" class="btn btn-sm py-0 px-2 rounded-pill ${active ? 'btn-success text-white' : (ev.ok ? 'btn-outline-success' : 'btn-outline-secondary')}" style="font-size:0.7rem;" onclick="chonMaVoucherThanhToan('${active ? '' : pr.promo_code}')">${pr.promo_code} (-${pr.discount_percent}%)</button>`;
    }).join('');

    // Tính tổng tiền
    const subtotal = selectedItems.reduce((s, i) => s + i.price * i.quantity, 0);
    const activePromo = selectedVoucherCode ? cachedPromotions.find(p => p.promo_code === selectedVoucherCode) : null;
    const evalRes = tinhTamTinhGiamGiaVoucher(activePromo, selectedItems);
    const hintEl = document.getElementById('cartVoucherHint');
    hintEl.className = 'small fw-semibold ' + (activePromo ? (evalRes.ok ? 'text-success' : 'text-danger') : 'text-muted');
    hintEl.innerText = evalRes.msg;

    document.getElementById('lblSummarySelectedCount').innerText = `${selectedItems.length}/${items.length} món`;
    document.getElementById('lblSummarySubtotal').innerText = vnd(subtotal);
    document.getElementById('lblSummaryDiscount').innerText = '-' + vnd(evalRes.discount);
    document.getElementById('lblSummaryTotal').innerText = vnd(Math.max(0, subtotal - evalRes.discount));
    const btnSub = document.getElementById('btnSubmitCheckout');
    if (!btnSub.disabled) {
        btnSub.innerText = selectedItems.length > 0
            ? `✓ Mua Hàng (${selectedItems.length} món) • Tiếp Tục Mua Sắm`
            : 'Tích chọn sản phẩm để đặt hàng';
    }
}

/** [CHỨC NĂNG] Gửi đơn đặt hàng qua API POST /api/app/checkout (SQL: INSERT orders + order_details + trừ stock_quantity) */
async function xacNhanDatHangWeb() {
    const items = dongBoDanhSachTickGioHang();
    const selectedItems = items.filter(i => selectedCartKeys.has(i.key));
    if (selectedItems.length === 0) {
        return hienThongBaoNhayThemGio({ title: 'Chưa chọn sản phẩm', message: 'Hãy tích chọn ít nhất 1 sản phẩm trong giỏ để đặt đơn!', isError: true });
    }

    const custName = document.getElementById('chkCustName').value.trim();
    const custPhone = document.getElementById('chkCustPhone').value.trim();
    const newAddr = document.getElementById('cartAddressNew').value.trim();
    const savedAddr = currentUser ? (document.getElementById('cartAddressSelect').value || '') : '';
    const finalAddr = newAddr || savedAddr;

    if (!custName || !custPhone) {
        return hienThongBaoNhayThemGio({ title: 'Thiếu thông tin người nhận', message: 'Vui lòng nhập Họ tên và Số điện thoại để shop giao hàng!', isError: true });
    }
    if (!finalAddr) {
        return hienThongBaoNhayThemGio({ title: 'Thiếu địa chỉ giao hàng', message: 'Vui lòng nhập địa chỉ nhận hàng chi tiết!', isError: true });
    }

    const btn = document.getElementById('btnSubmitCheckout');
    btn.disabled = true;
    btn.innerText = 'Đang xử lý đơn hàng...';

    try {
        const payload = {
            user_id: currentUser ? currentUser.user_id : 0,
            customer_name: custName,
            customer_phone: custPhone,
            shipping_address: finalAddr,
            promo_code: selectedVoucherCode || '',
            payment_method: document.getElementById('cartPaymentMethod').value
        };
        if (currentUser) {
            payload.selected_cart_ids = selectedItems.map(i => i.cart_id);
        } else {
            payload.guest_items = selectedItems.map(i => ({ product_id: i.product_id, quantity: i.quantity }));
        }

        const res = await fetch('/api/app/checkout', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const d = await res.json();
        if (!d.success) {
            hienThongBaoNhayThemGio({ title: 'Không thể đặt hàng', message: d.message, isError: true, durationMs: 5000 });
            return;
        }

        // Chỉ xóa đúng các sản phẩm đã đặt (giữ lại các món chưa chọn trong giỏ!)
        if (!currentUser) {
            const orderedPids = new Set(selectedItems.map(i => i.product_id));
            guestCart = guestCart.filter(g => !orderedPids.has(g.product_id));
            if (d.data?.invoiceCode && !guestOrderCodes.includes(d.data.invoiceCode)) {
                guestOrderCodes.unshift(d.data.invoiceCode);
            }
            luuTrangThaiKhachVangLai();
        }
        selectedItems.forEach(i => { selectedCartKeys.delete(i.key); uncheckedCartKeys.delete(i.key); });
        selectedVoucherCode = '';
        document.getElementById('cartAddressNew').value = '';

        bootstrap.Modal.getOrCreateInstance(document.getElementById('modalCart')).hide();
        await taiDuLieuCuaHangWeb();

        // Thông báo đặt hàng nhấp nháy & ở lại trang mua sắm (không chuyển sang chi tiết hóa đơn)
        hienThongBaoNhayThemGio({
            title: `🎉 Đặt hàng thành công #${d.data?.invoiceCode || ''}!`,
            message: d.message,
            durationMs: 5500
        });
    } finally {
        btn.disabled = false;
        hienThiNoiDungGioHang();
    }
}

/** [CHỨC NĂNG] Mở hộp thoại Lịch sử đơn mua & Tra cứu đơn hàng cho khách vãng lai */
async function moLichSuDonHangWeb() {
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalMyOrders')).show();
    await hienThiDanhSachDonHangWeb();
}

/** [CHỨC NĂNG] Tra cứu đơn hàng theo Mã hóa đơn hoặc SĐT qua API POST /api/app/guest-orders (SQL SELECT) */
async function traCuuDonKhachVangLai() {
    const kw = document.getElementById('txtGuestOrderLookup').value.trim();
    await hienThiDanhSachDonHangWeb(kw);
}

let lastRenderedWebOrders = [];

/** [CHỨC NĂNG] Tạo mẫu Hóa đơn khách hàng chuẩn A4 (Tổng gốc - Voucher = Thực thu) */
function taoMauHoaDonKhachHTML(o) {
    const rows = (o.details && o.details.length > 0)
        ? o.details.map(d => ({ name: d.product_name, qty: d.quantity, unit: d.unit_price, total: d.line_total }))
        : [{ name: o.items_summary, qty: 1, unit: o.total_amount, total: o.total_amount }];
    return `
<div style="font-family:'Segoe UI',Arial,sans-serif; padding:22px; color:#0f291e; font-size:13px;">
    <div style="text-align:center; border-bottom:2px solid #15803d; padding-bottom:10px; margin-bottom:14px;">
        <h2 style="margin:0; color:#15803d;">HÓA ĐƠN MUA HÀNG ĐIỆN MÁY VIỆT</h2>
        <div>Mã HĐ: <b>${o.invoice_code}</b> | Ngày đặt: <b>${o.created_at}</b> | MST: 0316889922</div>
    </div>
    <table style="width:100%; border-collapse:collapse; margin-bottom:12px;" border="1" bordercolor="#bbf7d0" cellpadding="6">
        <thead style="background:#ecfdf5;">
            <tr><th align="left">Món hàng</th><th align="center">SL</th><th align="right">Đơn giá</th><th align="right">Thành tiền (SL × Đơn giá)</th></tr>
        </thead>
        <tbody>
            ${rows.map(r => `<tr><td><b>${r.name}</b></td><td align="center">${r.qty}</td><td align="right">${vnd(r.unit)}</td><td align="right"><b>${vnd(r.total)}</b></td></tr>`).join('')}
        </tbody>
    </table>
    <div style="background:#f0fdf4; border:1px solid #86efac; border-radius:8px; padding:10px; margin-bottom:12px;">
        <div style="display:flex; justify-content:space-between;"><span>Cộng tổng tiền hàng:</span><b>${vnd(o.total_amount)}</b></div>
        <div style="display:flex; justify-content:space-between; color:#15803d;"><span>Trừ Voucher ${o.promo_code ? '(' + o.promo_code + ')' : ''}:</span><b>-${vnd(o.discount_amount)}</b></div>
        <div style="display:flex; justify-content:space-between; border-top:1px solid #bbf7d0; padding-top:5px; font-size:16px; color:#dc2626;"><b>THỰC THU THANH TOÁN:</b><b>${vnd(o.final_amount)}</b></div>
    </div>
    <div><b>Người nhận:</b> ${o.customer_name} | <b>Địa chỉ:</b> ${o.shipping_address}</div>
    <div><b>Thanh toán:</b> ${o.payment_method} | <b>Trạng thái:</b> ${o.status}</div>
</div>
`;
}

/** [CHỨC NĂNG] Xuất hóa đơn khách hàng ra file PDF chuẩn A4 bằng iframe + html2canvas + jsPDF (100% không trắng trang) */
async function xuatPdfHoaDonKhachWeb(orderId) {
    const o = lastRenderedWebOrders.find(x => x.order_id === orderId);
    if (!o) return;
    const html = taoMauHoaDonKhachHTML(o);

    const iframe = document.createElement('iframe');
    iframe.style.cssText = 'position:fixed;left:0;top:0;width:740px;height:1100px;opacity:1;z-index:999999;border:0;background:#ffffff;pointer-events:none;';
    document.body.appendChild(iframe);

    try {
        const doc = iframe.contentDocument || iframe.contentWindow.document;
        doc.open();
        doc.write(`<!DOCTYPE html><html lang="vi"><head><meta charset="UTF-8"></head><body style="margin:0;padding:12px;background:#ffffff;color:#0f291e;font-family:'Segoe UI',Arial,sans-serif;width:710px;box-sizing:border-box;">${html}</body></html>`);
        doc.close();
        await new Promise(r => setTimeout(r, 180));

        const JsPDFCtor = (window.jspdf && window.jspdf.jsPDF) ? window.jspdf.jsPDF : null;
        if (typeof window.html2canvas === 'function' && JsPDFCtor) {
            const canvas = await window.html2canvas(doc.body, { scale: 2, useCORS: true, logging: false, backgroundColor: '#ffffff', width: 710, windowWidth: 734, x: 0, y: 0, scrollX: 0, scrollY: 0 });
            const pdf = new JsPDFCtor({ orientation: 'portrait', unit: 'mm', format: 'a4' });
            const printW = 190;
            const printH = (canvas.height * printW) / canvas.width;
            pdf.addImage(canvas.toDataURL('image/jpeg', 0.98), 'JPEG', 10, 10, printW, Math.min(277, printH));
            pdf.save(`HoaDon_${o.invoice_code}_DienMayViet.pdf`);
            hienThongBaoNhayThemGio({ title: '📄 Xuất PDF thành công!', message: `Đã tải xuống file HoaDon_${o.invoice_code}_DienMayViet.pdf đầy đủ dữ liệu.` });
        } else {
            inHoaDonKhachWeb(orderId);
        }
    } catch (err) {
        inHoaDonKhachWeb(orderId);
    } finally {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    }
}

/** [CHỨC NĂNG] In trực tiếp hóa đơn khách hàng */
function inHoaDonKhachWeb(orderId) {
    const o = lastRenderedWebOrders.find(x => x.order_id === orderId);
    if (!o) return;
    const w = window.open('', '_blank', 'width=760,height=680');
    w.document.write(`<html><head><title>Hóa đơn ${o.invoice_code}</title></head><body>${taoMauHoaDonKhachHTML(o)}<script>window.print();<\/script></body></html>`);
    w.document.close();
}

/** [CHỨC NĂNG] Hiển thị danh sách đơn hàng đã đặt cùng trạng thái giao hàng thời gian thực */
async function hienThiDanhSachDonHangWeb(lookupKw = '') {
    const box = document.getElementById('myOrdersListContainer');
    let orders = [];
    if (currentUser && !lookupKw) {
        await taiDuLieuCuaHangWeb();
        orders = cachedMyOrders || [];
    } else {
        const codes = [...guestOrderCodes];
        let phone = '';
        if (lookupKw) {
            if (lookupKw.toUpperCase().startsWith('HD-')) codes.push(lookupKw.toUpperCase());
            else phone = lookupKw;
        }
        if (codes.length > 0 || phone) {
            const res = await fetch('/api/app/guest-orders', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ invoice_codes: codes, phone })
            });
            const d = await res.json();
            orders = d.data || [];
        }
    }
    lastRenderedWebOrders = orders;

    if (orders.length === 0) {
        box.innerHTML = `<div class="text-center text-muted py-4 small">Chưa có đơn hàng nào. Đặt hàng xong hoặc nhập SĐT/Mã hóa đơn (VD: HD-xxxx) để tra cứu!</div>`;
        return;
    }
    box.innerHTML = orders.map(o => `
<div class="p-3 mb-2 border rounded-4 bg-white">
    <div class="d-flex justify-content-between align-items-center mb-1">
        <span class="fw-bold font-monospace text-success">${o.invoice_code} <small class="text-muted fw-normal">• ${o.created_at}</small></span>
        <span class="badge rounded-pill ${o.status === 'Chờ xác nhận' ? 'bg-warning-subtle text-warning-emphasis border border-warning' : (o.status === 'Đã hủy' ? 'bg-danger-subtle text-danger' : 'bg-success-subtle text-success')}">${o.status}</span>
    </div>
    <div class="small fw-semibold text-dark">${o.items_summary}</div>
    <div class="small text-muted mt-1"><i class="fa-solid fa-location-dot text-danger me-1"></i>${o.shipping_address}</div>
    <div class="d-flex justify-content-between align-items-center mt-2 pt-2 border-top flex-wrap gap-2">
        <span class="small text-muted">Tổng: ${vnd(o.total_amount)} • Voucher: -${vnd(o.discount_amount)}</span>
        <div class="d-flex align-items-center gap-2">
            <span class="fw-bold text-danger">Thực thu: ${vnd(o.final_amount)}</span>
            <button class="btn btn-outline-danger btn-sm py-0 px-2 rounded-pill" onclick="xuatPdfHoaDonKhachWeb(${o.order_id})"><i class="fa-solid fa-file-pdf me-1"></i>PDF</button>
            <button class="btn btn-outline-secondary btn-sm py-0 px-2 rounded-pill" onclick="inHoaDonKhachWeb(${o.order_id})"><i class="fa-solid fa-print me-1"></i>In</button>
            ${o.status === 'Chờ xác nhận' ? `<button class="btn btn-danger btn-sm py-0 px-2 rounded-pill" onclick="huyDonHangKhachWeb(${o.order_id}, '${o.invoice_code}')">Hủy đơn</button>` : ''}
        </div>
    </div>
</div>`).join('');
}

/** [CHỨC NĂNG] Hủy đơn hàng đang chờ xác nhận (SQL: UPDATE orders SET status='Đã hủy' + hoàn lại tồn kho) */
async function huyDonHangKhachWeb(orderId, invoiceCode) {
    if (!confirm(`Hủy đơn hàng #${invoiceCode}?`)) return;
    const res = await fetch(`/api/app/orders/${orderId}/cancel`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: currentUser ? currentUser.user_id : 0, invoice_code: invoiceCode })
    });
    const d = await res.json();
    hienThongBaoNhayThemGio({ title: d.success ? 'Đã hủy đơn hàng' : 'Không thể hủy', message: d.message, isError: !d.success });
    await hienThiDanhSachDonHangWeb();
}

/** [CHỨC NĂNG] Mở hộp thoại Đăng nhập / Đăng ký tài khoản khách hàng */
function moHopThoaiDangNhapWeb(tab = 'login') {
    chuyenTabDangNhapDangKyWeb(tab === 'login');
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalAuth')).show();
}
/** [CHỨC NĂNG] Chuyển đổi giữa form Đăng nhập và form Đăng ký mới */
function chuyenTabDangNhapDangKyWeb(isLogin) {
    document.getElementById('boxModalLogin').style.display = isLogin ? 'block' : 'none';
    document.getElementById('boxModalRegister').style.display = isLogin ? 'none' : 'block';
    document.getElementById('authModalTitle').innerText = isLogin ? 'Đăng Nhập Tài Khoản' : 'Đăng Ký Tài Khoản Mới';
}

document.getElementById('formStoreLogin').addEventListener('submit', async (e) => {
    e.preventDefault();
    const res = await fetch('/api/auth/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: document.getElementById('mCusUser').value, password: document.getElementById('mCusPass').value, required_role: 'Customer' })
    });
    const d = await res.json();
    if (d.success) {
        currentUser = d.user;
        sessionStorage.setItem('webCustomerSession', JSON.stringify(d.user));
        hienThiThanhTaiKhoanWeb();
        bootstrap.Modal.getOrCreateInstance(document.getElementById('modalAuth')).hide();
        await taiDuLieuCuaHangWeb();
        hienThongBaoNhayThemGio({ title: `Xin chào ${d.user.full_name}!`, message: 'Đăng nhập thành công. Chúc bạn mua sắm vui vẻ!', durationMs: 3200 });
    } else {
        document.getElementById('modalAuthAlert').innerHTML = `<div class="alert alert-danger py-2 small">${d.message}</div>`;
    }
});

document.getElementById('formStoreRegister').addEventListener('submit', async (e) => {
    e.preventDefault();
    const res = await fetch('/api/auth/register', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            username: document.getElementById('mRegUser').value,
            password: document.getElementById('mRegPass').value,
            full_name: document.getElementById('mRegFull').value,
            phone: document.getElementById('mRegPhone').value,
            address: document.getElementById('mRegAddr').value
        })
    });
    const d = await res.json();
    if (d.success) {
        document.getElementById('modalAuthAlert').innerHTML = `<div class="alert alert-success py-2 small">${d.message}</div>`;
        chuyenTabDangNhapDangKyWeb(true);
    } else {
        document.getElementById('modalAuthAlert').innerHTML = `<div class="alert alert-danger py-2 small">${d.message}</div>`;
    }
});

kiemTraPhienDangNhapKhach();
taiDuLieuCuaHangWeb();
setInterval(taiDuLieuCuaHangWeb, 5000);
