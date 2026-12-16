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
let cachedWebWishlistIds = [];

// Giỏ hàng, yêu thích & mã đơn cho KHÁCH KHÔNG CẦN ĐĂNG NHẬP (lưu localStorage)
let guestCart = JSON.parse(localStorage.getItem('dmv_guest_cart') || '[]');
let guestOrderCodes = JSON.parse(localStorage.getItem('dmv_guest_orders') || '[]');
let guestWishlistIds = JSON.parse(localStorage.getItem('dmv_guest_wishlist') || '[]');
let selectedCartKeys = new Set();
let uncheckedCartKeys = new Set();
let selectedVoucherCode = '';
let activeCategory = '';
let currentDetailProduct = null;

/** [CHỨC NĂNG] Lưu giỏ hàng, yêu thích & mã đơn của khách vãng lai (không cần đăng nhập) vào localStorage */
function luuTrangThaiKhachVangLai() {
    localStorage.setItem('dmv_guest_cart', JSON.stringify(guestCart));
    localStorage.setItem('dmv_guest_orders', JSON.stringify(guestOrderCodes));
    localStorage.setItem('dmv_guest_wishlist', JSON.stringify(guestWishlistIds));
}

/** [CHỨC NĂNG] Lấy danh sách mã sản phẩm yêu thích hiện hành (SQLite nếu đã login, localStorage nếu khách lẻ) */
function layDanhSachIdYeuThichWeb() {
    return currentUser ? (cachedWebWishlistIds || []) : (guestWishlistIds || []);
}

/** [CHỨC NĂNG] Kiểm tra 1 sản phẩm có đang nằm trong Yêu thích hay không */
function laSanPhamYeuThichWeb(productId) {
    return layDanhSachIdYeuThichWeb().map(Number).includes(Number(productId));
}

