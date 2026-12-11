/**
 * ======================================================================================
 * FILE JAVASCRIPT RIÊNG CHO MOBILE WEB APP KHÁCH HÀNG (ĐIỆN MÁY VIỆT)
 * Đường dẫn: public/js/app.js (được nhúng vào public/app.html)
 * --------------------------------------------------------------------------------------
 * CÁC CHỨC NĂNG CHÍNH:
 *  1. Đồng bộ thời gian thực với API /api/app/data & SQLite database_cnpm.db
 *  2. Đặt hàng nhanh (cả Khách vãng lai & Thành viên), tách đơn, áp dụng Voucher
 *  3. Thông báo đơn hàng nhấp nháy, theo dõi trạng thái đơn, xuất PDF hóa đơn A4
 * ======================================================================================
 */

const vnd = (n) => Number(n || 0).toLocaleString('vi-VN') + ' ₫';

let currentAppUser = null;
let cachedAppProducts = [];
let cachedAppCart = [];
let cachedAppAddresses = [];
let cachedAppPromotions = [];
let cachedAppOrders = [];
let cachedAppNotifs = [];
let cachedAppReviews = [];
let activeCategory = '';
let currentDetailProduct = null;
let selectedVoucherCode = '';
let selectedAppCartIds = new Set();
let uncheckedAppCartIds = new Set();
let mobGuestCart = JSON.parse(localStorage.getItem('dmv_mob_guest_cart') || '[]');
let mobGuestOrderCodes = JSON.parse(localStorage.getItem('dmv_mob_guest_orders') || '[]');
let nextMobGuestId = -1;
let lastTopNotifId = null;

/** [CHỨC NĂNG] Lưu giỏ hàng & mã đơn của khách vãng lai trên Mobile App vào localStorage */
function luuTrangThaiKhachApp() {
    localStorage.setItem('dmv_mob_guest_cart', JSON.stringify(mobGuestCart));
    localStorage.setItem('dmv_mob_guest_orders', JSON.stringify(mobGuestOrderCodes));
}
let wishlistIds = JSON.parse(localStorage.getItem('tech_wishlist') || '[]');

window.addEventListener('DOMContentLoaded', () => {
    kiemTraPhienDangNhapApp();
    taiDuLieuMobileApp();
    setInterval(taiDuLieuMobileApp, 4000);
});

/** [CHỨC NĂNG] Hiển thị banner thông báo nhấp nháy trên Mobile App khi thêm giỏ/đặt hàng */
function hienBannerThongBaoApp(title, msg, isError = false, showCartShortcut = false) {
    const container = document.getElementById('appOrderToastContainer');
    const div = document.createElement('div');
    div.className = 'app-order-toast pulse-blink';
    if (isError) div.style.borderLeftColor = '#ef4444';
    div.innerHTML = `
<div class="d-flex justify-content-between align-items-start mb-1">
    <strong class="text-white"><i class="fa-solid ${isError ? 'fa-circle-exclamation text-danger' : 'fa-bell text-warning'} me-1"></i>${title}</strong>
    <button type="button" class="btn-close btn-close-white" style="font-size:0.6rem;" onclick="this.parentElement.parentElement.remove()"></button>
</div>
<div class="text-light opacity-90">${msg}</div>
${showCartShortcut && !isError ? `<div class="mt-2"><button class="btn btn-warning btn-sm py-0 px-2 fw-bold" style="font-size:0.72rem;" onclick="this.closest('.app-order-toast').remove(); chuyenTabDieuHuongApp('cart');">🛒 Xem giỏ hàng</button></div>` : ''}
<div class="app-toast-bar"></div>
`;
    container.appendChild(div);
    setTimeout(() => {
        if (div.parentElement) div.remove();
    }, 4200);
}

// 1. PHÂN QUYỀN & SESSION KHÁCH HÀNG
/** [CHỨC NĂNG] Kiểm tra phiên đăng nhập khách hàng trên Mobile App */
function kiemTraPhienDangNhapApp() {
    const stored = sessionStorage.getItem('customerSession');
    if (stored) {
        try {
            const parsed = JSON.parse(stored);
            if (parsed && parsed.role === 'Customer') {
                currentAppUser = parsed;
            } else {
                currentAppUser = null;
            }
        } catch (e) {
            currentAppUser = null;
        }
    } else {
        currentAppUser = null;
    }

    hienThiThanhTaiKhoanApp();
    hienThiTabTaiKhoanApp();
}

/** [CHỨC NĂNG] Hiển thị trạng thái tài khoản trên thanh tiêu đề Mobile App */
function hienThiThanhTaiKhoanApp() {
    const container = document.getElementById('headerAuthContainer');
    if (currentAppUser) {
        container.innerHTML = `
    <div class="d-flex align-items-center gap-1" style="cursor:pointer;" onclick="chuyenTabDieuHuongApp('account')">
        <i class="fa-solid fa-circle-user text-primary fs-5"></i>
        <span class="text-dark small fw-semibold text-truncate" style="max-width:85px;">${currentAppUser.full_name}</span>
    </div>`;
    } else {
        container.innerHTML = `
    <button class="btn btn-primary btn-sm py-1 px-2 fw-semibold" style="font-size:0.74rem;" onclick="moHopThoaiDangNhapApp('login')">
        Đăng nhập
    </button>`;
    }
}

/** [CHỨC NĂNG] Hiển thị hồ sơ cá nhân hoặc nút đăng nhập tại tab Tài khoản */
function hienThiTabTaiKhoanApp() {
    const guestView = document.getElementById('accountGuestView');
    const loggedView = document.getElementById('accountLoggedInView');
    const cartGuest = document.getElementById('cartNotLoggedIn');
    const addrGuest = document.getElementById('addrNotLoggedIn');
    const ordersGuest = document.getElementById('ordersNotLoggedIn');
    const checkoutSec = document.getElementById('boxCheckoutSection');
    const addAddrForm = document.getElementById('boxAddAddressForm');

    if (currentAppUser) {
        if (guestView) guestView.style.display = 'none';
        if (loggedView) loggedView.style.display = 'block';
        if (cartGuest) cartGuest.style.display = 'none';
        if (addrGuest) addrGuest.style.display = 'none';
        if (ordersGuest) ordersGuest.style.display = 'none';
        if (addAddrForm) addAddrForm.style.display = 'block';

        document.getElementById('profFullName').innerText = currentAppUser.full_name;
        document.getElementById('profUsername').innerText = '@' + currentAppUser.username;
        document.getElementById('profEditName').value = currentAppUser.full_name;
        document.getElementById('profEditPhone').value = currentAppUser.phone || '';
        document.getElementById('adNewName').value = currentAppUser.full_name;
        document.getElementById('adNewPhone').value = currentAppUser.phone || '';
    } else {
        if (guestView) guestView.style.display = 'block';
        if (loggedView) loggedView.style.display = 'none';
        if (cartGuest) cartGuest.style.display = 'none';
        if (addrGuest) addrGuest.style.display = 'block';
        if (ordersGuest) ordersGuest.style.display = 'none';
        if (addAddrForm) addAddrForm.style.display = 'none';
    }
}

/** [CHỨC NĂNG] Đăng xuất tài khoản khách hàng trên Mobile App */
function dangXuatKhachApp() {
    sessionStorage.removeItem('customerSession');
    currentAppUser = null;
    cachedAppCart = [];
    selectedAppCartIds.clear();
    uncheckedAppCartIds.clear();
    selectedVoucherCode = '';
    cachedAppAddresses = [];
    cachedAppOrders = [];

    document.getElementById('appBottomCartBadge').style.display = 'none';
    hienThiThanhTaiKhoanApp();
    hienThiTabTaiKhoanApp();
    hienThiManHinhGioHangApp();
    hienThiSoDiaChiApp();
    hienThiLichSuDonHangApp();
    hienThongBaoNhoApp("Đã đăng xuất tài khoản", false);
    chuyenTabDieuHuongApp('shop');
}

/** [CHỨC NĂNG] Mở hộp thoại Đăng nhập / Đăng ký trên Mobile App */
function moHopThoaiDangNhapApp(tab = 'login') {
    document.getElementById('appAuthModal').style.display = 'flex';
    document.getElementById('authAlertBox').innerHTML = '';
    chuyenTabDangNhapDangKyApp(tab);
}

/** [CHỨC NĂNG] Đóng hộp thoại Đăng nhập / Đăng ký trên Mobile App */
function dongHopThoaiDangNhapApp() {
    document.getElementById('appAuthModal').style.display = 'none';
}

/** [CHỨC NĂNG] Chuyển đổi tab Đăng nhập và Đăng ký trên Mobile App */
function chuyenTabDangNhapDangKyApp(tab) {
    if (tab === 'login') {
        document.getElementById('authModalTitle').innerText = 'ĐĂNG NHẬP';
        document.getElementById('btnTabLogin').classList.add('active');
        document.getElementById('btnTabRegister').classList.remove('active');
        document.getElementById('formCustomerLogin').style.display = 'block';
        document.getElementById('formCustomerRegister').style.display = 'none';
    } else {
        document.getElementById('authModalTitle').innerText = 'ĐĂNG KÝ TÀI KHOẢN';
        document.getElementById('btnTabRegister').classList.add('active');
        document.getElementById('btnTabLogin').classList.remove('active');
        document.getElementById('formCustomerLogin').style.display = 'none';
        document.getElementById('formCustomerRegister').style.display = 'block';
    }
}