/** [CHỨC NĂNG] Cập nhật số đếm badge nút Yêu thích trên Header */
function capNhatBadgeYeuThichWeb() {
    const cnt = layDanhSachIdYeuThichWeb().length;
    const badge = document.getElementById('webWishBadge');
    if (badge) {
        badge.innerText = cnt;
        badge.style.display = cnt > 0 ? 'inline-block' : 'none';
    }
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
function hienThongBaoNhayThemGio({ title, message, imageUrl = '', showCartBtn = false, orderCode = '', isError = false, durationMs = 4000 }) {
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
            </div>` : (orderCode ? `
            <div class="mt-2 d-flex gap-2">
                <button class="btn btn-success btn-sm py-0 px-2 rounded-pill fw-bold" style="font-size:0.74rem;" onclick="this.closest('.pulse-toast').remove(); moLichSuDonHangWeb('${orderCode}');">
                    <i class="fa-solid fa-file-invoice-dollar me-1"></i>Xem chi tiết hóa đơn
                </button>
                <button class="btn btn-light border btn-sm py-0 px-2 rounded-pill" style="font-size:0.74rem;" onclick="this.closest('.pulse-toast').remove();">
                    Đóng
                </button>
            </div>` : '')}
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

/** [CHỨC NĂNG] Kiểm tra phiên đăng nhập khách hàng đồng bộ với Cookie HttpOnly trên Server */
async function kiemTraPhienDangNhapKhach() {
    try {
        const res = await fetch('/api/app/session');
        const d = await res.json();
        if (d && d.authenticated && d.user && d.user.role === 'Customer') {
            currentUser = d.user;
            sessionStorage.setItem('webCustomerSession', JSON.stringify(d.user));
        } else {
            currentUser = null;
            sessionStorage.removeItem('webCustomerSession');
        }
    } catch {
        currentUser = null;
    }
    hienThiThanhTaiKhoanWeb();
}

/** [CHỨC NĂNG] Cập nhật giao diện nút Đăng nhập / Tên khách hàng trên thanh menu trên cùng */
function hienThiThanhTaiKhoanWeb() {
    const sec = document.getElementById('userAccountSection');
    if (currentUser) {
        sec.innerHTML = `
    <div class="dropdown">
        <button class="btn btn-success btn-sm rounded-pill px-3 py-2 fw-bold dropdown-toggle"
            aria-label="Tài khoản cá nhân" title="Tài khoản" data-bs-toggle="dropdown">
            <i class="fa-solid fa-circle-user me-1" aria-hidden="true"></i><span class="header-action-label">${currentUser.full_name}</span>
        </button>
        <ul class="dropdown-menu dropdown-menu-end shadow-sm">
            <li><a class="dropdown-item small fw-semibold" href="javascript:void(0)" onclick="moHopThoaiTaiKhoanWeb('profile')"><i class="fa-regular fa-id-card me-2 text-success"></i>Thông tin tài khoản &amp; MST VAT</a></li>
            <li><a class="dropdown-item small fw-semibold" href="javascript:void(0)" onclick="moHopThoaiTaiKhoanWeb('password')"><i class="fa-solid fa-key me-2 text-warning"></i>Đổi mật khẩu</a></li>
            <li><a class="dropdown-item small fw-semibold" href="javascript:void(0)" onclick="moHopThoaiTaiKhoanWeb('address')"><i class="fa-solid fa-location-dot me-2 text-primary"></i>Sổ địa chỉ giao hàng</a></li>
            <li><a class="dropdown-item small fw-semibold" href="javascript:void(0)" onclick="moSanPhamYeuThichWeb()"><i class="fa-solid fa-heart me-2 text-danger"></i>Sản phẩm yêu thích</a></li>
            <li><a class="dropdown-item small fw-semibold" href="javascript:void(0)" onclick="moLichSuDonHangWeb()"><i class="fa-solid fa-box-open me-2 text-success"></i>Đơn hàng của tôi</a></li>
            <li><hr class="dropdown-divider"></li>
            <li><a class="dropdown-item small text-danger fw-bold" href="javascript:void(0)" onclick="dangXuatKhachHang()"><i class="fa-solid fa-right-from-bracket me-2"></i>Đăng xuất (Về chế độ khách)</a></li>
        </ul>
    </div>`;
    } else {
        sec.innerHTML = `
    <button class="btn btn-outline-success btn-sm rounded-pill px-3 py-2 fw-bold" aria-label="Đăng nhập"
        title="Đăng nhập" onclick="moHopThoaiDangNhapWeb('login')">
        <i class="fa-regular fa-user me-1" aria-hidden="true"></i><span class="header-action-label">Đăng nhập</span>
    </button>`;
    }
}

/** [CHỨC NĂNG] Đăng xuất tài khoản khách hàng trên Web Mua Hàng (xóa Cookie phiên trên Server) */
async function dangXuatKhachHang() {
    try { await fetch('/api/app/logout', { method: 'POST' }); } catch { /* bỏ qua lỗi mạng khi đăng xuất */ }
    sessionStorage.removeItem('webCustomerSession');
    currentUser = null;
    cachedServerCart = [];
    cachedAddresses = [];
    cachedWebWishlistIds = [];
    cachedMyOrders = [];
    lastRenderedWebOrders = [];
    selectedWebOrderId = null;
    activeWebOrderStatusFilter = 'ALL';
    guestCart = [];
    guestOrderCodes = [];
    guestWishlistIds = [];
    luuTrangThaiKhachVangLai();
    selectedCartKeys.clear();
    uncheckedCartKeys.clear();
    selectedVoucherCode = '';

    ['chkCustName', 'chkCustPhone', 'chkCustAddr', 'txtGuestOrderLookup'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
    });
    const ordBox = document.getElementById('myOrdersListContainer');
    if (ordBox) ordBox.innerHTML = '<div class="text-center text-muted py-4 small">Bạn đang ở chế độ khách lẻ mới — chưa có đơn hàng nào.</div>';
    hienThiChiTietHoaDonBenPhaiWeb(null);
    ['modalMyOrders', 'modalWebAccount', 'modalWebWishlist'].forEach(id => {
        const el = document.getElementById(id);
        if (el) bootstrap.Modal.getInstance(el)?.hide();
    });

    hienThiThanhTaiKhoanWeb();
    capNhatBadgeYeuThichWeb();
    taiDuLieuCuaHangWeb();
    hienThongBaoNhayThemGio({ title: 'Đã đăng xuất', message: 'Bạn đã chuyển về chế độ khách lẻ hoàn toàn mới!', durationMs: 3000 });
}

let storeSnap = { products: '', promos: '', cart: '', orders: '', notifs: '' };

function dangTuongTacInputWeb() {
    const el = document.activeElement;
    return Boolean(el && ['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName));
}

/** [CHỨC NĂNG] Gọi API GET /api/app/data lấy Sản phẩm, Voucher, Giỏ hàng, Đơn hàng từ SQLite */
async function taiDuLieuCuaHangWeb(isBackground = false) {
    try {
        const uid = currentUser ? currentUser.user_id : 0;
        const guestQuery = (!uid && guestOrderCodes.length > 0) ? `?guestCodes=${encodeURIComponent(guestOrderCodes.join(','))}` : '';
        const res = await fetch(`/api/app/data/${uid}${guestQuery}`);
        if (res.status === 401 && currentUser) {
            currentUser = null;
            sessionStorage.removeItem('webCustomerSession');
            hienThiThanhTaiKhoanWeb();
            return await taiDuLieuCuaHangWeb(false);
        }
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
        cachedWebWishlistIds = d.wishlistProductIds || [];
        if (currentUser) cachedMyOrders = d.myOrders || [];
        capNhatBadgeYeuThichWeb();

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

        const snapProducts = JSON.stringify(cachedProducts);
        const snapPromos = JSON.stringify({ c: cachedCampaigns, p: cachedPromotions });
        const snapCart = JSON.stringify(cachedServerCart);
        const snapOrders = JSON.stringify(cachedMyOrders);

        // Khi đồng bộ nền (isBackground=true): CHỈ render lại phần thật sự thay đổi, KHÔNG reset form/dropdown/giỏ hàng đang mở!
        if (!isBackground || snapPromos !== storeSnap.promos) {
            storeSnap.promos = snapPromos;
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
            hienThiKhoVoucherTrangChu();
        }

        if (!isBackground || snapCart !== storeSnap.cart) {
            storeSnap.cart = snapCart;
            capNhatBadgeGioHang();
            const cartModalEl = document.getElementById('modalCart');
            if (!isBackground && cartModalEl && cartModalEl.classList.contains('show')) {
                hienThiNoiDungGioHang();
            }
        }

        if (!isBackground || (snapProducts !== storeSnap.products && !dangTuongTacInputWeb())) {
            storeSnap.products = snapProducts;
            timKiemSanPham();
        }

        if (isBackground && snapOrders !== storeSnap.orders) {
            storeSnap.orders = snapOrders;
            const ordModalEl = document.getElementById('modalMyOrders');
            if (currentUser && ordModalEl && ordModalEl.classList.contains('show') && !dangTuongTacInputWeb()) {
                lastRenderedWebOrders = cachedMyOrders;
                veDanhSachVaChiTietDonHangWeb(cachedMyOrders);
            }
        } else if (!isBackground) {
            storeSnap.orders = snapOrders;
        }
    } catch (err) {
        console.error('Lỗi tải dữ liệu cửa hàng:', err);
    }
}

/** [CHỨC NĂNG] Cập nhật số đếm badge giỏ hàng và thanh quay về Hóa đơn chọn hàng */
function capNhatBadgeGioHang() {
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

/** [CHỨC NĂNG] Đánh dấu đã đọc tất cả thông báo khách hàng (theo từng tài khoản, không ảnh hưởng người khác) */
async function danhDauDaDocThongBao() {
    await fetch('/api/notifications/read', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target_role: 'Customer', user_id: currentUser ? currentUser.user_id : 0, guest_codes: currentUser ? [] : guestOrderCodes })
    });
    await taiDuLieuCuaHangWeb();
    moThongBaoWeb();
}

let activeHomeCampaignId = 'ALL';
let vpCampaignFilter = 'ALL';
let vpTypeFilter = 'ALL';

/** [CHỨC NĂNG] Chọn Tab Chương trình Khuyến mãi ở Kho Voucher trang chủ Web */
function chonTabChuongTrinhTrangChu(campId) {
    activeHomeCampaignId = String(campId || 'ALL');
    hienThiKhoVoucherTrangChu();
}

/** [CHỨC NĂNG] Hiển thị Chương trình Khuyến mãi đang diễn ra & 3 kiểu Voucher đồng bộ từ Admin (gọn theo Tab CTKM) */
function hienThiKhoVoucherTrangChu() {
    const el = document.getElementById('homeVoucherStrip');
    const tabWrap = document.getElementById('homeCampaignTabs');
    if (!el) return;
    const topLbl = document.getElementById('lblSelectedVoucherTop');
    if (topLbl) {
        topLbl.innerHTML = selectedVoucherCode
            ? `Đang chọn sẵn: <b class="text-success">${selectedVoucherCode}</b>`
            : `${(cachedCampaigns || []).length} chương trình • ${(cachedPromotions || []).length} mã ưu đãi`;
    }

    if (tabWrap) {
        tabWrap.innerHTML = `<span class="quick-filter-pill ${activeHomeCampaignId === 'ALL' ? 'active' : ''}" onclick="chonTabChuongTrinhTrangChu('ALL')">Tất cả (${(cachedPromotions || []).length})</span>` +
            (cachedCampaigns || []).map(cp => {
                const cnt = (cachedPromotions || []).filter(p => Number(p.campaign_id) === Number(cp.campaign_id)).length;
                return `<span class="quick-filter-pill ${activeHomeCampaignId === String(cp.campaign_id) ? 'active' : ''}" onclick="chonTabChuongTrinhTrangChu('${cp.campaign_id}')"><i class="fa-solid fa-bullhorn text-success"></i> ${cp.campaign_name} (${cnt})</span>`;
            }).join('');
    }

    const listShow = activeHomeCampaignId === 'ALL'
        ? (cachedPromotions || [])
        : (cachedPromotions || []).filter(p => String(p.campaign_id) === activeHomeCampaignId);

    if (listShow.length === 0) {
        el.innerHTML = '<div class="text-muted small py-2">Hiện chưa có mã khuyến mãi nào trong chương trình này.</div>';
        return;
    }

    el.innerHTML = listShow.map(pr => {
        const meta = layNhanKieuVoucher(pr);
        const active = selectedVoucherCode === pr.promo_code;
        return `
    <div class="voucher-card ${active ? 'active' : ''}" onclick="chonVoucherTuTrangChu('${pr.promo_code}')">
        <div class="text-muted text-truncate mb-1" style="font-size:0.64rem; font-weight:700;">${pr.campaign_code || 'CTKM'} &bull; ${meta.group}</div>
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

let storeFilterLogic = 'AND';
let storeSelectedCats = new Set();

/** [CHỨC NĂNG] Bật/tắt khung Bộ lọc nâng cao trên Web Mua Hàng */
function batTatKhungLocNangCaoWeb() {
    const panel = document.getElementById('storeAdvFilterPanel');
    const btn = document.getElementById('btnToggleStoreAdv');
    if (!panel) return;
    const willOpen = panel.style.display === 'none';
    panel.style.display = willOpen ? 'block' : 'none';
    if (btn) btn.classList.toggle('open', willOpen);
}

/** [CHỨC NĂNG] Đổi chế độ ghép điều kiện lọc trên Web Mua Hàng (VÀ - AND / HOẶC - OR) */
function chonCheDoGhepLocWeb(mode) {
    storeFilterLogic = mode === 'OR' ? 'OR' : 'AND';
    document.getElementById('btnStoreLogicAnd')?.classList.toggle('active', storeFilterLogic === 'AND');
    document.getElementById('btnStoreLogicOr')?.classList.toggle('active', storeFilterLogic === 'OR');
    timKiemSanPham();
}

/** [CHỨC NĂNG] Chọn nhanh mức giá (Dưới 10tr, 10-20tr, 20-30tr, Trên 30tr) trên Web Mua Hàng */
function chonMucGiaNhanhWeb(el, minP, maxP) {
    const wasActive = el?.classList.contains('active');
    document.querySelectorAll('[data-price]').forEach(p => p.classList.remove('active'));
    const minEl = document.getElementById('storeMinPrice');
    const maxEl = document.getElementById('storeMaxPrice');
    if (wasActive) {
        if (minEl) minEl.value = '';
        if (maxEl) maxEl.value = '';
    } else {
        el?.classList.add('active');
        if (minEl) minEl.value = minP > 0 ? String(minP) : '';
        if (maxEl) maxEl.value = maxP ? String(maxP) : '';
    }
    timKiemSanPham();
}

/** [CHỨC NĂNG] Bật/tắt nhanh bộ lọc sản phẩm sẵn kho nhiều (>= 5 máy) */
function batTatLocSanKhoNhieuWeb() {
    const sel = document.getElementById('storeMinStock');
    if (!sel) return;
    sel.value = sel.value === '5' ? '' : '5';
    document.getElementById('pillQuickStock5')?.classList.toggle('active', sel.value === '5');
    timKiemSanPham();
}

/** [CHỨC NĂNG] Chọn nhanh bộ lọc kết hợp Điện thoại HOẶC Laptop (SQL OR) */
function chonNhanhDienThoaiHoacLaptopWeb() {
    const isBoth = storeSelectedCats.has('Smartphone') && storeSelectedCats.has('Laptop') && storeSelectedCats.size === 2;
    storeSelectedCats.clear();
    activeCategory = '';
    document.querySelectorAll('#categoryTabs .cat-pill').forEach((p, idx) => p.classList.toggle('active', idx === 0));
    if (!isBoth) {
        storeSelectedCats.add('Smartphone');
        storeSelectedCats.add('Laptop');
    }
    dongBoNutDanhMucNhieuWeb();
    timKiemSanPham();
}

/** [CHỨC NĂNG] Chọn nhanh bộ lọc phổ biến: Laptop có giá <= 30 triệu (SQL AND) */
function chonNhanhLaptopDuoi30Web() {
    const isAlready = storeSelectedCats.size === 1 && storeSelectedCats.has('Laptop') && document.getElementById('storeMaxPrice')?.value === '30000000';
    xoaTatCaBoLocWeb();
    if (!isAlready) {
        storeSelectedCats.add('Laptop');
        const mx = document.getElementById('storeMaxPrice');
        if (mx) mx.value = '30000000';
        dongBoNutDanhMucNhieuWeb();
        document.getElementById('pillQuickLaptopUnder30')?.classList.add('active');
        timKiemSanPham();
    }
}

/** [CHỨC NĂNG] Chọn/bỏ chọn nhiều danh mục cùng lúc trong khung lọc nâng cao (SQL OR) */
function batTatDanhMucNhieuWeb(el, cat) {
    activeCategory = '';
    document.querySelectorAll('#categoryTabs .cat-pill').forEach((p, idx) => p.classList.toggle('active', idx === 0));
    if (storeSelectedCats.has(cat)) storeSelectedCats.delete(cat);
    else storeSelectedCats.add(cat);
    dongBoNutDanhMucNhieuWeb();
    timKiemSanPham();
}

/** [CHỨC NĂNG] Đồng bộ trạng thái sáng/tắt cho các nút chọn nhiều danh mục */
function dongBoNutDanhMucNhieuWeb() {
    document.querySelectorAll('#storeMultiCatPills [data-mcat]').forEach(el => {
        el.classList.toggle('active', storeSelectedCats.has(el.getAttribute('data-mcat')));
    });
    const isPhoneLaptop = storeSelectedCats.has('Smartphone') && storeSelectedCats.has('Laptop') && storeSelectedCats.size === 2;
    document.getElementById('pillQuickPhoneOrLaptop')?.classList.toggle('active', isPhoneLaptop);
}

/** [CHỨC NĂNG] Gỡ nhanh 1 tiêu chí lọc đang bật trên Web Mua Hàng */
function goDieuKienLocWeb(type) {
    if (type === 'cats') {
        activeCategory = '';
        storeSelectedCats.clear();
        document.querySelectorAll('#categoryTabs .cat-pill').forEach((p, idx) => p.classList.toggle('active', idx === 0));
        dongBoNutDanhMucNhieuWeb();
    }
    if (type === 'price') {
        const mn = document.getElementById('storeMinPrice'); const mx = document.getElementById('storeMaxPrice');
        if (mn) mn.value = ''; if (mx) mx.value = '';
        document.querySelectorAll('[data-price]').forEach(p => p.classList.remove('active'));
    }
    if (type === 'stock') {
        const st = document.getElementById('storeMinStock');
        if (st) st.value = '';
        document.getElementById('pillQuickStock5')?.classList.remove('active');
    }
    timKiemSanPham();
}

/** [CHỨC NĂNG] Đặt lại toàn bộ bộ lọc sản phẩm trên Web Mua Hàng về mặc định */
function xoaTatCaBoLocWeb() {
    activeCategory = '';
    storeFilterLogic = 'AND';
    storeSelectedCats.clear();
    const ids = { mainSearchInput: '', storeMinPrice: '', storeMaxPrice: '', storeMinStock: '' };
    Object.entries(ids).forEach(([id, v]) => { const e = document.getElementById(id); if (e) e.value = v; });
    document.querySelectorAll('#categoryTabs .cat-pill').forEach((p, idx) => p.classList.toggle('active', idx === 0));
    document.querySelectorAll('[data-price]').forEach(p => p.classList.remove('active'));
    document.getElementById('pillQuickStock5')?.classList.remove('active');
    document.getElementById('btnStoreLogicAnd')?.classList.add('active');
    document.getElementById('btnStoreLogicOr')?.classList.remove('active');
    dongBoNutDanhMucNhieuWeb();
    timKiemSanPham();
}

/** [CHỨC NĂNG] Lọc sản phẩm theo tab danh mục trên Web Mua Hàng */
function chonTabDanhMucWeb(el, cat) {
    document.querySelectorAll('#categoryTabs .cat-pill').forEach(p => p.classList.remove('active'));
    if (el) el.classList.add('active');
    activeCategory = cat;
    storeSelectedCats.clear();
    if (cat) storeSelectedCats.add(cat);
    dongBoNutDanhMucNhieuWeb();
    timKiemSanPham();
}

/** [CHỨC NĂNG] Chọn danh mục sản phẩm theo tên cụ thể */
function chonDanhMucTheoTen(cat) {
    const pills = Array.from(document.querySelectorAll('#categoryTabs .cat-pill'));
    const matched = pills.find(p => p.innerText.includes(cat));
    chonTabDanhMucWeb(matched, cat);
    document.getElementById('storeProductGrid')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/**
 * [CHỨC NĂNG] Tìm kiếm & lọc nâng cao sản phẩm trên Web Mua Hàng bằng SQL trực tiếp
 * Gọi API GET /api/admin/search/sql?entity=products&... (SQL: SELECT * FROM products WHERE ... AND/OR)
 */
async function timKiemSanPham() {
    const raw = (document.getElementById('mainSearchInput')?.value || '').trim();
    const minPrice = (document.getElementById('storeMinPrice')?.value || '').trim();
    const maxPrice = (document.getElementById('storeMaxPrice')?.value || '').trim();
    const minStock = document.getElementById('storeMinStock')?.value || '';
    const catsArr = storeSelectedCats.size > 0 ? Array.from(storeSelectedCats) : (activeCategory ? [activeCategory] : []);

    document.getElementById('pillQuickStock5')?.classList.toggle('active', minStock === '5');

    // Cập nhật thẻ bộ lọc đang bật & số đếm
    const activeChips = [];
    if (catsArr.length > 0) activeChips.push({ k: 'cats', text: `Danh mục: ${catsArr.join(' hoặc ')}` });
    if (minPrice || maxPrice) activeChips.push({ k: 'price', text: `Giá: ${minPrice ? vnd(minPrice) : '0 ₫'} – ${maxPrice ? vnd(maxPrice) : '∞'}` });
    if (minStock) activeChips.push({ k: 'stock', text: minStock === '1' ? 'Còn hàng (> 0)' : `Tồn kho ≥ ${minStock} máy` });

    const advBadge = document.getElementById('badgeStoreAdvCount');
    if (advBadge) {
        advBadge.innerText = activeChips.length;
        advBadge.style.display = activeChips.length > 0 ? 'inline-block' : 'none';
    }
    const resetBtn = document.getElementById('btnResetStoreFilters');
    if (resetBtn) resetBtn.style.display = (activeChips.length > 0 || raw) ? 'inline-block' : 'none';

    const chipsBox = document.getElementById('storeActiveFilterChips');
    if (chipsBox) {
        if (activeChips.length > 0) {
            chipsBox.style.cssText = 'display:flex !important;';
            chipsBox.innerHTML = `<span class="small text-muted fw-bold align-self-center me-1">Đang lọc (${storeFilterLogic === 'OR' ? 'HOẶC' : 'VÀ'}):</span>` +
                activeChips.map(c => `<span class="store-active-chip">${c.text} <button type="button" onclick="goDieuKienLocWeb('${c.k}')">&times;</button></span>`).join('');
        } else {
            chipsBox.style.cssText = 'display:none !important;';
            chipsBox.innerHTML = '';
        }
    }

    let list = [...cachedProducts];
    const hasSqlFilter = raw || catsArr.length > 0 || minPrice || maxPrice || minStock;
    if (hasSqlFilter) {
        let daLocTuSQL = false;
        try {
            const qs = new URLSearchParams({
                entity: 'products',
                q: raw,
                logic: storeFilterLogic,
                categories: catsArr.join(','),
                minPrice,
                maxPrice,
                minStock
            });
            const res = await fetch(`/api/app/products/search?${qs.toString()}`);
            const json = await res.json();
            if (json && json.success && json.data && json.data.appliedFilters && Array.isArray(json.data.rows)) {
                const idSet = new Set(json.data.rows.map(x => Number(x.product_id)));
                list = cachedProducts.filter(p => idSet.has(Number(p.product_id)));
                daLocTuSQL = true;
            }
        } catch (e) { /* dự phòng bên dưới */ }

        if (!daLocTuSQL) {
            list = cachedProducts.filter(p => {
                const checks = [];
                if (catsArr.length > 0) checks.push(catsArr.some(c => c.toLowerCase() === String(p.category || '').toLowerCase()));
                if (minPrice) checks.push((Number(p.price) || 0) >= Number(minPrice));
                if (maxPrice) checks.push((Number(p.price) || 0) <= Number(maxPrice));
                if (minStock) checks.push((Number(p.stock_quantity) || 0) >= Number(minStock));
                const structOk = checks.length === 0 ? true : (storeFilterLogic === 'OR' ? checks.some(Boolean) : checks.every(Boolean));
                const kwOk = !raw || `${p.product_name} ${p.category} ${p.brand || ''} ${p.supplier_name || ''}`.toLowerCase().includes(raw.toLowerCase());
                return structOk && kwOk;
            });
        }
    }
    const sortVal = document.getElementById('sortOption')?.value || 'bestseller';
    if (sortVal === 'bestseller') list.sort((a, b) => (b.sold_count || 0) - (a.sold_count || 0));
    else if (sortVal === 'priceAsc') list.sort((a, b) => (a.price || 0) - (b.price || 0));
    else if (sortVal === 'priceDesc') list.sort((a, b) => (b.price || 0) - (a.price || 0));
    else if (sortVal === 'rating') list.sort((a, b) => (Number(b.avg_rating) || 0) - (Number(a.avg_rating) || 0) || (Number(b.review_count) || 0) - (Number(a.review_count) || 0));
    else list.sort((a, b) => b.product_id - a.product_id);

    document.getElementById('storeProductCount').innerText = `${list.length} sản phẩm`;
    const grid = document.getElementById('storeProductGrid');
    if (list.length === 0) {
        grid.innerHTML = `<div class="bg-white rounded-4 border p-5 text-center text-muted" style="grid-column:1/-1;">Không tìm thấy sản phẩm phù hợp. Hãy thử từ khóa khác!</div>`;
        return;
    }
    grid.innerHTML = list.map(p => {
        const sellable = p.price > 0 && p.stock_quantity > 0;
        const liked = laSanPhamYeuThichWeb(p.product_id);
        return `
    <div class="p-card" onclick="moChiTietSanPhamWeb(${p.product_id})">
        <div class="p-thumb">
            <button type="button" class="p-wish-btn ${liked ? 'liked' : ''}" title="${liked ? 'Bỏ yêu thích' : 'Thêm vào yêu thích'}"
                onclick="batTatYeuThichWeb(event, ${p.product_id})">
                <i class="fa-${liked ? 'solid' : 'regular'} fa-heart"></i>
            </button>
            <img src="${safeImgUrl(p.image_url)}" alt="${p.product_name}" onerror="this.src='https://images.unsplash.com/photo-1544244015-0df4b3ffc6b0?w=600&fm=jpg&fit=crop&q=80'">
        </div>
        <div class="p-body">
            <span class="badge bg-success-subtle text-success align-self-start mb-1" style="font-size:0.68rem;">${p.category}</span>
            <div class="p-title" title="${p.product_name}">${p.product_name}</div>
            <div>
                <span class="p-price">${p.price > 0 ? vnd(p.price) : 'Chờ định giá'}</span>
            </div>
            <div class="p-meta">
                ${p.review_count > 0 && p.avg_rating ? `<span class="text-warning fw-bold">★ ${p.avg_rating}</span>` : '<span class="text-secondary">Chưa có đánh giá</span>'} • Đã bán ${p.sold_count || 0} • ${p.stock_quantity > 0 ? `Còn ${p.stock_quantity}` : 'Sắp mở bán'}
            </div>
            <div class="p-actions">
                <button class="btn-add-cart" ${!sellable ? 'disabled' : ''} onclick="event.stopPropagation(); themVaoGioHang(${p.product_id}, 1, false)">
                    <i class="fa-solid fa-cart-plus me-1"></i>Thêm giỏ
                </button>
                <button class="btn-buy-now" ${!sellable ? 'disabled' : ''} onclick="event.stopPropagation(); themVaoGioHang(${p.product_id}, 1, true)">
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
    const dtRating = document.getElementById('dtRating');
    const hasRating = p.review_count > 0 && p.avg_rating;
    dtRating.classList.toggle('text-warning', !!hasRating);
    dtRating.classList.toggle('text-secondary', !hasRating);
    dtRating.innerText = hasRating ? `★ ${p.avg_rating} (${p.review_count} đánh giá)` : 'Chưa có đánh giá';
    document.getElementById('dtSold').innerText = `Đã bán ${p.sold_count || 0}`;
    document.getElementById('dtWarranty').innerText = `✓ Bảo hành ${p.warranty_months || 12} tháng`;
    const sellable = p.price > 0 && p.stock_quantity > 0;
    document.getElementById('dtStock').innerText = p.stock_quantity > 0 ? `Còn ${p.stock_quantity} sản phẩm` : 'Tạm hết hàng';
    document.getElementById('dtPrice').innerText = p.price > 0 ? vnd(p.price) : 'Chờ nhập kho định giá';
    document.getElementById('dtOldPrice').innerText = '';
    document.getElementById('dtDesc').innerText = p.description || '';
    const dtQty = document.getElementById('dtQtyInput');
    if (dtQty) {
        dtQty.value = 1;
        dtQty.max = Math.max(1, Number(p.stock_quantity) || 1);
    }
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
async function guiDanhGiaSanPham() {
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
    if (res.ok && d.success) {
        document.getElementById('dtRevComment').value = '';
        await taiDuLieuCuaHangWeb(false);
        hienThiDanhGiaSanPhamWeb(currentDetailProduct.product_id);
        hienThongBaoNhayThemGio({ title: '⭐ Cảm ơn đánh giá của bạn!', message: d.message, durationMs: 3200 });
    } else {
        hienThongBaoNhayThemGio({ title: 'Không thể gửi đánh giá', message: d.message || 'Vui lòng đăng nhập và hoàn thành đơn mua sản phẩm này trước khi đánh giá.', isError: true, durationMs: 4500 });
        if (res.status === 401) moHopThoaiDangNhapWeb('login');
    }
}

/** [CHỨC NĂNG] Kiểm tra số lượng gõ tay trực tiếp trong hộp thoại Chi tiết sản phẩm (chặn <= 0, chữ, vượt tồn kho) */
function kiemTraSoLuongChiTietWeb(inputEl) {
    if (!inputEl) return 1;
    const maxStock = currentDetailProduct ? Math.max(1, Number(currentDetailProduct.stock_quantity) || 1) : 99;
    let v = parseInt(String(inputEl.value || '').trim(), 10);
    if (isNaN(v) || v < 1) {
        v = 1;
        hienThongBaoNhayThemGio({ title: 'Số lượng không hợp lệ', message: 'Số lượng mua tối thiểu là 1 sản phẩm.', isError: true, durationMs: 2600 });
    } else if (v > maxStock) {
        v = maxStock;
        hienThongBaoNhayThemGio({ title: 'Vượt quá tồn kho', message: `Kho hiện chỉ còn ${maxStock} máy "${currentDetailProduct?.product_name || ''}". Đã điều chỉnh về ${maxStock}.`, isError: true, durationMs: 3200 });
    }
    inputEl.value = v;
    return v;
}

/** [CHỨC NĂNG] Tăng hoặc giảm số lượng sản phẩm muốn mua trong hộp thoại chi tiết */
function tangGiamSoLuongChiTiet(delta) {
    const el = document.getElementById('dtQtyInput');
    let v = (parseInt(el.value, 10) || 1) + delta;
    if (v < 1) v = 1;
    if (currentDetailProduct && v > currentDetailProduct.stock_quantity) {
        v = currentDetailProduct.stock_quantity;
        hienThongBaoNhayThemGio({ title: 'Đạt giới hạn tồn kho', message: `Kho chỉ còn ${currentDetailProduct.stock_quantity} sản phẩm.`, isError: true, durationMs: 2600 });
    }
    el.value = v;
}

/** [CHỨC NĂNG] Thêm sản phẩm với số lượng đã chọn từ trang chi tiết vào giỏ hàng */
async function themGioTuChiTietSanPham(isBuyNow) {
    if (!currentDetailProduct) return;
    const qty = kiemTraSoLuongChiTietWeb(document.getElementById('dtQtyInput'));
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalProductDetail')).hide();
    await themVaoGioHang(currentDetailProduct.product_id, qty, isBuyNow);
}

// THÊM GIỎ HÀNG KHÔNG CẦN LOGIN + HIỆU ỨNG NHẤP NHÁY
/** [CHỨC NĂNG] Thêm sản phẩm vào giỏ hàng (SQL: INSERT/UPDATE cart_items) kèm hiệu ứng thông báo nhấp nháy */
async function themVaoGioHang(productId, quantity = 1, isBuyNow = false) {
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
        capNhatBadgeGioHang();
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
async function capNhatSoLuongGioHang(itemKey, delta) {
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
        capNhatBadgeGioHang();
    }
    hienThiNoiDungGioHang();
}

/** [CHỨC NĂNG] Cập nhật số lượng khi khách gõ tay trực tiếp vào ô số lượng trong Giỏ hàng (chặn âm/chữ/vượt tồn kho) */
async function datSoLuongTrucTiepTrongGio(itemKey, rawVal, inputEl) {
    const items = layDanhSachGioHangHienTai();
    const item = items.find(i => i.key === itemKey);
    if (!item) return;

    let newQty = parseInt(String(rawVal || '').trim(), 10);
    if (isNaN(newQty) || newQty < 1) {
        newQty = 1;
        hienThongBaoNhayThemGio({ title: 'Số lượng không hợp lệ', message: 'Số lượng tối thiểu là 1 sản phẩm. Nếu muốn bỏ chọn hãy bấm nút Xóa.', isError: true, durationMs: 2800 });
    } else if (newQty > item.stock_quantity) {
        newQty = item.stock_quantity;
        hienThongBaoNhayThemGio({ title: 'Vượt quá tồn kho', message: `Kho chỉ còn ${item.stock_quantity} máy "${item.product_name}". Đã tự chỉnh về ${item.stock_quantity}.`, isError: true, durationMs: 3200 });
    }
    if (inputEl) inputEl.value = newQty;

    if (currentUser) {
        const res = await fetch(`/api/app/cart/${item.cart_id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ quantity: newQty })
        });
        const d = await res.json();
        if (!res.ok || !d.success) {
            hienThongBaoNhayThemGio({ title: 'Không thể cập nhật số lượng', message: d.message || 'Vượt quá tồn kho.', isError: true });
        }
        await taiDuLieuCuaHangWeb();
    } else {
        const g = guestCart.find(x => x.product_id === item.product_id);
        if (g) g.quantity = newQty;
        luuTrangThaiKhachVangLai();
        capNhatBadgeGioHang();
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
        capNhatBadgeGioHang();
    }
    items.forEach(i => { selectedCartKeys.delete(i.key); uncheckedCartKeys.delete(i.key); });
    hienThiNoiDungGioHang();
}

/** [CHỨC NĂNG] Tính toán xem trước mức giảm giá Voucher hợp lệ cho các món đang tick chọn */
function tinhTienGiamVoucher(promo, selectedItems) {
    const subtotal = selectedItems.reduce((s, i) => s + i.price * i.quantity, 0);
    if (!promo) return { ok: true, discount: 0, msg: 'Chọn Voucher không điều kiện, theo tổng đơn, theo sản phẩm hoặc combo số lượng.' };
    if (subtotal === 0) return { ok: false, discount: 0, msg: `Đã chọn ${promo.promo_code} (-${promo.discount_percent}%). Tích sản phẩm bên trái để áp dụng.` };

    const pct = Number(promo.discount_percent) || 0;
    const pType = (promo.promo_type || (Number(promo.min_order_value) > 0 ? 'ORDER_TOTAL' : 'NO_CONDITION')).toUpperCase();
    const minVal = Number(promo.min_order_value) || 0;
    const minQty = Math.max(1, Number(promo.min_qty) || 1);
    const usageLimit = Number(promo.usage_limit) || 0;
    const usedCnt = Number(promo.used_order_count) || 0;
    if (usageLimit > 0 && usedCnt >= usageLimit) {
        return { ok: false, discount: 0, msg: `Mã ${promo.promo_code} đã hết lượt sử dụng (${usedCnt}/${usageLimit}).` };
    }
    const maxDisc = Number(promo.max_discount_amount) || 0;
    const capDisc = (raw) => (maxDisc > 0 ? Math.min(raw, maxDisc) : raw);
    const capNote = maxDisc > 0 ? ` (tối đa ${vnd(maxDisc)})` : '';

    if (pType === 'COMBO_QTY') {
        const totalQty = selectedItems.reduce((s, i) => s + i.quantity, 0);
        if (totalQty < minQty) {
            return { ok: false, discount: 0, msg: `Mã ${promo.promo_code} yêu cầu mua gộp từ ${minQty} sản phẩm (hiện chọn ${totalQty} SP).` };
        }
        const disc = capDisc(Math.round(subtotal * pct / 100));
        return { ok: true, discount: disc, msg: `✓ Đủ combo >= ${minQty} sản phẩm: Giảm ${vnd(disc)}${capNote}` };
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
        const disc = capDisc(Math.round(eligSum * pct / 100));
        return { ok: true, discount: disc, msg: `✓ Giảm ${pct}% riêng cho ${promo.target_product_name || promo.target_category || 'SP ưu đãi'}: -${vnd(disc)}${capNote}` };
    }
    if (pType === 'ORDER_TOTAL' || minVal > 0) {
        if (subtotal < minVal) {
            return { ok: false, discount: 0, msg: `Mã ${promo.promo_code} cần tổng đơn từ ${vnd(minVal)} (còn thiếu ${vnd(minVal - subtotal)}).` };
        }
        const disc = capDisc(Math.round(subtotal * pct / 100));
        return { ok: true, discount: disc, msg: `✓ Đủ điều kiện đơn >= ${vnd(minVal)}: Giảm ${vnd(disc)}${capNote}` };
    }
    const disc = capDisc(Math.round(subtotal * pct / 100));
    return { ok: true, discount: disc, msg: `✓ Voucher không điều kiện ${promo.promo_code}: Giảm ${vnd(disc)}${capNote}` };
}

/** [CHỨC NĂNG] Mở hộp thoại Chọn Voucher chuẩn Shopee (không xổ dài che hóa đơn) */
function moHopChonVoucherWeb() {
    vpCampaignFilter = 'ALL';
    vpTypeFilter = 'ALL';
    const inp = document.getElementById('txtManualVoucherCode');
    if (inp) inp.value = '';
    document.querySelectorAll('#vpTypeTabs .quick-filter-pill').forEach((p, i) => p.classList.toggle('active', i === 0));
    hienThiDanhSachVoucherTrongHopChon();
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalVoucherPicker')).show();
}

/** [CHỨC NĂNG] Đóng hộp thoại Chọn Voucher */
function dongHopChonVoucherWeb() {
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalVoucherPicker')).hide();
}

/** [CHỨC NĂNG] Lọc theo Chương trình KM trong hộp chọn Voucher */
function chonLocChuongTrinhVoucherPicker(campId) {
    vpCampaignFilter = String(campId || 'ALL');
    hienThiDanhSachVoucherTrongHopChon();
}

/** [CHỨC NĂNG] Lọc theo 3 Kiểu KM trong hộp chọn Voucher */
function chonLocKieuVoucherPicker(el, typeKey) {
    vpTypeFilter = typeKey || 'ALL';
    document.querySelectorAll('#vpTypeTabs .quick-filter-pill').forEach(p => p.classList.remove('active'));
    el?.classList.add('active');
    hienThiDanhSachVoucherTrongHopChon();
}

/** [CHỨC NĂNG] Áp dụng mã Voucher gõ tay trong hộp chọn Voucher */
function apDungMaVoucherNhapTayWeb() {
    const code = (document.getElementById('txtManualVoucherCode')?.value || '').trim().toUpperCase();
    if (!code) return;
    const found = (cachedPromotions || []).find(p => p.promo_code.toUpperCase() === code);
    if (!found) {
        return hienThongBaoNhayThemGio({ title: 'Mã không tồn tại', message: `Không tìm thấy mã "${code}" trong các chương trình đang diễn ra.`, isError: true });
    }
    const items = dongBoDanhSachTickGioHang().filter(i => selectedCartKeys.has(i.key));
    const ev = tinhTienGiamVoucher(found, items);
    if (!ev.ok) {
        return hienThongBaoNhayThemGio({ title: 'Chưa đủ điều kiện', message: ev.msg, isError: true });
    }
    chonMaVoucherThanhToan(found.promo_code);
    hienThiDanhSachVoucherTrongHopChon();
}

/** [CHỨC NĂNG] Hiển thị danh sách Voucher trong hộp chọn chuẩn Shopee (Tự đẩy mã đủ ĐK giảm nhiều nhất lên đầu) */
function hienThiDanhSachVoucherTrongHopChon() {
    const items = dongBoDanhSachTickGioHang().filter(i => selectedCartKeys.has(i.key));
    const tabBox = document.getElementById('vpCampaignTabs');
    if (tabBox) {
        tabBox.innerHTML = `<span class="quick-filter-pill ${vpCampaignFilter === 'ALL' ? 'active' : ''}" onclick="chonLocChuongTrinhVoucherPicker('ALL')">Tất cả CTKM (${(cachedPromotions || []).length})</span>` +
            (cachedCampaigns || []).map(cp => {
                const cnt = (cachedPromotions || []).filter(p => Number(p.campaign_id) === Number(cp.campaign_id)).length;
                return `<span class="quick-filter-pill ${vpCampaignFilter === String(cp.campaign_id) ? 'active' : ''}" onclick="chonLocChuongTrinhVoucherPicker('${cp.campaign_id}')">${cp.campaign_code} (${cnt})</span>`;
            }).join('');
    }

    let list = (cachedPromotions || []).filter(pr => {
        if (vpCampaignFilter !== 'ALL' && String(pr.campaign_id) !== vpCampaignFilter) return false;
        const k = layNhanKieuVoucher(pr).key;
        if (vpTypeFilter === 'ORDER_TOTAL' && k !== 'ORDER_TOTAL') return false;
        if (vpTypeFilter === 'PRODUCT' && k !== 'PRODUCT') return false;
        if (vpTypeFilter === 'COMBO' && !['COMBO_QTY', 'NO_CONDITION'].includes(k)) return false;
        return true;
    }).map(pr => ({ pr, meta: layNhanKieuVoucher(pr), ev: tinhTienGiamVoucher(pr, items) }));

    // Đủ điều kiện lên đầu + giảm nhiều tiền nhất lên số 1!
    list.sort((a, b) => {
        if (a.ev.ok !== b.ev.ok) return a.ev.ok ? -1 : 1;
        return (b.ev.discount - a.ev.discount) || (Number(b.pr.discount_percent) - Number(a.pr.discount_percent));
    });

    const eligibleList = list.filter(x => x.ev.ok);
    const ineligibleList = list.filter(x => !x.ev.ok);
    const bestCode = eligibleList.length > 0 && eligibleList[0].ev.discount > 0 ? eligibleList[0].pr.promo_code : '';

    const renderCard = ({ pr, meta, ev }) => {
        const isSel = selectedVoucherCode === pr.promo_code;
        const isBest = pr.promo_code === bestCode;
        return `
        <div class="vp-card ${ev.ok ? 'eligible' : 'disabled'} ${isSel ? 'selected' : ''}"
             ${ev.ok ? `onclick="chonMaVoucherThanhToan('${isSel ? '' : pr.promo_code}'); hienThiDanhSachVoucherTrongHopChon();"` : ''}>
            <div class="vp-left-ticket">
                <div class="fw-bold" style="font-size:1.05rem;">-${pr.discount_percent}%</div>
                <div style="font-size:0.65rem;opacity:0.9;">${pr.campaign_code || 'CTKM'}</div>
            </div>
            <div class="flex-grow-1 overflow-hidden">
                <div class="d-flex flex-wrap align-items-center gap-1 mb-1">
                    <span class="fw-bold font-monospace text-dark">${pr.promo_code}</span>
                    <span class="badge rounded-pill ${meta.cls}" style="font-size:0.66rem;">${meta.badge}</span>
                    ${isBest ? '<span class="badge rounded-pill bg-danger text-white" style="font-size:0.64rem;">⭐ Giảm nhiều nhất</span>' : ''}
                </div>
                <div class="small text-secondary text-truncate" title="${pr.description}">${pr.description}</div>
                <div class="mt-1 fw-semibold" style="font-size:0.74rem; color:${ev.ok ? '#15803d' : '#dc2626'};">
                    ${ev.ok ? `Tiết kiệm ngay: -${vnd(ev.discount)}` : ev.msg}
                </div>
            </div>
            <div class="flex-shrink-0">
                ${ev.ok
                    ? `<button type="button" class="btn btn-sm rounded-pill px-3 fw-bold ${isSel ? 'btn-success' : 'btn-outline-success'}">${isSel ? '✓ Đang dùng' : 'Chọn'}</button>`
                    : `<span class="badge bg-secondary-subtle text-secondary">Chưa đủ ĐK</span>`}
            </div>
        </div>`;
    };

    const box = document.getElementById('vpVoucherList');
    if (box) {
        let html = '';
        if (eligibleList.length > 0) {
            html += `<div class="small fw-bold text-success mb-2"><i class="fa-solid fa-circle-check me-1"></i>Đủ điều kiện áp dụng (${eligibleList.length} mã)</div>`;
            html += eligibleList.map(renderCard).join('');
        }
        if (ineligibleList.length > 0) {
            html += `<div class="small fw-bold text-muted mt-3 mb-2"><i class="fa-solid fa-lock me-1"></i>Chưa đủ điều kiện (${ineligibleList.length} mã)</div>`;
            html += ineligibleList.map(renderCard).join('');
        }
        if (!html) html = '<div class="text-center text-muted py-4 small">Không có mã Voucher nào trong mục này.</div>';
        box.innerHTML = html;
    }

    const activePr = selectedVoucherCode ? (cachedPromotions || []).find(p => p.promo_code === selectedVoucherCode) : null;
    const activeEv = tinhTienGiamVoucher(activePr, items);
    const ft = document.getElementById('vpFooterSummary');
    if (ft) {
        ft.innerHTML = activePr && activeEv.ok
            ? `Đang áp dụng <b class="text-success font-monospace">${activePr.promo_code}</b> • Tiết kiệm <b class="text-danger">-${vnd(activeEv.discount)}</b>`
            : `Có <b class="text-success">${eligibleList.length}</b> mã đủ điều kiện cho giỏ hàng này`;
    }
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
                <div class="input-group input-group-sm" style="width:104px;">
                    <button class="btn btn-outline-secondary px-2 py-0" type="button" onclick="capNhatSoLuongGioHang('${item.key}', -1)">−</button>
                    <input type="number" min="1" max="${item.stock_quantity}" class="form-control text-center px-1 py-0 fw-bold qty-direct-input"
                        value="${item.quantity}"
                        onchange="datSoLuongTrucTiepTrongGio('${item.key}', this.value, this)"
                        onkeydown="if(event.key==='Enter'){event.preventDefault();this.blur();}">
                    <button class="btn btn-outline-secondary px-2 py-0" type="button" onclick="capNhatSoLuongGioHang('${item.key}', 1)">+</button>
                </div>
                <div class="fw-bold text-danger text-end" style="min-width:95px;font-size:0.84rem;">${vnd(item.price * item.quantity)}</div>
                <button class="btn btn-outline-danger btn-sm py-0 px-2" onclick="capNhatSoLuongGioHang('${item.key}', -${item.quantity})"><i class="fa-solid fa-xmark"></i></button>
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

    // Voucher gọn 1 dòng chuẩn Shopee (không xổ dài che hóa đơn)
    const selectedItems = items.filter(i => selectedCartKeys.has(i.key));
    if (selectedVoucherCode && !cachedPromotions.some(p => p.promo_code === selectedVoucherCode)) {
        selectedVoucherCode = '';
    }
    const eligibleCount = (cachedPromotions || []).filter(pr => tinhTienGiamVoucher(pr, selectedItems).ok).length;
    const clearBtn = document.getElementById('btnClearWebVoucher');
    if (clearBtn) clearBtn.style.display = selectedVoucherCode ? 'inline-block' : 'none';

    // Tính tổng tiền
    const subtotal = selectedItems.reduce((s, i) => s + i.price * i.quantity, 0);
    const activePromo = selectedVoucherCode ? cachedPromotions.find(p => p.promo_code === selectedVoucherCode) : null;
    const evalRes = tinhTienGiamVoucher(activePromo, selectedItems);

    const lblBar = document.getElementById('lblSelectedVoucherBar');
    if (lblBar) {
        if (activePromo && evalRes.ok) {
            lblBar.innerHTML = `<span class="text-success font-monospace">${activePromo.promo_code}</span> (-${activePromo.discount_percent}%) • <span class="text-danger">-${vnd(evalRes.discount)}</span>`;
        } else if (activePromo && !evalRes.ok) {
            lblBar.innerHTML = `<span class="text-danger font-monospace">${activePromo.promo_code}</span> (Chưa đủ ĐK)`;
        } else {
            lblBar.innerText = eligibleCount > 0 ? `Có ${eligibleCount} mã Voucher đủ điều kiện` : 'Chọn hoặc nhập mã Voucher';
        }
    }
    const hintEl = document.getElementById('cartVoucherHint');
    if (hintEl) {
        hintEl.className = 'text-truncate ' + (activePromo ? (evalRes.ok ? 'text-success fw-semibold' : 'text-danger fw-semibold') : 'text-muted');
        hintEl.innerText = activePromo ? evalRes.msg : `Tổng ${(cachedCampaigns || []).length} chương trình KM • Bấm để chọn mã giảm nhiều nhất`;
    }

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
async function datHangThanhToan() {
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

        // Thông báo đặt hàng nhấp nháy kèm nút xem nhanh chi tiết hóa đơn vừa đặt
        hienThongBaoNhayThemGio({
            title: `🎉 Đặt hàng thành công #${d.data?.invoiceCode || ''}!`,
            message: d.message,
            orderCode: d.data?.invoiceCode || '',
            durationMs: 6500
        });
    } finally {
        btn.disabled = false;
        hienThiNoiDungGioHang();
    }
}

let activeWebOrderStatusFilter = 'ALL';
let selectedWebOrderId = null;

/** [CHỨC NĂNG] Mở hộp thoại Lịch sử đơn mua & Xem chi tiết hóa đơn 2 cột */
async function moLichSuDonHangWeb(focusInvoiceCode = '') {
    activeWebOrderStatusFilter = 'ALL';
    document.querySelectorAll('#webOrderStatusPills .quick-filter-pill').forEach((b, i) => b.classList.toggle('active', i === 0));
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalMyOrders')).show();
    await hienThiDanhSachDonHangWeb('', focusInvoiceCode);
}

/** [CHỨC NĂNG] Lọc đơn hàng theo trạng thái trên Web Mua Hàng */
function chonLocTrangThaiDonWeb(btnEl, statusVal) {
    activeWebOrderStatusFilter = statusVal || 'ALL';
    document.querySelectorAll('#webOrderStatusPills .quick-filter-pill').forEach(b => b.classList.remove('active'));
    if (btnEl) btnEl.classList.add('active');
    veDanhSachVaChiTietDonHangWeb(lastRenderedWebOrders);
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
        <div>MST Cửa hàng: <b>0316889922</b> | Mã HĐ: <b>${o.invoice_code}</b> | Ngày đặt: <b>${o.created_at}</b></div>
        <div>MST Khách hàng: <b>${o.tax_code && o.tax_code !== '0316889922' ? o.tax_code : 'Khách lẻ (Cá nhân)'}</b></div>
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
async function xuatPdfHoaDon(orderId) {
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

/** [CHỨC NĂNG] Hiển thị danh sách đơn hàng đã đặt cùng khung Chi tiết hóa đơn bên phải (đồng bộ App WPF) */
async function hienThiDanhSachDonHangWeb(lookupKw = '', focusInvoiceCode = '') {
    let orders = [];
    if (currentUser && !lookupKw) {
        await taiDuLieuCuaHangWeb();
        orders = cachedMyOrders || [];
    } else {
        const codes = [...guestOrderCodes];
        if (focusInvoiceCode && !codes.includes(focusInvoiceCode)) codes.unshift(focusInvoiceCode);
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
    if (focusInvoiceCode) {
        const found = orders.find(x => String(x.invoice_code).toUpperCase() === String(focusInvoiceCode).toUpperCase());
        if (found) selectedWebOrderId = found.order_id;
    }
    veDanhSachVaChiTietDonHangWeb(orders);
}

/** [CHỨC NĂNG] Vẽ danh sách đơn hàng bên trái & tự chọn đơn hiển thị chi tiết hóa đơn bên phải */
function veDanhSachVaChiTietDonHangWeb(allOrders) {
    const box = document.getElementById('myOrdersListContainer');
    if (!box) return;
    const list = (allOrders || []).filter(o => activeWebOrderStatusFilter === 'ALL' || o.status === activeWebOrderStatusFilter);

    if (list.length === 0) {
        selectedWebOrderId = null;
        box.innerHTML = `<div class="p-4 border rounded-4 bg-white text-center text-muted small d-flex flex-column align-items-center justify-content-center flex-grow-1">
            <i class="fa-solid fa-box-open fa-2x mb-2 opacity-25"></i>
            <div>${!currentUser && (!allOrders || allOrders.length === 0)
                ? 'Bạn đang ở chế độ khách lẻ — chưa có đơn hàng nào. Đặt hàng xong hoặc nhập SĐT/Mã HĐ (VD: HD-xxxx) để tra cứu!'
                : 'Chưa có đơn hàng nào khớp bộ lọc trạng thái này.'}</div>
        </div>`;
        hienThiChiTietHoaDonBenPhaiWeb(null);
        return;
    }

    let currentSel = list.find(x => x.order_id === selectedWebOrderId) || list[0];
    selectedWebOrderId = currentSel.order_id;

    box.innerHTML = list.map(o => {
        const isSel = o.order_id === selectedWebOrderId;
        return `
<div class="p-3 mb-2 border rounded-4 ${isSel ? 'border-success bg-success-subtle shadow-sm' : 'bg-white'}"
     style="cursor:pointer; transition:all 0.15s;" onclick="chonXemChiTietDonWeb(${o.order_id})">
    <div class="d-flex justify-content-between align-items-center mb-1">
        <span class="fw-bold font-monospace text-success">${o.invoice_code} <small class="text-muted fw-normal">• ${o.created_at}</small></span>
        <span class="badge rounded-pill ${o.status === 'Chờ xác nhận' ? 'bg-warning-subtle text-warning-emphasis border border-warning' : (o.status === 'Đã hủy' ? 'bg-danger-subtle text-danger' : 'bg-success-subtle text-success')}">${o.status}</span>
    </div>
    <div class="small fw-semibold text-dark">${o.items_summary}</div>
    <div class="small text-muted mt-1 text-truncate"><i class="fa-solid fa-location-dot text-danger me-1"></i>${o.shipping_address} • <span class="font-monospace">MST KH: ${o.tax_code && o.tax_code !== '0316889922' ? o.tax_code : 'Khách lẻ'}</span></div>
    <div class="d-flex justify-content-between align-items-center mt-2 pt-2 border-top">
        <span class="small text-muted">${o.payment_method}</span>
        <span class="fw-bold text-danger">${vnd(o.final_amount)}</span>
    </div>
</div>`;
    }).join('');

    hienThiChiTietHoaDonBenPhaiWeb(currentSel);
}

/** [CHỨC NĂNG] Chọn 1 đơn hàng bên trái để xem chi tiết hóa đơn bên phải */
function chonXemChiTietDonWeb(orderId) {
    selectedWebOrderId = Number(orderId);
    veDanhSachVaChiTietDonHangWeb(lastRenderedWebOrders);
}

/** [CHỨC NĂNG] Dựng khung Chi tiết Hóa đơn bên phải trên Web Mua Hàng (đồng bộ App WPF) */
function hienThiChiTietHoaDonBenPhaiWeb(o) {
    const panel = document.getElementById('webOrderDetailPanel');
    if (!panel) return;
    if (!o) {
        panel.innerHTML = `
        <div class="order-detail-heading px-3 py-2 text-white d-flex justify-content-between align-items-center flex-shrink-0">
            <span class="fw-bold small">CHI TIẾT HÓA ĐƠN</span>
            <span class="small text-white-50">Trống</span>
        </div>
        <div class="p-4 text-center text-muted small d-flex flex-column align-items-center justify-content-center flex-grow-1">
            <i class="fa-regular fa-file-lines fa-2x mb-2 opacity-50"></i>
            <div class="fw-semibold text-dark">Chưa có hóa đơn nào để hiển thị</div>
            <div class="mt-1">Hãy đặt hàng mới hoặc chọn một đơn hàng bên trái để xem chi tiết hóa đơn.</div>
        </div>`;
        return;
    }

    const rows = (o.details && o.details.length > 0)
        ? o.details.map(d => ({
            name: d.product_name,
            qty: Number(d.quantity) || 1,
            unit: Number(d.unit_price) || 0,
            total: Number(d.line_total) || ((Number(d.unit_price) || 0) * (Number(d.quantity) || 1))
        }))
        : [{ name: o.items_summary, qty: 1, unit: Number(o.total_amount) || 0, total: Number(o.total_amount) || 0 }];

    const dateShort = String(o.created_at || '').slice(0, 10);
    const mstKhach = (o.tax_code && o.tax_code !== '0316889922') ? o.tax_code : 'Khách lẻ (Cá nhân)';
    const promoTag = o.promo_code ? ` (${o.promo_code})` : '';

    panel.innerHTML = `
    <div class="order-detail-heading px-3 py-2 text-white d-flex justify-content-between align-items-center flex-shrink-0">
        <span class="fw-bold small">CHI TIẾT HÓA ĐƠN</span>
        <span class="fw-bold font-monospace small" style="color:#ffe1e5;">${o.invoice_code}</span>
    </div>
    <div class="p-2 px-3 border-bottom flex-shrink-0" style="background:#f0fdf4;">
        <div class="row g-2 text-center">
            <div class="col-4">
                <div class="bg-white border rounded-3 py-2 px-1" style="border-color:#bbf7d0 !important;">
                    <div class="text-muted fw-bold" style="font-size:0.65rem;">MÃ HÓA ĐƠN</div>
                    <div class="fw-bold text-success font-monospace small">${o.invoice_code}</div>
                </div>
            </div>
            <div class="col-4">
                <div class="bg-white border rounded-3 py-2 px-1" style="border-color:#bbf7d0 !important;">
                    <div class="text-muted fw-bold" style="font-size:0.65rem;">NGÀY ĐẶT</div>
                    <div class="fw-bold text-dark small">${dateShort}</div>
                </div>
            </div>
            <div class="col-4">
                <div class="bg-white border rounded-3 py-2 px-1" style="border-color:#bbf7d0 !important;">
                    <div class="text-muted fw-bold" style="font-size:0.65rem;">THÀNH TIỀN</div>
                    <div class="fw-bold text-danger small">${vnd(o.final_amount)}</div>
                </div>
            </div>
        </div>
    </div>
    <div class="p-3 orders-right-body">
        <div class="small fw-bold text-success mb-2">✓ Chi tiết món hàng (SL × Đơn giá = Thành tiền) &amp; Thực thu:</div>
        <div class="p-2 px-3 rounded-3 border mb-3" style="background:#f8fafc; border-color:#bbf7d0 !important;">
            ${rows.map(r => `
                <div class="d-flex justify-content-between align-items-center gap-2 py-1">
                    <div class="overflow-hidden">
                        <div class="fw-bold small text-dark text-truncate" title="${r.name}">${r.name}</div>
                        <div class="text-muted" style="font-size:0.74rem;">SL: <b>${r.qty}</b> × Đơn giá: ${vnd(r.unit)}</div>
                    </div>
                    <div class="fw-bold small text-dark text-nowrap">${vnd(r.total)}</div>
                </div>
            `).join('')}
            <div class="border-top mt-2 pt-2 small" style="border-color:#bbf7d0 !important;">
                <div class="d-flex justify-content-between mb-1">
                    <span class="text-secondary">Cộng tổng tiền hàng (∑ SL × Đơn giá):</span>
                    <b class="text-dark">${vnd(o.total_amount)}</b>
                </div>
                <div class="d-flex justify-content-between mb-1 text-success">
                    <span>Trừ Voucher khuyến mãi${promoTag}:</span>
                    <b>-${vnd(o.discount_amount)}</b>
                </div>
                <div class="d-flex justify-content-between pt-1 fw-bold">
                    <span class="text-dark">THỰC THU (Tổng tiền − Voucher):</span>
                    <span class="text-danger fs-6">${vnd(o.final_amount)}</span>
                </div>
            </div>
        </div>

        <div class="small mb-3">
            <div class="d-flex justify-content-between align-items-center mb-1">
                <span class="text-muted">Trạng thái đơn:</span>
                <span class="fw-bold ${o.status === 'Đã hủy' ? 'text-danger' : 'text-success'}">${o.status}</span>
            </div>
            <div class="fw-bold text-dark">${o.customer_name} • <span class="font-monospace">MST KH: ${mstKhach}</span></div>
            <div class="text-muted" style="font-size:0.78rem;">MST Cửa hàng (Điện Máy Việt): <b class="font-monospace">0316889922</b></div>
            <div class="text-secondary mt-1">Địa chỉ: ${o.shipping_address}</div>
            <div class="text-primary fw-semibold mt-1">Thanh toán: ${o.payment_method}</div>
        </div>

        <div class="d-grid gap-2">
            <div class="d-flex gap-2">
                <button type="button" class="btn btn-outline-danger btn-sm rounded-pill fw-bold flex-grow-1 py-2" onclick="xuatPdfHoaDon(${o.order_id})">
                    <i class="fa-solid fa-file-pdf me-1"></i>Xuất File PDF
                </button>
                <button type="button" class="btn btn-outline-secondary btn-sm rounded-pill fw-bold flex-grow-1 py-2" onclick="inHoaDonKhachWeb(${o.order_id})">
                    <i class="fa-solid fa-print me-1"></i>In Hóa Đơn
                </button>
            </div>
            <button type="button" class="btn btn-success btn-sm rounded-pill fw-bold py-2" onclick="muaLaiDonHang(${o.order_id})">
                <i class="fa-solid fa-rotate-right me-1"></i>Mua Lại Đơn Hàng Này
            </button>
            ${o.status === 'Chờ xác nhận' ? `
                <button type="button" class="btn btn-danger btn-sm rounded-pill fw-bold py-2" onclick="huyDonHang(${o.order_id}, '${o.invoice_code}')">
                    <i class="fa-solid fa-xmark me-1"></i>Hủy Đơn Hàng Này
                </button>` : ''}
        </div>
    </div>`;
}

/** [CHỨC NĂNG] Mua lại toàn bộ sản phẩm trong 1 đơn hàng cũ trên Web Mua Hàng */
async function muaLaiDonHang(orderId) {
    const o = lastRenderedWebOrders.find(x => x.order_id === orderId);
    if (!o) return;
    if (currentUser) {
        const res = await fetch(`/api/app/orders/${orderId}/reorder`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ user_id: currentUser.user_id })
        });
        const d = await res.json();
        hienThongBaoNhayThemGio({ title: d.success ? '🛒 Đã thêm vào giỏ hàng!' : 'Không thể mua lại', message: d.message, isError: !d.success, showCartBtn: d.success });
        if (d.success) {
            await taiDuLieuCuaHangWeb();
            bootstrap.Modal.getInstance(document.getElementById('modalMyOrders'))?.hide();
            moGioHangVaThanhToan();
        }
    } else {
        const rows = (o.details && o.details.length > 0) ? o.details : [];
        let added = 0;
        for (const d of rows) {
            const prod = cachedProducts.find(p => Number(p.product_id) === Number(d.product_id) && p.stock_quantity > 0 && p.price > 0);
            if (!prod) continue;
            const qty = Math.min(Number(d.quantity) || 1, prod.stock_quantity);
            const ex = guestCart.find(g => g.product_id === prod.product_id);
            if (ex) ex.quantity = Math.min(prod.stock_quantity, ex.quantity + qty);
            else guestCart.push({ product_id: prod.product_id, quantity: qty });
            added++;
        }
        luuTrangThaiKhachVangLai();
        capNhatBadgeGioHang();
        if (added > 0) {
            bootstrap.Modal.getInstance(document.getElementById('modalMyOrders'))?.hide();
            moGioHangVaThanhToan();
            hienThongBaoNhayThemGio({ title: '🛒 Đã thêm lại vào giỏ!', message: `Đã đưa ${added} sản phẩm từ đơn #${o.invoice_code} vào giỏ hàng.` });
        } else {
            hienThongBaoNhayThemGio({ title: 'Không thể mua lại', message: 'Các sản phẩm trong đơn hiện đã hết hàng.', isError: true });
        }
    }
}

/** [CHỨC NĂNG] Hủy đơn hàng đang chờ xác nhận (SQL: UPDATE orders SET status='Đã hủy' + hoàn lại tồn kho) */
async function huyDonHang(orderId, invoiceCode) {
    if (!confirm(`Hủy đơn hàng #${invoiceCode}?`)) return;
    const res = await fetch(`/api/app/orders/${orderId}/cancel`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: currentUser ? currentUser.user_id : 0, invoice_code: invoiceCode })
    });
    const d = await res.json();
    hienThongBaoNhayThemGio({ title: d.success ? 'Đã hủy đơn hàng' : 'Không thể hủy', message: d.message, isError: !d.success });
    await taiDuLieuCuaHangWeb(false);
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

// =========================================================================
// TÍNH NĂNG YÊU THÍCH & QUẢN LÝ TÀI KHOẢN / ĐỔI MẬT KHẨU / SỔ ĐỊA CHỈ (ĐỒNG BỘ APP WPF)
// =========================================================================

/** [CHỨC NĂNG] Bật/tắt Yêu thích sản phẩm (SQL: POST /api/app/wishlist/toggle nếu đã login, localStorage nếu khách lẻ) */
async function batTatYeuThichWeb(event, productId) {
    if (event) event.stopPropagation();
    const pid = Number(productId);
    const prod = cachedProducts.find(p => Number(p.product_id) === pid);
    if (currentUser) {
        const res = await fetch('/api/app/wishlist/toggle', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ user_id: currentUser.user_id, product_id: pid })
        });
        const d = await res.json();
        if (d.success) {
            await taiDuLieuCuaHangWeb();
            hienThongBaoNhayThemGio({
                title: (d.data?.added ?? d.data?.liked) ? '❤️ Đã thêm vào Yêu thích' : 'Đã bỏ Yêu thích',
                message: prod ? prod.product_name : d.message,
                durationMs: 2500
            });
        }
    } else {
        const idx = guestWishlistIds.map(Number).indexOf(pid);
        let liked = false;
        if (idx >= 0) guestWishlistIds.splice(idx, 1);
        else { guestWishlistIds.push(pid); liked = true; }
        luuTrangThaiKhachVangLai();
        capNhatBadgeYeuThichWeb();
        timKiemSanPham();
        hienThongBaoNhayThemGio({
            title: liked ? '❤️ Đã thêm vào Yêu thích' : 'Đã bỏ Yêu thích',
            message: prod ? prod.product_name : '',
            durationMs: 2500
        });
    }
    const wlModal = document.getElementById('modalWebWishlist');
    if (wlModal && wlModal.classList.contains('show')) hienThiDanhSachYeuThichWeb();
}