/** [CHỨC NĂNG] Điền nhanh tài khoản khách hàng mẫu để trải nghiệm */
function dienNhanhTaiKhoanDemo() {
    document.getElementById('authLoginUser').value = 'khachhang1';
    document.getElementById('authLoginPass').value = '123456';
}

/** [CHỨC NĂNG] Gọi API POST /api/auth/login kiểm tra tài khoản trong bảng SQL users */
async function xuLyDangNhapKhachApp(e) {
    e.preventDefault();
    const u = document.getElementById('authLoginUser').value.trim();
    const p = document.getElementById('authLoginPass').value.trim();
    try {
        const res = await fetch('/api/auth/login', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: u, password: p, required_role: 'Customer' })
        });
        const d = await res.json();
        if (d.success) {
            sessionStorage.setItem('customerSession', JSON.stringify(d.user));
            currentAppUser = d.user;
            dongHopThoaiDangNhapApp();
            kiemTraPhienDangNhapApp();
            taiDuLieuMobileApp();
            hienThongBaoNhoApp(`Xin chào, ${d.user.full_name}!`, false);
        } else {
            document.getElementById('authAlertBox').innerHTML = `<div class="alert alert-danger py-1 small">${d.message}</div>`;
        }
    } catch (err) {
        document.getElementById('authAlertBox').innerHTML = `<div class="alert alert-danger py-1 small">Lỗi kết nối: ${err.message}</div>`;
    }
}

/** [CHỨC NĂNG] Gọi API POST /api/auth/register thêm khách hàng mới vào bảng SQL users */
async function xuLyDangKyKhachApp(e) {
    e.preventDefault();
    const fullName = document.getElementById('authRegFullName').value.trim();
    const username = document.getElementById('authRegUser').value.trim();
    const phone = document.getElementById('authRegPhone').value.trim();
    const password = document.getElementById('authRegPass').value.trim();

    try {
        const res = await fetch('/api/auth/register', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ full_name: fullName, username: username, phone: phone, password: password })
        });
        const d = await res.json();
        if (d.success) {
            sessionStorage.setItem('customerSession', JSON.stringify(d.user));
            currentAppUser = d.user;
            dongHopThoaiDangNhapApp();
            kiemTraPhienDangNhapApp();
            taiDuLieuMobileApp();
            hienThongBaoNhoApp("Đăng ký thành công!", false);
        } else {
            document.getElementById('authAlertBox').innerHTML = `<div class="alert alert-danger py-1 small">${d.message}</div>`;
        }
    } catch (err) {
        document.getElementById('authAlertBox').innerHTML = `<div class="alert alert-danger py-1 small">Lỗi kết nối: ${err.message}</div>`;
    }
}

// 2. NẠP DỮ LIỆU APP & KIỂM TRA THÔNG BÁO MỚI
/** [CHỨC NĂNG] Gọi API GET /api/app/data đồng bộ sản phẩm, giỏ hàng, voucher, đơn hàng từ SQLite */
async function taiDuLieuMobileApp() {
    const uid = currentAppUser ? currentAppUser.user_id : 0;
    try {
        const res = await fetch('/api/app/data/' + uid);
        const json = await res.json();
        if (!json.success) return;
        const d = json.data;

        cachedAppProducts = d.products || [];
        cachedAppCart = d.cart || [];
        cachedAppAddresses = d.addresses || [];
        cachedAppCampaigns = d.campaigns || [];
        cachedAppPromotions = d.promotions || [];
        cachedAppOrders = d.myOrders || [];
        cachedAppNotifs = d.notifications || [];
        cachedAppReviews = d.reviews || [];

        // Kiểm tra thông báo mới từ hệ thống (VD: Admin vừa bấm C1 xác nhận đơn)
        if (cachedAppNotifs.length > 0) {
            const topNotif = cachedAppNotifs[0];
            if (lastTopNotifId !== null && topNotif.notif_id > lastTopNotifId) {
                hienBannerThongBaoApp(topNotif.title, topNotif.message);
            }
            lastTopNotifId = topNotif.notif_id;
        }

        if (currentAppUser) {
            const statOrd = document.getElementById('profStatOrders');
            const statAddr = document.getElementById('profStatAddresses');
            if (statOrd) statOrd.innerText = cachedAppOrders.length;
            if (statAddr) statAddr.innerText = cachedAppAddresses.length;
        }

        // Badge giỏ hàng
        const badge = document.getElementById('appBottomCartBadge');
        if (!currentAppUser) {
            cachedAppCart = mobGuestCart.map((g, idx) => {
                const p = cachedAppProducts.find(x => x.product_id === g.product_id);
                if (!p) return null;
                if (!g.cart_id) g.cart_id = -(idx + 1);
                return {
                    cart_id: g.cart_id,
                    product_id: p.product_id,
                    product_name: p.product_name,
                    category: p.category,
                    price: p.price,
                    stock_quantity: p.stock_quantity,
                    image_url: p.image_url,
                    quantity: g.quantity
                };
            }).filter(Boolean);
        }

        const cartQtySum = (cachedAppCart || []).reduce((s, i) => s + Number(i.quantity || 1), 0);
        const cartSubSum = (cachedAppCart || []).reduce((s, i) => s + (Number(i.price || 0) * Number(i.quantity || 1)), 0);
        if (cartQtySum > 0) {
            badge.innerText = cartQtySum;
            badge.style.display = 'block';
        } else {
            badge.style.display = 'none';
        }
        const quickBar = document.getElementById('appQuickReturnCartBar');
        if (quickBar) {
            quickBar.style.display = cartQtySum > 0 ? 'block' : 'none';
            document.getElementById('appBarCartCount').innerText = cartQtySum;
            document.getElementById('appBarCartSub').innerText = vnd(cartSubSum);
        }
        const countBadge = document.getElementById('cartTotalItemsBadge');
        if (countBadge) countBadge.innerText = cachedAppCart.length;

        // Badge thông báo
        const unreadNotifs = cachedAppNotifs.filter(n => !n.is_read).length;
        const hBadge = document.getElementById('headerNotifBadge');
        const bBadge = document.getElementById('appBottomNotifBadge');
        if (unreadNotifs > 0) {
            hBadge.innerText = unreadNotifs;
            hBadge.style.display = 'inline-block';
            bBadge.innerText = unreadNotifs;
            bBadge.style.display = 'block';
        } else {
            hBadge.style.display = 'none';
            bBadge.style.display = 'none';
        }

        hienThiVoucherTrangChuApp();
        locSanPhamMobileApp();
        hienThiManHinhGioHangApp();
        hienThiManHinhThongBaoApp();
        hienThiSoDiaChiApp();
        hienThiLichSuDonHangApp();

    } catch (err) {
        console.error("Lỗi nạp dữ liệu App:", err);
    }
}

let cachedAppCampaigns = [];

// HIỂN THỊ CHƯƠNG TRÌNH KHUYẾN MÃI ĐANG DIỄN RA & 3 KIỂU VOUCHER ĐỒNG BỘ 100% TỪ ADMIN
/** [CHỨC NĂNG] Hiển thị dải Voucher thuộc Chương trình KM đang diễn ra trên Mobile App */
function hienThiVoucherTrangChuApp() {
    const strip = document.getElementById('homeVoucherStrip');
    if (!strip) return;
    if (!cachedAppPromotions || cachedAppPromotions.length === 0) {
        strip.innerHTML = '<div class="text-muted small py-2">Hiện chưa có chương trình khuyến mãi nào đang diễn ra.</div>';
        return;
    }
    strip.innerHTML = cachedAppPromotions.map(pr => {
        const pType = (pr.promo_type || (Number(pr.min_order_value) > 0 ? 'ORDER_TOTAL' : 'NO_CONDITION')).toUpperCase();
        const minVal = Number(pr.min_order_value) || 0;
        const isCond = pType !== 'NO_CONDITION';
        const groupTitle = pType === 'ORDER_TOTAL'
            ? 'Kiểu 1: Tổng tiền đơn'
            : (pType === 'PRODUCT' ? 'Kiểu 2: Sản phẩm' : 'Kiểu 3: Combo / Toàn sàn');
        const tagLabel = pType === 'ORDER_TOTAL'
            ? ('Đơn >= ' + (minVal / 1000000) + 'tr')
            : (pType === 'PRODUCT' ? (pr.target_category || 'Theo SP') : (pType === 'COMBO_QTY' ? `Combo >= ${pr.min_qty || 2} SP` : 'Toàn sàn'));
        return `
    <div class="voucher-ticket ${isCond ? 'cond' : ''}" onclick="chonNhanhVoucherApp('${pr.promo_code}')">
        <div class="text-muted fw-bold text-truncate" style="font-size:0.62rem;">${pr.campaign_code || 'CTKM'} &bull; ${groupTitle}</div>
        <div class="d-flex justify-content-between align-items-center mb-1">
            <span class="fw-bold font-monospace ${isCond ? 'text-warning-emphasis' : 'text-primary'}" style="font-size:0.82rem;">${pr.promo_code}</span>
            <span class="badge ${isCond ? 'bg-warning-subtle text-warning-emphasis border border-warning' : 'bg-success-subtle text-success border border-success'}" style="font-size:0.65rem;">
                ${tagLabel}
            </span>
        </div>
        <div class="fw-bold text-danger" style="font-size:0.8rem;">Giảm ${pr.discount_percent}%</div>
        <div class="text-muted text-truncate" style="font-size:0.68rem;">${pr.description}</div>
    </div>
`;
    }).join('');
}