/** [CHỨC NĂNG] Mở hộp thoại danh sách Sản phẩm Yêu thích */
function moSanPhamYeuThichWeb() {
    hienThiDanhSachYeuThichWeb();
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalWebWishlist')).show();
}

/** [CHỨC NĂNG] Dựng danh sách sản phẩm yêu thích trong Modal */
function hienThiDanhSachYeuThichWeb() {
    const box = document.getElementById('webWishlistContainer');
    if (!box) return;
    const ids = new Set(layDanhSachIdYeuThichWeb().map(Number));
    const list = cachedProducts.filter(p => ids.has(Number(p.product_id)));
    if (list.length === 0) {
        box.innerHTML = `<div class="text-center py-4 text-muted">
            <i class="fa-regular fa-heart fa-3x text-danger opacity-50 mb-2"></i>
            <div class="fw-bold">Chưa có sản phẩm yêu thích nào</div>
            <div class="small mt-1">Nhấn biểu tượng trái tim ❤️ ở góc trên mỗi sản phẩm để lưu lại xem sau!</div>
        </div>`;
        return;
    }
    box.innerHTML = list.map(p => {
        const sellable = p.price > 0 && p.stock_quantity > 0;
        return `
        <div class="d-flex align-items-center justify-content-between gap-3 p-3 mb-2 border rounded-4 bg-white">
            <div class="d-flex align-items-center gap-3 overflow-hidden" style="cursor:pointer;"
                 onclick="bootstrap.Modal.getOrCreateInstance(document.getElementById('modalWebWishlist')).hide(); moChiTietSanPhamWeb(${p.product_id});">
                <img src="${safeImgUrl(p.image_url)}" style="width:62px;height:62px;object-fit:contain;" class="rounded border bg-light p-1 flex-shrink-0">
                <div class="overflow-hidden">
                    <span class="badge bg-success-subtle text-success mb-1" style="font-size:0.68rem;">${p.category}</span>
                    <div class="fw-bold text-dark text-truncate">${p.product_name}</div>
                    <div class="small"><b class="text-danger">${p.price > 0 ? vnd(p.price) : 'Chờ định giá'}</b> • <span class="text-muted">Kho còn ${p.stock_quantity}</span></div>
                </div>
            </div>
            <div class="d-flex align-items-center gap-2 flex-shrink-0">
                <button class="btn btn-success btn-sm rounded-pill px-3 fw-bold" ${!sellable ? 'disabled' : ''}
                    onclick="themVaoGioHang(${p.product_id}, 1, false)"><i class="fa-solid fa-cart-plus me-1"></i>Thêm giỏ</button>
                <button class="btn btn-outline-danger btn-sm rounded-pill px-2" title="Bỏ yêu thích"
                    onclick="batTatYeuThichWeb(event, ${p.product_id})"><i class="fa-solid fa-heart-crack"></i></button>
            </div>
        </div>`;
    }).join('');
}

/** [CHỨC NĂNG] Mở hộp thoại Quản lý Tài khoản (Thông tin + MST VAT, Đổi mật khẩu, Sổ địa chỉ) */
function moHopThoaiTaiKhoanWeb(tab = 'profile') {
    if (!currentUser) {
        hienThongBaoNhayThemGio({ title: 'Yêu cầu đăng nhập', message: 'Vui lòng đăng nhập tài khoản thành viên để quản lý hồ sơ, đổi mật khẩu và sổ địa chỉ!', isError: true });
        moHopThoaiDangNhapWeb('login');
        return;
    }
    document.getElementById('webAccAlert').innerHTML = '';
    document.getElementById('webProfUsername').value = currentUser.username || '';
    document.getElementById('webProfFullName').value = currentUser.full_name || '';
    document.getElementById('webProfPhone').value = currentUser.phone || '';
    document.getElementById('webProfEmail').value = currentUser.email || '';
    document.getElementById('webProfTaxCode').value = currentUser.tax_code || '';

    document.getElementById('webAddrName').value = currentUser.full_name || '';
    document.getElementById('webAddrPhone').value = currentUser.phone || '';
    hienThiSoDiaChiTaiKhoanWeb();
    chuyenTabTaiKhoanWeb(tab);
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalWebAccount')).show();
}