/** [CHỨC NĂNG] Chọn nhanh Voucher từ màn hình chính Mobile App */
function chonNhanhVoucherApp(code) {
    selectedVoucherCode = code;
    hienBannerThongBaoApp("Đã lưu mã Voucher: " + code, "Mã giảm giá sẽ được tự động chọn trong Giỏ hàng của bạn!");
}

// 3. TÌM KIẾM NÂNG CAO (< > = & AND OR)
/** [CHỨC NĂNG] Chuẩn hóa chuỗi không dấu phục vụ tìm kiếm nâng cao trên Mobile App */
/**
 * [CHỨC NĂNG] Tìm kiếm sản phẩm trên Mobile App bằng SQL trực tiếp
 * Gọi API GET /api/admin/search/sql?entity=products&q=... (SQL: SELECT * FROM products WHERE ...)
 */
async function locSanPhamMobileApp() {
    const query = (document.getElementById('appSearchInput')?.value || '').trim();
    let filtered = [...cachedAppProducts];

    if (query !== '') {
        try {
            const res = await fetch(`/api/admin/search/sql?entity=products&q=${encodeURIComponent(query)}`);
            const json = await res.json();
            if (json && json.success && json.data && Array.isArray(json.data.rows)) {
                const idSet = new Set(json.data.rows.map(x => Number(x.product_id)));
                filtered = cachedAppProducts.filter(p => idSet.has(Number(p.product_id)));
            }
        } catch (e) {
            const kw = query.toLowerCase();
            filtered = filtered.filter(p => `${p.product_name} ${p.category} ${p.supplier_name}`.toLowerCase().includes(kw));
        }
    }

    if (activeCategory !== '') {
        filtered = filtered.filter(p => p.category === activeCategory);
    }

    const sortMode = document.getElementById('appSortSelect').value;
    if (sortMode === 'price_asc') {
        filtered = [...filtered].sort((a, b) => (a.price || 0) - (b.price || 0));
    } else if (sortMode === 'price_desc') {
        filtered = [...filtered].sort((a, b) => (b.price || 0) - (a.price || 0));
    } else if (sortMode === 'name') {
        filtered = [...filtered].sort((a, b) => a.product_name.localeCompare(b.product_name));
    }

    hienThiLuoiSanPhamApp(filtered);
}

/** [CHỨC NĂNG] Chọn danh mục thiết bị trên Mobile App */
function chonDanhMucApp(el, cat) {
    document.querySelectorAll('#catRoundContainer .category-node').forEach(c => c.classList.remove('active'));
    el.classList.add('active');
    activeCategory = cat;
    locSanPhamMobileApp();
}

/** [CHỨC NĂNG] Điền nhanh từ khóa tìm kiếm gợi ý trên Mobile App */
function dienNhanhTuKhoaApp(el, q) {
    document.querySelectorAll('.chip-container .chip-item').forEach(c => c.classList.remove('active'));
    el.classList.add('active');
    document.getElementById('appSearchInput').value = q;
    locSanPhamMobileApp();
}

/** [CHỨC NĂNG] Xóa bộ lọc tìm kiếm trên Mobile App */
function xoaTimKiemApp() {
    document.getElementById('appSearchInput').value = '';
    locSanPhamMobileApp();
}

/** [CHỨC NĂNG] Thêm/Bỏ sản phẩm yêu thích qua API POST /api/app/wishlist/toggle (SQL wishlist) */
function batTatYeuThichApp(e, productId) {
    e.stopPropagation();
    const idx = wishlistIds.indexOf(productId);
    if (idx > -1) wishlistIds.splice(idx, 1);
    else wishlistIds.push(productId);
    localStorage.setItem('tech_wishlist', JSON.stringify(wishlistIds));
    locSanPhamMobileApp();
}

// 4. LƯỚI SẢN PHẨM 2 CỘT
/** [CHỨC NĂNG] Hiển thị danh sách thẻ sản phẩm trên Mobile App */
function hienThiLuoiSanPhamApp(products) {
    const grid = document.getElementById('appProductGrid');
    if (!products || products.length === 0) {
        grid.innerHTML = `<div class="col-12 text-center text-muted py-5 small">Không có sản phẩm nào phù hợp</div>`;
        return;
    }

    grid.innerHTML = products.map(p => {
        const hasPrice = p.price > 0;
        const priceText = hasPrice ? vnd(p.price) : 'Chờ định giá';
        const oldPriceText = hasPrice ? vnd(Math.round(p.price * 1.15)) : '';
        const inStock = p.stock_quantity > 0;
        const stockText = inStock ? `Còn ${p.stock_quantity} máy` : 'Tạm hết hàng';
        const isFav = wishlistIds.includes(p.product_id);

        return `
    <div class="product-card" onclick="moManHinhChiTietSPApp(${p.product_id})">
        <button class="btn-wish ${isFav ? 'active' : ''}" onclick="batTatYeuThichApp(event, ${p.product_id})">
            <i class="fa-solid fa-heart"></i>
        </button>
        <div class="product-img-wrapper">
            <img src="${(p.image_url || '').replace('auto=format', 'fm=jpg').replace('photo-1695048133142-1a20484d2569', 'photo-1510557880182-3d4d3cba35a5')}" alt="${p.product_name}" onerror="this.src='https://images.unsplash.com/photo-1544244015-0df4b3ffc6b0?w=600&fm=jpg&fit=crop&q=80'">
        </div>
        <div class="product-info">
            <div class="product-title" title="${p.product_name}">${p.product_name}</div>
            <div class="product-price-row">
                <span class="price-current">${priceText}</span>
                ${hasPrice ? `<span class="price-old">${oldPriceText}</span>` : ''}
            </div>
            <div class="product-meta">
                <span class="text-warning"><i class="fa-solid fa-star"></i> ${p.avg_rating || '5.0'}</span> • Đã bán ${p.sold_count || 0} • ${stockText}
            </div>
            <div class="product-actions">
                <button class="btn btn-light btn-sm flex-grow-1 border py-1" style="font-size:0.74rem;" onclick="event.stopPropagation(); moManHinhChiTietSPApp(${p.product_id})">
                    Chi tiết
                </button>
                ${hasPrice && inStock ? `
                    <button class="btn btn-primary btn-sm py-1 px-2" onclick="event.stopPropagation(); themNhanhVaoGioApp(${p.product_id})" title="Thêm vào giỏ">
                        <i class="fa-solid fa-cart-plus"></i>
                    </button>
                ` : ''}
            </div>
        </div>
    </div>`;
    }).join('');
}

// 5. XEM CHI TIẾT SẢN PHẨM & ĐÁNH GIÁ
/** [CHỨC NĂNG] Mở màn hình chi tiết sản phẩm trên Mobile App */
function moManHinhChiTietSPApp(productId) {
    const product = cachedAppProducts.find(p => p.product_id === productId);
    if (!product) return;
    currentDetailProduct = product;

    document.getElementById('dtTopTitle').innerText = product.product_name;
    document.getElementById('dtName').innerText = product.product_name;
    document.getElementById('dtCategoryBadge').innerText = product.category;
    document.getElementById('dtSku').innerText = `Mã: #DMV-00${product.product_id} • Phân phối: ${product.supplier_name}`;
    document.getElementById('dtImg').src = product.image_url;
    document.getElementById('dtDesc').innerText = product.description;

    const hasPrice = product.price > 0;
    document.getElementById('dtPrice').innerText = hasPrice ? vnd(product.price) : 'Chờ định giá';
    document.getElementById('dtOldPrice').innerText = hasPrice ? vnd(Math.round(product.price * 1.15)) : '';
    document.getElementById('dtBadgeDisc').innerText = hasPrice ? '-15%' : 'Chờ giá';

    const inStock = product.stock_quantity > 0;
    document.getElementById('dtStockText').innerText = inStock ? `Tồn kho: Còn ${product.stock_quantity} máy` : 'Tình trạng: Tạm hết hàng';
    document.getElementById('dtQtyInput').value = 1;

    document.getElementById('btnDtAddToCart').disabled = !(hasPrice && inStock);
    document.getElementById('btnDtBuyNow').disabled = !(hasPrice && inStock);

    hienThiDanhGiaSPApp(product.product_id);
    document.getElementById('screenProductDetail').style.display = 'flex';
}