/** [CHỨC NĂNG] Chuyển tab trong Modal Tài khoản khách hàng */
function chuyenTabTaiKhoanWeb(tab) {
    document.getElementById('webAccAlert').innerHTML = '';
    const tabs = [
        { k: 'profile', btn: 'btnAccTabProfile', pane: 'webAccPaneProfile' },
        { k: 'password', btn: 'btnAccTabPassword', pane: 'webAccPanePassword' },
        { k: 'address', btn: 'btnAccTabAddress', pane: 'webAccPaneAddress' }
    ];
    tabs.forEach(t => {
        const b = document.getElementById(t.btn);
        const p = document.getElementById(t.pane);
        const act = t.k === tab;
        if (b) {
            b.classList.toggle('btn-success', act);
            b.classList.toggle('btn-outline-secondary', !act);
        }
        if (p) p.style.display = act ? 'block' : 'none';
    });
    if (tab === 'address') hienThiSoDiaChiTaiKhoanWeb();
}

/** [CHỨC NĂNG] Lưu thông tin cá nhân & MST VAT riêng (SQL: PUT /api/app/profile/:id) */
async function luuHoSoTaiKhoanWeb(e) {
    e.preventDefault();
    if (!currentUser) return;
    const payload = {
        full_name: document.getElementById('webProfFullName').value.trim(),
        phone: document.getElementById('webProfPhone').value.trim(),
        email: document.getElementById('webProfEmail').value.trim(),
        tax_code: document.getElementById('webProfTaxCode').value.trim()
    };
    const res = await fetch(`/api/app/profile/${currentUser.user_id}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const d = await res.json();
    const box = document.getElementById('webAccAlert');
    if (d.success) {
        currentUser = { ...currentUser, ...payload, ...(d.data || {}) };
        sessionStorage.setItem('webCustomerSession', JSON.stringify(currentUser));
        hienThiThanhTaiKhoanWeb();
        box.innerHTML = `<div class="alert alert-success py-2 small fw-semibold"><i class="fa-solid fa-circle-check me-1"></i>${d.message}</div>`;
        hienThongBaoNhayThemGio({ title: '✓ Cập nhật hồ sơ thành công!', message: `Họ tên: ${currentUser.full_name} • MST: ${currentUser.tax_code || 'Chưa khai báo'}`, durationMs: 3200 });
    } else {
        box.innerHTML = `<div class="alert alert-danger py-2 small">${d.message}</div>`;
    }
}

/** [CHỨC NĂNG] Đổi mật khẩu tài khoản khách hàng (SQL: PUT /api/app/change-password/:id) */
async function doiMatKhauTaiKhoanWeb(e) {
    e.preventDefault();
    if (!currentUser) return;
    const old_password = document.getElementById('webOldPass').value;
    const new_password = document.getElementById('webNewPass').value;
    const confirm_password = document.getElementById('webConfirmPass').value;
    const box = document.getElementById('webAccAlert');
    if (new_password !== confirm_password) {
        box.innerHTML = `<div class="alert alert-danger py-2 small">Mật khẩu nhập lại không khớp!</div>`;
        return;
    }
    const res = await fetch(`/api/app/change-password/${currentUser.user_id}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ old_password, new_password })
    });
    const d = await res.json();
    if (d.success) {
        document.getElementById('formWebPassword').reset();
        box.innerHTML = `<div class="alert alert-success py-2 small fw-semibold"><i class="fa-solid fa-circle-check me-1"></i>${d.message}</div>`;
        hienThongBaoNhayThemGio({ title: '🔒 Đổi mật khẩu thành công!', message: d.message, durationMs: 3200 });
    } else {
        box.innerHTML = `<div class="alert alert-danger py-2 small">${d.message}</div>`;
    }
}

/** [CHỨC NĂNG] Hiển thị Sổ địa chỉ giao hàng của thành viên từ SQLite */
function hienThiSoDiaChiTaiKhoanWeb() {
    const box = document.getElementById('webAccountAddrList');
    if (!box) return;
    if (!cachedAddresses || cachedAddresses.length === 0) {
        box.innerHTML = `<div class="text-center text-muted py-3 small border rounded-3 bg-light">Chưa có địa chỉ giao hàng nào được lưu. Thêm ngay bên dưới!</div>`;
        return;
    }
    box.innerHTML = cachedAddresses.map(a => `
        <div class="d-flex justify-content-between align-items-start gap-2 p-3 mb-2 border rounded-3 bg-white">
            <div>
                <div class="fw-bold small text-dark">
                    <span class="badge bg-success-subtle text-success me-1">${a.label || 'Địa chỉ'}</span>
                    ${a.recipient_name} • <span class="text-primary">${a.phone}</span>
                </div>
                <div class="small text-secondary mt-1"><i class="fa-solid fa-location-dot text-danger me-1"></i>${a.shipping_address}</div>
            </div>
            <button type="button" class="btn btn-outline-danger btn-sm rounded-pill px-2 py-0" onclick="xoaDiaChiWeb(${a.address_id})">
                <i class="fa-solid fa-trash"></i>
            </button>
        </div>`).join('');
}