/** [CHỨC NĂNG] Hiển thị đánh giá sản phẩm từ bảng SQL product_reviews */
function hienThiDanhGiaSPApp(productId) {
    const list = cachedAppReviews.filter(r => r.product_id === productId);
    const box = document.getElementById('dtReviewsList');
    if (list.length === 0) {
        box.innerHTML = `<div class="small text-muted py-2">Chưa có nhận xét nào cho sản phẩm này.</div>`;
        return;
    }
    box.innerHTML = list.map(r => `
<div class="p-2 bg-white border rounded mb-1 small">
    <div class="d-flex justify-content-between">
        <strong class="text-dark">${r.customer_name}</strong>
        <span class="text-warning">${'★'.repeat(r.rating || 5)}</span>
    </div>
    <div class="text-secondary mt-1">${r.comment}</div>
</div>
`).join('');
}

/** [CHỨC NĂNG] Gửi đánh giá mới vào SQLite qua API POST /api/app/reviews */
async function guiDanhGiaSPApp() {
    if (!currentDetailProduct) return;
    const comment = document.getElementById('revComment').value.trim();
    const stars = document.getElementById('revStars').value;
    if (!comment) return alert("Vui lòng nhập nội dung nhận xét!");

    const res = await fetch('/api/app/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            product_id: currentDetailProduct.product_id,
            user_id: currentAppUser ? currentAppUser.user_id : 0,
            customer_name: currentAppUser ? currentAppUser.full_name : 'Khách mua hàng',
            rating: stars,
            comment: comment
        })
    });
    const d = await res.json();
    if (d.success) {
        document.getElementById('revComment').value = '';
        await taiDuLieuMobileApp();
        hienThiDanhGiaSPApp(currentDetailProduct.product_id);
        hienThongBaoNhoApp(d.message, false);
    }
}

/** [CHỨC NĂNG] Đóng màn hình chi tiết sản phẩm quay về trang chủ */
function dongManHinhChiTietSPApp() {
    document.getElementById('screenProductDetail').style.display = 'none';
}

/** [CHỨC NĂNG] Tăng/giảm số lượng mua trên màn hình chi tiết sản phẩm */
function tangGiamSoLuongApp(delta) {
    const input = document.getElementById('dtQtyInput');
    let val = parseInt(input.value) || 1;
    val += delta;
    if (val < 1) val = 1;
    if (currentDetailProduct && val > currentDetailProduct.stock_quantity) {
        val = currentDetailProduct.stock_quantity;
        alert(`Kho chỉ còn ${currentDetailProduct.stock_quantity} máy!`);
    }
    input.value = val;
}

/** [CHỨC NĂNG] Thêm sản phẩm từ màn hình chi tiết vào giỏ hàng */
async function themGioTuChiTietApp() {
    if (!currentDetailProduct) return;
    const qty = parseInt(document.getElementById('dtQtyInput').value) || 1;
    await thucHienThemGioApp(currentDetailProduct.product_id, qty, false);
    dongManHinhChiTietSPApp();
}

/** [CHỨC NĂNG] Mua ngay sản phẩm và chuyển thẳng sang màn hình Giỏ hàng & Thanh toán */
async function muaNgayTuChiTietApp() {
    if (!currentDetailProduct) return;
    const qty = parseInt(document.getElementById('dtQtyInput').value) || 1;
    const ok = await thucHienThemGioApp(currentDetailProduct.product_id, qty, true);
    if (ok) {
        dongManHinhChiTietSPApp();
        chuyenTabDieuHuongApp('cart');
    }
}

/** [CHỨC NĂNG] Bấm nút "+ Thêm giỏ" nhanh trên thẻ sản phẩm */
async function themNhanhVaoGioApp(productId) {
    await thucHienThemGioApp(productId, 1, false);
}

/** [CHỨC NĂNG] Gọi API POST /api/app/cart lưu vào SQLite cart_items & bật thông báo nhấp nháy */
async function thucHienThemGioApp(productId, quantity, isExclusiveBuyNow = false) {
    const prod = cachedAppProducts.find(p => p.product_id === productId);
    if (!prod || prod.price <= 0 || prod.stock_quantity <= 0) {
        hienBannerThongBaoApp("Chưa thể mua", "Sản phẩm chưa mở bán hoặc đã hết hàng.", true);
        return false;
    }

    // HỖ TRỢ THÊM GIỎ & ĐẶT HÀNG KHÔNG CẦN ĐĂNG NHẬP TRÊN MOBILE APP
    if (!currentAppUser) {
        let ex = mobGuestCart.find(g => g.product_id === productId);
        const nextQty = (ex ? ex.quantity : 0) + quantity;
        if (nextQty > prod.stock_quantity) {
            hienBannerThongBaoApp("Vượt tồn kho", `Chỉ còn ${prod.stock_quantity} máy trong kho.`, true);
            return false;
        }
        if (ex) {
            ex.quantity = nextQty;
        } else {
            ex = { cart_id: nextMobGuestId--, product_id: productId, quantity };
            mobGuestCart.push(ex);
        }
        luuTrangThaiKhachApp();
        await taiDuLieuMobileApp();
        if (isExclusiveBuyNow) {
            uncheckedAppCartIds.clear();
            selectedAppCartIds.clear();
            cachedAppCart.forEach(item => {
                if (item.cart_id === ex.cart_id) selectedAppCartIds.add(item.cart_id);
                else uncheckedAppCartIds.add(item.cart_id);
            });
        } else {
            uncheckedAppCartIds.delete(ex.cart_id);
            selectedAppCartIds.add(ex.cart_id);
            hienBannerThongBaoApp("🛒 Đã thêm vào giỏ hàng!", `${prod.product_name} (x${quantity}) — đặt hàng không cần đăng nhập!`, false, true);
        }
        hienThiManHinhGioHangApp();
        return true;
    }

    try {
        const res = await fetch('/api/app/cart', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ user_id: currentAppUser.user_id, product_id: productId, quantity: quantity })
        });
        const d = await res.json();
        if (!d.success) {
            hienBannerThongBaoApp("Không thể thêm giỏ", d.message, true);
            return false;
        }
        await taiDuLieuMobileApp();

        const addedCartId = d.data?.cart_id;
        if (addedCartId) {
            if (isExclusiveBuyNow) {
                uncheckedAppCartIds.clear();
                selectedAppCartIds.clear();
                cachedAppCart.forEach(item => {
                    if (item.cart_id === addedCartId) selectedAppCartIds.add(item.cart_id);
                    else uncheckedAppCartIds.add(item.cart_id);
                });
            } else {
                uncheckedAppCartIds.delete(addedCartId);
                selectedAppCartIds.add(addedCartId);
                hienBannerThongBaoApp("🛒 Đã thêm vào giỏ hàng!", `${prod.product_name} (x${quantity})`, false, true);
            }
            hienThiManHinhGioHangApp();
        }
        return true;
    } catch (err) {
        hienBannerThongBaoApp("Lỗi thêm giỏ", err.message, true);
        return false;
    }
}

/** [CHỨC NĂNG] Hiển thị thông báo ngắn trên Mobile App */
function hienThongBaoNhoApp(msg, isErr = false) {
    const box = document.getElementById('mobileAppAlert');
    box.innerHTML = `
<div class="alert alert-${isErr ? 'danger' : 'success'} py-2 px-3 small m-2 rounded-2 shadow-sm d-flex align-items-center justify-content-between" role="alert">
    <span><i class="fa-solid ${isErr ? 'fa-circle-exclamation' : 'fa-circle-check'} me-1"></i>${msg}</span>
    <button type="button" class="btn-close py-0" onclick="this.parentElement.remove()"></button>
</div>`;
    setTimeout(() => { if (box) box.innerHTML = ''; }, 3500);
}

// 6. GIỎ HÀNG, VOUCHER CÓ/KHÔNG ĐIỀU KIỆN & THANH TOÁN TIẾP TỤC MUA SẮM
/** [CHỨC NĂNG] Đồng bộ các món được tick thanh toán tách đơn trên Mobile App */
function dongBoTickChonGioApp() {
    const validIds = new Set((cachedAppCart || []).map(c => c.cart_id));
    selectedAppCartIds.forEach(id => { if (!validIds.has(id)) selectedAppCartIds.delete(id); });
    uncheckedAppCartIds.forEach(id => { if (!validIds.has(id)) uncheckedAppCartIds.delete(id); });
    (cachedAppCart || []).forEach(c => {
        if (!uncheckedAppCartIds.has(c.cart_id)) {
            selectedAppCartIds.add(c.cart_id);
        }
    });
}

/** [CHỨC NĂNG] Tick chọn hoặc bỏ chọn 1 món trong giỏ hàng Mobile App */
function batTatChonMonGioApp(cartId, checked) {
    if (checked) {
        uncheckedAppCartIds.delete(cartId);
        selectedAppCartIds.add(cartId);
    } else {
        selectedAppCartIds.delete(cartId);
        uncheckedAppCartIds.add(cartId);
    }
    hienThiManHinhGioHangApp();
}