/** [CHỨC NĂNG] Thêm địa chỉ giao hàng mới vào SQLite (POST /api/app/address) */
async function themDiaChiMoiWeb(e) {
    e.preventDefault();
    if (!currentUser) return;
    const res = await fetch('/api/app/address', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            user_id: currentUser.user_id,
            label: document.getElementById('webAddrLabel').value.trim() || 'Nhà riêng',
            recipient_name: document.getElementById('webAddrName').value.trim(),
            phone: document.getElementById('webAddrPhone').value.trim(),
            shipping_address: document.getElementById('webAddrText').value.trim()
        })
    });
    const d = await res.json();
    const box = document.getElementById('webAccAlert');
    if (d.success) {
        document.getElementById('webAddrText').value = '';
        await taiDuLieuCuaHangWeb();
        hienThiSoDiaChiTaiKhoanWeb();
        box.innerHTML = `<div class="alert alert-success py-2 small fw-semibold">${d.message}</div>`;
    } else {
        box.innerHTML = `<div class="alert alert-danger py-2 small">${d.message}</div>`;
    }
}

/** [CHỨC NĂNG] Xóa địa chỉ giao hàng (DELETE /api/app/address/:id) */
async function xoaDiaChiWeb(addressId) {
    if (!currentUser || !confirm('Xóa địa chỉ giao hàng này?')) return;
    const res = await fetch(`/api/app/address/${addressId}?userId=${currentUser.user_id}`, { method: 'DELETE' });
    const d = await res.json();
    if (d.success) {
        await taiDuLieuCuaHangWeb();
        hienThiSoDiaChiTaiKhoanWeb();
        hienThongBaoNhayThemGio({ title: 'Đã xóa địa chỉ', message: d.message, durationMs: 2500 });
    }
}

(async () => {
    await kiemTraPhienDangNhapKhach();
    capNhatBadgeYeuThichWeb();
    await taiDuLieuCuaHangWeb(false);
    setInterval(() => taiDuLieuCuaHangWeb(true), 5000);
})();