/** [CHỨC NĂNG] Chọn hoặc bỏ chọn tất cả sản phẩm trong giỏ Mobile App */
function chonTatCaMonGioApp(checked) {
    selectedAppCartIds.clear();
    uncheckedAppCartIds.clear();
    (cachedAppCart || []).forEach(c => {
        if (checked) selectedAppCartIds.add(c.cart_id);
        else uncheckedAppCartIds.add(c.cart_id);
    });
    hienThiManHinhGioHangApp();
}

/** [CHỨC NĂNG] Tính toán điều kiện và số tiền giảm giá Voucher cho các món đã chọn */
function tinhGiamGiaVoucherApp(pr, selectedItems) {
    const subtotal = selectedItems.reduce((sum, item) => sum + (item.price * item.quantity), 0);
    if (!pr) return { ok: true, discount: 0, html: '' };
    const pct = Number(pr.discount_percent) || 0;
    const pType = (pr.promo_type || (Number(pr.min_order_value) > 0 ? 'ORDER_TOTAL' : 'NO_CONDITION')).toUpperCase();
    const minVal = Number(pr.min_order_value) || 0;
    const minQty = Math.max(1, Number(pr.min_qty) || 1);
    if (subtotal === 0) return { ok: false, discount: 0, html: `Đã chọn <b>${pr.promo_code}</b> (-${pct}%). Tích sản phẩm để tính giảm giá.` };
    if (pType === 'COMBO_QTY') {
        const totalQty = selectedItems.reduce((s, i) => s + Number(i.quantity || 1), 0);
        if (totalQty < minQty) return { ok: false, discount: 0, html: `<i class="fa-solid fa-triangle-exclamation me-1"></i>Mã <b>${pr.promo_code}</b> yêu cầu mua gộp từ <b>${minQty} SP</b> (hiện có ${totalQty} SP)!` };
        const disc = Math.round(subtotal * pct / 100);
        return { ok: true, discount: disc, html: `<i class="fa-solid fa-circle-check me-1"></i>Đủ Combo >= ${minQty} sản phẩm: Giảm <b>${vnd(disc)}</b>` };
    }
    if (pType === 'PRODUCT') {
        const tPid = Number(pr.target_product_id) || 0;
        const tCat = (pr.target_category || '').toLowerCase();
        const detailSet = Array.isArray(pr.details) && pr.details.length > 0 ? new Set(pr.details.map(d => Number(d.product_id))) : null;
        const matched = selectedItems.filter(i => {
            if (tPid > 0) return i.product_id === tPid;
            if (tCat) return (i.category || '').toLowerCase() === tCat;
            if (detailSet && detailSet.size > 0) return detailSet.has(Number(i.product_id));
            return true;
        });
        if (matched.length === 0) return { ok: false, discount: 0, html: `<i class="fa-solid fa-triangle-exclamation me-1"></i>Mã <b>${pr.promo_code}</b> chỉ áp dụng cho <b>${pr.target_product_name || pr.target_category || 'SP chỉ định'}</b>!` };
        const elig = matched.reduce((s, i) => s + i.price * i.quantity, 0);
        const disc = Math.round(elig * pct / 100);
        return { ok: true, discount: disc, html: `<i class="fa-solid fa-circle-check me-1"></i>Khuyến mãi theo sản phẩm: Giảm <b>${vnd(disc)}</b>` };
    }
    if (pType === 'ORDER_TOTAL' || minVal > 0) {
        if (subtotal < minVal) return { ok: false, discount: 0, html: `<i class="fa-solid fa-triangle-exclamation me-1"></i>Cần chọn thêm <b>${vnd(minVal - subtotal)}</b> (Đơn tối thiểu ${vnd(minVal)})!` };
        const disc = Math.round(subtotal * pct / 100);
        return { ok: true, discount: disc, html: `<i class="fa-solid fa-circle-check me-1"></i>Đủ điều kiện tổng đơn >= ${vnd(minVal)}: Giảm <b>${vnd(disc)}</b>` };
    }
    const disc = Math.round(subtotal * pct / 100);
    return { ok: true, discount: disc, html: `<i class="fa-solid fa-circle-check me-1"></i>Voucher không điều kiện: Giảm ngay <b>${vnd(disc)}</b>` };
}

/** [CHỨC NĂNG] Hiển thị màn hình Giỏ hàng tách đơn & Thanh toán trên Mobile App */
function hienThiManHinhGioHangApp() {
    const container = document.getElementById('appCartContainer');
    const checkoutSec = document.getElementById('boxCheckoutSection');
    if (!container) return;

    if (!cachedAppCart || cachedAppCart.length === 0) {
        container.innerHTML = `
    <div class="text-center py-5 bg-white rounded-3 border p-3">
        <i class="fa-solid fa-cart-arrow-down fa-3x text-muted mb-2"></i>
        <h6 class="fw-bold text-dark">Giỏ hàng đang trống</h6>
        <small class="text-muted d-block mb-3">Bạn có thể thêm sản phẩm và đặt hàng ngay mà không cần đăng nhập!</small>
        <button class="btn btn-primary btn-sm px-4 fw-semibold" onclick="chuyenTabDieuHuongApp('shop')">
            Tiếp Tục Mua Sắm
        </button>
    </div>`;
        if (checkoutSec) checkoutSec.style.display = 'none';
        return;
    }

    dongBoTickChonGioApp();
    if (checkoutSec) checkoutSec.style.display = 'block';
    const selectedItems = cachedAppCart.filter(item => selectedAppCartIds.has(item.cart_id));
    const allChecked = cachedAppCart.length > 0 && selectedItems.length === cachedAppCart.length;

    const modeLbl = document.getElementById('lblMobileCheckoutMode');
    const wrapSaved = document.getElementById('wrapAppSavedAddr');
    const inpName = document.getElementById('appCheckoutCustName');
    const inpPhone = document.getElementById('appCheckoutCustPhone');
    if (currentAppUser) {
        if (modeLbl) modeLbl.innerText = 'Thành viên: ' + currentAppUser.full_name;
        if (wrapSaved) wrapSaved.style.display = 'block';
        if (inpName && !inpName.value) inpName.value = currentAppUser.full_name || '';
        if (inpPhone && !inpPhone.value) inpPhone.value = currentAppUser.phone || '';
    } else {
        if (modeLbl) modeLbl.innerText = 'Đặt không cần đăng nhập';
        if (wrapSaved) wrapSaved.style.display = 'none';
    }

    const selectBarHtml = `
<div class="d-flex justify-content-between align-items-center p-2 mb-2 bg-success-subtle border border-success-subtle rounded-3">
    <label class="d-flex align-items-center gap-2 mb-0 small fw-bold text-success-emphasis" style="cursor:pointer;">
        <input type="checkbox" class="form-check-input mt-0" ${allChecked ? 'checked' : ''} onchange="chonTatCaMonGioApp(this.checked)">
        Chọn tất cả (${selectedItems.length}/${cachedAppCart.length} sản phẩm)
    </label>
    <span class="small text-muted" style="font-size:0.7rem;">Tích món muốn đặt (tách đơn)</span>
</div>`;

    container.innerHTML = selectBarHtml + cachedAppCart.map(c => {
        const isChecked = selectedAppCartIds.has(c.cart_id);
        const safeImg = (c.image_url || 'https://images.unsplash.com/photo-1544244015-0df4b3ffc6b0?w=600&fm=jpg&fit=crop&q=80').replace('auto=format', 'fm=jpg').replace('photo-1695048133142-1a20484d2569', 'photo-1510557880182-3d4d3cba35a5');
        return `
<div class="d-flex align-items-center justify-content-between p-2 mb-2 rounded-3 border ${isChecked ? 'bg-success-subtle border-success' : 'bg-white'}">
    <div class="d-flex align-items-center gap-2">
        <input type="checkbox" class="form-check-input mt-0 flex-shrink-0" ${isChecked ? 'checked' : ''} onchange="batTatChonMonGioApp(${c.cart_id}, this.checked)">
        <img src="${safeImg}" style="width:44px;height:44px;object-fit:contain;" class="rounded border bg-white p-1">
        <div>
            <div class="fw-semibold small text-dark" style="font-size:0.78rem;">${c.product_name}</div>
            <div class="text-danger small fw-bold" style="font-size:0.75rem;">${vnd(c.price)}</div>
        </div>
    </div>
    <div class="d-flex align-items-center gap-1">
        <div class="input-group input-group-sm" style="width: 78px;">
            <button class="btn btn-outline-secondary py-0 px-1" onclick="capNhatSoLuongGioApp(${c.cart_id}, ${c.quantity - 1})">-</button>
            <input type="text" class="form-control text-center py-0 px-0 fw-bold" style="font-size:0.75rem;" value="${c.quantity}" readonly>
            <button class="btn btn-outline-secondary py-0 px-1" onclick="capNhatSoLuongGioApp(${c.cart_id}, ${c.quantity + 1})">+</button>
        </div>
        <button class="btn btn-outline-danger btn-sm py-0 px-2" onclick="xoaMonKhoiGioApp(${c.cart_id})"><i class="fa-solid fa-trash" style="font-size:0.75rem;"></i></button>
    </div>
</div>`;
    }).join('');

    const addrSel = document.getElementById('appCheckoutAddrSelect');
    if (currentAppUser && document.activeElement !== addrSel) {
        const prevAddr = addrSel.value;
        if (!cachedAppAddresses || cachedAppAddresses.length === 0) {
            addrSel.innerHTML = '<option value="">-- Chưa có địa chỉ trong sổ --</option>';
        } else {
            addrSel.innerHTML = cachedAppAddresses.map(a => `
        <option value="${a.shipping_address}" ${prevAddr === a.shipping_address ? 'selected' : ''}>${a.recipient_name} - ${a.shipping_address}</option>
    `).join('');
        }
    }

    // Render danh sách Voucher 3 loại
    const promoSel = document.getElementById('appCheckoutPromoSelect');
    if (selectedVoucherCode && !cachedAppPromotions.some(p => p.promo_code === selectedVoucherCode)) {
        selectedVoucherCode = '';
    }
    if (document.activeElement !== promoSel) {
        const gOrder = cachedAppPromotions.filter(p => (p.promo_type || '').toUpperCase() === 'ORDER_TOTAL');
        const gProd = cachedAppPromotions.filter(p => (p.promo_type || '').toUpperCase() === 'PRODUCT');
        const gCombo = cachedAppPromotions.filter(p => !['ORDER_TOTAL', 'PRODUCT'].includes((p.promo_type || '').toUpperCase()));
        const renderGroup = (lbl, arr) => {
            if (arr.length === 0) return '';
            return `<optgroup label="${lbl}">` + arr.map(pr => {
                const ev = tinhGiamGiaVoucherApp(pr, selectedItems);
                const pType = (pr.promo_type || (Number(pr.min_order_value) > 0 ? 'ORDER_TOTAL' : 'NO_CONDITION')).toUpperCase();
                const condText = pType === 'PRODUCT'
                    ? (pr.target_product_name || pr.target_category || 'Theo SP')
                    : (pType === 'ORDER_TOTAL' ? `Đơn từ ${vnd(pr.min_order_value)}` : (pType === 'COMBO_QTY' ? `Combo >= ${pr.min_qty || 2} SP` : 'Toàn sàn'));
                return `<option value="${pr.promo_code}" ${selectedVoucherCode === pr.promo_code ? 'selected' : ''}>${pr.promo_code} (-${pr.discount_percent}%) - ${condText} (${ev.ok ? 'Đủ ĐK' : 'Chưa đủ'})</option>`;
            }).join('') + `</optgroup>`;
        };
        const campCode = (cachedAppCampaigns && cachedAppCampaigns[0]) ? ` [${cachedAppCampaigns[0].campaign_code}]` : '';
        promoSel.innerHTML = `<option value="">-- Không áp dụng Voucher${campCode} --</option>` +
            renderGroup('Kiểu 1: Theo Tổng tiền đơn hàng', gOrder) +
            renderGroup('Kiểu 2: Theo Sản phẩm / Danh mục', gProd) +
            renderGroup('Kiểu 3: Combo số lượng & Toàn sàn', gCombo);
    }

    hienThiVoucherTrongGioApp(selectedItems);
    tinhTongThanhToanApp();
}

/** [CHỨC NĂNG] Hiển thị danh sách nút chọn nhanh Voucher ngay trong giỏ hàng */
function hienThiVoucherTrongGioApp(selectedItems) {
    const wrap = document.getElementById('appQuickVouchersWrap');
    const clearBtn = document.getElementById('btnClearAppVoucher');
    if (clearBtn) clearBtn.style.display = selectedVoucherCode ? 'inline-block' : 'none';
    if (!wrap) return;
    const items = Array.isArray(selectedItems) ? selectedItems : (cachedAppCart || []).filter(item => selectedAppCartIds.has(item.cart_id));
    wrap.innerHTML = (cachedAppPromotions || []).map(pr => {
        const active = selectedVoucherCode === pr.promo_code;
        const ev = tinhGiamGiaVoucherApp(pr, items);
        const cls = active ? 'btn-success text-white' : (ev.ok ? 'btn-outline-success' : 'btn-outline-secondary');
        return `<button type="button" class="btn ${cls} btn-sm py-0 px-2" style="font-size:0.68rem;" onclick="khiDoiVoucherApp('${active ? '' : pr.promo_code}')">${pr.promo_code} (-${pr.discount_percent}%)</button>`;
    }).join('');
}

/** [CHỨC NĂNG] Cập nhật lại số tiền thực trả khi người dùng đổi mã Voucher */
function khiDoiVoucherApp(code) {
    selectedVoucherCode = code || '';
    const promoSel = document.getElementById('appCheckoutPromoSelect');
    if (promoSel) promoSel.value = selectedVoucherCode;
    const selectedItems = (cachedAppCart || []).filter(item => selectedAppCartIds.has(item.cart_id));
    hienThiVoucherTrongGioApp(selectedItems);
    tinhTongThanhToanApp();
}

/** [CHỨC NĂNG] Bỏ áp dụng mã Voucher đang chọn */
function boChonVoucherApp() {
    khiDoiVoucherApp('');
}

/** [CHỨC NĂNG] Cập nhật số lượng món hàng trong giỏ (SQL: UPDATE cart_items) */
async function capNhatSoLuongGioApp(cartId, newQty) {
    if (newQty <= 0) {
        await xoaMonKhoiGioApp(cartId);
        return;
    }
    if (cartId < 0) {
        const g = mobGuestCart.find(x => x.cart_id === cartId);
        if (g) g.quantity = newQty;
        luuTrangThaiKhachApp();
        taiDuLieuMobileApp();
        return;
    }
    await fetch('/api/app/cart/' + cartId, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ quantity: newQty })
    });
    taiDuLieuMobileApp();
}

/** [CHỨC NĂNG] Xóa 1 sản phẩm khỏi giỏ hàng (SQL: DELETE FROM cart_items) */
async function xoaMonKhoiGioApp(cartId) {
    selectedAppCartIds.delete(cartId);
    uncheckedAppCartIds.delete(cartId);
    if (cartId < 0) {
        mobGuestCart = mobGuestCart.filter(g => g.cart_id !== cartId);
        luuTrangThaiKhachApp();
        taiDuLieuMobileApp();
        return;
    }
    await fetch('/api/app/cart/' + cartId, { method: 'DELETE' });
    taiDuLieuMobileApp();
}

/** [CHỨC NĂNG] Tính tổng tiền gốc, số tiền trừ Voucher và tổng thực phải trả */
function tinhTongThanhToanApp() {
    const selectedItems = (cachedAppCart || []).filter(item => selectedAppCartIds.has(item.cart_id));
    const subtotal = selectedItems.reduce((sum, item) => sum + (item.price * item.quantity), 0);
    document.getElementById('appLblSubtotal').innerText = vnd(subtotal);

    const hintEl = document.getElementById('voucherConditionHint');
    const pr = selectedVoucherCode ? cachedAppPromotions.find(p => p.promo_code === selectedVoucherCode) : null;
    const ev = tinhGiamGiaVoucherApp(pr, selectedItems);
    if (hintEl) {
        hintEl.className = 'small mt-1 fw-semibold ' + (pr ? (ev.ok ? 'text-success' : 'text-danger') : 'text-muted');
        hintEl.innerHTML = ev.html;
    }

    document.getElementById('appLblDiscount').innerText = '-' + vnd(ev.discount);
    document.getElementById('appLblTotal').innerText = vnd(Math.max(0, subtotal - ev.discount));
    const btn = document.getElementById('btnAppCheckoutSubmit');
    if (btn && !btn.disabled) {
        btn.innerHTML = selectedItems.length > 0
            ? `<i class="fa-solid fa-check-circle me-1"></i>Mua Hàng (${selectedItems.length} món) &amp; Tiếp Tục Mua Hàng`
            : `<i class="fa-solid fa-square-check me-1"></i>Tích chọn sản phẩm để đặt hàng`;
    }
}

// THANH TOÁN KHÔNG CẦN LOGIN + TÁCH ĐƠN -> THÔNG BÁO NHẤP NHÁY -> QUAY VỀ MUA SẮM
/** [CHỨC NĂNG] Đặt hàng qua API POST /api/app/checkout (SQL: INSERT orders + order_details + trừ kho) */
async function xacNhanDatHangApp() {
    const selectedItems = (cachedAppCart || []).filter(c => selectedAppCartIds.has(c.cart_id));
    if (selectedItems.length === 0) {
        hienBannerThongBaoApp("Chưa chọn sản phẩm", "Vui lòng tích chọn ít nhất 1 sản phẩm trong giỏ để đặt đơn!", true);
        return;
    }

    const custName = (document.getElementById('appCheckoutCustName')?.value || '').trim() || (currentAppUser?.full_name || '');
    const custPhone = (document.getElementById('appCheckoutCustPhone')?.value || '').trim() || (currentAppUser?.phone || '');
    if (!custName || !custPhone) {
        hienBannerThongBaoApp("Thiếu thông tin", "Vui lòng nhập Họ tên và Số điện thoại nhận hàng!", true);
        return;
    }

    const addrSel = currentAppUser ? (document.getElementById('appCheckoutAddrSelect').value || '') : '';
    const addrNew = document.getElementById('appCheckoutAddrNew').value.trim();
    const finalAddr = addrNew !== '' ? addrNew : addrSel;

    if (!finalAddr) {
        hienBannerThongBaoApp("Thiếu địa chỉ", "Vui lòng chọn hoặc nhập địa chỉ giao hàng!", true);
        return;
    }

    const promoCode = selectedVoucherCode || '';
    const payMethod = document.getElementById('appCheckoutPayment').value;

    try {
        document.getElementById('btnAppCheckoutSubmit').disabled = true;
        document.getElementById('btnAppCheckoutSubmit').innerText = 'Đang xử lý đặt hàng...';

        const payload = {
            user_id: currentAppUser ? currentAppUser.user_id : 0,
            customer_name: custName,
            customer_phone: custPhone,
            shipping_address: finalAddr,
            promo_code: promoCode,
            payment_method: payMethod
        };
        if (currentAppUser) {
            payload.selected_cart_ids = selectedItems.map(c => c.cart_id);
        } else {
            payload.guest_items = selectedItems.map(c => ({ product_id: c.product_id, quantity: c.quantity }));
        }

        const res = await fetch('/api/app/checkout', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const d = await res.json();
        if (d.success) {
            if (!currentAppUser) {
                const placedIds = new Set(selectedItems.map(i => i.cart_id));
                mobGuestCart = mobGuestCart.filter(g => !placedIds.has(g.cart_id));
                if (d.data?.invoiceCode && !mobGuestOrderCodes.includes(d.data.invoiceCode)) {
                    mobGuestOrderCodes.unshift(d.data.invoiceCode);
                }
                luuTrangThaiKhachApp();
            }

            document.getElementById('appCheckoutAddrNew').value = '';
            selectedVoucherCode = '';
            selectedItems.forEach(c => {
                selectedAppCartIds.delete(c.cart_id);
                uncheckedAppCartIds.delete(c.cart_id);
            });

            hienBannerThongBaoApp(
                `🎉 Đặt hàng thành công #${d.data?.invoiceCode || ''}!`,
                d.message
            );

            await taiDuLieuMobileApp();
            chuyenTabDieuHuongApp('shop');
        } else {
            hienBannerThongBaoApp("Không thể áp dụng / Đặt hàng", d.message, true);
        }
    } catch (err) {
        hienBannerThongBaoApp("Lỗi kết nối", err.message, true);
    } finally {
        document.getElementById('btnAppCheckoutSubmit').disabled = false;
        tinhTongThanhToanApp();
    }
}

// 7. MÀN HÌNH THÔNG BÁO
/** [CHỨC NĂNG] Hiển thị danh sách thông báo đơn hàng từ bảng SQL notifications */
function hienThiManHinhThongBaoApp() {
    const container = document.getElementById('appNotificationsContainer');
    if (!container) return;
    if (!cachedAppNotifs || cachedAppNotifs.length === 0) {
        container.innerHTML = `<div class="text-center text-muted py-5 small bg-white rounded-3 border">Chưa có thông báo nào</div>`;
        return;
    }
    container.innerHTML = cachedAppNotifs.map(n => `
<div class="card p-3 mb-2 border rounded-3 ${!n.is_read ? 'border-primary bg-primary-subtle' : 'bg-white'}">
    <div class="d-flex justify-content-between align-items-center mb-1">
        <span class="fw-bold small text-dark"><i class="fa-solid fa-bell text-primary me-1"></i>${n.title}</span>
        <small class="text-muted" style="font-size:0.7rem;">${n.created_at || ''}</small>
    </div>
    <div class="small text-secondary">${n.message}</div>
</div>
`).join('');
}

/** [CHỨC NĂNG] Đánh dấu đã đọc thông báo khách hàng (SQL: UPDATE notifications) */
async function danhDauDaDocThongBaoApp() {
    const uid = currentAppUser ? currentAppUser.user_id : 0;
    await fetch('/api/notifications/read', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target_role: 'Customer', user_id: uid })
    });
    taiDuLieuMobileApp();
}

// 8. SỔ ĐỊA CHỈ & LỊCH SỬ ĐƠN MUA
/** [CHỨC NĂNG] Hiển thị Sổ địa chỉ giao hàng từ bảng SQL customer_addresses */
function hienThiSoDiaChiApp() {
    const container = document.getElementById('appAddressesContainer');
    if (!container) return;

    if (!currentAppUser) {
        container.innerHTML = '';
        return;
    }

    if (!cachedAppAddresses || cachedAppAddresses.length === 0) {
        container.innerHTML = `<div class="text-center text-muted py-3 small">Chưa có địa chỉ nào trong sổ</div>`;
        return;
    }
    container.innerHTML = cachedAppAddresses.map(a => `
<div class="card p-2 mb-2 border rounded-3 bg-white">
    <div class="d-flex justify-content-between align-items-start">
        <div>
            <div class="fw-semibold small text-dark"><i class="fa-solid fa-user me-1 text-primary"></i>${a.recipient_name} (${a.phone})</div>
            <small class="text-secondary d-block mt-1">${a.shipping_address}</small>
        </div>
        <button class="btn btn-outline-danger btn-sm py-0 px-2" onclick="xoaDiaChiGiaoHangApp(${a.address_id})" title="Xóa">
            <i class="fa-solid fa-trash" style="font-size:0.75rem;"></i>
        </button>
    </div>
</div>
`).join('');
}

/** [CHỨC NĂNG] Thêm địa chỉ giao hàng mới (SQL: INSERT INTO customer_addresses) */
async function themDiaChiGiaoHangApp() {
    if (!currentAppUser) {
        moHopThoaiDangNhapApp('login');
        return;
    }
    const name = document.getElementById('adNewName').value.trim();
    const phone = document.getElementById('adNewPhone').value.trim();
    const text = document.getElementById('adNewText').value.trim();
    if (!name || !phone || !text) {
        alert("Vui lòng điền đủ họ tên, SĐT và địa chỉ!");
        return;
    }
    const res = await fetch('/api/app/address', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: currentAppUser.user_id, recipient_name: name, phone: phone, shipping_address: text })
    });
    const d = await res.json();
    hienThongBaoNhoApp(d.message, !d.success);
    if (d.success) {
        document.getElementById('adNewText').value = '';
        taiDuLieuMobileApp();
    }
}

/** [CHỨC NĂNG] Xóa địa chỉ giao hàng (SQL: DELETE FROM customer_addresses) */
async function xoaDiaChiGiaoHangApp(addressId) {
    if (!confirm("Bạn có muốn xóa địa chỉ này?")) return;
    const res = await fetch(`/api/app/address/${addressId}?userId=${currentAppUser.user_id}`, { method: 'DELETE' });
    const d = await res.json();
    hienThongBaoNhoApp(d.message, !d.success);
    taiDuLieuMobileApp();
}

let lastMobileRenderedOrders = [];

/** [CHỨC NĂNG] Tra cứu đơn hàng khách vãng lai bằng mã đơn/SĐT qua SQL */
async function traCuuDonKhachVangLaiApp() {
    const kw = (document.getElementById('mobOrderLookupInput')?.value || '').trim();
    await hienThiLichSuDonHangApp(kw);
}

/** [CHỨC NĂNG] Xuất hóa đơn khách hàng thành file PDF chuẩn A4 trên Mobile App */
async function xuatPdfHoaDonApp(orderId) {
    const o = lastMobileRenderedOrders.find(x => x.order_id === orderId);
    if (!o) return;
    const rows = (o.details && o.details.length > 0)
        ? o.details.map(d => `<tr><td><b>${d.product_name}</b></td><td align="center">${d.quantity}</td><td align="right">${vnd(d.unit_price)}</td><td align="right"><b>${vnd(d.line_total)}</b></td></tr>`).join('')
        : `<tr><td><b>${o.items_summary}</b></td><td align="center">1</td><td align="right">${vnd(o.total_amount)}</td><td align="right"><b>${vnd(o.total_amount)}</b></td></tr>`;
    const html = `
<div style="font-family:'Segoe UI',Arial,sans-serif; padding:20px; color:#0f291e; font-size:12px;">
    <h3 style="margin:0 0 6px; color:#15803d; text-align:center;">HÓA ĐƠN MUA HÀNG — ĐIỆN MÁY VIỆT</h3>
    <div style="text-align:center; margin-bottom:12px;">Mã HĐ: <b>${o.invoice_code}</b> | Ngày: <b>${o.created_at}</b></div>
    <table style="width:100%; border-collapse:collapse; margin-bottom:10px;" border="1" bordercolor="#bbf7d0" cellpadding="5">
        <thead style="background:#ecfdf5;"><tr><th align="left">Sản phẩm</th><th>SL</th><th align="right">Đơn giá</th><th align="right">Thành tiền</th></tr></thead>
        <tbody>${rows}</tbody>
    </table>
    <div style="background:#f0fdf4; border:1px solid #86efac; padding:10px; border-radius:8px; margin-bottom:10px;">
        <div>Tổng tiền hàng: <b>${vnd(o.total_amount)}</b></div>
        <div style="color:#15803d;">Trừ Voucher: <b>-${vnd(o.discount_amount)}</b></div>
        <div style="color:#dc2626; font-size:15px;"><b>THỰC THU: ${vnd(o.final_amount)}</b></div>
    </div>
    <div>Khách nhận: <b>${o.customer_name}</b> — ${o.shipping_address}</div>
</div>
`;
    if (typeof html2pdf === 'undefined') {
        const w = window.open('', '_blank');
        w.document.write(html + '<script>window.print();<\/script>');
        w.document.close();
        return;
    }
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
            hienBannerThongBaoApp('📄 Xuất PDF thành công!', `Đã tải xuống HoaDon_${o.invoice_code}_DienMayViet.pdf.`);
        } else {
            const w = window.open('', '_blank');
            if (w) { w.document.write(html + '<script>window.print();<\/script>'); w.document.close(); }
        }
    } catch (err) {
        const w = window.open('', '_blank');
        if (w) { w.document.write(html + '<script>window.print();<\/script>'); w.document.close(); }
    } finally {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    }
}

/** [CHỨC NĂNG] Hiển thị lịch sử đơn hàng và trạng thái giao hàng thời gian thực */
async function hienThiLichSuDonHangApp(lookupKw = '') {
    const container = document.getElementById('appOrdersContainer');
    if (!container) return;

    let orders = [];
    if (currentAppUser && !lookupKw) {
        orders = cachedAppOrders || [];
    } else {
        const codes = [...mobGuestOrderCodes];
        let phone = '';
        if (lookupKw) {
            if (lookupKw.toUpperCase().startsWith('HD-')) codes.push(lookupKw.toUpperCase());
            else phone = lookupKw;
        }
        if (codes.length > 0 || phone) {
            try {
                const res = await fetch('/api/app/guest-orders', {
                    method: 'POST', headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ invoice_codes: codes, phone })
                });
                const d = await res.json();
                orders = d.data || [];
            } catch { }
        }
    }
    lastMobileRenderedOrders = orders;

    if (!orders || orders.length === 0) {
        container.innerHTML = `
    <div class="text-center py-5 bg-white rounded-3 border p-3">
        <i class="fa-solid fa-receipt fa-3x text-muted mb-2"></i>
        <h6 class="fw-bold text-dark">Chưa có đơn hàng nào</h6>
        <small class="text-muted d-block mb-3">Đặt hàng ngay không cần đăng nhập hoặc nhập SĐT/Mã HĐ để tra cứu.</small>
        <button class="btn btn-outline-primary btn-sm px-3 fw-semibold" onclick="chuyenTabDieuHuongApp('shop')">
            Khám Phá Sản Phẩm
        </button>
    </div>`;
        return;
    }

    container.innerHTML = orders.map(o => {
        const st = o.status || 'Chờ xác nhận';
        const canCancel = st === 'Chờ xác nhận';
        return `
    <div class="card p-3 mb-2 border rounded-3 bg-white">
        <div class="d-flex justify-content-between align-items-center mb-1">
            <span class="fw-bold text-primary font-monospace">${o.invoice_code}</span>
            <span class="badge ${st === 'Chờ xác nhận' ? 'bg-warning-subtle text-warning-emphasis border border-warning' : (st === 'Đã hủy' ? 'bg-danger-subtle text-danger border border-danger' : 'bg-success-subtle text-success border border-success')}" style="font-size:0.7rem;">
                ${st}
            </span>
        </div>
        <small class="text-muted d-block mb-1" style="font-size:0.7rem;"><i class="fa-regular fa-clock me-1"></i>${o.created_at || ''}</small>
        <div class="fw-semibold small text-dark mt-1" style="font-size:0.8rem;">${o.items_summary}</div>
        <small class="text-muted d-block mt-1" style="font-size:0.72rem;"><i class="fa-solid fa-location-dot text-danger me-1"></i>${o.shipping_address}</small>
        <div class="d-flex justify-content-between align-items-center pt-2 mt-2 border-top" style="font-size:0.75rem;">
            <span class="text-muted">Tổng: ${vnd(o.total_amount)} | KM: -${vnd(o.discount_amount)}</span>
            <span class="fw-bold text-danger fs-6">${vnd(o.final_amount)}</span>
        </div>
        <div class="mt-2 d-flex justify-content-end flex-wrap gap-1">
            <button class="btn btn-outline-danger btn-sm py-0 px-2" style="font-size:0.72rem;" onclick="xuatPdfHoaDonApp(${o.order_id})">
                <i class="fa-solid fa-file-pdf me-1"></i>PDF / In
            </button>
            ${currentAppUser ? `<button class="btn btn-outline-success btn-sm py-0 px-2" style="font-size:0.72rem;" onclick="muaLaiDonHangApp(${o.order_id})"><i class="fa-solid fa-rotate-right me-1"></i>Mua lại</button>` : ''}
            ${canCancel ? `
                <button class="btn btn-danger btn-sm py-0 px-2" style="font-size:0.72rem;" onclick="huyDonHangApp(${o.order_id}, '${o.invoice_code}')">
                    <i class="fa-solid fa-ban me-1"></i>Hủy đơn
                </button>
            ` : ''}
        </div>
    </div>
`;
    }).join('');
}

/** [CHỨC NĂNG] Mua lại toàn bộ sản phẩm của 1 đơn hàng cũ vào giỏ hàng */
async function muaLaiDonHangApp(orderId) {
    if (!currentAppUser) return;
    const res = await fetch('/api/app/orders/' + orderId + '/reorder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: currentAppUser.user_id })
    });
    const d = await res.json();
    hienThongBaoNhoApp(d.message, !d.success);
    if (d.success) {
        await taiDuLieuMobileApp();
        const readdedIds = d.data?.cart_ids || [];
        if (readdedIds.length > 0) {
            const set = new Set(readdedIds);
            selectedAppCartIds.clear();
            uncheckedAppCartIds.clear();
            cachedAppCart.forEach(item => {
                if (set.has(item.cart_id)) selectedAppCartIds.add(item.cart_id);
                else uncheckedAppCartIds.add(item.cart_id);
            });
        }
        chuyenTabDieuHuongApp('cart');
    }
}

/** [CHỨC NĂNG] Hủy đơn hàng chờ xác nhận và hoàn tồn kho về SQLite */
async function huyDonHangApp(orderId, invoiceCode = '') {
    if (!confirm("Bạn muốn hủy đơn hàng đang chờ xác nhận này?")) return;
    const res = await fetch('/api/app/orders/' + orderId + '/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: currentAppUser ? currentAppUser.user_id : 0, invoice_code: invoiceCode })
    });
    const d = await res.json();
    hienBannerThongBaoApp(d.success ? "Đã hủy đơn hàng" : "Lỗi", d.message, !d.success);
    taiDuLieuMobileApp();
}

/** [CHỨC NĂNG] Cập nhật thông tin cá nhân khách hàng (SQL: UPDATE users) */
async function capNhatHoSoKhachApp() {
    if (!currentAppUser) return;
    const name = document.getElementById('profEditName').value.trim();
    const phone = document.getElementById('profEditPhone').value.trim();
    if (!name || !phone) {
        alert("Vui lòng nhập họ tên và SĐT!");
        return;
    }
    const res = await fetch(`/api/app/profile/${currentAppUser.user_id}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ full_name: name, phone: phone })
    });
    const d = await res.json();
    hienThongBaoNhoApp(d.message, !d.success);
    if (d.success) {
        currentAppUser.full_name = name;
        currentAppUser.phone = phone;
        sessionStorage.setItem('customerSession', JSON.stringify(currentAppUser));
        kiemTraPhienDangNhapApp();
    }
}

/** [CHỨC NĂNG] Chuyển đổi giữa các tab trên thanh điều hướng đáy Mobile App */
function chuyenTabDieuHuongApp(tabName) {
    document.querySelectorAll('.app-screen-content').forEach(s => s.style.display = 'none');
    document.querySelectorAll('.bottom-nav .nav-item-btn').forEach(b => b.classList.remove('active'));
    dongManHinhChiTietSPApp();

    if (tabName === 'shop') {
        document.getElementById('tab-screen-shop').style.display = 'block';
        document.getElementById('tabBtnShop').classList.add('active');
    } else if (tabName === 'cart') {
        document.getElementById('tab-screen-cart').style.display = 'block';
        document.getElementById('tabBtnCart').classList.add('active');
        hienThiManHinhGioHangApp();
    } else if (tabName === 'notifs') {
        document.getElementById('tab-screen-notifs').style.display = 'block';
        document.getElementById('tabBtnNotifs').classList.add('active');
        danhDauDaDocThongBaoApp();
        hienThiManHinhThongBaoApp();
    } else if (tabName === 'address') {
        document.getElementById('tab-screen-address').style.display = 'block';
    } else if (tabName === 'orders') {
        document.getElementById('tab-screen-orders').style.display = 'block';
        document.getElementById('tabBtnOrders').classList.add('active');
        hienThiLichSuDonHangApp();
    } else if (tabName === 'account') {
        document.getElementById('tab-screen-account').style.display = 'block';
        document.getElementById('tabBtnAccount').classList.add('active');
        hienThiTabTaiKhoanApp();
    }
}
