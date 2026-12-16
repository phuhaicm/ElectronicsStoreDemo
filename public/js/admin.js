/**
 * ======================================================================================
 * FILE JAVASCRIPT RIÊNG CHO GIAO DIỆN WEB ADMIN QUẢN TRỊ (ĐIỆN MÁY VIỆT)
 * Đường dẫn: public/js/admin.js (được nhúng vào public/admin.html)
 * --------------------------------------------------------------------------------------
 * KIẾN TRÚC 3 LỚP (GUI -> Controller -> BLL -> DAL/SQLite SQL):
 *  - File này đóng vai trò tầng GUI (View Controller phía trình duyệt), gọi REST API tới server.js.
 *  - Toàn bộ câu truy vấn SQL (SELECT, JOIN, GROUP BY, SUM, INSERT, UPDATE, DELETE) nằm tại DAL/storeDAL.js.
 *  - Các API SQL chuyên biệt:
 *      + GET  /api/admin/data        : Tải toàn bộ dữ liệu quản trị + Chương trình KM (SQL JOIN)
 *      + GET  /api/admin/stats/sql   : Thống kê 4 nhóm bằng SQL thuần (Sản phẩm 4 Quý, Thu-Chi 3 Năm, KH, NV)
 *      + GET  /api/admin/search/sql  : Tìm kiếm nâng cao AND / OR / > / < bằng SQL có tham số (?)
 *      + POST /api/admin/campaigns   : Thêm/Sửa Chương trình Khuyến mãi Lớn (promotion_campaigns)
 *      + POST /api/admin/promotions  : Thêm/Sửa Mã Voucher gắn vào Chương trình KM (3 kiểu KM)
 *      + PUT  /api/admin/orders/:id/status : Cập nhật trạng thái Hóa đơn (C1 duyệt 1 chạm, hoàn kho khi hủy)
 * ======================================================================================
 */

/**
 * ======================================================================================
 * THƯ VIỆN CÂU LỆNH SQL TÍCH HỢP TRONG HỆ THỐNG (ĐỂ HỌC TẬP & BẢO VỆ ĐỒ ÁN CNPM)
 * Toàn bộ các chức năng Tính tổng (SUM), Thống kê theo Quý (QUARTER), Năm (YEAR),
 * Gom nhóm (GROUP BY) và Tìm kiếm nâng cao (WHERE ... AND / OR / > / <) đều chạy SQL
 * trực tiếp trên CSDL SQLite thông qua API /api/admin/stats/sql và /api/admin/search/sql.
 * ======================================================================================
 */
const THU_VIEN_CAU_LENH_SQL = {
    // [1] TÍNH TỔNG HÓA ĐƠN THEO TỪNG QUÝ (QUARTER 1..4) VÀ NĂM
    TONG_HOA_DON_THEO_QUY_NAM: `
SELECT ((CAST(strftime('%m', created_at) AS INTEGER) - 1) / 3 + 1) AS quarter,
       COUNT(order_id) AS so_hoa_don,
       SUM(total_amount) AS tong_tien_goc,
       SUM(discount_amount) AS tong_giam_voucher,
       SUM(final_amount) AS tong_thuc_thu
FROM orders
WHERE status != 'Đã hủy' AND created_at BETWEEN ? AND ?
GROUP BY quarter ORDER BY quarter ASC`,

    // [2] THỐNG KÊ TOP 10 SẢN PHẨM THEO 4 QUÝ (QUARTER) DÙNG SUM + CASE WHEN + GROUP BY
    TOP_SAN_PHAM_4_QUY: `
SELECT p.product_id, p.product_name, SUM(od.quantity) AS totalQty,
       SUM(CASE WHEN QUARTER(o.created_at) = 1 THEN thuc_thu ELSE 0 END) AS Q1,
       SUM(CASE WHEN QUARTER(o.created_at) = 2 THEN thuc_thu ELSE 0 END) AS Q2,
       SUM(CASE WHEN QUARTER(o.created_at) = 3 THEN thuc_thu ELSE 0 END) AS Q3,
       SUM(CASE WHEN QUARTER(o.created_at) = 4 THEN thuc_thu ELSE 0 END) AS Q4,
       SUM(thuc_thu) AS totalPeriod
FROM products p
LEFT JOIN order_details od ON p.product_id = od.product_id
LEFT JOIN orders o ON od.order_id = o.order_id AND o.status != 'Đã hủy'
WHERE o.created_at BETWEEN ? AND ?
GROUP BY p.product_id ORDER BY totalPeriod DESC`,

    // [3] THỐNG KÊ TỔNG THU - TỔNG CHI - (THU TRỪ CHI) 3 NĂM GẦN NHẤT (GROUP BY YEAR)
    THU_CHI_3_NAM: `
SELECT strftime('%Y', created_at) AS year, SUM(final_amount) AS total_income
FROM orders WHERE status != 'Đã hủy' GROUP BY year;
SELECT strftime('%Y', import_date) AS year, SUM(total_cost) AS total_expense
FROM import_receipts GROUP BY year;`,

    // [4] THỐNG KÊ TỔNG TIỀN MUA THEO KHÁCH HÀNG (LEFT JOIN + SUM + GROUP BY)
    DOANH_THU_THEO_KHACH_HANG: `
SELECT u.user_id, u.full_name, COUNT(o.order_id) AS order_count,
       SUM(o.discount_amount) AS discount_total, SUM(o.final_amount) AS net_spent
FROM users u LEFT JOIN orders o ON u.user_id = o.user_id AND o.status != 'Đã hủy'
WHERE u.role = 'Customer' AND o.created_at BETWEEN ? AND ?
GROUP BY u.user_id ORDER BY net_spent DESC`,

    // [5] THỐNG KÊ DOANH SỐ THEO NHÂN VIÊN PHỤ TRÁCH (LEFT JOIN + SUM + GROUP BY)
    DOANH_SO_THEO_NHAN_VIEN: `
SELECT e.employee_id, e.full_name, COUNT(DISTINCT o.order_id) AS order_count,
       SUM(o.final_amount) AS sales_revenue
FROM employees e LEFT JOIN orders o ON e.employee_id = o.employee_id AND o.status != 'Đã hủy'
WHERE o.created_at BETWEEN ? AND ?
GROUP BY e.employee_id ORDER BY sales_revenue DESC`,

    // [6] TÌM KIẾM NÂNG CAO KHÁCH HÀNG (VD: Ở TP.HCM HOẶC HÀ NỘI) BẰNG SQL WHERE ... OR ...
    TIM_KHACH_HANG_SQL: `
SELECT u.*, COUNT(o.order_id) AS orderCount, SUM(o.final_amount) AS totalSpent
FROM users u LEFT JOIN orders o ON u.user_id = o.user_id AND o.status != 'Đã hủy'
WHERE LOWER(u.address) LIKE '%hcm%' OR LOWER(u.address) LIKE '%hà nội%'
GROUP BY u.user_id ORDER BY u.user_id DESC`,

    // [7] TÌM KIẾM NÂNG CAO SẢN PHẨM (VD: GIÁ < 28TR AND TỒN >= 5) BẰNG SQL WHERE ... AND ...
    TIM_SAN_PHAM_SQL: `
SELECT * FROM products WHERE price < ? AND stock_quantity >= ? ORDER BY product_id DESC`,

    // [8] TÌM KIẾM HÓA ĐƠN THEO TRẠNG THÁI, GIÁ TRỊ & SẮP XẾP BẰNG SQL
    TIM_HOA_DON_SQL: `
SELECT o.*, e.full_name AS employee_name
FROM orders o LEFT JOIN employees e ON o.employee_id = e.employee_id
WHERE o.status = ? AND o.final_amount > ?
ORDER BY o.final_amount DESC`
};

let cachedProducts = [];
let cachedOrders = [];
let cachedImports = [];
let cachedUsers = [];
let cachedSuppliers = [];
let cachedCampaigns = [];
let selectedCampaignId = null;
let cachedPromotions = [];
let cachedEmployees = [];
let cachedAddresses = [];
let cachedQuarterlyStats = [];
let cachedQuarterTotals = {};
let cachedThreeYearStats = [];
let cachedAdminNotifs = [];

let selectedOrderId = null;
let selectedImportId = null;
let currentOrderStatusFilter = 'ALL';
let summaryCashChartInstance = null;
let quarterlyChartInstance = null;
let customerStatsChartInstance = null;
let employeeStatsChartInstance = null;
let currentChartMode = 'grouped';
let summaryCashChartScope = 'period'; // 'period' | '3years'
let statDimension = 'product'; // 'product' | 'customer' | 'employee'
let statSpotlightKey = '';
let statTopLimit = 10; // 5 | 10 | 'ALL'
let showAllStats = false;
let orderCurrentPage = 1;
const ORDER_PAGE_SIZE = 8;
let lastFilteredOrders = [];
let lastFilteredProductStats = [];
let lastFilteredCustomerStats = [];
let lastFilteredEmployeeStats = [];
let lastFilteredThreeYears = [];
let lastFilteredPeriodLabel = 'Năm 2026 (4 Quý)';
let lastPeriodSummary = { income: 0, expense: 0, net: 0, units: 0 };
let activePromoTypeFilter = 'ALL';
let selectedPromoCode = null;
let lastKnownOrderTopId = null;

const vnd = (n) => Number(n || 0).toLocaleString('vi-VN') + ' ₫';

const tabTitles = {
    'tab-dash': 'Trung Tâm Thống Kê Đa Chiều (Thu–Chi 3 Năm, Top 5/10 SP 4 Quý, Khách Hàng & Nhân Viên)',
    'tab-order': 'Quản Lý Hóa Đơn & Chi Tiết Hóa Đơn (Main – SubForm & C1)',
    'tab-prod': 'Danh Mục Thiết Bị, Tìm Kiếm Nâng Cao & Đọc/Ghi Excel',
    'tab-import': 'Quản Lý Phiếu Nhập Kho & Chi Tiết Nhập (Main – SubForm)',
    'tab-supp': 'Quản Lý Đối Tác Nhà Cung Cấp',
    'tab-promo': 'Quản Lý Khuyến Mãi & Chi Tiết Khuyến Mãi (4 Loại – Main SubForm)',
    'tab-reviews': 'Quản Lý Đánh Giá Của Khách Hàng',
    'tab-user': 'Quản Lý Khách Hàng & Tìm Kiếm Nâng Cao (AND / OR / > / <)',
    'tab-addr': 'Sổ Địa Chỉ Giao Hàng',
    'tab-emp': 'Quản Lý Nhân Sự Cửa Hàng'
};

let adminSnap = {
    notifs: '',
    badges: '',
    stats: '',
    orders: '',
    selectedOrder: '',
    products: '',
    aux: ''
};

function dangTuongTacTrongVung(containerId = '') {
    const active = document.activeElement;
    if (!active || active === document.body) return false;
    const isControl = ['INPUT', 'SELECT', 'TEXTAREA'].includes(active.tagName);
    if (!isControl) return false;
    if (!containerId) return true;
    const box = document.getElementById(containerId);
    return Boolean(box && box.contains(active));
}

function coModalDangMo() {
    return Boolean(document.querySelector('.modal.show'));
}

/** [CHỨC NĂNG] Chuyển đổi qua lại giữa các phân hệ quản trị (Thống kê, Hóa đơn, Sản phẩm, Khuyến mãi...) */
function chuyenTabQuanTri(tabId, el) {
    document.querySelectorAll('.admin-tab').forEach(t => t.style.display = 'none');
    document.getElementById(tabId).style.display = 'block';
    document.querySelectorAll('.sidebar-link').forEach(b => b.classList.remove('active'));
    if (el) el.classList.add('active');
    document.getElementById('pageTitle').innerText = tabTitles[tabId] || 'Bảng Điều Khiển';
    if (daDangNhapAdmin) {
        if (tabId === 'tab-order') { hienThiBangHoaDon(); hienThiSubFormChiTietHoaDon(); }
        else if (tabId === 'tab-stat') { hienThiThongKeVaBieuDo4Quy(); }
        else if (tabId === 'tab-prod') { timKiemSanPham(); }
        else if (tabId === 'tab-promo') { hienThiChuongTrinhKhuyenMai(); }
        else if (tabId === 'tab-import') { hienThiBangPhieuNhapKho(); }
    }
}

/** [CHỨC NĂNG] Hiển thị hộp thông báo nổi (Toast) góc dưới màn hình khi thao tác thành công/lỗi */
function hienThiThongBaoNoi(title, message, isError = false) {
    const container = document.getElementById('toastContainer');
    const toast = document.createElement('div');
    toast.className = 'custom-toast';
    if (isError) toast.style.borderLeftColor = '#ef4444';
    toast.innerHTML = `
    <div class="d-flex justify-content-between align-items-start mb-1">
<strong class="text-white"><i class="fa-solid ${isError ? 'fa-circle-exclamation text-danger' : 'fa-circle-check text-warning'} me-1"></i>${title}</strong>
<button type="button" class="btn-close btn-close-white" style="font-size:0.6rem;" onclick="this.parentElement.parentElement.remove()"></button>
    </div>
    <div class="text-light opacity-90">${message}</div>
`;
    container.appendChild(toast);
    setTimeout(() => {
        if (toast.parentElement) toast.remove();
    }, 5000);
}

/** [CHỨC NĂNG] Hiển thị thông báo kết quả xử lý từ Server (thành công hoặc cảnh báo lỗi nghiệp vụ) */
function thongBaoHeThong(msg, isErr = false) {
    hienThiThongBaoNoi(isErr ? 'Thông báo lỗi' : 'Thành công', msg, isErr);
}

let daDangNhapAdmin = false;

function hienThiDangNhapAdmin(message = '') {
    daDangNhapAdmin = false;
    sessionStorage.removeItem('adminSession');
    document.getElementById('adminMainContent').style.setProperty('display', 'none', 'important');
    document.getElementById('adminLoginOverlay').style.display = 'flex';
    const error = document.getElementById('loginErr');
    error.className = message ? 'alert alert-danger py-2 small' : '';
    error.textContent = message;
}

function hienThiQuanTri(user) {
    daDangNhapAdmin = true;
    adminSnap = { notifs: '', badges: '', stats: '', orders: '', selectedOrder: '', products: '', aux: '' };
    document.getElementById('loginErr').textContent = '';
    document.getElementById('loginErr').className = '';
    document.getElementById('adminLoginOverlay').style.display = 'none';
    document.getElementById('adminMainContent').style.setProperty('display', 'flex', 'important');
    document.getElementById('adminWelcome').innerText = user.full_name;
    taiDuLieuQuanTri(true);
}

async function kiemTraPhienDangNhapAdmin() {
    sessionStorage.removeItem('adminSession');
    try {
        const res = await fetch('/api/admin/session');
        if (res.status === 401) return hienThiDangNhapAdmin();
        if (!res.ok) throw new Error('Không thể kiểm tra phiên đăng nhập.');
        const data = await res.json();
        hienThiQuanTri(data.user);
    } catch (error) {
        console.error('Lỗi kiểm tra phiên quản trị:', error);
        hienThiDangNhapAdmin('Không thể kết nối máy chủ để kiểm tra đăng nhập.');
    }
}

document.getElementById('formAdminLogin').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
        const res = await fetch('/api/admin/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                username: document.getElementById('admUser').value,
                password: document.getElementById('admPass').value
            })
        });
        const d = await res.json();
        if (res.ok && d.success) {
            document.getElementById('admPass').value = '';
            hienThiQuanTri(d.user);
        } else {
            hienThiDangNhapAdmin(d.message || 'Không thể đăng nhập.');
        }
    } catch (error) {
        console.error('Lỗi đăng nhập quản trị:', error);
        hienThiDangNhapAdmin('Không thể kết nối máy chủ. Vui lòng thử lại.');
    }
});

/** [CHỨC NĂNG] Đăng xuất tài khoản Quản trị viên và xóa phiên làm việc */
async function dangXuatAdmin() {
    try {
        const res = await fetch('/api/admin/logout', { method: 'POST' });
        if (!res.ok && res.status !== 401) throw new Error('Không thể đăng xuất.');
        hienThiDangNhapAdmin();
    } catch (error) {
        console.error('Lỗi đăng xuất quản trị:', error);
        thongBaoHeThong('Không thể đăng xuất. Vui lòng thử lại.', true);
    }
}

/** [CHỨC NĂNG] Gọi API GET /api/admin/data (chạy hàng loạt câu SQL SELECT ... JOIN trong DAL/storeDAL.js) để đồng bộ toàn hệ thống */
async function taiDuLieuQuanTri(showFeedback = false, isBackground = false) {
    if (!daDangNhapAdmin) return;
    try {
        const res = await fetch('/api/admin/data');
        if (res.status === 401) return hienThiDangNhapAdmin('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
        const json = await res.json();
        if (!res.ok || !json.success) throw new Error(json.message || 'Không thể tải dữ liệu quản trị.');
        const d = json.data;

        if (d.orders && d.orders.length > 0) {
            const topOrder = d.orders[0];
            if (lastKnownOrderTopId !== null && topOrder.order_id > lastKnownOrderTopId) {
                hienThiThongBaoNoi(
                    `Đơn hàng mới #${topOrder.invoice_code}!`,
                    `Khách hàng <b>${topOrder.customer_name}</b> vừa đặt đơn trị giá <b>${vnd(topOrder.final_amount)}</b>. Nhấn <b>C1</b> để xác nhận ngay!`
                );
            }
            lastKnownOrderTopId = topOrder.order_id;
        }

        cachedProducts = d.products || [];
        cachedOrders = d.orders || [];
        cachedImports = d.imports || [];
        cachedUsers = d.users || [];
        cachedSuppliers = d.suppliers || [];
        cachedCampaigns = d.campaigns || [];
        cachedPromotions = d.promotions || [];
        cachedEmployees = d.employees || [];
        cachedAddresses = d.addresses || [];
        cachedQuarterlyStats = d.quarterlyProductStats || [];
        cachedQuarterTotals = d.quarterTotals || {};
        cachedThreeYearStats = d.threeYearStats || [];
        cachedAdminNotifs = d.notifications || [];

        if (!selectedOrderId && cachedOrders.length > 0) {
            selectedOrderId = cachedOrders[0].order_id;
        } else if (selectedOrderId && !cachedOrders.some(o => o.order_id === selectedOrderId) && cachedOrders.length > 0) {
            selectedOrderId = cachedOrders[0].order_id;
        }

        if (!selectedImportId && cachedImports.length > 0) {
            selectedImportId = cachedImports[0].receipt_id;
        } else if (selectedImportId && !cachedImports.some(i => i.receipt_id === selectedImportId) && cachedImports.length > 0) {
            selectedImportId = cachedImports[0].receipt_id;
        }

        const snapNotifs = JSON.stringify(cachedAdminNotifs);
        const snapBadges = JSON.stringify([d.pendingOrdersCount, cachedProducts.length, cachedOrders.length, cachedImports.length]);
        const snapOrders = JSON.stringify(cachedOrders);
        const curSelOrder = cachedOrders.find(o => o.order_id === selectedOrderId) || null;
        const snapSelectedOrder = JSON.stringify(curSelOrder);
        const snapProducts = JSON.stringify(cachedProducts);
        const snapAux = JSON.stringify({
            suppliers: cachedSuppliers,
            employees: cachedEmployees,
            imports: cachedImports,
            campaigns: cachedCampaigns,
            promotions: cachedPromotions,
            reviews: d.reviews || [],
            users: cachedUsers,
            addresses: cachedAddresses
        });
        const snapStats = JSON.stringify([d.totalRevenue, d.totalImportCost, d.processingOrdersCount, cachedOrders.length, cachedImports.length]);

        // Khi tự động đồng bộ nền (isBackground=true): CHỈ cập nhật phần dữ liệu thật sự thay đổi và TUYỆT ĐỐI không reset dropdown/form/scroll người dùng đang thao tác!
        if (!isBackground || snapNotifs !== adminSnap.notifs) {
            adminSnap.notifs = snapNotifs;
            hienThiDanhSachThongBao();
        }
        if (!isBackground || snapBadges !== adminSnap.badges) {
            adminSnap.badges = snapBadges;
            hienThiCanhBaoKhoVaBadge(d);
        }
        if (!isBackground || (snapStats !== adminSnap.stats && !dangTuongTacTrongVung('tab-stat'))) {
            adminSnap.stats = snapStats;
            await taiThongKeTuSQL();
            hienThiThongKeVaBieuDo4Quy();
        }
        if (!isBackground || (snapOrders !== adminSnap.orders && !dangTuongTacTrongVung('tab-order'))) {
            adminSnap.orders = snapOrders;
            hienThiBangHoaDon();
        }
        if (!isBackground || (snapSelectedOrder !== adminSnap.selectedOrder && !dangTuongTacTrongVung('orderRightCornerInspector'))) {
            adminSnap.selectedOrder = snapSelectedOrder;
            hienThiSubFormChiTietHoaDon();
        }
        if (!isBackground || (snapProducts !== adminSnap.products && !dangTuongTacTrongVung('tab-prod') && !coModalDangMo())) {
            adminSnap.products = snapProducts;
            timKiemSanPham();
        }
        if (!isBackground || (snapAux !== adminSnap.aux && !dangTuongTacTrongVung() && !coModalDangMo())) {
            adminSnap.aux = snapAux;
            hienThiCacBangDanhMucPhu(d, isBackground);
        }
    } catch (err) {
        console.error("Lỗi nạp dữ liệu Admin:", err);
    }
}

/** [CHỨC NĂNG] Hiển thị danh sách thông báo đơn hàng mới từ bảng SQL notifications (SELECT * FROM notifications) */
function hienThiDanhSachThongBao() {
    const unread = cachedAdminNotifs.filter(n => !n.is_read).length;
    const badge = document.getElementById('adminNotifBadge');
    if (unread > 0) {
        badge.style.display = 'inline-block';
        badge.innerText = unread;
    } else {
        badge.style.display = 'none';
    }

    const listEl = document.getElementById('adminNotifList');
    if (cachedAdminNotifs.length === 0) {
        listEl.innerHTML = '<div class="p-3 text-center text-muted small">Chưa có thông báo mới</div>';
        return;
    }
    listEl.innerHTML = cachedAdminNotifs.map(n => `
    <div class="notif-item ${!n.is_read ? 'unread' : ''}">
<div class="d-flex justify-content-between">
    <strong class="text-dark">${n.title}</strong>
    <small class="text-muted" style="font-size:0.7rem;">${(n.created_at || '').substring(11, 16)}</small>
</div>
<div class="text-secondary mt-1">${n.message}</div>
    </div>
`).join('');
}

/** [CHỨC NĂNG] Gọi API đánh dấu đã đọc thông báo (SQL: UPDATE notifications SET is_read = 1 WHERE target_role = 'Admin') */
async function danhDauDaDocThongBao() {
    await fetch('/api/notifications/read', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target_role: 'Admin', user_id: 0 })
    });
    document.getElementById('adminNotifBadge').style.display = 'none';
}

const TOP10_COLORS = [
    '#16a34a', '#2563eb', '#f59e0b', '#0d9488', '#dc2626',
    '#7c3aed', '#ea580c', '#0284c7', '#db2777', '#4f46e5'
];

/** [CHỨC NĂNG] Chuyển đổi chuỗi ngày giờ SQLite (YYYY-MM-DD HH:MM:SS) sang đối tượng Date cục bộ */
function chuyenChuoiNgayGio(dtStr) {
    if (!dtStr) return null;
    const clean = String(dtStr).trim().replace(' ', 'T');
    const dt = new Date(clean);
    return isNaN(dt.getTime()) ? null : dt;
}

/** [CHỨC NĂNG] Xác định khoảng ngày bắt đầu/kết thúc & các mốc Quý/Tháng/3 Năm đang chọn trên bộ lọc thống kê */
function layKhoangThoiGianThongKe() {
    const mode = document.getElementById('statPeriodMode')?.value || 'year';
    const year = Number(document.getElementById('statYearSelect')?.value) || new Date().getFullYear();
    const month = Number(document.getElementById('statMonthSelect')?.value) || (new Date().getMonth() + 1);
    const quarter = Number(document.getElementById('statQuarterSelect')?.value) || 4;
    const half = Number(document.getElementById('statHalfSelect')?.value) || 2;
    const nine = Number(document.getElementById('statNineSelect')?.value) || 1;
    const fromStr = document.getElementById('statFromDate')?.value || `${year}-01-01`;
    const toStr = document.getElementById('statToDate')?.value || `${year}-12-31`;

    let startDate, endDate, label, shortLabel, buckets = [];

    if (mode === 'year') {
        startDate = new Date(year, 0, 1, 0, 0, 0);
        endDate = new Date(year, 11, 31, 23, 59, 59);
        label = `Năm ${year} (4 Quý)`;
        shortLabel = `Năm ${year}`;
        buckets = [
            { key: 'Q1', label: `Quý 1 (T1–T3)`, match: (dt) => dt.getFullYear() === year && dt.getMonth() < 3 },
            { key: 'Q2', label: `Quý 2 (T4–T6)`, match: (dt) => dt.getFullYear() === year && dt.getMonth() >= 3 && dt.getMonth() < 6 },
            { key: 'Q3', label: `Quý 3 (T7–T9)`, match: (dt) => dt.getFullYear() === year && dt.getMonth() >= 6 && dt.getMonth() < 9 },
            { key: 'Q4', label: `Quý 4 (T10–T12)`, match: (dt) => dt.getFullYear() === year && dt.getMonth() >= 9 }
        ];
    } else if (mode === 'three_years') {
        const curYr = new Date().getFullYear();
        const y0 = curYr - 2, y1 = curYr - 1, y2 = curYr;
        startDate = new Date(y0, 0, 1, 0, 0, 0);
        endDate = new Date(y2, 11, 31, 23, 59, 59);
        label = `3 Năm Gần Nhất (${y0} – ${y1} – ${y2})`;
        shortLabel = `${y0}–${y2}`;
        buckets = [y0, y1, y2].map(yr => ({
            key: `Y${yr}`,
            label: `Năm ${yr}`,
            match: (dt) => dt.getFullYear() === yr
        }));
    } else if (mode === 'month') {
        startDate = new Date(year, month - 1, 1, 0, 0, 0);
        endDate = new Date(year, month, 0, 23, 59, 59);
        label = `Tháng ${month}/${year}`;
        shortLabel = `T${month}/${year}`;
        buckets = [
            { key: `M${month}`, label: `Tháng ${month}/${year}`, match: (dt) => dt.getFullYear() === year && (dt.getMonth() + 1) === month }
        ];
    } else if (mode === 'quarter') {
        const mStart = (quarter - 1) * 3;
        startDate = new Date(year, mStart, 1, 0, 0, 0);
        endDate = new Date(year, mStart + 3, 0, 23, 59, 59);
        label = `Quý ${quarter}/${year} (T${mStart + 1} – T${mStart + 3})`;
        shortLabel = `Q${quarter}/${year}`;
        for (let m = mStart; m < mStart + 3; m++) {
            buckets.push({ key: `M${m + 1}`, label: `Tháng ${m + 1}/${year}`, match: (dt) => dt.getFullYear() === year && dt.getMonth() === m });
        }
    } else if (mode === 'half') {
        const mStart = half === 1 ? 0 : 6;
        startDate = new Date(year, mStart, 1, 0, 0, 0);
        endDate = new Date(year, mStart + 6, 0, 23, 59, 59);
        label = half === 1 ? `6 tháng đầu năm ${year} (T1 – T6)` : `6 tháng cuối năm ${year} (T7 – T12)`;
        shortLabel = half === 1 ? `6T đầu ${year}` : `6T cuối ${year}`;
        for (let m = mStart; m < mStart + 6; m++) {
            buckets.push({ key: `M${m + 1}`, label: `T${m + 1}/${year}`, match: (dt) => dt.getFullYear() === year && dt.getMonth() === m });
        }
    } else if (mode === 'nine') {
        const mStart = nine === 1 ? 0 : 3;
        startDate = new Date(year, mStart, 1, 0, 0, 0);
        endDate = new Date(year, mStart + 9, 0, 23, 59, 59);
        label = nine === 1 ? `9 tháng đầu năm ${year} (T1 – T9)` : `9 tháng cuối năm ${year} (T4 – T12)`;
        shortLabel = nine === 1 ? `9T đầu ${year}` : `9T cuối ${year}`;
        const qIndices = nine === 1 ? [0, 1, 2] : [1, 2, 3];
        for (const qIdx of qIndices) {
            buckets.push({
                key: `Q${qIdx + 1}`,
                label: `Quý ${qIdx + 1} (T${qIdx * 3 + 1}–T${qIdx * 3 + 3})`,
                match: (dt) => dt.getFullYear() === year && Math.floor(dt.getMonth() / 3) === qIdx
            });
        }
    } else {
        const fParts = fromStr.split('-').map(Number);
        const tParts = toStr.split('-').map(Number);
        startDate = fParts.length === 3 ? new Date(fParts[0], fParts[1] - 1, fParts[2], 0, 0, 0) : new Date(year, 0, 1);
        endDate = tParts.length === 3 ? new Date(tParts[0], tParts[1] - 1, tParts[2], 23, 59, 59) : new Date(year, 11, 31, 23, 59, 59);
        if (endDate < startDate) endDate = new Date(startDate.getTime() + 86399000);
        label = `Từ ${dinhDangNgayGioNgan(fromStr).trim()} đến ${dinhDangNgayGioNgan(toStr).trim()}`;
        shortLabel = `${fromStr.slice(5)} → ${toStr.slice(5)}`;
        const cur = new Date(startDate.getFullYear(), startDate.getMonth(), 1);
        const limit = new Date(endDate.getFullYear(), endDate.getMonth(), 1);
        const monthCount = (limit.getFullYear() - cur.getFullYear()) * 12 + limit.getMonth() - cur.getMonth() + 1;
        if (monthCount <= 12) {
            while (cur <= limit) {
                const cy = cur.getFullYear(), cm = cur.getMonth();
                buckets.push({ key: `${cy}-${cm + 1}`, label: `T${cm + 1}/${cy}`, match: (dt) => dt.getFullYear() === cy && dt.getMonth() === cm });
                cur.setMonth(cur.getMonth() + 1);
            }
        } else {
            const firstYear = cur.getFullYear(), lastYear = limit.getFullYear();
            const step = Math.ceil((lastYear - firstYear + 1) / 120);
            for (let first = firstYear; first <= lastYear; first += step) {
                const last = Math.min(first + step - 1, lastYear);
                buckets.push({
                    key: `Y${first}`, label: first === last ? `Năm ${first}` : `${first}–${last}`,
                    match: (dt) => dt.getFullYear() >= first && dt.getFullYear() <= last
                });
            }
        }
    }

    return { mode, year, startDate, endDate, label, shortLabel, buckets };
}

/** [CHỨC NĂNG] Ẩn/hiện các ô chọn phụ (Tháng, Quý, 6 Tháng, 9 Tháng, Từ ngày-Đến ngày) theo kỳ báo cáo */
function dongBoHienThiBoLocThongKe() {
    const mode = document.getElementById('statPeriodMode')?.value || 'year';
    const show = (id, cond) => { const el = document.getElementById(id); if (el) el.style.display = cond ? 'block' : 'none'; };
    show('wrapStatYear', mode !== 'range' && mode !== 'three_years');
    show('wrapStatMonth', mode === 'month');
    show('wrapStatQuarter', mode === 'quarter');
    show('wrapStatHalf', mode === 'half');
    show('wrapStatNine', mode === 'nine');
    show('wrapStatRange', mode === 'range');

    // Đồng bộ nút Segmented Pill (Tháng | Quý (4 Quý) | 3 Năm | Khoảng ngày)
    const segMap = {
        month: 'segModeMonth',
        year: 'segModeYear',
        three_years: 'segModeThreeYears',
        range: 'segModeRange'
    };
    Object.entries(segMap).forEach(([k, id]) => {
        const btn = document.getElementById(id);
        if (btn) btn.classList.toggle('active', mode === k);
    });
}

/** [CHỨC NĂNG] Chuyển nhanh kỳ báo cáo bằng thanh nút bấm (Tháng | Quý | 3 Năm | Khoảng ngày) */
function chuyenNhanhKyThongKe(mode) {
    const modeEl = document.getElementById('statPeriodMode');
    if (modeEl) modeEl.value = mode;
    statSpotlightKey = '';
    khiDoiBoLocThongKe();
}

/** [CHỨC NĂNG] Làm nổi bật nút nhóm thống kê đang chọn (Sản phẩm | Thu-Chi 3 Năm | Khách hàng | Nhân viên) */
function dongBoNutChonNhomThongKe() {
    const map = {
        product: 'pillDimProduct',
        cashflow: 'pillDimCashflow',
        customer: 'pillDimCustomer',
        employee: 'pillDimEmployee'
    };
    Object.entries(map).forEach(([k, id]) => {
        const el = document.getElementById(id);
        if (el) el.classList.toggle('active', statDimension === k);
    });
}

/** [CHỨC NĂNG] Chuyển nhanh giữa 4 nhóm thống kê đồ án (Sản phẩm 4 Quý, Thu-Chi 3 Năm, Khách hàng, Nhân viên) */
function chuyenNhanhNhomThongKe(dim) {
    statDimension = dim || 'product';
    const sel = document.getElementById('statDimensionSelect');
    if (sel) sel.value = statDimension;
    statSpotlightKey = '';
    dongBoNutChonNhomThongKe();
    hienThiThongKeVaBieuDo4Quy();
}

/** [CHỨC NĂNG] Xử lý sự kiện đổi dropdown "Xem theo" và vẽ lại bảng ma trận + biểu đồ */
function khiDoiChieuThongKe() {
    const sel = document.getElementById('statDimensionSelect');
    statDimension = sel ? sel.value : 'product';
    statSpotlightKey = '';
    dongBoNutChonNhomThongKe();
    hienThiThongKeVaBieuDo4Quy();
}

/** [CHỨC NĂNG] Chọn 1 sản phẩm/khách hàng/nhân viên cụ thể để phóng to xem biểu đồ riêng qua 4 Quý */
function chonMucXemBieuDoRieng(key) {
    statSpotlightKey = key || '';
    const sel = document.getElementById('statSpotlightSelect');
    if (sel) sel.value = statSpotlightKey;
    const resetBtn = document.getElementById('btnResetSpotlight');
    if (resetBtn) resetBtn.style.display = statSpotlightKey ? 'inline-flex' : 'none';
    hienThiThongKeVaBieuDo4Quy();
}

/** [CHỨC NĂNG] Đổi giới hạn hiển thị Top 5 / Top 10 (mặc định) / Tất cả */
function chonGioiHanTopThongKe(limit) {
    statTopLimit = limit;
    showAllStats = (limit === 'ALL');
    const topSel = document.getElementById('statTopLimitSelect');
    if (topSel) topSel.value = String(limit);
    statSpotlightKey = '';
    hienThiThongKeVaBieuDo4Quy();
}

/** [CHỨC NĂNG] Chọn phạm vi biểu đồ Thu - Chi theo Kỳ đang chọn hoặc 3 Năm gần nhất */
function chonPhamViBieuDoThuChi(scope) {
    summaryCashChartScope = scope;
    document.getElementById('btnCashModePeriod')?.classList.toggle('active', scope === 'period');
    document.getElementById('btnCashMode3Years')?.classList.toggle('active', scope === '3years');
    hienThiThongKeVaBieuDo4Quy();
}

/**
 * =========================================================================
 * CHỨC NĂNG: TÍNH TỔNG HÓA ĐƠN THEO QUÝ (QUARTER), NĂM & THỐNG KÊ 4 NHÓM BẰNG SQL
 * LUỒNG 3 LỚP: admin.js -> GET /api/admin/stats/sql -> storeBLL -> storeDAL (SQLite)
 * CÂU LỆNH SQL THỰC THI (xem THU_VIEN_CAU_LENH_SQL):
 *   - [1] TONG_HOA_DON_THEO_QUY_NAM : SELECT quarter, SUM(total_amount), SUM(discount_amount), SUM(final_amount) GROUP BY quarter
 *   - [2] TOP_SAN_PHAM_4_QUY        : SELECT product_name, SUM(quantity), Q1..Q4 GROUP BY product_id ORDER BY totalPeriod DESC
 *   - [3] THU_CHI_3_NAM             : SELECT year, SUM(final_amount) GROUP BY year & SUM(total_cost) GROUP BY year
 *   - [4] DOANH_THU_THEO_KHACH_HANG : SELECT user_id, COUNT(order_id), SUM(final_amount) GROUP BY user_id
 *   - [5] DOANH_SO_THEO_NHAN_VIEN   : SELECT employee_id, SUM(final_amount), SUM(import_cost) GROUP BY employee_id
 * =========================================================================
 */
let duLieuThongKeSQL = null;
async function taiThongKeTuSQL() {
    try {
        const win = layKhoangThoiGianThongKe();
        const pad = (n) => String(n).padStart(2, '0');
        const fmtSqlDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
        const url = `/api/admin/stats/sql?startDate=${encodeURIComponent(fmtSqlDate(win.startDate))}&endDate=${encodeURIComponent(fmtSqlDate(win.endDate))}`;
        const res = await fetch(url);
        const json = await res.json();
        if (json && json.success && json.data) {
            duLieuThongKeSQL = json.data;
            // Đồng bộ trực tiếp kết quả tính bằng SQL (SUM / QUARTER / GROUP BY) vào biến báo cáo
            if (Array.isArray(json.data.threeYearStats) && json.data.threeYearStats.length > 0) {
                lastFilteredThreeYears = json.data.threeYearStats;
            }
            if (Array.isArray(json.data.productStats) && json.data.productStats.length > 0) {
                lastFilteredProductStats = json.data.productStats;
            }
            if (Array.isArray(json.data.customerStats) && json.data.customerStats.length > 0) {
                lastFilteredCustomerStats = json.data.customerStats;
            }
            if (Array.isArray(json.data.employeeStats) && json.data.employeeStats.length > 0) {
                lastFilteredEmployeeStats = json.data.employeeStats;
            }
            if (json.data.summary) {
                lastPeriodSummary = json.data.summary;
            }
        }
    } catch (err) {
        console.warn('Fallback RAM cache khi tải SQL stats:', err.message);
    }
}

/** [CHỨC NĂNG] Khi người dùng thay đổi bộ lọc thống kê -> chờ SQL /api/admin/stats/sql trả về rồi mới vẽ bảng & biểu đồ */
async function khiDoiBoLocThongKe() {
    dongBoHienThiBoLocThongKe();
    const chartSel = document.getElementById('statChartTypeSelect');
    if (chartSel) {
        currentChartMode = chartSel.value;
    }
    await taiThongKeTuSQL();
    hienThiThongKeVaBieuDo4Quy();
}

/** [CHỨC NĂNG] Đổi kiểu biểu đồ Chart.js (Cột nhóm / Cột chồng / Đường / Tròn) */
function chonKieuBieuDoThongKe(mode) {
    currentChartMode = mode;
    const sel = document.getElementById('statChartTypeSelect');
    if (sel) sel.value = mode;
    khiDoiBoLocThongKe();
}

/** [CHỨC NĂNG] Đặt lại toàn bộ bộ lọc thống kê về mặc định Năm hiện hành (4 Quý, Top 10) */
function datLaiBoLocVeNamHienHanh() {
    const yr = new Date().getFullYear();
    const modeEl = document.getElementById('statPeriodMode');
    const yrEl = document.getElementById('statYearSelect');
    const dimEl = document.getElementById('statDimensionSelect');
    if (modeEl) modeEl.value = 'year';
    if (yrEl) yrEl.value = String(yr);
    if (dimEl) dimEl.value = 'product';
    statDimension = 'product';
    statSpotlightKey = '';
    statTopLimit = 10;
    showAllStats = false;
    dongBoNutChonNhomThongKe();
    chonGioiHanTopThongKe(10);
    chonKieuBieuDoThongKe('grouped');
}

/** [CHỨC NĂNG] Nút "Xem thêm - Tất cả" / "Thu gọn - Top 10" dưới bảng ma trận */
function batTatXemTatCaThongKe() {
    if (statTopLimit === 'ALL') {
        chonGioiHanTopThongKe(10);
    } else {
        chonGioiHanTopThongKe('ALL');
    }
}

/** [CHỨC NĂNG] Hiển thị cảnh báo tồn kho thấp (<= 5 máy) và sản phẩm chờ định giá từ bảng SQL products */
function hienThiCanhBaoKhoVaBadge(d) {
    // Cập nhật badge đơn chờ trên Sidebar (Tab Hóa đơn tách riêng)
    const pendingCount = d.pendingOrdersCount || 0;
    const sideBadge = document.getElementById('sideBadgePending');
    if (sideBadge) {
        sideBadge.innerText = pendingCount;
        sideBadge.style.display = pendingCount > 0 ? 'inline-block' : 'none';
    }

    // Populate năm khả dụng từ RAM
    const yrSel = document.getElementById('statYearSelect');
    if (yrSel && document.activeElement !== yrSel) {
        const curYr = d.currentYear || new Date().getFullYear();
        const yearsSet = new Set([curYr, curYr - 1]);
        (cachedOrders || []).forEach(o => { const dt = chuyenChuoiNgayGio(o.created_at); if (dt) yearsSet.add(dt.getFullYear()); });
        (cachedImports || []).forEach(i => { const dt = chuyenChuoiNgayGio(i.import_date); if (dt) yearsSet.add(dt.getFullYear()); });
        const years = Array.from(yearsSet).sort((a, b) => b - a);
        const prevVal = yrSel.value || String(curYr);
        yrSel.innerHTML = years.map(y => `<option value="${y}" ${String(y) === prevVal ? 'selected' : ''}>Năm ${y}</option>`).join('');
    }

    dongBoHienThiBoLocThongKe();
}

/**
 * =========================================================================
 * CHỨC NĂNG: HIỂN THỊ BẢNG MA TRẬN 2 TẦNG & BIỂU ĐỒ 4 QUÝ TỪ DỮ LIỆU SQL
 * - Sử dụng dữ liệu tính bằng SQL (SUM, QUARTER, GROUP BY) từ taiThongKeTuSQL()
 * - Rút gọn tối đa logic JS để sinh viên dễ đọc, dễ hiểu và bảo vệ đồ án
 * =========================================================================
 */
function hienThiThongKeVaBieuDo4Quy() {
    const win = layKhoangThoiGianThongKe();
    lastFilteredPeriodLabel = win.label;
    const lblDesc = document.getElementById('lblActivePeriodDesc');
    if (lblDesc) lblDesc.innerText = win.label;
    document.querySelectorAll('.lbl-period-short').forEach(el => el.innerText = win.shortLabel);

    // Lọc hóa đơn & phiếu nhập trong kỳ (đồng bộ với kết quả SQL từ duLieuThongKeSQL)
    const periodOrders = (cachedOrders || []).filter(o => {
        if (o.status !== 'Hoàn thành') return false;
        const dt = chuyenChuoiNgayGio(o.created_at);
        return dt && dt >= win.startDate && dt <= win.endDate;
    });
    const periodProcessingOrders = (cachedOrders || []).filter(o => {
        if (!['Chờ xác nhận', 'Đã xác nhận', 'Đang giao hàng'].includes(o.status)) return false;
        const dt = chuyenChuoiNgayGio(o.created_at);
        return dt && dt >= win.startDate && dt <= win.endDate;
    });
    const processingIncome = periodProcessingOrders.reduce((s, o) => s + (Number(o.final_amount) || 0), 0);
    const periodImports = (cachedImports || []).filter(imp => {
        const dt = chuyenChuoiNgayGio(imp.import_date);
        return dt && dt >= win.startDate && dt <= win.endDate;
    });

    // Ưu tiên lấy kết quả từ câu lệnh SQL (SUM / QUARTER / GROUP BY) tại /api/admin/stats/sql
    const sqlData = duLieuThongKeSQL;
    const totalIncome = periodOrders.reduce((s, o) => s + (Number(o.final_amount) || 0), 0);
    const totalExpense = periodImports.reduce((s, i) => s + (Number(i.total_cost) || 0), 0);
    const netCashflow = totalIncome - totalExpense;
    const totalInvValue = (cachedProducts || []).reduce((s, p) => s + ((Number(p.price) || 0) * (Number(p.stock_quantity) || 0)), 0);

    const bucketIncome = {};
    const bucketExpense = {};
    win.buckets.forEach(b => { bucketIncome[b.key] = 0; bucketExpense[b.key] = 0; });
    periodImports.forEach(imp => {
        const dt = chuyenChuoiNgayGio(imp.import_date);
        if (dt) win.buckets.forEach(b => { if (b.match(dt)) bucketExpense[b.key] += Number(imp.total_cost) || 0; });
    });
    periodOrders.forEach(o => {
        const dt = chuyenChuoiNgayGio(o.created_at);
        const mb = dt ? win.buckets.find(b => b.match(dt)) : null;
        if (mb) bucketIncome[mb.key] += Number(o.final_amount) || 0;
    });

    // Tính giá trị doanh thu theo đúng từng cột kỳ win.buckets (Tháng / Quý / 3T / 6T / 9T / 3 Năm / Khoảng ngày)
    const prodBucketsMap = {};
    (cachedProducts || []).forEach(p => {
        prodBucketsMap[p.product_id] = {};
        win.buckets.forEach(b => { prodBucketsMap[p.product_id][b.key] = 0; });
    });
    periodOrders.forEach(o => {
        const dt = chuyenChuoiNgayGio(o.created_at);
        if (!dt) return;
        const mb = win.buckets.find(b => b.match(dt));
        if (!mb) return;
        const rawOrderTotal = Number(o.total_amount) || 0;
        const netOrderFinal = Number(o.final_amount) || 0;
        const details = (o.details && o.details.length > 0) ? o.details : [];
        details.forEach(d => {
            const pid = Number(d.product_id) || 0;
            if (!pid) return;
            if (!prodBucketsMap[pid]) {
                prodBucketsMap[pid] = {};
                win.buckets.forEach(b => { prodBucketsMap[pid][b.key] = 0; });
            }
            const lineVal = Number(d.line_total) || (Number(d.unit_price || 0) * Number(d.quantity || 1));
            const netPart = rawOrderTotal > 0 ? Math.round((lineVal / rawOrderTotal) * netOrderFinal) : lineVal;
            prodBucketsMap[pid][mb.key] = (prodBucketsMap[pid][mb.key] || 0) + netPart;
        });
    });

    // Lấy thống kê Sản phẩm 4 Quý trực tiếp từ SQL & gắn đầy đủ buckets cho mọi kỳ báo cáo
    const allStatsSorted = (sqlData && Array.isArray(sqlData.productStats) && sqlData.productStats.length > 0)
        ? sqlData.productStats.map(s => {
            const bObj = {
                Q1: Number(s.Q1) || 0, Q2: Number(s.Q2) || 0, Q3: Number(s.Q3) || 0, Q4: Number(s.Q4) || 0,
                ...(prodBucketsMap[s.product_id] || {})
            };
            // Bảo đảm nếu kỳ chỉ có 1 cột (VD: Tháng riêng lẻ) thì cột đó luôn bằng totalPeriod từ SQL
            if (win.buckets.length === 1 && !bObj[win.buckets[0].key] && Number(s.totalPeriod) > 0) {
                bObj[win.buckets[0].key] = Number(s.totalPeriod);
            }
            return {
                ...s,
                Q1: Number(s.Q1) || 0, Q2: Number(s.Q2) || 0, Q3: Number(s.Q3) || 0, Q4: Number(s.Q4) || 0,
                totalPeriod: Number(s.totalPeriod) || 0, totalQty: Number(s.totalQty) || 0,
                buckets: bObj
            };
        })
        : (cachedQuarterlyStats || []).map(s => ({ ...s, buckets: { Q1: s.Q1 || 0, Q2: s.Q2 || 0, Q3: s.Q3 || 0, Q4: s.Q4 || 0, ...(prodBucketsMap[s.product_id] || {}) } }));

    const totalUnitsSold = allStatsSorted.reduce((s, p) => s + (Number(p.totalQty) || 0), 0);

    // Cập nhật 4 thẻ KPI trên đầu
    document.getElementById('stTotalIncome').innerText = vnd(totalIncome);
    document.getElementById('stIncomeSub').innerText = periodProcessingOrders.length > 0
        ? `Doanh thu Hoàn thành (${win.shortLabel}) • +${periodProcessingOrders.length} đơn đang xử lý: ${vnd(processingIncome)}`
        : `Doanh thu đã Hoàn thành kỳ ${win.shortLabel}`;
    document.getElementById('stTotalExpense').innerText = vnd(totalExpense);
    document.getElementById('stExpenseSub').innerText = `${periodImports.length} phiếu nhập kho kỳ ${win.shortLabel}`;
    const netEl = document.getElementById('stNetCashflow');
    netEl.innerText = (netCashflow >= 0 ? '+' : '') + vnd(netCashflow);
    netEl.className = 'metric-value fs-5 ' + (netCashflow >= 0 ? 'text-success' : 'text-danger');
    document.getElementById('stProfitSub').innerText = 'Thu bán hàng trừ chi nhập kho; không phải lợi nhuận.';
    document.getElementById('stSoldUnits').innerText = `${totalUnitsSold} máy`;
    document.getElementById('stInventorySub').innerText = `Giá trị tồn kho hiện tại: ${vnd(totalInvValue)}`;

    lastFilteredProductStats = allStatsSorted;
    lastPeriodSummary = { income: totalIncome, expense: totalExpense, net: netCashflow, units: totalUnitsSold };

    // Dữ liệu Thu - Chi 3 năm gần nhất từ SQL (SELECT year, SUM(final_amount) GROUP BY year)
    const curYrNow = new Date().getFullYear();
    const threeYearsList = (sqlData && Array.isArray(sqlData.threeYearStats) && sqlData.threeYearStats.length > 0)
        ? sqlData.threeYearStats
        : [curYrNow - 2, curYrNow - 1, curYrNow].map(yr => ({ year: yr, income: 0, expense: 0, net: 0 }));
    lastFilteredThreeYears = threeYearsList;
    const sum3Inc = threeYearsList.reduce((s, x) => s + (Number(x.income) || 0), 0);
    const sum3Exp = threeYearsList.reduce((s, x) => s + (Number(x.expense) || 0), 0);
    if (sqlData && Array.isArray(sqlData.customerStats)) lastFilteredCustomerStats = sqlData.customerStats;
    if (sqlData && Array.isArray(sqlData.employeeStats)) lastFilteredEmployeeStats = sqlData.employeeStats;

    // 5. CHUẨN HÓA DỮ LIỆU MA TRẬN THEO CHIỀU ĐANG CHỌN ("Xem theo": Sản phẩm | Thu-Chi | Khách hàng | Nhân viên)
    dongBoNutChonNhomThongKe();
    const thHead = document.getElementById('thQuarterlyMatrixHead');
    const mainHeadingEl = document.getElementById('lblMainStatHeading');

    // CHẾ ĐỘ ĐẶC BIỆT: THỐNG KÊ TỔNG THU - TỔNG CHI - (THU TRỪ CHI) 3 NĂM & THEO KỲ NGAY TRONG KHUNG MẪU 2 CỘT
    if (statDimension === 'cashflow') {
        if (mainHeadingEl) mainHeadingEl.innerText = 'Thống Kê Tổng Thu – Tổng Chi – (Thu − Chi) 3 Năm & Theo Kỳ';
        const is3Y = win.mode === 'three_years';
        if (thHead) {
            thHead.innerHTML = `
    <tr>
<th rowspan="2" style="width:26%; vertical-align:middle;">Kỳ / Năm Thống Kê</th>
<th colspan="4" class="text-center">Cân Đối Tài Chính (${is3Y ? '3 Năm 2024 – 2026' : win.shortLabel})</th>
    </tr>
    <tr>
<th style="width:20%;" class="text-end">Tổng Thu</th>
<th style="width:20%;" class="text-end">Tổng Chi Nhập</th>
<th style="width:20%;" class="text-end">Thu − Chi</th>
<th style="width:14%;" class="text-end">Tỷ lệ Thu/Chi</th>
    </tr>
`;
        }

        const rowsCash = is3Y
            ? threeYearsList.map(r => ({ label: `Năm ${r.year}`, sub: 'Cả năm (4 Quý)', inc: r.income, exp: r.expense, net: r.net }))
            : [
                ...win.buckets.map(b => {
                    const inc = bucketIncome[b.key] || 0;
                    const exp = bucketExpense[b.key] || 0;
                    return { label: b.label, sub: `Trong ${win.shortLabel}`, inc, exp, net: inc - exp };
                }),
                ...threeYearsList.map(r => ({ label: `Tổng Năm ${r.year}`, sub: 'So sánh 3 năm gần nhất', inc: r.income, exp: r.expense, net: r.net, isYearRow: true }))
            ];

        document.getElementById('tbQuarterlyMatrix').innerHTML = rowsCash.map(r => {
            const ratio = r.exp > 0 ? Math.round((r.inc / r.exp) * 100) + '%' : (r.inc > 0 ? '100%' : '0%');
            return `
    <tr style="${r.isYearRow ? 'background:#f0fdf4;' : ''}">
<td>
    <div class="fw-bold text-dark">${r.label}</div>
    <div class="text-muted" style="font-size:0.71rem;">${r.sub}</div>
</td>
<td class="text-end fw-semibold text-success">${vnd(r.inc)}</td>
<td class="text-end fw-semibold text-danger">${vnd(r.exp)}</td>
<td class="text-end fw-bold ${r.net >= 0 ? 'text-primary' : 'text-danger'}">${r.net >= 0 ? '+' : ''}${vnd(r.net)}</td>
<td class="text-end fw-semibold text-secondary">${ratio}</td>
    </tr>
`;
        }).join('');

        const totIncRow = is3Y ? sum3Inc : totalIncome;
        const totExpRow = is3Y ? sum3Exp : totalExpense;
        const totNetRow = totIncRow - totExpRow;
        document.getElementById('tfQuarterlyMatrix').innerHTML = `
<tr>
    <td>${is3Y ? 'TỔNG CỘNG 3 NĂM' : 'TỔNG KỲ ' + win.shortLabel}</td>
    <td class="text-end text-success">${vnd(totIncRow)}</td>
    <td class="text-end text-danger">${vnd(totExpRow)}</td>
    <td class="text-end ${totNetRow >= 0 ? 'text-primary' : 'text-danger'}">${totNetRow >= 0 ? '+' : ''}${vnd(totNetRow)}</td>
    <td class="text-end">${totExpRow > 0 ? Math.round((totIncRow / totExpRow) * 100) + '%' : '—'}</td>
</tr>
    `;

        const footerNote = document.getElementById('lblMatrixFooterNote');
        if (footerNote) footerNote.innerText = 'Đang hiển thị bảng cân đối Tổng Thu – Tổng Chi – (Thu − Chi) theo kỳ & 3 năm gần nhất.';
        const toggleBtn = document.getElementById('btnToggleAllStats');
        if (toggleBtn) toggleBtn.style.display = 'none';
        const resetSpotBtn = document.getElementById('btnResetSpotlight');
        if (resetSpotBtn) resetSpotBtn.style.display = 'none';
        const spotSel = document.getElementById('statSpotlightSelect');
        if (spotSel) spotSel.style.display = 'none';

        // Cập nhật 2 Thẻ KPI Pastel bên phải
        document.getElementById('lblRightKpiQtyTitle').innerText = is3Y ? 'Tổng Thu 3 Năm' : `Tổng Thu (${win.shortLabel})`;
        document.getElementById('valRightKpiQty').innerText = vnd(totIncRow);
        document.getElementById('lblRightKpiRevTitle').innerText = is3Y ? 'Tổng Chi Nhập 3 Năm' : `Tổng Chi Nhập (${win.shortLabel})`;
        document.getElementById('valRightKpiRev').innerText = vnd(totExpRow);

        const ctx = document.getElementById('quarterlyProductChart');
        const legendGridEl = document.getElementById('quarterPerColumnLegend');
        const headingEl = document.getElementById('lblChartHeading');
        const subHeadingEl = document.getElementById('lblChartSubHeading');
        if (headingEl) headingEl.innerText = is3Y ? 'Biểu Đồ Thu – Chi – (Thu − Chi) 3 Năm (2024–2026)' : `Biểu Đồ Thu – Chi – (Thu − Chi) (${win.shortLabel})`;
        if (subHeadingEl) subHeadingEl.innerText = 'So sánh doanh thu bán hàng, chi nhập kho và chênh lệch thu − chi • Đơn vị VNĐ';

        if (ctx && typeof Chart !== 'undefined') {
            if (quarterlyChartInstance) quarterlyChartInstance.destroy();
            const cLabels = is3Y ? threeYearsList.map(x => `Năm ${x.year}`) : win.buckets.map(b => b.label.replace(/\s*\(.*?\)/g, ''));
            const cInc = is3Y ? threeYearsList.map(x => x.income) : win.buckets.map(b => bucketIncome[b.key] || 0);
            const cExp = is3Y ? threeYearsList.map(x => x.expense) : win.buckets.map(b => bucketExpense[b.key] || 0);
            const cNet = is3Y ? threeYearsList.map(x => x.net) : win.buckets.map(b => (bucketIncome[b.key] || 0) - (bucketExpense[b.key] || 0));
            const yTickFormatter = (v) => {
                if (v === 0) return '0 đ';
                if (Math.abs(v) >= 1000000) return `${Math.round((v / 1000000) * 10) / 10} tr`;
                return v.toLocaleString('vi-VN') + ' đ';
            };
            quarterlyChartInstance = new Chart(ctx, {
                type: 'bar',
                data: {
                    labels: cLabels,
                    datasets: [
                        { label: 'Tổng Thu', data: cInc, backgroundColor: '#16a34a', borderRadius: 5, maxBarThickness: 28 },
                        { label: 'Tổng Chi Nhập', data: cExp, backgroundColor: '#ef4444', borderRadius: 5, maxBarThickness: 28 },
                        { label: 'Thu − Chi', data: cNet, type: 'line', borderColor: '#2563eb', backgroundColor: 'rgba(37,99,235,0.12)', borderWidth: 3, pointRadius: 4, tension: 0.3 }
                    ]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: { position: 'bottom', labels: { boxWidth: 11, font: { size: 11, weight: '600' } } },
                        tooltip: { callbacks: { label: c => `${c.dataset.label}: ${Number(c.raw || 0).toLocaleString('vi-VN')} ₫` } }
                    },
                    scales: {
                        x: { grid: { display: false }, ticks: { font: { size: 11, weight: '700' }, color: '#334155' } },
                        y: { ticks: { font: { size: 10.5 }, color: '#64748b', callback: yTickFormatter } }
                    }
                }
            });
            if (legendGridEl) {
                legendGridEl.style.gridTemplateColumns = `repeat(3, minmax(0, 1fr))`;
                legendGridEl.innerHTML = threeYearsList.map(r => `
<div>
    <div class="ql-col-title">Năm ${r.year}</div>
    <div class="ql-item"><span class="ql-swatch" style="background:#16a34a;"></span><span>Thu: <b>${Math.round(r.income / 1000000)}tr</b></span></div>
    <div class="ql-item"><span class="ql-swatch" style="background:#ef4444;"></span><span>Chi: <b>${Math.round(r.expense / 1000000)}tr</b></span></div>
    <div class="ql-item"><span class="ql-swatch" style="background:#2563eb;"></span><span>Lãi: <b>${r.net >= 0 ? '+' : ''}${Math.round(r.net / 1000000)}tr</b></span></div>
</div>
    `).join('');
            }
        }
        tinhThongKeKhachHangVaNhanVien(periodOrders, periodImports);
        return;
    }

    // Khôi phục header 2 tầng 4 Quý cho Sản phẩm / Khách hàng / Nhân viên
    const toggleBtnRestore = document.getElementById('btnToggleAllStats');
    if (toggleBtnRestore) toggleBtnRestore.style.display = 'inline-block';
    const spotSelRestore = document.getElementById('statSpotlightSelect');
    if (spotSelRestore) spotSelRestore.style.display = 'inline-block';
    if (thHead) {
        thHead.innerHTML = `
<tr>
    <th rowspan="2" style="width:30%; vertical-align:middle;" id="thMatrixPrimaryLabel">Top 10 sản phẩm</th>
    <th colspan="${win.buckets.length + 1}" class="text-center" id="thMatrixPeriodSpan">${win.shortLabel}</th>
</tr>
<tr id="trMatrixSubHeaders">
    ${win.buckets.map(b => `<th class="text-end">${b.label.replace(/\s*\(.*?\)/g, '')}</th>`).join('')}
    <th class="text-end">Tổng cộng</th>
</tr>
    `;
    }
    const dimTitles = {
        product: 'Thống Kê Sản Phẩm Bán Chạy Theo Kỳ',
        customer: 'Thống Kê Doanh Thu Theo Khách Hàng Theo Kỳ',
        employee: 'Thống Kê Doanh Số Theo Nhân Viên Theo Kỳ'
    };
    if (mainHeadingEl) mainHeadingEl.innerText = dimTitles[statDimension] || 'Thống Kê Doanh Thu & Sản Phẩm Theo Kỳ';

    const dimMeta = {
        product: { noun: 'sản phẩm', qtyTitle: 'Tổng số lượng bán', unit: 'máy' },
        customer: { noun: 'khách hàng', qtyTitle: 'Tổng số đơn mua', unit: 'đơn' },
        employee: { noun: 'nhân viên', qtyTitle: 'Tổng đơn phụ trách', unit: 'đơn' }
    }[statDimension] || { noun: 'sản phẩm', qtyTitle: 'Tổng số lượng bán', unit: 'máy' };

    let matrixAllRows = [];
    if (statDimension === 'customer') {
        const cMap = {};
        (cachedUsers || []).filter(u => u.role !== 'Admin').forEach(u => {
            cMap['C_' + u.user_id] = { key: 'C_' + u.user_id, name: u.full_name, Q1: 0, Q2: 0, Q3: 0, Q4: 0, buckets: {}, totalPeriod: 0, totalQty: 0 };
        });
        periodOrders.forEach(o => {
            const dt = chuyenChuoiNgayGio(o.created_at);
            if (!dt) return;
            const qKey = 'Q' + (Math.floor(dt.getMonth() / 3) + 1);
            const mb = win.buckets.find(b => b.match(dt));
            const uid = Number(o.user_id) || 0;
            const key = uid > 0 && cMap['C_' + uid] ? ('C_' + uid) : ('CG_' + (o.customer_name || 'Khách lẻ'));
            if (!cMap[key]) cMap[key] = { key, name: o.customer_name || 'Khách lẻ', Q1: 0, Q2: 0, Q3: 0, Q4: 0, buckets: {}, totalPeriod: 0, totalQty: 0 };
            const amt = Number(o.final_amount) || 0;
            cMap[key][qKey] += amt;
            cMap[key].totalPeriod += amt;
            cMap[key].totalQty += 1;
            if (mb) cMap[key].buckets[mb.key] = (cMap[key].buckets[mb.key] || 0) + amt;
        });
        matrixAllRows = Object.values(cMap).sort((a, b) => (b.totalPeriod - a.totalPeriod) || (b.totalQty - a.totalQty));
    } else if (statDimension === 'employee') {
        const eMap = {};
        (cachedEmployees || []).forEach(e => {
            eMap['E_' + e.employee_id] = { key: 'E_' + e.employee_id, name: e.full_name, Q1: 0, Q2: 0, Q3: 0, Q4: 0, buckets: {}, totalPeriod: 0, totalQty: 0 };
        });
        periodOrders.forEach(o => {
            const dt = chuyenChuoiNgayGio(o.created_at);
            if (!dt) return;
            const qKey = 'Q' + (Math.floor(dt.getMonth() / 3) + 1);
            const mb = win.buckets.find(b => b.match(dt));
            const eid = Number(o.employee_id) || 3;
            const key = 'E_' + eid;
            if (!eMap[key]) eMap[key] = { key, name: o.employee_name || `Nhân viên #${eid}`, Q1: 0, Q2: 0, Q3: 0, Q4: 0, buckets: {}, totalPeriod: 0, totalQty: 0 };
            const amt = Number(o.final_amount) || 0;
            eMap[key][qKey] += amt;
            eMap[key].totalPeriod += amt;
            eMap[key].totalQty += 1;
            if (mb) eMap[key].buckets[mb.key] = (eMap[key].buckets[mb.key] || 0) + amt;
        });
        matrixAllRows = Object.values(eMap).sort((a, b) => (b.totalPeriod - a.totalPeriod) || (b.totalQty - a.totalQty));
    } else {
        matrixAllRows = allStatsSorted.map(s => ({
            key: 'P_' + s.product_id,
            name: s.product_name,
            Q1: s.Q1, Q2: s.Q2, Q3: s.Q3, Q4: s.Q4,
            buckets: s.buckets,
            totalPeriod: s.totalPeriod,
            totalQty: s.totalQty
        }));
    }

    const chartN = statTopLimit === 5 ? 5 : 10;
    const topForChart = matrixAllRows.slice(0, chartN);
    const visibleRows = statTopLimit === 'ALL' ? matrixAllRows : matrixAllRows.slice(0, Number(statTopLimit) || 10);

    // Cập nhật tiêu đề 2 tầng của Bảng Ma Trận Trái (Ảnh mẫu 1)
    const thPrimary = document.getElementById('thMatrixPrimaryLabel');
    if (thPrimary) {
        thPrimary.innerText = statTopLimit === 'ALL'
            ? `Tất cả ${dimMeta.noun}`
            : `Top ${statTopLimit} ${dimMeta.noun}`;
    }
    const thPeriodSpan = document.getElementById('thMatrixPeriodSpan');
    if (thPeriodSpan) thPeriodSpan.innerText = win.shortLabel;

    const footerNote = document.getElementById('lblMatrixFooterNote');
    if (footerNote) {
        footerNote.innerText = statTopLimit === 'ALL'
            ? `Đang hiển thị toàn bộ ${visibleRows.length} ${dimMeta.noun} trong hệ thống.`
            : `Đang hiển thị ${visibleRows.length} ${dimMeta.noun} dẫn đầu theo bộ lọc Top ${statTopLimit}.`;
    }
    const toggleBtn = document.getElementById('btnToggleAllStats');
    if (toggleBtn) {
        toggleBtn.innerText = statTopLimit === 'ALL'
            ? `Thu gọn - Top 10`
            : `Xem thêm - Tất cả (${matrixAllRows.length})`;
    }

    // Format số gọn như Ảnh mẫu 1 (VD: 101.664.000)
    const fmtPlain = (n) => Number(n || 0).toLocaleString('vi-VN');
    const escJs = (s) => String(s || '').replace(/'/g, "\\'");

    // Render Bảng Ma Trận Trái kèm nút "Xem biểu đồ" từng dòng (Ảnh mẫu 1 + Ảnh mẫu 2)
    document.getElementById('tbQuarterlyMatrix').innerHTML = visibleRows.length === 0
        ? `<tr><td colspan="${win.buckets.length + 2}" class="text-center text-muted py-4">Chưa có dữ liệu trong kỳ ${win.label}</td></tr>`
        : visibleRows.map((r, idx) => {
            const isFocused = statSpotlightKey && statSpotlightKey === r.key;
            return `
    <tr class="${isFocused ? 'matrix-row-focused' : ''}">
<td title="${r.name}">
    <div class="fw-bold text-dark text-truncate">${idx + 1}. ${r.name}</div>
    <div class="text-muted" style="font-size:0.71rem;">
        Đã bán: <b>${r.totalQty} ${dimMeta.unit}</b> &bull;
        <a href="javascript:void(0)" class="btn-row-chart-link" onclick="chonMucXemBieuDoRieng('${escJs(r.key)}')">Xem biểu đồ</a>
    </div>
</td>
${win.buckets.map(b => { const v = Number((r.buckets || {})[b.key]) || 0; return `<td class="text-end ${v > 0 ? 'text-dark fw-medium' : 'text-muted opacity-50'}">${fmtPlain(v)}</td>`; }).join('')}
<td class="text-end fw-bold text-dark">${vnd(r.totalPeriod)}</td>
    </tr>
`;
        }).join('');

    const sumBucketCells = (rows) => win.buckets.map(b =>
        `<td class="text-end">${fmtPlain(rows.reduce((sum, r) => sum + (Number((r.buckets || {})[b.key]) || 0), 0))}</td>`).join('');
    const sumVisibleTot = visibleRows.reduce((s, r) => s + r.totalPeriod, 0);
    const sumAllTot = matrixAllRows.reduce((s, r) => s + r.totalPeriod, 0);
    const visibleLabel = statTopLimit === 'ALL'
        ? `Tổng ${visibleRows.length} ${dimMeta.noun} đang hiển thị (tất cả)`
        : `Tổng ${visibleRows.length} ${dimMeta.noun} đang hiển thị (Top ${statTopLimit})`;
    const allRowTpl = visibleRows.length < matrixAllRows.length ? `
    <tr>
<td>Tổng toàn bộ ${matrixAllRows.length} ${dimMeta.noun} trong kỳ</td>
${sumBucketCells(matrixAllRows)}
<td class="text-end text-primary">${vnd(sumAllTot)}</td>
    </tr>` : '';

    document.getElementById('tfQuarterlyMatrix').innerHTML = `
    <tr>
<td>${visibleLabel}</td>
${sumBucketCells(visibleRows)}
<td class="text-end text-primary">${vnd(sumVisibleTot)}</td>
    </tr>${allRowTpl}
`;

    // Đồng bộ Dropdown chọn nhanh 1 đối tượng xem riêng ("Tất cả Top" / từng dòng)
    const spotSel = document.getElementById('statSpotlightSelect');
    if (spotSel) {
        spotSel.innerHTML = `<option value="">Tất cả Top ${chartN}</option>` +
            matrixAllRows.slice(0, Math.max(chartN, visibleRows.length)).map((r, i) =>
                `<option value="${r.key}" ${statSpotlightKey === r.key ? 'selected' : ''}>${i + 1}. ${r.name.length > 26 ? r.name.slice(0, 26) + '…' : r.name}</option>`
            ).join('');
    }
    const resetSpotBtn = document.getElementById('btnResetSpotlight');
    if (resetSpotBtn) resetSpotBtn.style.display = statSpotlightKey ? 'inline-flex' : 'none';

    const spotlightRow = statSpotlightKey ? matrixAllRows.find(r => r.key === statSpotlightKey) : null;
    if (statSpotlightKey && !spotlightRow) statSpotlightKey = '';

    // Cập nhật 2 Thẻ KPI Pastel bên phải (Ảnh mẫu 2: Tổng số lượng + Doanh thu Top)
    const activeListForKpi = spotlightRow ? [spotlightRow] : topForChart;
    const kpiQtySum = activeListForKpi.reduce((s, r) => s + (Number(r.totalQty) || 0), 0);
    const kpiRevSum = activeListForKpi.reduce((s, r) => s + (Number(r.totalPeriod) || 0), 0);
    const elQtyTitle = document.getElementById('lblRightKpiQtyTitle');
    const elQtyVal = document.getElementById('valRightKpiQty');
    const elRevTitle = document.getElementById('lblRightKpiRevTitle');
    const elRevVal = document.getElementById('valRightKpiRev');
    if (elQtyTitle) elQtyTitle.innerText = dimMeta.qtyTitle;
    if (elQtyVal) elQtyVal.innerText = `${kpiQtySum.toLocaleString('vi-VN')} ${dimMeta.unit}`;
    if (elRevTitle) elRevTitle.innerText = spotlightRow ? 'Doanh thu mục đang xem' : `Doanh thu Top ${chartN}`;
    if (elRevVal) elRevVal.innerText = vnd(kpiRevSum);

    // 6. VẼ BIỂU ĐỒ BÊN PHẢI + CHÚ THÍCH RIÊNG 4 QUÝ BÊN DƯỚI (ẢNH MẪU 1 & 2)
    const ctx = document.getElementById('quarterlyProductChart');
    const legendGridEl = document.getElementById('quarterPerColumnLegend');
    const headingEl = document.getElementById('lblChartHeading');
    const subHeadingEl = document.getElementById('lblChartSubHeading');

    if (ctx && typeof Chart !== 'undefined') {
        if (quarterlyChartInstance) quarterlyChartInstance.destroy();
        const bucketLabels = win.buckets.map(b => b.label.replace(/\s*\(.*?\)/g, ''));
        const yTickFormatter = (v) => {
            if (v === 0) return '0 đ';
            if (Math.abs(v) >= 1000000) return `${Math.round((v / 1000000) * 10) / 10} tr`;
            return v.toLocaleString('vi-VN') + ' đ';
        };

        if (spotlightRow) {
            if (headingEl) headingEl.innerText = `Biểu đồ chi tiết: ${spotlightRow.name}`;
            if (subHeadingEl) subHeadingEl.innerText = `Đang xem riêng 1 ${dimMeta.noun} (${win.label}) • Đơn vị VNĐ`;
            quarterlyChartInstance = new Chart(ctx, {
                type: currentChartMode === 'line' ? 'line' : 'bar',
                data: {
                    labels: bucketLabels,
                    datasets: [{
                        label: spotlightRow.name,
                        data: win.buckets.map(b => spotlightRow.buckets[b.key] || 0),
                        backgroundColor: ['#1d4ed8', '#0f766e', '#7c3aed', '#b45309', '#be123c', '#0284c7'],
                        borderColor: '#1d4ed8',
                        borderWidth: currentChartMode === 'line' ? 3 : 0,
                        borderRadius: 6,
                        maxBarThickness: 42,
                        tension: 0.35
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: { display: false },
                        tooltip: { callbacks: { label: c => `${spotlightRow.name}: ${Number(c.raw || 0).toLocaleString('vi-VN')} ₫` } }
                    },
                    scales: {
                        x: { grid: { display: false }, ticks: { font: { size: 11, weight: '700' }, color: '#334155' } },
                        y: { beginAtZero: true, ticks: { font: { size: 10.5 }, callback: yTickFormatter } }
                    }
                }
            });
            if (legendGridEl) {
                legendGridEl.innerHTML = win.buckets.slice(0, 4).map((b, idx) => `
<div>
    <div class="ql-col-title">${b.label.replace(/\s*\(.*?\)/g, '')}</div>
    <div class="ql-item">
        <span class="ql-swatch" style="background:${TOP10_COLORS[idx % TOP10_COLORS.length]};"></span>
        <span class="fw-bold text-dark">${vnd(spotlightRow.buckets[b.key] || 0)}</span>
    </div>
</div>
    `).join('');
            }
        } else if (currentChartMode === 'line') {
            if (headingEl) headingEl.innerText = `Xu hướng Top ${Math.min(5, topForChart.length)} ${dimMeta.noun} theo kỳ`;
            if (subHeadingEl) subHeadingEl.innerText = `Xếp theo doanh thu trong từng kỳ • Đơn vị VNĐ`;
            quarterlyChartInstance = new Chart(ctx, {
                type: 'line',
                data: {
                    labels: bucketLabels,
                    datasets: topForChart.slice(0, 5).map((s, idx) => ({
                        label: `${s.name.length > 20 ? s.name.slice(0, 20) + '…' : s.name}`,
                        data: win.buckets.map(b => s.buckets[b.key] || 0),
                        borderColor: TOP10_COLORS[idx % TOP10_COLORS.length],
                        backgroundColor: TOP10_COLORS[idx % TOP10_COLORS.length],
                        tension: 0.35,
                        borderWidth: 2.5
                    }))
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: { position: 'bottom', labels: { boxWidth: 10, font: { size: 10 } } },
                        tooltip: { callbacks: { label: c => `${c.dataset.label}: ${Number(c.raw || 0).toLocaleString('vi-VN')} ₫` } }
                    },
                    scales: { y: { beginAtZero: true, ticks: { callback: yTickFormatter } } }
                }
            });
            if (legendGridEl) legendGridEl.innerHTML = '';
        } else if (currentChartMode === 'doughnut') {
            if (headingEl) headingEl.innerText = `Tỷ trọng doanh thu Top ${chartN} ${dimMeta.noun}`;
            if (subHeadingEl) subHeadingEl.innerText = `Cơ cấu doanh thu (${win.label}) • Đơn vị VNĐ`;
            quarterlyChartInstance = new Chart(ctx, {
                type: 'doughnut',
                data: {
                    labels: topForChart.map(s => s.name.length > 22 ? s.name.slice(0, 22) + '…' : s.name),
                    datasets: [{
                        data: topForChart.map(s => s.totalPeriod),
                        backgroundColor: TOP10_COLORS.slice(0, topForChart.length),
                        borderWidth: 2,
                        borderColor: '#ffffff'
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: { position: 'right', labels: { boxWidth: 10, font: { size: 10, weight: '600' } } },
                        tooltip: { callbacks: { label: c => `${c.label}: ${Number(c.raw || 0).toLocaleString('vi-VN')} ₫` } }
                    }
                }
            });
            if (legendGridEl) legendGridEl.innerHTML = '';
        } else {
            const isStacked = currentChartMode === 'stacked';
            if (headingEl) headingEl.innerText = `Top ${chartN} ${dimMeta.noun} theo kỳ`;
            if (subHeadingEl) subHeadingEl.innerText = `Tất cả ${dimMeta.noun} trong Top ${chartN} • Xếp theo doanh thu từng kỳ (VNĐ)`;

            const datasets = topForChart.map((s, idx) => ({
                label: s.name.length > 22 ? s.name.slice(0, 22) + '…' : s.name,
                data: win.buckets.map(b => s.buckets[b.key] || 0),
                backgroundColor: TOP10_COLORS[idx % TOP10_COLORS.length],
                borderRadius: 4,
                maxBarThickness: 22
            }));

            quarterlyChartInstance = new Chart(ctx, {
                type: 'bar',
                data: { labels: bucketLabels, datasets },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: { display: false },
                        tooltip: { callbacks: { label: c => `${c.dataset.label}: ${Number(c.raw || 0).toLocaleString('vi-VN')} ₫` } }
                    },
                    scales: {
                        x: { stacked: isStacked, grid: { display: false }, ticks: { font: { size: 11.5, weight: '700' }, color: '#334155' } },
                        y: {
                            stacked: isStacked,
                            beginAtZero: true,
                            ticks: { font: { size: 10.5 }, color: '#64748b', callback: yTickFormatter }
                        }
                    }
                }
            });

            // Render Chú Thích 4 Cột Riêng Theo Từng Quý (Quý 1 | Quý 2 | Quý 3 | Quý 4) giống Ảnh mẫu 1!
            if (legendGridEl) {
                const colorByKey = {};
                topForChart.forEach((s, i) => { colorByKey[s.key] = TOP10_COLORS[i % TOP10_COLORS.length]; });
                const displayBuckets = win.buckets.slice(0, 4);
                legendGridEl.style.gridTemplateColumns = `repeat(${Math.max(1, displayBuckets.length)}, minmax(0, 1fr))`;
                legendGridEl.innerHTML = displayBuckets.map(b => {
                    const rankedInBucket = [...topForChart]
                        .map(s => ({ key: s.key, name: s.name, val: s.buckets[b.key] || 0 }))
                        .sort((a, c) => c.val - a.val)
                        .slice(0, 5);
                    return `
    <div>
        <div class="ql-col-title">${b.label.replace(/\s*\(.*?\)/g, '')}</div>
        ${rankedInBucket.map(it => `
            <div class="ql-item" style="cursor:pointer;" title="${it.name}: ${vnd(it.val)}" onclick="chonMucXemBieuDoRieng('${escJs(it.key)}')">
                <span class="ql-swatch" style="background:${colorByKey[it.key] || '#16a34a'};"></span>
                <span class="text-truncate">${it.name}</span>
            </div>
        `).join('')}
    </div>
`;
                }).join('');
            }
        }
    }

    // 7. THỐNG KÊ 3 (THEO KHÁCH HÀNG) & THỐNG KÊ 4 (THEO NHÂN VIÊN) TRONG KỲ
    tinhThongKeKhachHangVaNhanVien(periodOrders, periodImports);
}

/** [CHỨC NĂNG] Đồng bộ dữ liệu thống kê Khách hàng & Nhân viên từ kết quả SQL (phục vụ xuất PDF) */
function tinhThongKeKhachHangVaNhanVien(periodOrders = [], periodImports = []) {
    if (duLieuThongKeSQL && Array.isArray(duLieuThongKeSQL.customerStats) && duLieuThongKeSQL.customerStats.length > 0) {
        lastFilteredCustomerStats = duLieuThongKeSQL.customerStats;
    }
    if (duLieuThongKeSQL && Array.isArray(duLieuThongKeSQL.employeeStats) && duLieuThongKeSQL.employeeStats.length > 0) {
        lastFilteredEmployeeStats = duLieuThongKeSQL.employeeStats;
    }
}

// =========================================================================
// 7. XUẤT FILE PDF REPORT & HÓA ĐƠN BẰNG IFRAME + HTML2CANVAS + JSPDF
//    (KHÔNG DÙNG html2pdf opacity:0 -> ĐẢM BẢO 100% KHÔNG TRẮNG TRANG, KHÔNG LỆCH LỀ)
// =========================================================================
async function xuatTaiLieuThanhFilePDF(htmlString, filename, orientation = 'portrait') {
    if (!htmlString || !String(htmlString).trim()) {
        return thongBaoHeThong('Không có dữ liệu để xuất PDF!', true);
    }
    const sheetWidth = orientation === 'landscape' ? 1020 : 710;
    hienThiThongBaoNoi('Đang kết xuất PDF...', `Đang tạo file <b>${filename}</b> chuẩn khổ A4...`);

    // Tạo iframe độc lập với opacity: 1 tại (0, 0) để html2canvas chụp trọn 100% chữ và bảng
    const iframe = document.createElement('iframe');
    iframe.style.cssText = `position:fixed;left:0;top:0;width:${sheetWidth + 32}px;height:1200px;opacity:1;z-index:999999;border:0;background:#ffffff;pointer-events:none;`;
    document.body.appendChild(iframe);

    try {
        const doc = iframe.contentDocument || iframe.contentWindow.document;
        doc.open();
        doc.write(`<!DOCTYPE html><html lang="vi"><head><meta charset="UTF-8"></head><body style="margin:0;padding:12px;background:#ffffff;color:#0f291e;font-family:'Segoe UI',Arial,sans-serif;width:${sheetWidth}px;box-sizing:border-box;">${htmlString}</body></html>`);
        doc.close();

        await new Promise(resolve => setTimeout(resolve, 200));

        const JsPDFCtor = (window.jspdf && window.jspdf.jsPDF) ? window.jspdf.jsPDF : null;
        if (typeof window.html2canvas === 'function' && JsPDFCtor) {
            const canvas = await window.html2canvas(doc.body, {
                scale: 2,
                useCORS: true,
                logging: false,
                backgroundColor: '#ffffff',
                width: sheetWidth,
                windowWidth: sheetWidth + 24,
                x: 0,
                y: 0,
                scrollX: 0,
                scrollY: 0
            });

            const pdf = new JsPDFCtor({ orientation: orientation, unit: 'mm', format: 'a4' });
            const pageW = orientation === 'landscape' ? 297 : 210;
            const pageH = orientation === 'landscape' ? 210 : 297;
            const margin = 10;
            const printW = pageW - margin * 2;
            const printH = pageH - margin * 2;

            const pxPerMm = canvas.width / printW;
            const sliceHeightPx = Math.floor(printH * pxPerMm);
            let yOffsetPx = 0;
            let pageIndex = 0;

            while (yOffsetPx < canvas.height) {
                const curSlicePx = Math.min(sliceHeightPx, canvas.height - yOffsetPx);
                const sliceCanvas = document.createElement('canvas');
                sliceCanvas.width = canvas.width;
                sliceCanvas.height = curSlicePx;
                const sCtx = sliceCanvas.getContext('2d');
                sCtx.fillStyle = '#ffffff';
                sCtx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
                sCtx.drawImage(canvas, 0, yOffsetPx, canvas.width, curSlicePx, 0, 0, canvas.width, curSlicePx);

                if (pageIndex > 0) pdf.addPage();
                const sliceHmm = curSlicePx / pxPerMm;
                pdf.addImage(sliceCanvas.toDataURL('image/jpeg', 0.98), 'JPEG', margin, margin, printW, sliceHmm);

                yOffsetPx += curSlicePx;
                pageIndex++;
            }
            pdf.save(filename);
            hienThiThongBaoNoi('Xuất PDF thành công!', `Đã tải xuống file <b>${filename}</b> đầy đủ dữ liệu!`);
        } else {
            const w = window.open('', '_blank', 'width=920,height=760');
            if (w) {
                w.document.write(`<!DOCTYPE html><html lang="vi"><head><meta charset="UTF-8"><title>${filename}</title></head><body style="margin:0;background:#fff;">${htmlString}<script>setTimeout(()=>window.print(),250);<\/script></body></html>`);
                w.document.close();
            }
        }
    } catch (err) {
        console.error('Lỗi xuất PDF:', err);
        thongBaoHeThong('Lỗi xuất PDF: ' + (err && err.message ? err.message : err), true);
    } finally {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    }
}

/** [CHỨC NĂNG] Tạo mẫu văn bản Báo cáo Thống kê Tổng hợp (đủ 4 bảng: Thu-Chi 3 năm, Top 10 SP, Khách hàng, Nhân viên) */
function taoMauBaoCaoThongKeHTML() {
    const prodRows = (statTopLimit === 'ALL' ? lastFilteredProductStats : lastFilteredProductStats.slice(0, Number(statTopLimit) || 10));
    const custRows = (lastFilteredCustomerStats || []).slice(0, 10);
    const empRows = lastFilteredEmployeeStats || [];
    const threeYr = lastFilteredThreeYears || [];
    const nowStr = new Date().toLocaleString('vi-VN');

    const sum3Inc = threeYr.reduce((s, r) => s + (Number(r.income) || 0), 0);
    const sum3Exp = threeYr.reduce((s, r) => s + (Number(r.expense) || 0), 0);
    const sum3Net = sum3Inc - sum3Exp;

    const sumPQ1 = prodRows.reduce((s, r) => s + (Number(r.Q1) || 0), 0);
    const sumPQ2 = prodRows.reduce((s, r) => s + (Number(r.Q2) || 0), 0);
    const sumPQ3 = prodRows.reduce((s, r) => s + (Number(r.Q3) || 0), 0);
    const sumPQ4 = prodRows.reduce((s, r) => s + (Number(r.Q4) || 0), 0);
    const sumPTot = prodRows.reduce((s, r) => s + (Number(r.totalPeriod) || 0), 0);
    const sumPQty = prodRows.reduce((s, r) => s + (Number(r.totalQty) || 0), 0);

    return `
    <div style="font-family:'Segoe UI',Arial,sans-serif; color:#0f291e; padding:12px 14px; font-size:11px; width:100%; box-sizing:border-box; background:#ffffff;">
<div style="display:flex; justify-content:space-between; align-items:flex-start; border-bottom:2px solid #16a34a; padding-bottom:8px; margin-bottom:12px;">
    <div style="max-width:68%;">
<h2 style="margin:0; color:#15803d; font-size:16px; line-height:1.25;">HỆ THỐNG ĐIỆN MÁY VIỆT — BÁO CÁO THỐNG KÊ TỔNG HỢP</h2>
<div style="color:#475569; margin-top:3px; font-size:10.5px;">Kỳ thống kê: <b>${lastFilteredPeriodLabel}</b> &bull; MST: 0316889922</div>
    </div>
    <div style="text-align:right; font-size:10px; color:#64748b;">
<div>Ngày xuất: <b>${nowStr}</b></div>
<div>Người lập: <b>${document.getElementById('adminWelcome')?.innerText || 'Quản Trị Viên'}</b></div>
    </div>
</div>

<div style="display:flex; gap:8px; margin-bottom:12px;">
    <div style="flex:1; border:1px solid #bbf7d0; background:#f0fdf4; padding:7px 9px; border-radius:6px;">
<div style="font-size:9.5px; color:#64748b; font-weight:bold;">TỔNG THU KỲ</div>
<div style="font-size:13.5px; font-weight:bold; color:#15803d; margin-top:2px;">${vnd(lastPeriodSummary.income)}</div>
    </div>
    <div style="flex:1; border:1px solid #fecaca; background:#fef2f2; padding:7px 9px; border-radius:6px;">
<div style="font-size:9.5px; color:#64748b; font-weight:bold;">TỔNG CHI NHẬP KHO</div>
<div style="font-size:13.5px; font-weight:bold; color:#dc2626; margin-top:2px;">${vnd(lastPeriodSummary.expense)}</div>
    </div>
    <div style="flex:1; border:1px solid #bfdbfe; background:#eff6ff; padding:7px 9px; border-radius:6px;">
<div style="font-size:9.5px; color:#64748b; font-weight:bold;">THU TRỪ CHI (THỰC LÃI)</div>
<div style="font-size:13.5px; font-weight:bold; color:#1d4ed8; margin-top:2px;">${lastPeriodSummary.net >= 0 ? '+' : ''}${vnd(lastPeriodSummary.net)}</div>
    </div>
</div>

<div style="page-break-inside:avoid; margin-bottom:12px;">
    <h4 style="margin:6px 0 5px; color:#15803d; font-size:12.5px;">1. Bảng Cân Đối Tổng Thu – Tổng Chi – (Thu − Chi) 3 Năm Gần Nhất</h4>
    <table style="width:100%; border-collapse:collapse; table-layout:fixed; font-size:10.5px;">
<thead>
    <tr style="background:#ecfdf5;">
        <th style="width:20%; border:1px solid #cbd5e1; padding:5px; text-align:left;">Năm</th>
        <th style="width:26%; border:1px solid #cbd5e1; padding:5px; text-align:right;">Tổng Thu Bán Hàng</th>
        <th style="width:27%; border:1px solid #cbd5e1; padding:5px; text-align:right;">Tổng Chi Nhập Kho</th>
        <th style="width:27%; border:1px solid #cbd5e1; padding:5px; text-align:right;">Thu − Chi (không phải lợi nhuận)</th>
    </tr>
</thead>
<tbody>
    ${threeYr.map(r => `
        <tr>
            <td style="border:1px solid #cbd5e1; padding:4px 5px;"><b>Năm ${r.year}</b></td>
            <td style="border:1px solid #cbd5e1; padding:4px 5px; text-align:right; color:#15803d;">${vnd(r.income)}</td>
            <td style="border:1px solid #cbd5e1; padding:4px 5px; text-align:right; color:#dc2626;">${vnd(r.expense)}</td>
            <td style="border:1px solid #cbd5e1; padding:4px 5px; text-align:right; font-weight:bold;">${r.net >= 0 ? '+' : ''}${vnd(r.net)}</td>
        </tr>
    `).join('')}
    <tr style="background:#f1f5f9; font-weight:bold;">
        <td style="border:1px solid #cbd5e1; padding:5px;">CỘNG 3 NĂM</td>
        <td style="border:1px solid #cbd5e1; padding:5px; text-align:right; color:#15803d;">${vnd(sum3Inc)}</td>
        <td style="border:1px solid #cbd5e1; padding:5px; text-align:right; color:#dc2626;">${vnd(sum3Exp)}</td>
        <td style="border:1px solid #cbd5e1; padding:5px; text-align:right;">${sum3Net >= 0 ? '+' : ''}${vnd(sum3Net)}</td>
    </tr>
</tbody>
    </table>
</div>

<div style="margin-bottom:14px;">
    <h4 style="margin:6px 0 5px; color:#15803d; font-size:12.5px;">2. Bảng Tổng Tiền Bán Hàng Theo Sản Phẩm (${statTopLimit === 'ALL' ? 'Tất cả' : 'Top ' + statTopLimit})</h4>
    <table style="width:100%; border-collapse:collapse; table-layout:fixed; font-size:10px;">
<thead>
    <tr style="background:#ecfdf5;">
        <th style="width:6%; border:1px solid #cbd5e1; padding:4px; text-align:center;">#</th>
        <th style="width:27%; border:1px solid #cbd5e1; padding:4px; text-align:left;">Sản phẩm</th>
        <th style="width:6%; border:1px solid #cbd5e1; padding:4px; text-align:center;">SL</th>
        <th style="width:11.5%; border:1px solid #cbd5e1; padding:4px; text-align:right;">Quý 1</th>
        <th style="width:11.5%; border:1px solid #cbd5e1; padding:4px; text-align:right;">Quý 2</th>
        <th style="width:11.5%; border:1px solid #cbd5e1; padding:4px; text-align:right;">Quý 3</th>
        <th style="width:11.5%; border:1px solid #cbd5e1; padding:4px; text-align:right;">Quý 4</th>
        <th style="width:15%; border:1px solid #cbd5e1; padding:4px; text-align:right;">Tổng kỳ</th>
    </tr>
</thead>
<tbody>
    ${prodRows.map((s, i) => `
        <tr>
            <td style="border:1px solid #cbd5e1; padding:4px; text-align:center;">${i + 1}</td>
            <td style="border:1px solid #cbd5e1; padding:4px; word-wrap:break-word;"><b>${s.product_name}</b></td>
            <td style="border:1px solid #cbd5e1; padding:4px; text-align:center;">${s.totalQty}</td>
            <td style="border:1px solid #cbd5e1; padding:4px; text-align:right;">${Number(s.Q1 || 0).toLocaleString('vi-VN')}</td>
            <td style="border:1px solid #cbd5e1; padding:4px; text-align:right;">${Number(s.Q2 || 0).toLocaleString('vi-VN')}</td>
            <td style="border:1px solid #cbd5e1; padding:4px; text-align:right;">${Number(s.Q3 || 0).toLocaleString('vi-VN')}</td>
            <td style="border:1px solid #cbd5e1; padding:4px; text-align:right;">${Number(s.Q4 || 0).toLocaleString('vi-VN')}</td>
            <td style="border:1px solid #cbd5e1; padding:4px; text-align:right; font-weight:bold;">${vnd(s.totalPeriod)}</td>
        </tr>
    `).join('')}
    <tr style="background:#f1f5f9; font-weight:bold;">
        <td colspan="2" style="border:1px solid #cbd5e1; padding:5px;">TỔNG CỘNG</td>
        <td style="border:1px solid #cbd5e1; padding:5px; text-align:center;">${sumPQty}</td>
        <td style="border:1px solid #cbd5e1; padding:5px; text-align:right;">${sumPQ1.toLocaleString('vi-VN')}</td>
        <td style="border:1px solid #cbd5e1; padding:5px; text-align:right;">${sumPQ2.toLocaleString('vi-VN')}</td>
        <td style="border:1px solid #cbd5e1; padding:5px; text-align:right;">${sumPQ3.toLocaleString('vi-VN')}</td>
        <td style="border:1px solid #cbd5e1; padding:5px; text-align:right;">${sumPQ4.toLocaleString('vi-VN')}</td>
        <td style="border:1px solid #cbd5e1; padding:5px; text-align:right; color:#15803d;">${vnd(sumPTot)}</td>
    </tr>
</tbody>
    </table>
</div>

<div style="page-break-inside:avoid; margin-bottom:12px;">
    <h4 style="margin:6px 0 5px; color:#15803d; font-size:12.5px;">3. Thống Kê Doanh Thu Theo Khách Hàng (Top 10)</h4>
    <table style="width:100%; border-collapse:collapse; table-layout:fixed; font-size:10.5px;">
<thead>
    <tr style="background:#f8fafc;">
        <th style="width:8%; border:1px solid #cbd5e1; padding:4px; text-align:center;">#</th>
        <th style="width:42%; border:1px solid #cbd5e1; padding:4px; text-align:left;">Khách hàng</th>
        <th style="width:12%; border:1px solid #cbd5e1; padding:4px; text-align:center;">Số đơn</th>
        <th style="width:18%; border:1px solid #cbd5e1; padding:4px; text-align:right;">Giảm KM</th>
        <th style="width:20%; border:1px solid #cbd5e1; padding:4px; text-align:right;">Thực thu</th>
    </tr>
</thead>
<tbody>
    ${custRows.map((c, idx) => `
        <tr>
            <td style="border:1px solid #cbd5e1; padding:4px; text-align:center;">${idx + 1}</td>
            <td style="border:1px solid #cbd5e1; padding:4px;"><b>${c.name}</b></td>
            <td style="border:1px solid #cbd5e1; padding:4px; text-align:center;">${c.order_count}</td>
            <td style="border:1px solid #cbd5e1; padding:4px; text-align:right; color:#15803d;">-${vnd(c.discount_total)}</td>
            <td style="border:1px solid #cbd5e1; padding:4px; text-align:right; font-weight:bold;">${vnd(c.net_spent)}</td>
        </tr>
    `).join('')}
</tbody>
    </table>
</div>

<div style="page-break-inside:avoid;">
    <h4 style="margin:6px 0 5px; color:#15803d; font-size:12.5px;">4. Thống Kê Doanh Số Theo Nhân Viên Phụ Trách</h4>
    <table style="width:100%; border-collapse:collapse; table-layout:fixed; font-size:10.5px;">
<thead>
    <tr style="background:#f8fafc;">
        <th style="width:8%; border:1px solid #cbd5e1; padding:4px; text-align:center;">#</th>
        <th style="width:36%; border:1px solid #cbd5e1; padding:4px; text-align:left;">Nhân viên</th>
        <th style="width:16%; border:1px solid #cbd5e1; padding:4px; text-align:center;">Đơn / Phiếu nhập</th>
        <th style="width:20%; border:1px solid #cbd5e1; padding:4px; text-align:right;">Doanh số bán</th>
        <th style="width:20%; border:1px solid #cbd5e1; padding:4px; text-align:right;">Tiền nhập kho</th>
    </tr>
</thead>
<tbody>
    ${empRows.map((e, idx) => `
        <tr style="page-break-inside:avoid;">
            <td style="border:1px solid #cbd5e1; padding:4px; text-align:center;">${idx + 1}</td>
            <td style="border:1px solid #cbd5e1; padding:4px;"><b>${e.full_name}</b></td>
            <td style="border:1px solid #cbd5e1; padding:4px; text-align:center;">${e.order_count} / ${e.import_count}</td>
            <td style="border:1px solid #cbd5e1; padding:4px; text-align:right; font-weight:bold; color:#15803d;">${vnd(e.sales_revenue)}</td>
            <td style="border:1px solid #cbd5e1; padding:4px; text-align:right;">${vnd(e.import_cost)}</td>
        </tr>
    `).join('')}
</tbody>
    </table>
</div>

<div style="display:flex; justify-content:space-between; margin-top:20px; padding-top:10px; border-top:1px dashed #cbd5e1; page-break-inside:avoid;">
    <div style="text-align:center; width:45%;">
<div style="font-weight:bold; font-size:11px;">NGƯỜI LẬP BÁO CÁO</div>
<div style="font-size:10px; color:#64748b; margin-top:2px;">(Ký và ghi rõ họ tên)</div>
<div style="margin-top:36px; font-weight:bold;">${document.getElementById('adminWelcome')?.innerText || 'Quản Trị Viên'}</div>
    </div>
    <div style="text-align:center; width:45%;">
<div style="font-weight:bold; font-size:11px;">XÁC NHẬN QUẢN LÝ HỆ THỐNG</div>
<div style="font-size:10px; color:#64748b; margin-top:2px;">(Đóng dấu, ký tên)</div>
<div style="margin-top:36px; font-weight:bold;">ĐIỆN MÁY VIỆT</div>
    </div>
</div>
    </div>
`;
}

/** [CHỨC NĂNG] Xuất Báo cáo Thống kê Tổng hợp từ dữ liệu SQL ra file PDF tải về máy */
async function xuatPdfBaoCaoThongKe() {
    await taiThongKeTuSQL();
    if (!lastFilteredProductStats || lastFilteredProductStats.length === 0) {
        hienThiThongKeVaBieuDo4Quy();
    }
    const html = taoMauBaoCaoThongKeHTML();
    await xuatTaiLieuThanhFilePDF(html, `BaoCao_ThongKe_DienMayViet_${new Date().toISOString().slice(0, 10)}.pdf`, 'portrait');
}

/** [CHỨC NĂNG] Mở cửa sổ in ấn trực tiếp Báo cáo Thống kê Tổng hợp */
function inBaoCaoThongKe() {
    const html = taoMauBaoCaoThongKeHTML();
    const w = window.open('', '_blank', 'width=920,height=760');
    w.document.write(`<html><head><title>In Báo Cáo Thống Kê Điện Máy Việt</title></head><body>${html}<script>window.print();<\/script></body></html>`);
    w.document.close();
}

// 4. BẢNG HÓA ĐƠN MASTER-DETAIL & BỘ LỌC NÂNG CAO SQL (AND / OR / KHOẢNG TIỀN / QUÝ / NGÀY / KHU VỰC)
let orderFilterLogic = 'AND';
let selectedOrderRegions = new Set();

/** [CHỨC NĂNG] Bật/tắt khung Bộ lọc nâng cao trong trang Hóa đơn */
function batTatKhungLocHoaDon() {
    const panel = document.getElementById('orderAdvFilterPanel');
    const btn = document.getElementById('btnToggleOrderAdv');
    if (!panel) return;
    const isHidden = panel.style.display === 'none';
    panel.style.display = isHidden ? 'block' : 'none';
    if (btn) btn.classList.toggle('open', isHidden);
}

/** [CHỨC NĂNG] Chọn chế độ ghép điều kiện lọc Hóa đơn: Khớp tất cả (AND) hoặc Khớp bất kỳ (OR) */
function chonCheDoGhepLocHoaDon(mode) {
    orderFilterLogic = mode === 'OR' ? 'OR' : 'AND';
    document.getElementById('btnOrdLogicAnd')?.classList.toggle('active', orderFilterLogic === 'AND');
    document.getElementById('btnOrdLogicOr')?.classList.toggle('active', orderFilterLogic === 'OR');
    locDanhSachHoaDon();
}

/** [CHỨC NĂNG] Chọn nhanh mức tiền hóa đơn và tự điền vào ô Thực thu Từ – Đến */
function chonMucTienHoaDonNhanh(preset) {
    const minEl = document.getElementById('ordMinAmount');
    const maxEl = document.getElementById('ordMaxAmount');
    if (!preset) {
        if (minEl) minEl.value = '';
        if (maxEl) maxEl.value = '';
    } else {
        const [minV, maxV] = preset.split('-');
        if (minEl) minEl.value = minV && Number(minV) > 0 ? minV : '';
        if (maxEl) maxEl.value = maxV ? maxV : '';
    }
    locDanhSachHoaDon();
}

/** [CHỨC NĂNG] Chọn/bỏ chọn nhiều khu vực giao hàng (TP.HCM, Hà Nội, Đà Nẵng, Cần Thơ -> SQL OR) */
function batTatKhuVucLocHoaDon(el, regionName) {
    if (selectedOrderRegions.has(regionName)) {
        selectedOrderRegions.delete(regionName);
        el?.classList.remove('active');
    } else {
        selectedOrderRegions.add(regionName);
        el?.classList.add('active');
    }
    locDanhSachHoaDon();
}

/** [CHỨC NĂNG] Áp dụng nhanh 1 trong 6 mẫu lọc nâng cao phổ biến cho Hóa đơn */
function apDungMauLocHoaDon(maMau) {
    xoaBoLocHoaDon(false);
    if (maMau === 'over30_done') {
        document.getElementById('ordFilterStatus').value = 'Hoàn thành';
        document.getElementById('ordMinAmount').value = '30000000';
        currentOrderStatusFilter = 'Hoàn thành';
    } else if (maMau === 'q4_2026') {
        document.getElementById('ordFilterYear').value = '2026';
        document.getElementById('ordFilterQuarter').value = '4';
    } else if (maMau === 'has_voucher') {
        document.getElementById('ordFilterVoucher').value = 'HAS_VOUCHER';
    } else if (maMau === 'hcm_or_hn') {
        selectedOrderRegions.add('TP.HCM');
        selectedOrderRegions.add('Hà Nội');
        document.querySelectorAll('#ordRegionPills .adv-pill-check').forEach(p => {
            p.classList.toggle('active', selectedOrderRegions.has(p.getAttribute('data-region')));
        });
    } else if (maMau === 'pending_c1') {
        document.getElementById('ordFilterStatus').value = 'Chờ xác nhận';
        currentOrderStatusFilter = 'Chờ xác nhận';
    } else if (maMau === 'bank_or_momo') {
        document.getElementById('ordFilterPayment').value = 'Chuyển khoản,MoMo';
    }
    locDanhSachHoaDon();
}

/** [CHỨC NĂNG] Gỡ nhanh 1 tiêu chí lọc đang bật từ thẻ chip trên thanh Hóa đơn */
function goDieuKienLocHoaDon(type) {
    if (type === 'status') { currentOrderStatusFilter = 'ALL'; const e = document.getElementById('ordFilterStatus'); if (e) e.value = 'ALL'; }
    if (type === 'amount') {
        const mn = document.getElementById('ordMinAmount'); const mx = document.getElementById('ordMaxAmount'); const pr = document.getElementById('ordPricePreset');
        if (mn) mn.value = ''; if (mx) mx.value = ''; if (pr) pr.value = '';
    }
    if (type === 'period') {
        const y = document.getElementById('ordFilterYear'); const q = document.getElementById('ordFilterQuarter'); const m = document.getElementById('ordFilterMonth');
        if (y) y.value = 'ALL'; if (q) q.value = 'ALL'; if (m) m.value = 'ALL';
    }
    if (type === 'dates') {
        const df = document.getElementById('ordDateFrom'); const dt = document.getElementById('ordDateTo');
        if (df) df.value = ''; if (dt) dt.value = '';
    }
    if (type === 'payment') { const e = document.getElementById('ordFilterPayment'); if (e) e.value = 'ALL'; }
    if (type === 'voucher') { const e = document.getElementById('ordFilterVoucher'); if (e) e.value = 'ALL'; }
    if (type === 'regions') {
        selectedOrderRegions.clear();
        document.querySelectorAll('#ordRegionPills .adv-pill-check').forEach(p => p.classList.remove('active'));
    }
    locDanhSachHoaDon();
}

/** [CHỨC NĂNG] Lọc danh sách hóa đơn theo trạng thái (Chờ xác nhận, Đã xác nhận, Đang giao, Hoàn thành, Đã hủy) */
function chonLocTrangThaiHoaDon(status, el) {
    currentOrderStatusFilter = status;
    const sel = document.getElementById('ordFilterStatus');
    if (sel) sel.value = status;
    orderCurrentPage = 1;
    hienThiBangHoaDon();
}

/** [CHỨC NĂNG] Áp dụng bộ lọc trạng thái, sắp xếp và tìm kiếm nâng cao cho bảng Hóa đơn */
function locDanhSachHoaDon() {
    const sel = document.getElementById('ordFilterStatus');
    if (sel) currentOrderStatusFilter = sel.value || 'ALL';
    orderCurrentPage = 1;
    hienThiBangHoaDon();
}

/** [CHỨC NĂNG] Xóa toàn bộ bộ lọc hóa đơn và quay về trang 1 mặc định */
function xoaBoLocHoaDon(tuDongVeLai = true) {
    currentOrderStatusFilter = 'ALL';
    orderFilterLogic = 'AND';
    selectedOrderRegions.clear();
    const idsReset = {
        ordFilterStatus: 'ALL', ordSortSelect: 'newest', txtSearchOrder: '',
        ordMinAmount: '', ordMaxAmount: '', ordPricePreset: '',
        ordFilterYear: 'ALL', ordFilterQuarter: 'ALL', ordFilterMonth: 'ALL',
        ordDateFrom: '', ordDateTo: '', ordFilterPayment: 'ALL', ordFilterVoucher: 'ALL'
    };
    Object.entries(idsReset).forEach(([id, val]) => {
        const el = document.getElementById(id);
        if (el) el.value = val;
    });
    document.getElementById('btnOrdLogicAnd')?.classList.add('active');
    document.getElementById('btnOrdLogicOr')?.classList.remove('active');
    document.querySelectorAll('#ordRegionPills .adv-pill-check').forEach(p => p.classList.remove('active'));
    orderCurrentPage = 1;
    if (tuDongVeLai) hienThiBangHoaDon();
}

/** [CHỨC NĂNG] Chuyển trang phân trang (Pagination) cho bảng danh sách hóa đơn */
function chuyenTrangHoaDon(pageNum) {
    orderCurrentPage = Math.max(1, Number(pageNum) || 1);
    hienThiBangHoaDon();
}

/** [CHỨC NĂNG] Tính tổng số lượng thiết bị có trong 1 hóa đơn từ bảng order_details */
function demSoLuongSanPhamTrongDon(o) {
    if (o.details && o.details.length > 0) {
        return o.details.reduce((s, d) => s + (Number(d.quantity) || 1), 0);
    }
    if (o.items_summary) {
        let sum = 0;
        String(o.items_summary).split(',').forEach(part => {
            const m = part.match(/\(x(\d+)\)/i);
            sum += m ? (parseInt(m[1], 10) || 1) : 1;
        });
        return Math.max(1, sum);
    }
    return 1;
}

/** [CHỨC NĂNG] Định dạng chuỗi thời gian SQL thành DD/MM/YYYY HH:MM dễ đọc */
function dinhDangNgayGioNgan(dtStr) {
    if (!dtStr) return '';
    const parts = dtStr.split(' ');
    const dParts = (parts[0] || '').split('-');
    const tPart = (parts[1] || '').substring(0, 5);
    if (dParts.length === 3) {
        return `${dParts[2]}/${dParts[1]}/${dParts[0]} ${tPart}`;
    }
    return dtStr;
}

/** [CHỨC NĂNG] Hiển thị nút xác nhận 1 chạm (C1) cho đơn Chờ xác nhận hoặc nhãn trạng thái tương ứng */
function taoNutXacNhanDonC1(o) {
    const st = o.status || 'Chờ xác nhận';
    if (st === 'Chờ xác nhận') {
        return `
<button class="btn-c1-confirm" title="Click 1 lần xác nhận ngay" onclick="xacNhanDonHangMotChamC1(${o.order_id}, event)">
    <i class="fa-solid fa-check"></i> C1: Xác nhận
</button>
    `;
    }
    if (st === 'Đã hủy') {
        return `<span class="badge rounded-pill" style="background:#fef2f2;color:#dc2626;border:1px solid #fecaca;font-weight:700;padding:5px 10px;">Đã hủy</span>`;
    }
    if (st === 'Hoàn thành') {
        return `<span class="badge rounded-pill" style="background:#ecfdf5;color:#15803d;border:1px solid #bbf7d0;font-weight:700;padding:5px 10px;">Hoàn thành</span>`;
    }
    if (st === 'Đang giao hàng') {
        return `<span class="badge rounded-pill" style="background:#eff6ff;color:#1d4ed8;border:1px solid #bfdbfe;font-weight:700;padding:5px 10px;">Đang giao hàng</span>`;
    }
    return `<span class="badge rounded-pill" style="background:#e0f2fe;color:#0369a1;border:1px solid #bae6fd;font-weight:700;padding:5px 10px;">${st}</span>`;
}

/** [CHỨC NĂNG] Tạo badge màu sắc chuẩn cho 5 trạng thái hóa đơn */
function taoNhanTrangThaiDon(st) {
    if (st === 'Chờ xác nhận') return `<span class="badge rounded-pill bg-warning-subtle text-warning-emphasis border border-warning">Chờ xác nhận</span>`;
    if (st === 'Đã xác nhận') return `<span class="badge rounded-pill bg-info-subtle text-primary border border-info">Đã xác nhận</span>`;
    if (st === 'Đang giao hàng') return `<span class="badge rounded-pill bg-primary-subtle text-primary border border-primary">Đang giao hàng</span>`;
    if (st === 'Hoàn thành') return `<span class="badge rounded-pill bg-success text-white">Hoàn thành</span>`;
    if (st === 'Đã hủy') return `<span class="badge rounded-pill bg-danger-subtle text-danger border border-danger">Đã hủy</span>`;
    return `<span class="badge rounded-pill bg-secondary">${st}</span>`;
}

/** [CHỨC NĂNG] Tạo 1 dòng trong bảng Hóa đơn tách riêng 3 cột: TIỀN GỐC | GIẢM VOUCHER | THỰC NHẬN */
function taoDongBangHoaDon(o) {
    const isSelected = o.order_id === selectedOrderId;
    const st = o.status || 'Chờ xác nhận';
    const qtyCount = demSoLuongSanPhamTrongDon(o);
    const amtColor = st === 'Đã hủy' ? 'text-muted text-decoration-line-through' : 'text-success';
    const rawTotal = Number(o.total_amount) || 0;
    const discVal = Number(o.discount_amount) || 0;
    const finalVal = Number(o.final_amount) || 0;
    return `
    <tr class="${isSelected ? 'sz-row-active' : ''}" onclick="chonHoaDonXemChiTiet(${o.order_id})">
<td>
    <div class="fw-bold text-success font-monospace" style="font-size:0.8rem;" title="${o.invoice_code}">${o.invoice_code}</div>
    <div class="text-muted" style="font-size:0.69rem;line-height:1.2;">${dinhDangNgayGioNgan(o.created_at)} &bull; ${qtyCount} SP</div>
</td>
<td class="text-end fw-semibold text-dark" style="font-size:0.79rem;">${vnd(rawTotal)}</td>
<td class="text-end">
    <div class="fw-semibold text-primary" style="font-size:0.79rem;">-${vnd(discVal)}</div>
    ${o.promo_code ? `<div class="text-muted font-monospace" style="font-size:0.65rem;">${o.promo_code}</div>` : ''}
</td>
<td class="text-end fw-bold ${amtColor}" style="font-size:0.82rem;">${vnd(finalVal)}</td>
<td>${taoNutXacNhanDonC1(o)}</td>
<td class="text-center">
    <button type="button" class="btn btn-sm ${isSelected ? 'btn-success' : 'btn-outline-secondary'} rounded-2 py-0 px-2" title="Xem chi tiết hóa đơn" onclick="chonHoaDonXemChiTiet(${o.order_id}, event)">
<i class="fa-regular fa-rectangle-list"></i>
    </button>
</td>
    </tr>
`;
}

/**
 * =========================================================================
 * CHỨC NĂNG: TÌM KIẾM & LỌC DANH SÁCH HÓA ĐƠN BẰNG SQL (WHERE + ORDER BY)
 * LUỒNG 3 LỚP: admin.js -> GET /api/admin/search/sql?entity=orders&status=...&sort=...&q=...
 * CÂU LỆNH SQL THỰC THI TẠI SQLITE:
 *   SELECT o.*, e.full_name AS employee_name FROM orders o
 *   LEFT JOIN employees e ON o.employee_id = e.employee_id
 *   WHERE o.status = ? AND (...) ORDER BY o.final_amount DESC / o.order_id DESC
 * =========================================================================
 */
async function hienThiBangHoaDon() {
    const stSelVal = document.getElementById('ordFilterStatus')?.value;
    if (stSelVal) currentOrderStatusFilter = stSelVal;
    const sortMode = document.getElementById('ordSortSelect')?.value || 'newest';
    const rawKw = (document.getElementById('txtSearchOrder')?.value || '').trim();
    const minAmount = (document.getElementById('ordMinAmount')?.value || '').trim();
    const maxAmount = (document.getElementById('ordMaxAmount')?.value || '').trim();
    const yearVal = document.getElementById('ordFilterYear')?.value || 'ALL';
    const quarterVal = document.getElementById('ordFilterQuarter')?.value || 'ALL';
    const monthVal = document.getElementById('ordFilterMonth')?.value || 'ALL';
    const dateFrom = document.getElementById('ordDateFrom')?.value || '';
    const dateTo = document.getElementById('ordDateTo')?.value || '';
    const paymentVal = document.getElementById('ordFilterPayment')?.value || 'ALL';
    const voucherVal = document.getElementById('ordFilterVoucher')?.value || 'ALL';
    const regionsArr = Array.from(selectedOrderRegions);

    // Hiển thị các thẻ bộ lọc đang bật & số đếm trên nút Lọc nâng cao
    const activeChips = [];
    if (currentOrderStatusFilter !== 'ALL') activeChips.push({ k: 'status', text: `Trạng thái: ${currentOrderStatusFilter}` });
    if (minAmount || maxAmount) activeChips.push({ k: 'amount', text: `Thực thu: ${minAmount ? vnd(minAmount) : '0 ₫'} – ${maxAmount ? vnd(maxAmount) : '∞'}` });
    if (yearVal !== 'ALL' || quarterVal !== 'ALL' || monthVal !== 'ALL') {
        const parts = [];
        if (monthVal !== 'ALL') parts.push('Tháng ' + monthVal);
        if (quarterVal !== 'ALL') parts.push('Quý ' + quarterVal);
        if (yearVal !== 'ALL') parts.push('Năm ' + yearVal);
        activeChips.push({ k: 'period', text: parts.join(' • ') });
    }
    if (dateFrom || dateTo) activeChips.push({ k: 'dates', text: `Ngày: ${dateFrom || '...'} → ${dateTo || '...'}` });
    if (paymentVal !== 'ALL') activeChips.push({ k: 'payment', text: `Thanh toán: ${paymentVal.replace(',', ' hoặc ')}` });
    if (voucherVal !== 'ALL') activeChips.push({ k: 'voucher', text: voucherVal === 'HAS_VOUCHER' ? 'Có dùng Voucher' : 'Không dùng Voucher' });
    if (regionsArr.length > 0) activeChips.push({ k: 'regions', text: `Khu vực: ${regionsArr.join(' hoặc ')}` });

    const badgeAdv = document.getElementById('badgeOrderAdvCount');
    if (badgeAdv) {
        badgeAdv.innerText = activeChips.length;
        badgeAdv.style.display = activeChips.length > 0 ? 'inline-block' : 'none';
    }
    const chipsBox = document.getElementById('orderActiveFilterChips');
    if (chipsBox) {
        if (activeChips.length > 0) {
            chipsBox.style.cssText = 'display:flex !important;';
            chipsBox.innerHTML = `<span class="small text-muted fw-bold align-self-center me-1">Đang lọc (${orderFilterLogic === 'OR' ? 'HOẶC' : 'VÀ'}):</span>` +
                activeChips.map(c => `<span class="adv-active-chip">${c.text} <button type="button" onclick="goDieuKienLocHoaDon('${c.k}')">&times;</button></span>`).join('');
        } else {
            chipsBox.style.cssText = 'display:none !important;';
            chipsBox.innerHTML = '';
        }
    }

    const hasAnyFilter = rawKw || activeChips.length > 0 || sortMode !== 'newest';
    let sorted = null;
    if (hasAnyFilter) {
        try {
            const qs = new URLSearchParams({
                entity: 'orders',
                q: rawKw,
                status: currentOrderStatusFilter,
                sort: sortMode,
                logic: orderFilterLogic,
                payment: paymentVal,
                voucher: voucherVal,
                minAmount,
                maxAmount,
                year: yearVal,
                quarter: quarterVal,
                month: monthVal,
                dateFrom,
                dateTo,
                regions: regionsArr.join(',')
            });
            const res = await fetch(`/api/admin/search/sql?${qs.toString()}`);
            const json = await res.json();
            if (json && json.success && json.data && json.data.appliedFilters && Array.isArray(json.data.rows)) {
                sorted = json.data.rows;
            }
        } catch (e) { /* fallback RAM bên dưới */ }
    }

    if (!sorted) {
        sorted = (cachedOrders || []).filter(o => {
            const checks = [];
            if (currentOrderStatusFilter !== 'ALL') checks.push((o.status || 'Chờ xác nhận') === currentOrderStatusFilter);
            if (minAmount) checks.push((Number(o.final_amount) || 0) >= Number(minAmount));
            if (maxAmount) checks.push((Number(o.final_amount) || 0) <= Number(maxAmount));
            const dt = chuyenChuoiNgayGio(o.created_at);
            if (yearVal !== 'ALL') checks.push(dt && dt.getFullYear() === Number(yearVal));
            if (quarterVal !== 'ALL') checks.push(dt && (Math.floor(dt.getMonth() / 3) + 1) === Number(quarterVal));
            if (monthVal !== 'ALL') checks.push(dt && (dt.getMonth() + 1) === Number(monthVal));
            if (dateFrom) checks.push((o.created_at || '') >= `${dateFrom} 00:00:00`);
            if (dateTo) checks.push((o.created_at || '') <= `${dateTo} 23:59:59`);
            if (paymentVal !== 'ALL') {
                const pms = paymentVal.split(',').map(x => x.trim().toLowerCase());
                checks.push(pms.some(pm => String(o.payment_method || '').toLowerCase().includes(pm)));
            }
            if (voucherVal === 'HAS_VOUCHER') checks.push(Boolean(o.promo_code) || (Number(o.discount_amount) || 0) > 0);
            if (voucherVal === 'NO_VOUCHER') checks.push(!o.promo_code && (Number(o.discount_amount) || 0) === 0);
            if (regionsArr.length > 0) {
                const addr = String(o.shipping_address || '').toLowerCase();
                checks.push(regionsArr.some(r => addr.includes(r.toLowerCase().replace('tp.hcm', 'hcm'))));
            }
            const structOk = checks.length === 0 ? true : (orderFilterLogic === 'OR' ? checks.some(Boolean) : checks.every(Boolean));
            const kwOk = !rawKw || `${o.invoice_code} ${o.customer_name} ${o.items_summary} ${o.shipping_address} ${o.promo_code || ''}`.toLowerCase().includes(rawKw.toLowerCase());
            return structOk && kwOk;
        });
        if (sortMode === 'amount_desc') sorted.sort((a, b) => (Number(b.final_amount) || 0) - (Number(a.final_amount) || 0));
        else if (sortMode === 'amount_asc') sorted.sort((a, b) => (Number(a.final_amount) || 0) - (Number(b.final_amount) || 0));
        else if (sortMode === 'code_asc') sorted.sort((a, b) => String(a.invoice_code || '').localeCompare(String(b.invoice_code || '')));
        else if (sortMode === 'oldest') sorted.sort((a, b) => (Number(a.order_id) || 0) - (Number(b.order_id) || 0));
        else sorted.sort((a, b) => (Number(b.order_id) || 0) - (Number(a.order_id) || 0));
    }

    lastFilteredOrders = sorted;

    // Tổng tiền của bộ lọc (loại trừ đơn hủy khi tính thực thu)
    const totalFilterAmt = sorted.filter(o => o.status !== 'Đã hủy').reduce((s, o) => s + (Number(o.final_amount) || 0), 0);
    const lblTot = document.getElementById('lblOrderFilterTotal');
    if (lblTot) lblTot.innerText = vnd(totalFilterAmt);
    const badgeCnt = document.getElementById('badgeTotalOrderCount');
    if (badgeCnt) badgeCnt.innerText = `(${sorted.length} hóa đơn)`;

    // Phân trang (8 dòng/trang giống Ảnh mẫu 3)
    const totalPages = Math.max(1, Math.ceil(sorted.length / ORDER_PAGE_SIZE));
    if (orderCurrentPage > totalPages) orderCurrentPage = totalPages;
    const startIdx = (orderCurrentPage - 1) * ORDER_PAGE_SIZE;
    const pageItems = sorted.slice(startIdx, startIdx + ORDER_PAGE_SIZE);

    document.getElementById('tbOrders').innerHTML = pageItems.length === 0
        ? '<tr><td colspan="6" class="text-center text-muted py-5">Không có hóa đơn nào khớp điều kiện lọc</td></tr>'
        : pageItems.map(o => taoDongBangHoaDon(o)).join('');

    // Render thanh phân trang bên dưới bảng (1 2 3 >)
    const pagEl = document.getElementById('orderPagination');
    if (pagEl) {
        if (sorted.length === 0) {
            pagEl.innerHTML = '';
        } else {
            let btns = '';
            if (orderCurrentPage > 1) {
                btns += `<button type="button" class="sz-page-btn" onclick="chuyenTrangHoaDon(${orderCurrentPage - 1})"><i class="fa-solid fa-chevron-left"></i></button>`;
            }
            for (let p = 1; p <= totalPages; p++) {
                btns += `<button type="button" class="sz-page-btn ${p === orderCurrentPage ? 'active' : ''}" onclick="chuyenTrangHoaDon(${p})">${p}</button>`;
            }
            if (orderCurrentPage < totalPages) {
                btns += `<button type="button" class="sz-page-btn" onclick="chuyenTrangHoaDon(${orderCurrentPage + 1})"><i class="fa-solid fa-chevron-right"></i></button>`;
            }
            pagEl.innerHTML = btns;
        }
    }
}

/** [CHỨC NĂNG] Xuất toàn bộ danh sách hóa đơn đang lọc ra file PDF khổ ngang */
function xuatPdfDanhSachHoaDon() {
    const list = (lastFilteredOrders && lastFilteredOrders.length > 0) ? lastFilteredOrders : (cachedOrders || []);
    if (list.length === 0) return thongBaoHeThong('Không có hóa đơn nào để xuất PDF!', true);
    const totalRev = list.filter(o => o.status !== 'Đã hủy').reduce((s, o) => s + (Number(o.final_amount) || 0), 0);
    const html = `
    <div style="font-family:'Segoe UI',Arial,sans-serif; color:#0f291e; padding:20px; font-size:12px;">
<div style="display:flex; justify-content:space-between; border-bottom:2px solid #16a34a; padding-bottom:10px; margin-bottom:14px;">
    <div>
<h2 style="margin:0; color:#15803d; font-size:18px;">ĐIỆN MÁY VIỆT — BÁO CÁO DANH SÁCH HÓA ĐƠN</h2>
<div style="color:#475569; margin-top:3px;">Số lượng: <b>${list.length} hóa đơn</b> | Tổng thực thu hợp lệ: <b style="color:#dc2626;">${vnd(totalRev)}</b></div>
    </div>
    <div style="text-align:right; font-size:11px; color:#64748b;">
<div>Ngày xuất: <b>${new Date().toLocaleString('vi-VN')}</b></div>
<div>MST: 0316889922</div>
    </div>
</div>
<table style="width:100%; border-collapse:collapse;" border="1" bordercolor="#cbd5e1" cellpadding="6">
    <thead style="background:#ecfdf5;">
<tr>
    <th align="left">Mã HĐ</th>
    <th align="left">Ngày lập</th>
    <th align="left">Khách hàng</th>
    <th align="right">Tổng tiền</th>
    <th align="right">Giảm KM</th>
    <th align="right">Thực thu</th>
    <th align="center">Trạng thái</th>
</tr>
    </thead>
    <tbody>
${list.map(o => `
    <tr>
        <td><b>${o.invoice_code}</b></td>
        <td>${dinhDangNgayGioNgan(o.created_at)}</td>
        <td>${o.customer_name || ''}</td>
        <td align="right">${vnd(o.total_amount)}</td>
        <td align="right">-${vnd(o.discount_amount)}</td>
        <td align="right"><b>${vnd(o.final_amount)}</b></td>
        <td align="center">${o.status || ''}</td>
    </tr>
`).join('')}
    </tbody>
</table>
    </div>
`;
    xuatTaiLieuThanhFilePDF(html, `DanhSach_HoaDon_DienMayViet_${new Date().toISOString().slice(0, 10)}.pdf`, 'landscape');
}

/** [CHỨC NĂNG] Chọn 1 hóa đơn ở bảng trái để mở SubForm chi tiết (order_details) ở cột phải */
function chonHoaDonXemChiTiet(orderId, event) {
    if (event) event.stopPropagation();
    selectedOrderId = Number(orderId);
    hienThiBangHoaDon();
    hienThiSubFormChiTietHoaDon();
}

/** [CHỨC NĂNG] Duyệt đơn hàng 1 chạm (C1) -> gọi API PUT /api/admin/orders/:id/status (SQL: UPDATE orders SET status='Đã xác nhận') */
async function xacNhanDonHangMotChamC1(orderId, event) {
    if (event) event.stopPropagation();
    selectedOrderId = Number(orderId);
    try {
        const res = await fetch('/api/admin/orders/' + orderId + '/status', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: 'Đã xác nhận' })
        });
        const d = await res.json();
        if (d.success) {
            hienThiThongBaoNoi('Xác nhận C1 thành công!', d.message);
            await taiDuLieuQuanTri(false);
        } else {
            thongBaoHeThong(d.message, true);
        }
    } catch (err) {
        thongBaoHeThong("Lỗi kết nối: " + err.message, true);
    }
}

/** [CHỨC NĂNG] Duyệt hàng loạt tất cả hóa đơn đang ở trạng thái Chờ xác nhận bằng SQL UPDATE */
async function duyetTatCaDonChoXacNhan() {
    const pendings = cachedOrders.filter(o => (o.status || 'Chờ xác nhận') === 'Chờ xác nhận');
    if (pendings.length === 0) {
        return hienThiThongBaoNoi('Thông báo', 'Hiện không có đơn hàng nào đang chờ xác nhận!');
    }
    let okCount = 0;
    for (const o of pendings) {
        const res = await fetch('/api/admin/orders/' + o.order_id + '/status', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: 'Đã xác nhận' })
        });
        if (res.ok) okCount++;
    }
    hienThiThongBaoNoi('Duyệt hàng loạt thành công!', `Đã xác nhận ${okCount}/${pendings.length} đơn hàng chờ duyệt!`);
    taiDuLieuQuanTri(false);
}

/** [CHỨC NĂNG] Chuyển trạng thái hóa đơn 1 chiều & tự động hoàn tồn kho nếu hủy (SQL: UPDATE orders + UPDATE products) */
async function capNhatTrangThaiHoaDon(orderId, newStatus) {
    const res = await fetch('/api/admin/orders/' + orderId + '/status', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus })
    });
    const d = await res.json();
    thongBaoHeThong(d.message, !d.success);
    taiDuLieuQuanTri(false);
}

/** [CHỨC NĂNG] Hiển thị khung SubForm Chi tiết Hóa đơn bên phải cho hóa đơn đang chọn */
function hienThiSubFormChiTietHoaDon() {
    const o = cachedOrders.find(x => x.order_id === selectedOrderId) || cachedOrders[0];
    const htmlContent = !o
        ? `<div class="p-4 text-center text-muted small">Chọn một hóa đơn bên trái để xem chi tiết tại góc phải này.</div>`
        : taoGiaoDienChiTietHoaDon(o);

    const panelOrder = document.getElementById('orderRightCornerInspector');
    adminSnap.selectedOrder = JSON.stringify(o || null);
    if (panelOrder) {
        const sameOrder = o && panelOrder.dataset.renderedOrderId === String(o.order_id);
        const prevScrollEl = sameOrder ? panelOrder.querySelector('.order-detail-scroll-body') : null;
        const prevScrollTop = prevScrollEl ? prevScrollEl.scrollTop : 0;
        panelOrder.innerHTML = htmlContent;
        panelOrder.dataset.renderedOrderId = o ? String(o.order_id) : '';
        if (sameOrder && prevScrollTop > 0) {
            const newScrollEl = panelOrder.querySelector('.order-detail-scroll-body');
            if (newScrollEl) newScrollEl.scrollTop = prevScrollTop;
        }
    }
}

/** [CHỨC NĂNG] Dựng HTML chi tiết hóa đơn với Flow 3 bước (1. Tổng ban đầu -> 2. Trừ Voucher -> 3. Thực phải trả) & danh sách sản phẩm */
function taoGiaoDienChiTietHoaDon(o) {
    const st = o.status || 'Chờ xác nhận';
    let detailRows = [];
    if (o.details && o.details.length > 0) {
        detailRows = o.details.map(item => ({
            name: item.product_name,
            qty: Number(item.quantity) || 1,
            unitPrice: Number(item.unit_price) || Math.round((Number(item.line_total) || 0) / Math.max(1, Number(item.quantity) || 1)),
            lineTotal: Number(item.line_total) || ((Number(item.unit_price) || 0) * (Number(item.quantity) || 1))
        }));
    } else if (o.items_summary) {
        String(o.items_summary).split(',').map(x => x.trim()).filter(Boolean).forEach(part => {
            const m = part.match(/^(.*?)\s*\(x(\d+)\)$/i);
            const pName = m ? m[1].trim() : part;
            const qty = m ? (parseInt(m[2], 10) || 1) : 1;
            const foundP = (cachedProducts || []).find(p => p.product_name.toLowerCase() === pName.toLowerCase());
            const unitPrice = foundP && foundP.price > 0 ? Number(foundP.price) : Math.round((Number(o.total_amount) || 0) / Math.max(1, qty));
            detailRows.push({ name: pName, qty, unitPrice, lineTotal: unitPrice * qty });
        });
    }

    const computedRawTotal = detailRows.length > 0
        ? detailRows.reduce((s, r) => s + r.lineTotal, 0)
        : (Number(o.total_amount) || 0);
    const totalBeforeVoucher = Number(o.total_amount) || computedRawTotal;
    const discountVal = Number(o.discount_amount) || 0;
    const netCollected = Number(o.final_amount) || Math.max(0, totalBeforeVoucher - discountVal);
    const promoTag = o.promo_code ? ` (${o.promo_code})` : '';

    const qtyTotal = detailRows.reduce((s, r) => s + r.qty, 0);

    return `
    <div class="px-3 py-2 border-bottom d-flex justify-content-between align-items-center" style="background:#f8fafc;">
<span class="fw-bold text-secondary" style="font-size:0.74rem; letter-spacing:0.6px;">CHI TIẾT</span>
<div class="d-flex align-items-center gap-1">
    <button type="button" class="btn btn-outline-danger btn-sm rounded-2 py-0 px-2 fw-bold" style="font-size:0.73rem;" onclick="xuatPdfHoaDon(${o.order_id})">
<i class="fa-solid fa-file-pdf me-1"></i>PDF
    </button>
    <button type="button" class="btn btn-outline-secondary btn-sm rounded-2 py-0 px-2 fw-semibold" style="font-size:0.73rem;" onclick="inHoaDonDangChon(${o.order_id})">
<i class="fa-solid fa-print me-1"></i>In
    </button>
</div>
    </div>

    <div class="p-3 order-detail-scroll-body" style="overflow-y:auto; max-height:calc(100vh - 230px);">
<!-- ĐẦU SUBFORM: FLOW 3 BƯỚC RÕ RÀNG (1. TỔNG TIỀN BAN ĐẦU -> 2. TRỪ VOUCHER -> 3. THỰC PHẢI TRẢ) -->
<div class="d-flex justify-content-between align-items-center mb-2">
    <div class="small fw-bold text-dark">Tóm tắt thanh toán hóa đơn</div>
    <div>${taoNhanTrangThaiDon(st)}</div>
</div>
<div class="row g-1 mb-3 text-center">
    <div class="col-4">
<div class="p-2 rounded-3 border bg-light h-100">
    <div class="text-muted fw-semibold" style="font-size:0.65rem;">1. TỔNG BAN ĐẦU</div>
    <div class="fw-bold text-dark mt-1" style="font-size:0.79rem;">${vnd(totalBeforeVoucher)}</div>
</div>
    </div>
    <div class="col-4">
<div class="p-2 rounded-3 border h-100" style="background:#eff6ff; border-color:#bfdbfe !important;">
    <div class="text-primary fw-semibold" style="font-size:0.65rem;">2. TRỪ VOUCHER</div>
    <div class="fw-bold text-primary mt-1" style="font-size:0.79rem;">-${vnd(discountVal)}</div>
    ${o.promo_code ? `<div class="text-primary" style="font-size:0.62rem;">(${o.promo_code})</div>` : ''}
</div>
    </div>
    <div class="col-4">
<div class="p-2 rounded-3 border h-100" style="background:#f0fdf4; border-color:#86efac !important;">
    <div class="text-success fw-semibold" style="font-size:0.65rem;">3. THỰC PHẢI TRẢ</div>
    <div class="fw-bold text-danger mt-1" style="font-size:0.82rem;">${vnd(netCollected)}</div>
</div>
    </div>
</div>

<!-- DANH SÁCH THẺ MÓN HÀNG (SL × ĐƠN GIÁ = THÀNH TIỀN) -->
<div class="mb-2">
    ${detailRows.map(item => `
<div class="sz-detail-item-card">
    <div class="overflow-hidden">
        <div class="fw-bold text-dark" style="font-size:0.83rem; line-height:1.25;">${item.name}</div>
        <div class="text-muted mt-1" style="font-size:0.73rem;">SL: <b>${item.qty}</b> &times; ${vnd(item.unitPrice)}</div>
    </div>
    <div class="fw-bold text-success flex-shrink-0" style="font-size:0.86rem;">${vnd(item.lineTotal)}</div>
</div>
    `).join('')}
</div>

<!-- KHỐI CÔNG THỨC CỘNG TỔNG TIỀN − VOUCHER = THỰC THU -->
<div class="p-2 px-3 rounded-3 border small mb-3" style="background:#f0fdf4; border-color:#bbf7d0 !important;">
    <div class="d-flex justify-content-between mb-1">
<span class="text-secondary">Cộng tổng tiền hàng (∑ SL × Đơn giá):</span>
<span class="fw-bold text-dark">${vnd(totalBeforeVoucher)}</span>
    </div>
    <div class="d-flex justify-content-between mb-1">
<span class="text-success">Trừ Voucher khuyến mãi${promoTag}:</span>
<span class="text-success fw-bold">-${vnd(discountVal)}</span>
    </div>
    <div class="d-flex justify-content-between border-top border-success-subtle pt-1 mt-1">
<span class="fw-bold text-dark">Thực thu (Tổng tiền − Voucher):</span>
<span class="fw-bold text-danger">${vnd(netCollected)}</span>
    </div>
</div>

<!-- THÔNG TIN KEY-VALUE KIỂU ẢNH MẪU 3 -->
<div class="mb-3">
    <div class="sz-kv-row">
<span class="sz-kv-label">Mã hóa đơn</span>
<span class="sz-kv-val font-monospace text-success">${o.invoice_code}</span>
    </div>
    <div class="sz-kv-row">
<span class="sz-kv-label">Thời gian</span>
<span class="sz-kv-val">${dinhDangNgayGioNgan(o.created_at)} &bull; ${qtyTotal} món</span>
    </div>
    <div class="sz-kv-row">
<span class="sz-kv-label">Khách hàng</span>
<span class="sz-kv-val">${o.customer_name}</span>
    </div>
    <div class="sz-kv-row">
<span class="sz-kv-label">MST Khách hàng</span>
<span class="sz-kv-val font-monospace">${o.tax_code && o.tax_code !== '0316889922' ? o.tax_code : 'Khách lẻ (Cá nhân)'}</span>
    </div>
    <div class="sz-kv-row">
<span class="sz-kv-label">MST Cửa hàng</span>
<span class="sz-kv-val font-monospace text-muted">0316889922</span>
    </div>
    <div class="sz-kv-row">
<span class="sz-kv-label">Địa chỉ giao</span>
<span class="sz-kv-val" style="font-weight:500;">${o.shipping_address}</span>
    </div>
    <div class="sz-kv-row">
<span class="sz-kv-label">Nhân viên</span>
<span class="sz-kv-val text-primary">${o.employee_name || 'Chuyên viên Kinh doanh'}</span>
    </div>
    <div class="sz-kv-row border-bottom-0">
<span class="sz-kv-label">Thanh toán</span>
<span class="sz-kv-val text-success">${o.payment_method}</span>
    </div>
</div>

<!-- THAO TÁC DUYỆT C1 & CHUYỂN TRẠNG THÁI 1 CHIỀU -->
<div class="d-flex flex-column gap-2">
    ${st === 'Chờ xác nhận' ? `
<button class="btn-aibat-primary w-100 py-2" onclick="xacNhanDonHangMotChamC1(${o.order_id}, event)">
    <i class="fa-solid fa-check-circle me-1"></i>Xác Nhận Đơn Hàng Ngay (C1)
</button>
    ` : ''}
    ${(st === 'Hoàn thành' || st === 'Đã hủy') ? `
<div class="p-2 rounded-3 bg-light border text-center small text-muted fw-semibold">
    <i class="fa-solid fa-lock me-1"></i>Đơn ở trạng thái <b>${st}</b> đã khóa chuyển ngược nghiệp vụ.
</div>
    ` : `
<div class="input-group input-group-sm">
    <span class="input-group-text bg-light fw-bold">Trạng thái</span>
    <select class="form-select form-select-sm fw-bold" onchange="capNhatTrangThaiHoaDon(${o.order_id}, this.value)">
        ${st === 'Chờ xác nhận' ? `<option value="Chờ xác nhận" selected>Chờ xác nhận</option>` : ''}
        ${(st === 'Chờ xác nhận' || st === 'Đã xác nhận') ? `<option value="Đã xác nhận" ${st === 'Đã xác nhận' ? 'selected' : ''}>Đã xác nhận</option>` : ''}
        <option value="Đang giao hàng" ${st === 'Đang giao hàng' ? 'selected' : ''}>Đang giao hàng</option>
        <option value="Hoàn thành">Hoàn thành</option>
        <option value="Đã hủy">Đã hủy (Hoàn kho +SL)</option>
    </select>
</div>
    `}
</div>
    </div>
`;
}

/** [CHỨC NĂNG] Tạo mẫu Hóa đơn điện tử VAT chuẩn A4 để xuất PDF hoặc in giấy */
function taoMauHoaDonInAnHTML(o) {
    let rows = [];
    if (o.details && o.details.length > 0) {
        rows = o.details.map(d => ({
            name: d.product_name,
            qty: Number(d.quantity) || 1,
            unitPrice: Number(d.unit_price) || 0,
            lineTotal: Number(d.line_total) || ((Number(d.unit_price) || 0) * (Number(d.quantity) || 1))
        }));
    } else {
        rows = [{ name: o.items_summary || 'Thiết bị công nghệ', qty: 1, unitPrice: o.total_amount, lineTotal: o.total_amount }];
    }
    return `
    <div style="font-family:'Segoe UI',Arial,sans-serif; padding:24px; color:#0f291e; font-size:13px;">
<div style="text-align:center; border-bottom:2px solid #16a34a; padding-bottom:12px; margin-bottom:16px;">
    <h2 style="margin:0; color:#15803d;">HÓA ĐƠN GIÁ TRỊ GIA TĂNG — ĐIỆN MÁY VIỆT</h2>
    <div style="margin-top:4px; color:#475569;">MST Đơn vị bán (Điện Máy Việt): <b>0316889922</b></div>
    <div style="margin-top:2px; color:#475569;">Mã hóa đơn: <b>${o.invoice_code}</b> | Ngày lập: <b>${o.created_at}</b></div>
</div>
<table style="width:100%; border-collapse:collapse; margin-bottom:14px;" border="1" bordercolor="#bbf7d0" cellpadding="6">
    <thead style="background:#ecfdf5;">
<tr>
    <th align="left">Tên sản phẩm / Thiết bị</th>
    <th align="center">SL</th>
    <th align="right">Đơn giá</th>
    <th align="right">Thành tiền (SL × Đơn giá)</th>
</tr>
    </thead>
    <tbody>
${rows.map(r => `
    <tr>
        <td><b>${r.name}</b></td>
        <td align="center">${r.qty}</td>
        <td align="right">${vnd(r.unitPrice)}</td>
        <td align="right"><b>${vnd(r.lineTotal)}</b></td>
    </tr>
`).join('')}
    </tbody>
</table>
<div style="background:#f0fdf4; border:1px solid #86efac; border-radius:8px; padding:12px; margin-bottom:16px;">
    <div style="display:flex; justify-content:space-between; margin-bottom:4px;"><span>Cộng tổng tiền hàng:</span><b>${vnd(o.total_amount)}</b></div>
    <div style="display:flex; justify-content:space-between; margin-bottom:4px; color:#15803d;"><span>Trừ khuyến mãi Voucher ${o.promo_code ? '(' + o.promo_code + ')' : ''}:</span><b>-${vnd(o.discount_amount)}</b></div>
    <div style="display:flex; justify-content:space-between; border-top:1px solid #bbf7d0; padding-top:6px; font-size:16px; color:#dc2626;"><b>THỰC THU THANH TOÁN:</b><b>${vnd(o.final_amount)}</b></div>
</div>
<div style="margin-bottom:6px;"><b>Khách hàng nhận:</b> ${o.customer_name} | <b>MST Khách hàng:</b> ${o.tax_code && o.tax_code !== '0316889922' ? o.tax_code : 'Khách lẻ (Cá nhân)'}</div>
<div style="margin-bottom:6px;"><b>Địa chỉ giao hàng:</b> ${o.shipping_address}</div>
<div style="margin-bottom:6px;"><b>Nhân viên phụ trách:</b> ${o.employee_name || 'Chuyên viên Kinh doanh Điện Máy Việt'}</div>
<div style="margin-bottom:16px;"><b>Phương thức thanh toán:</b> ${o.payment_method} | <b>Trạng thái:</b> ${o.status}</div>
<div style="display:flex; justify-content:space-between; margin-top:26px; text-align:center;">
    <div style="width:45%;"><b>Khách hàng mua hàng</b><br><small>(Ký, ghi rõ họ tên)</small></div>
    <div style="width:45%;"><b>Đại diện Điện Máy Việt</b><br><small>(Ký, đóng dấu xác nhận)</small></div>
</div>
    </div>
`;
}

/** [CHỨC NĂNG] Xuất 1 hóa đơn cụ thể ra file PDF chuẩn A4 */
function xuatPdfHoaDon(orderId) {
    const o = cachedOrders.find(x => x.order_id === orderId);
    if (!o) return;
    return xuatTaiLieuThanhFilePDF(taoMauHoaDonInAnHTML(o), `HoaDon_${o.invoice_code}_DienMayViet.pdf`, 'portrait');
}

/** [CHỨC NĂNG] Mở hộp thoại in ấn trực tiếp cho hóa đơn đang chọn */
function inHoaDonDangChon(orderId) {
    const o = cachedOrders.find(x => x.order_id === orderId);
    if (!o) return;
    const html = taoMauHoaDonInAnHTML(o);
    const win = window.open('', '_blank', 'width=760,height=700');
    win.document.write(`<html><head><title>In Hóa Đơn ${o.invoice_code}</title></head><body>${html}<script>window.print();<\/script></body></html>`);
    win.document.close();
}

// =========================================================================
// 5. TÌM KIẾM ĐƠN GIẢN DỰ PHÒNG (KHI CHƯA NHẬP TỪ KHÓA SQL)
//    Mọi truy vấn AND / OR / > / < thực tế đều chạy bằng SQL tại /api/admin/search/sql
// =========================================================================
function locNangCaoDaDieuKien(items, rawQuery, extractor) {
    if (!rawQuery || !String(rawQuery).trim()) return items;
    const kw = String(rawQuery).toLowerCase().trim();
    return items.filter(item => String(extractor(item).haystack || '').toLowerCase().includes(kw));
}
function locSanPhamTrenBoNho(productsList, rawQuery) {
    return locNangCaoDaDieuKien(productsList, rawQuery, p => ({ haystack: `${p.product_name} ${p.category} ${p.supplier_name}` }));
}

let prodFilterLogic = 'AND';
let selectedAdminProdCats = new Set();

/** [CHỨC NĂNG] Đổi chế độ ghép điều kiện lọc Sản phẩm Admin (VÀ - AND / HOẶC - OR) */
function chonCheDoGhepLocSanPham(mode) {
    prodFilterLogic = mode === 'OR' ? 'OR' : 'AND';
    document.getElementById('btnProdLogicAnd')?.classList.toggle('active', prodFilterLogic === 'AND');
    document.getElementById('btnProdLogicOr')?.classList.toggle('active', prodFilterLogic === 'OR');
    timKiemSanPham();
}

/** [CHỨC NĂNG] Chọn/bỏ chọn nhiều Danh mục sản phẩm trên trang Admin (SQL OR) */
function batTatDanhMucLocAdmin(el, cat) {
    if (selectedAdminProdCats.has(cat)) {
        selectedAdminProdCats.delete(cat);
        el?.classList.remove('active');
    } else {
        selectedAdminProdCats.add(cat);
        el?.classList.add('active');
    }
    timKiemSanPham();
}

/**
 * =========================================================================
 * CHỨC NĂNG: Tìm kiếm & lọc nâng cao Sản phẩm bằng SQL (AND / OR / >= / <=)
 * LUỒNG 3 LỚP: admin.js -> GET /api/admin/search/sql?entity=products&... -> DAL/storeDAL.js
 * =========================================================================
 */
async function timKiemSanPham() {
    const q = (document.getElementById('txtAdvSearch')?.value || '').trim();
    const pricePreset = document.getElementById('prodFilterPricePreset')?.value || '';
    const minStock = document.getElementById('prodFilterMinStock')?.value || '';
    const sortVal = document.getElementById('prodFilterSort')?.value || 'newest';
    const cats = Array.from(selectedAdminProdCats);

    let minPrice = '';
    let maxPrice = '';
    let priceZero = '';
    if (pricePreset === 'ZERO') priceZero = '1';
    else if (pricePreset) {
        const [mn, mx] = pricePreset.split('-');
        if (mn && Number(mn) > 0) minPrice = mn;
        if (mx) maxPrice = mx;
    }

    const hasFilter = q || pricePreset || minStock || cats.length > 0 || sortVal !== 'newest';
    if (!hasFilter) {
        document.getElementById('lblSearchPerf').innerText = `Hiển thị ${cachedProducts.length}/${cachedProducts.length} thiết bị`;
        hienThiBangSanPham(cachedProducts);
        return;
    }
    try {
        const qs = new URLSearchParams({
            entity: 'products',
            q,
            logic: prodFilterLogic,
            categories: cats.join(','),
            minPrice,
            maxPrice,
            minStock,
            priceZero,
            sort: sortVal
        });
        const res = await fetch(`/api/admin/search/sql?${qs.toString()}`);
        const json = await res.json();
        if (json && json.success && json.data && json.data.appliedFilters) {
            const rows = json.data.rows || [];
            document.getElementById('lblSearchPerf').innerText = `Tìm thấy ${rows.length}/${cachedProducts.length} thiết bị`;
            hienThiBangSanPham(rows);
            return;
        }
    } catch (e) { /* fallback RAM bên dưới nếu mất mạng */ }
    let filtered = (cachedProducts || []).filter(p => {
        const checks = [];
        if (cats.length > 0) checks.push(cats.some(c => c.toLowerCase() === String(p.category || '').toLowerCase()));
        if (priceZero === '1') checks.push((Number(p.price) || 0) === 0);
        else {
            if (minPrice) checks.push((Number(p.price) || 0) >= Number(minPrice));
            if (maxPrice) checks.push((Number(p.price) || 0) <= Number(maxPrice));
        }
        if (minStock) checks.push((Number(p.stock_quantity) || 0) >= Number(minStock));
        const structOk = checks.length === 0 ? true : (prodFilterLogic === 'OR' ? checks.some(Boolean) : checks.every(Boolean));
        const kwOk = !q || `${p.product_name} ${p.category} ${p.supplier_name || ''}`.toLowerCase().includes(q.toLowerCase());
        return structOk && kwOk;
    });
    if (sortVal === 'price_asc') filtered.sort((a, b) => (a.price || 0) - (b.price || 0));
    else if (sortVal === 'price_desc') filtered.sort((a, b) => (b.price || 0) - (a.price || 0));
    else if (sortVal === 'name') filtered.sort((a, b) => String(a.product_name || '').localeCompare(String(b.product_name || '')));
    document.getElementById('lblSearchPerf').innerText = `Tìm thấy ${filtered.length}/${cachedProducts.length} thiết bị`;
    hienThiBangSanPham(filtered);
}

/** [CHỨC NĂNG] Xóa toàn bộ bộ lọc sản phẩm và tải lại toàn bộ danh mục */
function xoaTimKiemSanPham() {
    prodFilterLogic = 'AND';
    selectedAdminProdCats.clear();
    const ids = { txtAdvSearch: '', prodFilterPricePreset: '', prodFilterMinStock: '', prodFilterSort: 'newest' };
    Object.entries(ids).forEach(([id, v]) => { const el = document.getElementById(id); if (el) el.value = v; });
    document.getElementById('btnProdLogicAnd')?.classList.add('active');
    document.getElementById('btnProdLogicOr')?.classList.remove('active');
    document.querySelectorAll('#prodAdminCatPills .adv-pill-check').forEach(p => p.classList.remove('active'));
    timKiemSanPham();
}

/** [CHỨC NĂNG] Hiển thị bảng danh mục thiết bị từ bảng SQL products */
function hienThiBangSanPham(list) {
    document.getElementById('tbProd').innerHTML = list.length === 0
        ? '<tr><td colspan="6" class="text-center text-muted py-4">Không tìm thấy thiết bị nào phù hợp</td></tr>'
        : list.map(p => `
<tr>
    <td class="text-muted fw-bold">#${p.product_id}</td>
    <td>
<div class="d-flex align-items-center gap-2 overflow-hidden">
    <img src="${p.image_url}" class="product-thumbnail" onerror="this.src='https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=200'">
    <div class="overflow-hidden">
        <div class="fw-bold text-dark text-truncate" title="${p.product_name}">${p.product_name}</div>
        <div class="small text-muted text-truncate">NCC: ${p.supplier_name}</div>
    </div>
</div>
    </td>
    <td><span class="badge rounded-pill bg-light text-secondary border">${p.category}</span></td>
    <td>
${p.price > 0
                ? `<span class="fw-bold text-danger">${vnd(p.price)}</span>`
                : `<span class="badge rounded-pill bg-warning-subtle text-warning-emphasis border border-warning">Chưa định giá</span>`}
    </td>
    <td>
<span class="badge rounded-pill ${p.stock_quantity > 5 ? 'bg-success-subtle text-success border border-success' : (p.stock_quantity > 0 ? 'bg-warning-subtle text-warning-emphasis border border-warning' : 'bg-danger-subtle text-danger border border-danger')}">
    ${p.stock_quantity} máy
</span>
    </td>
    <td class="text-end">
<div class="btn-group btn-group-sm">
    <button class="btn btn-outline-success" title="Nhập thêm hàng" onclick="moNhanhFormNhapKhoSanPham(${p.product_id})">
        <i class="fa-solid fa-boxes-packing"></i>
    </button>
    <button class="btn btn-outline-secondary" title="Sửa sản phẩm" onclick="moFormSuaSanPham(${p.product_id})">
        <i class="fa-solid fa-pen"></i>
    </button>
    <button class="btn btn-outline-danger" title="Xóa sản phẩm" onclick="xoaSanPham(${p.product_id})">
        <i class="fa-solid fa-trash"></i>
    </button>
</div>
    </td>
</tr>`).join('');
}

/** [CHỨC NĂNG] Lấy tên, biểu tượng và màu sắc tương ứng cho từng kiểu khuyến mãi (ORDER_TOTAL, PRODUCT, COMBO_QTY, NO_CONDITION) */
function layThongTinKieuKhuyenMai(promo) {
    const t = (promo.promo_type || (Number(promo.min_order_value) > 0 ? 'ORDER_TOTAL' : 'NO_CONDITION')).toUpperCase();
    if (t === 'ORDER_TOTAL') {
        return { key: 'ORDER_TOTAL', title: 'Theo Tổng tiền đơn hàng', icon: 'fa-sack-dollar', badgeCls: 'bg-warning-subtle text-warning-emphasis border border-warning' };
    }
    if (t === 'PRODUCT') {
        return { key: 'PRODUCT', title: 'Theo Sản phẩm / Danh mục', icon: 'fa-box-open', badgeCls: 'bg-primary-subtle text-primary border border-primary' };
    }
    if (t === 'COMBO_QTY') {
        return { key: 'COMBO_QTY', title: 'Mua gộp Combo số lượng', icon: 'fa-cubes', badgeCls: 'bg-danger-subtle text-danger border border-danger' };
    }
    return { key: 'NO_CONDITION', title: 'Không điều kiện (Toàn sàn)', icon: 'fa-gift', badgeCls: 'bg-success-subtle text-success border border-success' };
}

/** [CHỨC NĂNG] Ẩn/hiện ô nhập điều kiện tương ứng khi chọn Kiểu khuyến mãi trong form tạo Voucher */
function anHienODieuKienKhuyenMai() {
    const type = document.getElementById('prCondType').value;
    document.getElementById('boxMinOrderInput').style.display = type === 'ORDER_TOTAL' ? 'block' : 'none';
    const minQtyBox = document.getElementById('boxMinQtyInput');
    if (minQtyBox) minQtyBox.style.display = type === 'COMBO_QTY' ? 'block' : 'none';
    document.getElementById('boxTargetCatInput').style.display = type === 'PRODUCT' ? 'block' : 'none';
    document.getElementById('boxTargetProdInput').style.display = type === 'PRODUCT' ? 'block' : 'none';
}

let promoCurrentPage = 1;
const PROMO_PAGE_SIZE = 7;

/** [CHỨC NĂNG] Lọc danh sách Chương trình Khuyến mãi Lớn theo trạng thái, 3 kiểu KM và từ khóa */
function locChuongTrinhKhuyenMai() {
    const sel = document.getElementById('promoFilterType');
    if (sel) activePromoTypeFilter = sel.value || 'ALL';
    promoCurrentPage = 1;
    hienThiChuongTrinhKhuyenMai();
}

/** [CHỨC NĂNG] Xóa bộ lọc Chương trình Khuyến mãi về mặc định */
function xoaLocChuongTrinhKhuyenMai() {
    activePromoTypeFilter = 'ALL';
    const sel = document.getElementById('promoFilterType');
    const stSel = document.getElementById('promoFilterStatus');
    const kw = document.getElementById('txtSearchPromo');
    if (sel) sel.value = 'ALL';
    if (stSel) stSel.value = 'ALL';
    if (kw) kw.value = '';
    promoCurrentPage = 1;
    hienThiChuongTrinhKhuyenMai();
}

/** [CHỨC NĂNG] Chuyển trang danh sách Chương trình Khuyến mãi */
function chuyenTrangKhuyenMai(p) {
    promoCurrentPage = Math.max(1, Number(p) || 1);
    hienThiChuongTrinhKhuyenMai();
}

/** [CHỨC NĂNG] Chọn 1 Chương trình Khuyến mãi Lớn ở cột trái để xem 3 kiểu khuyến mãi bên trong ở cột phải */
function chonChuongTrinhKhuyenMai(campaignId) {
    selectedCampaignId = Number(campaignId);
    const childPromos = (cachedPromotions || []).filter(p => Number(p.campaign_id || 1) === selectedCampaignId);
    selectedPromoCode = childPromos.length > 0 ? childPromos[0].promo_code : null;
    hienThiChuongTrinhKhuyenMai();
}

/** [CHỨC NĂNG] Chọn 1 mã Voucher trong chương trình để xem SubForm sản phẩm áp dụng (promotion_details) */
function chonMaVoucherXemSubForm(code) {
    selectedPromoCode = code;
    hienThiChuongTrinhKhuyenMai();
}

/** [CHỨC NĂNG] Mở hộp thoại Thêm mới / Chỉnh sửa Chương trình Khuyến mãi Lớn (bảng SQL promotion_campaigns) */
function moFormChuongTrinhKM(editId = 0) {
    const form = document.getElementById('formCampaign');
    if (form) form.reset();
    if (editId > 0) {
        const cp = (cachedCampaigns || []).find(c => Number(c.campaign_id) === Number(editId));
        if (cp) {
            document.getElementById('cpId').value = cp.campaign_id;
            document.getElementById('cpCode').value = cp.campaign_code;
            document.getElementById('cpName').value = cp.campaign_name;
            document.getElementById('cpStartDate').value = cp.start_date || '2026-01-01';
            document.getElementById('cpEndDate').value = cp.end_date || '2026-12-31';
            document.getElementById('cpStatus').value = cp.status || 'Đang diễn ra';
            document.getElementById('cpDesc').value = cp.description || '';
            document.getElementById('lblCampaignFormHeading').innerText = `Chỉnh Sửa Chương Trình: ${cp.campaign_code}`;
        }
    } else {
        document.getElementById('cpId').value = '0';
        document.getElementById('lblCampaignFormHeading').innerText = 'Tạo Chương Trình Khuyến Mãi Lớn';
    }
    const modalEl = document.getElementById('campaignFormModal');
    if (modalEl && typeof bootstrap !== 'undefined') bootstrap.Modal.getOrCreateInstance(modalEl).show();
}

/** [CHỨC NĂNG] Xóa Chương trình Khuyến mãi Lớn qua API DELETE /api/admin/campaigns/:id (SQL: DELETE FROM promotion_campaigns) */
async function xoaChuongTrinhKM(campaignId) {
    if (!confirm('Xác nhận xóa Chương trình khuyến mãi này?')) return;
    const res = await fetch('/api/admin/campaigns/' + campaignId, { method: 'DELETE' });
    const d = await res.json();
    thongBaoHeThong(d.message, !d.success);
    if (d.success) taiDuLieuQuanTri(false);
}

/** [CHỨC NĂNG] Nạp danh sách Chương trình Khuyến mãi Lớn vào dropdown chọn chương trình cha khi tạo Voucher */
function dongBoDanhSachChuongTrinhKM(defaultCampaignId = null) {
    const sel = document.getElementById('prCampaignId');
    if (!sel) return;
    const targetId = Number(defaultCampaignId || selectedCampaignId || (cachedCampaigns[0]?.campaign_id) || 1);
    sel.innerHTML = (cachedCampaigns || []).map(c =>
        `<option value="${c.campaign_id}" ${Number(c.campaign_id) === targetId ? 'selected' : ''}>${c.campaign_code} — ${c.campaign_name}</option>`
    ).join('');
}

/** [CHỨC NĂNG] Đặt lại form phát hành Mã Voucher mới */
function datLaiFormTaoVoucher(campaignId = null) {
    document.getElementById('formPromo').reset();
    document.getElementById('prCode').readOnly = false;
    document.getElementById('lblPromoFormHeading').innerText = 'Phát Hành Mã Khuyến Mãi Mới';
    dongBoDanhSachChuongTrinhKM(campaignId);
    anHienODieuKienKhuyenMai();
}

/** [CHỨC NĂNG] Mở hộp thoại phát hành Mã Voucher gắn vào Chương trình Khuyến mãi đang chọn */
function moFormTaoVoucherMoi(campaignId = null, defaultType = 'ORDER_TOTAL') {
    datLaiFormTaoVoucher(campaignId);
    const condSel = document.getElementById('prCondType');
    if (condSel && defaultType) condSel.value = defaultType;
    anHienODieuKienKhuyenMai();
    const modalEl = document.getElementById('promoFormModal');
    if (modalEl && typeof bootstrap !== 'undefined') {
        bootstrap.Modal.getOrCreateInstance(modalEl).show();
    }
    setTimeout(() => document.getElementById('prCode')?.focus(), 200);
}

/** [CHỨC NĂNG] Mở hộp thoại chỉnh sửa thông tin 1 Mã Voucher cụ thể */
function moFormSuaVoucherTheoMa(code) {
    selectedPromoCode = code;
    napVoucherDangChonVaoForm();
}

/** [CHỨC NĂNG] Nạp dữ liệu Mã Voucher đang chọn vào form chỉnh sửa */
function napVoucherDangChonVaoForm() {
    const pr = (cachedPromotions || []).find(p => p.promo_code === selectedPromoCode);
    if (!pr) return;
    const meta = layThongTinKieuKhuyenMai(pr);
    dongBoDanhSachChuongTrinhKM(pr.campaign_id || 1);
    document.getElementById('prCode').value = pr.promo_code;
    document.getElementById('prCode').readOnly = true;
    document.getElementById('prPct').value = pr.discount_percent;
    document.getElementById('prCondType').value = meta.key;
    document.getElementById('prMinOrder').value = pr.min_order_value || 0;
    const minQtyEl = document.getElementById('prMinQty');
    if (minQtyEl) minQtyEl.value = pr.min_qty || 2;
    document.getElementById('prTargetCat').value = pr.target_category || '';
    document.getElementById('prTargetProd').value = String(pr.target_product_id || 0);
    document.getElementById('prDesc').value = pr.description || '';
    const ulEl = document.getElementById('prUsageLimit');
    const mdEl = document.getElementById('prMaxDiscount');
    const puEl = document.getElementById('prPerUserLimit');
    if (ulEl) ulEl.value = pr.usage_limit || 0;
    if (mdEl) mdEl.value = pr.max_discount_amount || 0;
    if (puEl) puEl.value = pr.per_user_limit || 0;
    document.getElementById('lblPromoFormHeading').innerText = `Chỉnh Sửa Mã Khuyến Mãi: ${pr.promo_code}`;
    anHienODieuKienKhuyenMai();
    const modalEl = document.getElementById('promoFormModal');
    if (modalEl && typeof bootstrap !== 'undefined') {
        bootstrap.Modal.getOrCreateInstance(modalEl).show();
    }
}

/** [CHỨC NĂNG] Xóa Mã Voucher hiện đang chọn */
function xoaVoucherDangChon() {
    if (selectedPromoCode) xoaMaKhuyenMai(selectedPromoCode);
}

/** [CHỨC NĂNG] Thêm dòng sản phẩm chỉ định vào bảng con SQL promotion_details (INSERT INTO promotion_details) */
async function themSanPhamVaoSubFormKM(promoCode) {
    const pid = Number(document.getElementById('subPromoProdSelect')?.value || 0);
    const minQ = Number(document.getElementById('subPromoMinQty')?.value || 1);
    const note = document.getElementById('subPromoNote')?.value || '';
    if (!pid) return thongBaoHeThong("Vui lòng chọn sản phẩm để thêm vào SubForm khuyến mãi!", true);
    const res = await fetch('/api/admin/promotion-details', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ promo_code: promoCode, product_id: pid, min_qty: minQ, note })
    });
    const d = await res.json();
    thongBaoHeThong(d.message, !d.success);
    if (d.success) taiDuLieuQuanTri(false);
}

/** [CHỨC NĂNG] Xóa dòng sản phẩm khỏi bảng con SQL promotion_details (DELETE FROM promotion_details) */
async function xoaSanPhamKhoiSubFormKM(detailId) {
    const res = await fetch('/api/admin/promotion-details/' + detailId, { method: 'DELETE' });
    const d = await res.json();
    thongBaoHeThong(d.message, !d.success);
    if (d.success) taiDuLieuQuanTri(false);
}

/**
 * [UI-PROMO-CAMPAIGN] Hiển thị Master-Detail 2 cấp:
 *  - Cột Trái (Master): Danh sách Chương trình Khuyến mãi Lớn (promotion_campaigns)
 *  - Cột Phải (SubForm): Chi tiết Chương trình đang chọn, chia rõ 3 KIỂU KHUYẾN MÃI + SubForm sản phẩm áp dụng
 */
function hienThiChuongTrinhKhuyenMai() {
    const campaigns = cachedCampaigns || [];
    const promos = cachedPromotions || [];
    const tbody = document.getElementById('tbPromotionsMaster');
    const rightBox = document.getElementById('promoRightCornerInspector');
    const pagEl = document.getElementById('promoPagination');
    if (!tbody || !rightBox) return;

    const prProdSel = document.getElementById('prTargetProd');
    if (prProdSel && document.activeElement !== prProdSel) {
        const prevP = prProdSel.value || '0';
        prProdSel.innerHTML = '<option value="0">-- Toàn bộ sản phẩm thuộc danh mục trên --</option>' +
            (cachedProducts || []).map(p => `<option value="${p.product_id}" ${String(p.product_id) === prevP ? 'selected' : ''}>#${p.product_id} - ${p.product_name} (${p.category})</option>`).join('');
    }
    dongBoDanhSachChuongTrinhKM();

    const statusFilter = document.getElementById('promoFilterStatus')?.value || 'ALL';
    const kw = (document.getElementById('txtSearchPromo')?.value || '').trim().toLowerCase();

    // Lọc các Chương trình Khuyến mãi lớn theo trạng thái & từ khóa (tìm cả trong mã con)
    let filteredCampaigns = campaigns.filter(c => {
        if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;
        if (kw) {
            const childText = promos.filter(p => Number(p.campaign_id || 1) === Number(c.campaign_id))
                .map(p => `${p.promo_code} ${p.description} ${p.target_category} ${p.target_product_name}`).join(' ');
            const hay = `${c.campaign_code} ${c.campaign_name} ${c.description || ''} ${childText}`.toLowerCase();
            if (!hay.includes(kw)) return false;
        }
        return true;
    });

    const totalDiscAll = filteredCampaigns.reduce((s, c) => s + (Number(c.total_discount_given) || 0), 0);
    const totalPromoCount = filteredCampaigns.reduce((s, c) => s + (Number(c.promo_count) || 0), 0);
    const lblTot = document.getElementById('lblPromoFilterTotal');
    if (lblTot) lblTot.innerText = vnd(totalDiscAll);
    const badgeCnt = document.getElementById('badgePromoTypeCount');
    if (badgeCnt) badgeCnt.innerText = `(${filteredCampaigns.length} chương trình • ${totalPromoCount} mã KM)`;

    if (!selectedCampaignId || !filteredCampaigns.some(c => Number(c.campaign_id) === Number(selectedCampaignId))) {
        selectedCampaignId = filteredCampaigns.length > 0 ? Number(filteredCampaigns[0].campaign_id) : (campaigns[0]?.campaign_id || null);
    }

    const statusBadge = (st) => {
        if (st === 'Đang diễn ra') return '<span class="badge rounded-pill bg-success-subtle text-success border border-success">Đang diễn ra</span>';
        if (st === 'Sắp diễn ra') return '<span class="badge rounded-pill bg-primary-subtle text-primary border border-primary">Sắp diễn ra</span>';
        return '<span class="badge rounded-pill bg-secondary-subtle text-secondary border">Đã kết thúc</span>';
    };

    tbody.innerHTML = filteredCampaigns.length === 0
        ? `<tr><td colspan="5" class="text-center text-muted py-4">Chưa có Chương trình khuyến mãi nào khớp bộ lọc.</td></tr>`
        : filteredCampaigns.map(c => {
            const isSel = Number(c.campaign_id) === Number(selectedCampaignId);
            const cPromos = promos.filter(p => Number(p.campaign_id || 1) === Number(c.campaign_id));
            return `
<tr class="${isSel ? 'sz-row-active' : ''}" onclick="chonChuongTrinhKhuyenMai(${c.campaign_id})">
    <td class="fw-bold text-success font-monospace" style="font-size:0.8rem;">${c.campaign_code}</td>
    <td>
        <div class="fw-bold text-dark" style="font-size:0.83rem; line-height:1.25;">${c.campaign_name}</div>
        <div class="text-muted mt-1" style="font-size:0.71rem;"><i class="fa-regular fa-calendar me-1"></i>${c.start_date} &rarr; ${c.end_date}</div>
    </td>
    <td>${statusBadge(c.status)}</td>
    <td>
        <div class="fw-bold text-dark" style="font-size:0.78rem;">${cPromos.length} mã (3 kiểu KM)</div>
        <div class="text-success fw-semibold" style="font-size:0.71rem;">Đã giảm ${vnd(c.total_discount_given)}</div>
    </td>
    <td class="text-center">
        <button type="button" class="btn btn-sm ${isSel ? 'btn-success' : 'btn-light border'} rounded-2 py-0 px-2" onclick="event.stopPropagation(); chonChuongTrinhKhuyenMai(${c.campaign_id})">
            <i class="fa-regular fa-rectangle-list"></i>
        </button>
    </td>
</tr>
    `;
        }).join('');

    if (pagEl) pagEl.innerHTML = `<span class="small text-muted">Hiển thị ${filteredCampaigns.length} Chương trình Khuyến mãi Lớn</span>`;

    // RENDER CỘT PHẢI: CHI TIẾT CHƯƠNG TRÌNH -> CHIA RÕ 3 KIỂU KHUYẾN MÃI
    const activeCamp = campaigns.find(c => Number(c.campaign_id) === Number(selectedCampaignId));
    if (!activeCamp) {
        rightBox.innerHTML = `<div class="text-center text-muted py-5 px-3 small">Chọn một Chương trình Khuyến mãi bên trái để xem 3 kiểu khuyến mãi bên trong.</div>`;
        return;
    }

    const campPromos = promos.filter(p => Number(p.campaign_id || 1) === Number(activeCamp.campaign_id));
    const groupOrderTotal = campPromos.filter(p => layThongTinKieuKhuyenMai(p).key === 'ORDER_TOTAL');
    const groupProduct = campPromos.filter(p => layThongTinKieuKhuyenMai(p).key === 'PRODUCT');
    const groupComboAll = campPromos.filter(p => ['COMBO_QTY', 'NO_CONDITION'].includes(layThongTinKieuKhuyenMai(p).key));

    if (!selectedPromoCode || !campPromos.some(p => p.promo_code === selectedPromoCode)) {
        selectedPromoCode = campPromos.length > 0 ? campPromos[0].promo_code : null;
    }
    const activePromo = campPromos.find(p => p.promo_code === selectedPromoCode) || null;

    const renderGroupBlock = (title, icon, color, typeCode, list, showFlag) => {
        if (!showFlag) return '';
        return `
    <div class="mb-2 p-2 rounded-3 border" style="background:#f8fafc; border-color:#e2e8f0 !important;">
<div class="d-flex justify-content-between align-items-center mb-1">
    <span class="fw-bold small" style="color:${color};"><i class="fa-solid ${icon} me-1"></i>${title} (${list.length})</span>
    <button type="button" class="btn btn-link btn-sm p-0 text-decoration-none fw-bold" style="font-size:0.71rem; color:${color};" onclick="moFormTaoVoucherMoi(${activeCamp.campaign_id}, '${typeCode}')">+ Thêm mã</button>
</div>
${list.length === 0
                ? `<div class="text-muted" style="font-size:0.72rem;">Chưa có mã nào thuộc kiểu này trong chương trình.</div>`
                : `<div class="d-grid gap-1">${list.map(pr => {
                    const isSelP = pr.promo_code === selectedPromoCode;
                    return `
            <div class="p-2 rounded-3 d-flex justify-content-between align-items-center"
                 style="cursor:pointer; background:${isSelP ? '#ecfdf5' : '#ffffff'}; border:1.5px solid ${isSelP ? '#16a34a' : '#e2e8f0'};"
                 onclick="chonMaVoucherXemSubForm('${pr.promo_code}')">
                <div class="overflow-hidden me-2">
                    <div class="d-flex align-items-center gap-2">
                        <span class="fw-bold font-monospace text-success small">${pr.promo_code}</span>
                        <span class="badge bg-danger-subtle text-danger border border-danger" style="font-size:0.66rem;">-${pr.discount_percent}%</span>
                        ${Number(pr.max_discount_amount) > 0 ? `<span class="badge bg-warning-subtle text-warning-emphasis border border-warning" style="font-size:0.64rem;">Tối đa ${vnd(pr.max_discount_amount)}</span>` : ''}
                        <span class="text-muted" style="font-size:0.68rem;">(${pr.used_order_count || 0}${Number(pr.usage_limit) > 0 ? '/' + pr.usage_limit : ''} lượt${Number(pr.per_user_limit) > 0 ? ` • ${pr.per_user_limit}/khách` : ''})</span>
                    </div>
                    <div class="text-secondary text-truncate" style="font-size:0.71rem;">${pr.description}</div>
                </div>
                <div class="d-flex gap-1 flex-shrink-0">
                    <button type="button" class="btn btn-outline-secondary btn-sm py-0 px-1" title="Sửa mã" onclick="event.stopPropagation(); moFormSuaVoucherTheoMa('${pr.promo_code}')"><i class="fa-solid fa-pen" style="font-size:0.68rem;"></i></button>
                    <button type="button" class="btn btn-outline-danger btn-sm py-0 px-1" title="Xóa mã" onclick="event.stopPropagation(); xoaMaKhuyenMai('${pr.promo_code}')"><i class="fa-solid fa-trash" style="font-size:0.68rem;"></i></button>
                </div>
            </div>
        `;
                }).join('')}</div>`}
    </div>
`;
    };

    const subRows = activePromo ? (activePromo.details || []) : [];
    const matchedOrders = activePromo
        ? (cachedOrders || []).filter(o => o.status !== 'Đã hủy' && (o.promo_code || '').toUpperCase() === activePromo.promo_code.toUpperCase())
        : [];

    rightBox.innerHTML = `
<div class="px-3 py-2 border-bottom d-flex justify-content-between align-items-center" style="background:#f8fafc;">
    <span class="fw-bold text-secondary" style="font-size:0.74rem; letter-spacing:0.6px;">CHI TIẾT CHƯƠNG TRÌNH KM</span>
    <div class="d-flex gap-1">
<button type="button" class="btn btn-outline-success btn-sm rounded-2 py-0 px-2 fw-semibold" style="font-size:0.72rem;" onclick="moFormChuongTrinhKM(${activeCamp.campaign_id})">
    <i class="fa-solid fa-pen me-1"></i>Sửa CTKM
</button>
<button type="button" class="btn btn-outline-danger btn-sm rounded-2 py-0 px-2" style="font-size:0.72rem;" onclick="xoaChuongTrinhKM(${activeCamp.campaign_id})" title="Xóa Chương trình">
    <i class="fa-solid fa-trash"></i>
</button>
    </div>
</div>
<div class="p-3" style="overflow-y:auto; max-height:calc(100vh - 230px);">
    <div class="mb-2 pb-2 border-bottom">
<div class="d-flex justify-content-between align-items-start gap-2">
    <div>
        <span class="badge bg-success-subtle text-success border border-success font-monospace mb-1">${activeCamp.campaign_code}</span>
        <h6 class="fw-bold text-dark mb-1">${activeCamp.campaign_name}</h6>
        <div class="text-muted" style="font-size:0.72rem;">Hiệu lực: <b>${activeCamp.start_date}</b> &rarr; <b>${activeCamp.end_date}</b> &bull; Đã giảm: <b class="text-success">${vnd(activeCamp.total_discount_given)}</b></div>
    </div>
    <div>${statusBadge(activeCamp.status)}</div>
</div>
    </div>

    <!-- 3 KIỂU KHUYẾN MÃI RÕ RÀNG TRONG CHƯƠNG TRÌNH -->
    ${renderGroupBlock('Kiểu 1: Theo Tổng tiền đơn hàng', 'fa-sack-dollar', '#b45309', 'ORDER_TOTAL', groupOrderTotal, activePromoTypeFilter === 'ALL' || activePromoTypeFilter === 'ORDER_TOTAL')}
    ${renderGroupBlock('Kiểu 2: Theo Sản phẩm / Danh mục', 'fa-box-open', '#2563eb', 'PRODUCT', groupProduct, activePromoTypeFilter === 'ALL' || activePromoTypeFilter === 'PRODUCT')}
    ${renderGroupBlock('Kiểu 3: Combo số lượng & Toàn sàn', 'fa-cubes', '#15803d', 'COMBO_QTY', groupComboAll, activePromoTypeFilter === 'ALL' || activePromoTypeFilter === 'COMBO_ALL')}

    <!-- SUBFORM CHI TIẾT MÃ ĐANG CHỌN (promotion_details + Hóa đơn đã dùng) -->
    ${activePromo ? `
<div class="mt-2 pt-2 border-top">
    <div class="d-flex justify-content-between align-items-center mb-1">
        <span class="small fw-bold text-dark">SubForm SP áp dụng mã <span class="font-monospace text-success">${activePromo.promo_code}</span></span>
        <span class="badge bg-light text-dark border" style="font-size:0.68rem;">${subRows.length} SP</span>
    </div>
    <div class="d-grid gap-1 mb-2" style="max-height:110px; overflow-y:auto;">
        ${subRows.length === 0
                ? `<div class="small text-muted bg-light p-2 rounded-3 border">Áp dụng tự động theo điều kiện mã <b>${activePromo.promo_code}</b>.</div>`
                : subRows.map(pd => `
                <div class="p-1 px-2 rounded-2 bg-light border d-flex justify-content-between align-items-center" style="font-size:0.74rem;">
                    <span class="fw-semibold text-truncate me-2">${pd.product_name} (&ge;${pd.min_qty || 1})</span>
                    <button type="button" class="btn btn-outline-danger btn-sm py-0 px-1" onclick="xoaSanPhamKhoiSubFormKM(${pd.promo_detail_id})"><i class="fa-solid fa-xmark"></i></button>
                </div>
            `).join('')}
    </div>
    <div class="row g-1 mb-2">
        <div class="col-6">
            <select class="form-select form-select-sm" id="subPromoProdSelect">
                ${(cachedProducts || []).map(p => `<option value="${p.product_id}">${p.product_name}</option>`).join('')}
            </select>
        </div>
        <div class="col-2"><input type="number" class="form-control form-control-sm" id="subPromoMinQty" value="1" min="1"></div>
        <div class="col-4"><button type="button" class="btn btn-success btn-sm w-100 fw-bold" style="font-size:0.72rem;" onclick="themSanPhamVaoSubFormKM('${activePromo.promo_code}')">+ Thêm SP</button></div>
        <div class="col-12"><input type="text" class="form-control form-control-sm" id="subPromoNote" placeholder="Ghi chú SubForm (tuỳ chọn)..."></div>
    </div>
    <div class="small fw-bold text-dark mb-1">Hóa đơn đã dùng mã ${activePromo.promo_code} (${matchedOrders.length}):</div>
    <div class="d-flex flex-wrap gap-1">
        ${matchedOrders.length === 0
                ? '<span class="small text-muted">Chưa có hóa đơn nào dùng mã này.</span>'
                : matchedOrders.map(o => `<span class="badge bg-light text-dark border" style="cursor:pointer;" onclick="chuyenTabQuanTri('tab-order', document.getElementById('nav-tab-order')); chonHoaDonXemChiTiet(${o.order_id});">${o.invoice_code} (-${vnd(o.discount_amount)})</span>`).join('')}
    </div>
</div>
    ` : ''}
</div>
    `;
}

/** [CHỨC NĂNG] Chọn 1 Phiếu nhập kho để xem SubForm chi tiết (bảng SQL import_details) */
function chonPhieuNhapXemChiTiet(receiptId, ev) {
    if (ev) ev.stopPropagation();
    selectedImportId = Number(receiptId);
    hienThiBangPhieuNhapKho();
}

/** [CHỨC NĂNG] Xuất Phiếu nhập kho đang chọn ra file PDF chuẩn A4 */
function xuatPdfPhieuNhapKho(receiptId) {
    const imp = (cachedImports || []).find(i => i.receipt_id === receiptId);
    if (!imp) return;
    const rows = (imp.details && imp.details.length > 0)
        ? imp.details
        : [{ product_name: imp.product_name, quantity: imp.quantity, import_price: imp.import_price, line_total: imp.total_cost }];
    const html = `
    <div style="font-family:'Segoe UI',Arial,sans-serif; padding:24px; color:#0f291e; font-size:13px;">
<div style="text-align:center; border-bottom:2px solid #16a34a; padding-bottom:12px; margin-bottom:16px;">
    <h2 style="margin:0; color:#15803d;">PHIẾU NHẬP KHO HÀNG HÓA — ĐIỆN MÁY VIỆT</h2>
    <div>Mã phiếu: <b>#PN-${imp.receipt_id}</b> | Ngày nhập: <b>${imp.import_date}</b></div>
</div>
<div style="margin-bottom:8px;"><b>Nhà cung cấp:</b> ${imp.supplier_name} (FK supplier_id = ${imp.supplier_id || 1})</div>
<div style="margin-bottom:14px;"><b>Nhân viên kho lập phiếu:</b> ${imp.employee_name || 'Thủ kho Điện Máy Việt'}</div>
<table style="width:100%; border-collapse:collapse; margin-bottom:16px;" border="1" bordercolor="#bbf7d0" cellpadding="6">
    <thead style="background:#ecfdf5;">
<tr><th align="left">Thiết bị nhập</th><th align="center">SL (+Tồn)</th><th align="right">Giá vốn nhập</th><th align="right">Thành tiền</th></tr>
    </thead>
    <tbody>
${rows.map(r => `<tr><td><b>${r.product_name}</b></td><td align="center">+${r.quantity}</td><td align="right">${vnd(r.import_price)}</td><td align="right"><b>${vnd(r.line_total)}</b></td></tr>`).join('')}
    </tbody>
</table>
<div style="text-align:right; font-size:16px; color:#dc2626;"><b>TỔNG CHI NHẬP KHO: ${vnd(imp.total_cost)}</b></div>
    </div>
`;
    xuatTaiLieuThanhFilePDF(html, `PhieuNhap_PN${imp.receipt_id}_DienMayViet.pdf`, 'portrait');
}

/** [CHỨC NĂNG] Hiển thị danh sách Phiếu nhập kho (Master) & Chi tiết nhập (SubForm) từ bảng SQL import_receipts */
function hienThiBangPhieuNhapKho() {
    const list = cachedImports || [];
    const cntEl = document.getElementById('badgeImportCount');
    if (cntEl) cntEl.innerText = `${list.length} phiếu`;

    document.getElementById('tbImports').innerHTML = list.map(i => {
        const isSel = i.receipt_id === selectedImportId;
        return `
<tr class="${isSel ? 'order-row-selected' : ''}" style="cursor:pointer;" onclick="chonPhieuNhapXemChiTiet(${i.receipt_id})">
    <td class="fw-bold text-success font-monospace">#PN-${i.receipt_id}</td>
    <td title="${i.supplier_name}">${i.supplier_name}</td>
    <td class="text-center"><span class="badge rounded-pill bg-success-subtle text-success border border-success">+${i.quantity}</span></td>
    <td class="text-end fw-bold text-danger">${vnd(i.total_cost)}</td>
    <td class="small text-muted">${dinhDangNgayGioNgan(i.import_date)}</td>
    <td class="text-end">
<button class="btn ${isSel ? 'btn-success' : 'btn-outline-success'} btn-sm rounded-pill py-0 px-2 fw-bold" style="font-size:0.73rem;" onclick="chonPhieuNhapXemChiTiet(${i.receipt_id}, event)">SubForm <i class="fa-solid fa-caret-right"></i></button>
    </td>
</tr>`;
    }).join('');

    const subPanel = document.getElementById('importRightSubForm');
    if (!subPanel) return;
    const imp = list.find(x => x.receipt_id === selectedImportId) || list[0];
    if (!imp) {
        subPanel.innerHTML = '<div class="p-4 text-center text-muted small">Chọn 1 phiếu nhập bên trái để xem SubForm chi tiết.</div>';
        return;
    }
    const details = (imp.details && imp.details.length > 0)
        ? imp.details
        : [{ product_id: imp.product_id, product_name: imp.product_name, quantity: imp.quantity, import_price: imp.import_price, new_selling_price: 0, line_total: imp.total_cost }];

    subPanel.innerHTML = `
    <div class="right-detail-header">
<div>
    <span class="badge bg-light text-success me-1">SUBFORM PHIẾU NHẬP</span>
    <strong class="font-monospace">#PN-${imp.receipt_id}</strong>
</div>
<button class="btn btn-light text-danger btn-sm rounded-pill py-0 px-2 fw-bold" onclick="xuatPdfPhieuNhapKho(${imp.receipt_id})">
    <i class="fa-solid fa-file-pdf me-1"></i>PDF
</button>
    </div>
    <div class="detail-triplet-grid">
<div class="detail-triplet-box">
    <span class="detail-triplet-label">Mã Phiếu</span>
    <span class="detail-triplet-val text-success font-monospace">#PN-${imp.receipt_id}</span>
</div>
<div class="detail-triplet-box">
    <span class="detail-triplet-label">Ngày Nhập</span>
    <span class="detail-triplet-val">${dinhDangNgayGioNgan(imp.import_date)}</span>
</div>
<div class="detail-triplet-box">
    <span class="detail-triplet-label">Tổng Chi</span>
    <span class="detail-triplet-val text-danger">${vnd(imp.total_cost)}</span>
</div>
    </div>
    <div class="p-3">
<div class="fw-bold small text-success mb-1"><i class="fa-solid fa-boxes-stacked me-1"></i>Bảng Con Chi Tiết Nhập (import_details):</div>
<div class="table-no-hscroll rounded-3 border mb-3" style="background:#f9fefb; border-color:#bbf7d0 !important;">
    <table class="table table-sm table-fixed-clean align-middle mb-0" style="font-size:0.75rem;">
<thead>
    <tr>
        <th style="width:42%;">Thiết bị</th>
        <th style="width:14%;" class="text-center">+SL</th>
        <th style="width:22%;" class="text-end">Giá vốn</th>
        <th style="width:22%;" class="text-end">Thành tiền</th>
    </tr>
</thead>
<tbody>
    ${details.map(d => `
        <tr>
            <td class="fw-bold text-dark" title="${d.product_name}">${d.product_name}</td>
            <td class="text-center fw-bold text-success">+${d.quantity}</td>
            <td class="text-end text-muted">${vnd(d.import_price)}</td>
            <td class="text-end fw-bold text-danger">${vnd(d.line_total)}</td>
        </tr>
    `).join('')}
</tbody>
    </table>
</div>
<div class="small mb-2"><b>Nhà cung cấp (FK #${imp.supplier_id || 1}):</b> ${imp.supplier_name}</div>
<div class="small mb-2"><b>Nhân viên kho lập (FK #${imp.employee_id || 4}):</b> <span class="text-primary fw-semibold">${imp.employee_name || 'Thủ kho'}</span></div>
<div class="p-2 rounded-3 bg-light border small text-muted">
    <i class="fa-solid fa-circle-check text-success me-1"></i>Tồn kho sản phẩm đã tự động tăng <b>+${imp.quantity}</b> ngay khi lưu phiếu nhập.
</div>
    </div>
`;
}

let userFilterLogic = 'AND';
let selectedUserRegions = new Set();

/** [CHỨC NĂNG] Đổi chế độ ghép điều kiện lọc Khách hàng (VÀ - AND / HOẶC - OR) */
function chonCheDoGhepLocKhachHang(mode) {
    userFilterLogic = mode === 'OR' ? 'OR' : 'AND';
    document.getElementById('btnUserLogicAnd')?.classList.toggle('active', userFilterLogic === 'AND');
    document.getElementById('btnUserLogicOr')?.classList.toggle('active', userFilterLogic === 'OR');
    timKiemKhachHang();
}

/** [CHỨC NĂNG] Chọn/bỏ chọn nhiều tỉnh thành cho Khách hàng (VD: TP.HCM hoặc Hà Nội -> SQL OR) */
function batTatKhuVucLocKhachHang(el, regionName) {
    if (selectedUserRegions.has(regionName)) {
        selectedUserRegions.delete(regionName);
        el?.classList.remove('active');
    } else {
        selectedUserRegions.add(regionName);
        el?.classList.add('active');
    }
    timKiemKhachHang();
}

/** [CHỨC NĂNG] Đặt lại toàn bộ bộ lọc Khách hàng về mặc định */
function xoaBoLocKhachHang() {
    userFilterLogic = 'AND';
    selectedUserRegions.clear();
    const ids = { txtUserAdvSearch: '', userFilterMinSpent: '', userFilterMinOrders: '', userFilterRole: 'ALL' };
    Object.entries(ids).forEach(([id, v]) => { const el = document.getElementById(id); if (el) el.value = v; });
    document.getElementById('btnUserLogicAnd')?.classList.add('active');
    document.getElementById('btnUserLogicOr')?.classList.remove('active');
    document.querySelectorAll('#userRegionPills .adv-pill-check').forEach(p => p.classList.remove('active'));
    timKiemKhachHang();
}

/**
 * =========================================================================
 * CHỨC NĂNG: TÌM KIẾM & LỌC NÂNG CAO KHÁCH HÀNG BẰNG SQL (WHERE OR + GROUP BY + HAVING)
 * LUỒNG 3 LỚP: admin.js -> GET /api/admin/search/sql?entity=customers&... -> DAL/storeDAL.js
 * =========================================================================
 */
async function timKiemKhachHang() {
    const q = (document.getElementById('txtUserAdvSearch')?.value || '').trim();
    const minSpent = document.getElementById('userFilterMinSpent')?.value || '';
    const minOrders = document.getElementById('userFilterMinOrders')?.value || '';
    const roleVal = document.getElementById('userFilterRole')?.value || 'ALL';
    const regionsArr = Array.from(selectedUserRegions);

    const hasFilter = q || minSpent || minOrders || roleVal !== 'ALL' || regionsArr.length > 0;
    let filtered = null;

    if (hasFilter) {
        try {
            const qs = new URLSearchParams({
                entity: 'customers',
                q,
                logic: userFilterLogic,
                regions: regionsArr.join(','),
                minSpent,
                minOrders,
                role: roleVal
            });
            const res = await fetch(`/api/admin/search/sql?${qs.toString()}`);
            const json = await res.json();
            if (json && json.success && json.data && json.data.appliedFilters && Array.isArray(json.data.rows)) {
                filtered = json.data.rows.map(u => ({
                    ...u,
                    orderCount: Number(u.orderCount) || 0,
                    totalSpent: Number(u.totalSpent) || 0,
                    displayAddr: u.address || ''
                }));
            }
        } catch (e) { /* fallback RAM */ }
    }

    if (!filtered) {
        const orderStatsByUser = {};
        const addrByUser = {};
        (cachedAddresses || []).forEach(a => {
            if (!addrByUser[a.user_id]) addrByUser[a.user_id] = [];
            addrByUser[a.user_id].push(a.shipping_address);
        });
        (cachedOrders || []).filter(o => o.status === 'Hoàn thành').forEach(o => {
            const uid = Number(o.user_id) || 0;
            if (!uid) return;
            if (!orderStatsByUser[uid]) orderStatsByUser[uid] = { count: 0, spent: 0 };
            orderStatsByUser[uid].count += 1;
            orderStatsByUser[uid].spent += Number(o.final_amount) || 0;
        });
        const allEnriched = (cachedUsers || []).map(u => {
            const st = orderStatsByUser[u.user_id] || { count: 0, spent: 0 };
            const fullAddr = u.address || (addrByUser[u.user_id] ? addrByUser[u.user_id][0] : '') || '';
            return { ...u, orderCount: st.count, totalSpent: st.spent, displayAddr: fullAddr };
        });
        filtered = !hasFilter ? allEnriched : allEnriched.filter(u => {
            const checks = [];
            if (roleVal !== 'ALL') checks.push(u.role === roleVal);
            if (regionsArr.length > 0) {
                const a = String(u.displayAddr || '').toLowerCase();
                checks.push(regionsArr.some(r => a.includes(r.toLowerCase().replace('tp.hcm', 'hcm'))));
            }
            if (minSpent) checks.push(u.totalSpent >= Number(minSpent));
            if (minOrders) checks.push(u.orderCount >= Number(minOrders));
            const structOk = checks.length === 0 ? true : (userFilterLogic === 'OR' ? checks.some(Boolean) : checks.every(Boolean));
            const kwOk = !q || `${u.full_name} ${u.username} ${u.phone || ''} ${u.displayAddr}`.toLowerCase().includes(q.toLowerCase());
            return structOk && kwOk;
        });
    }

    const lbl = document.getElementById('lblUserSearchPerf');
    if (lbl) lbl.innerText = `Hiển thị ${filtered.length}/${(cachedUsers || []).length} tài khoản`;

    document.getElementById('tbUsers').innerHTML = filtered.length === 0
        ? '<tr><td colspan="6" class="text-center text-muted py-4">Không tìm thấy khách hàng nào khớp điều kiện lọc nâng cao</td></tr>'
        : filtered.map(u => `
<tr>
    <td class="text-muted fw-bold">#${u.user_id}</td>
    <td>
<div class="fw-bold text-dark text-truncate">${u.full_name}</div>
<small class="text-muted font-monospace">@${u.username}</small>
<span class="badge rounded-pill ms-1 ${u.role === 'Admin' ? 'bg-danger-subtle text-danger' : 'bg-success-subtle text-success'}" style="font-size:0.64rem;">${u.role}</span>
    </td>
    <td title="${u.displayAddr}">
<span class="small text-secondary"><i class="fa-solid fa-location-dot text-danger me-1"></i>${u.displayAddr || 'Chưa cập nhật'}</span>
    </td>
    <td>${u.phone || ''}</td>
    <td class="text-end">
<div class="fw-bold text-danger">${vnd(u.totalSpent)}</div>
<small class="text-muted">${u.orderCount} đơn hàng</small>
    </td>
    <td class="text-end">
${u.user_id !== 1 ? `<button class="btn btn-outline-danger btn-sm rounded-pill py-0 px-2" title="Xóa tài khoản (chặn nếu đã có HĐ)" onclick="xoaTaiKhoan(${u.user_id})"><i class="fa-solid fa-trash"></i></button>` : '<span class="small text-muted">Gốc</span>'}
    </td>
</tr>`).join('');
}

/**
 * =========================================================================
 * CHỨC NĂNG: TÌM KIẾM NHÂN VIÊN BẰNG SQL (WHERE LOWER(full_name) LIKE ? OR ...)
 * LUỒNG 3 LỚP: admin.js -> GET /api/admin/search/sql?entity=employees&q=...
 * =========================================================================
 */
async function timKiemNhanVien() {
    const q = (document.getElementById('txtEmpAdvSearch')?.value || '').trim();
    let filtered = null;
    if (q) {
        try {
            const res = await fetch(`/api/admin/search/sql?entity=employees&q=${encodeURIComponent(q)}`);
            const json = await res.json();
            if (json && json.success && json.data && Array.isArray(json.data.rows)) {
                filtered = json.data.rows;
            }
        } catch (e) { /* fallback RAM */ }
    }
    if (!filtered) {
        filtered = locNangCaoDaDieuKien(cachedEmployees || [], q, (e) => ({
            fields: { id: Number(e.employee_id) || 0, luong: Number(e.salary) || 0, salary: Number(e.salary) || 0, ten: e.full_name || '', chucvu: e.position || '', bophan: e.position || '', sdt: e.phone || '' },
            haystack: `${e.employee_id} ${e.full_name} ${e.position} ${e.phone} ${e.salary}`
        }));
    }

    document.getElementById('tbEmp').innerHTML = filtered.length === 0
        ? '<tr><td colspan="6" class="text-center text-muted py-3">Không có nhân viên khớp điều kiện</td></tr>'
        : filtered.map(e => `
<tr>
    <td class="text-muted">#NV-${e.employee_id}</td>
    <td class="fw-bold text-dark">${e.full_name}</td>
    <td><span class="badge rounded-pill bg-light text-secondary border">${e.position}</span></td>
    <td>${e.phone}</td>
    <td class="fw-bold text-success">${vnd(e.salary)}</td>
    <td class="text-end">
<button class="btn btn-outline-danger btn-sm rounded-pill py-0 px-2" onclick="xoaNhanVien(${e.employee_id})"><i class="fa-solid fa-trash"></i></button>
    </td>
</tr>`).join('');
}

/** [CHỨC NĂNG] Hiển thị đồng bộ các bảng Khách hàng, Nhân viên, Nhà cung cấp, Địa chỉ, Đánh giá từ SQLite */
function hienThiCacBangDanhMucPhu(d, isBackground = false) {
    const suppOpts = d.suppliers.map(s => `<option value="${s.supplier_name}">${s.supplier_name}</option>`).join('');
    const pSuppEl = document.getElementById('pSupp');
    if (pSuppEl && document.activeElement !== pSuppEl) {
        const prevPSupp = pSuppEl.value;
        pSuppEl.innerHTML = suppOpts;
        if (prevPSupp && d.suppliers.some(s => s.supplier_name === prevPSupp)) pSuppEl.value = prevPSupp;
    }
    const editSuppEl = document.getElementById('editProdSupp');
    if (editSuppEl && document.activeElement !== editSuppEl) {
        const prevESupp = editSuppEl.value;
        editSuppEl.innerHTML = suppOpts;
        if (prevESupp && d.suppliers.some(s => s.supplier_name === prevESupp)) editSuppEl.value = prevESupp;
    }

    const impEmpEl = document.getElementById('impEmpId');
    if (impEmpEl && document.activeElement !== impEmpEl) {
        const prevEmp = impEmpEl.value;
        impEmpEl.innerHTML = (d.employees || []).map(e =>
            `<option value="${e.employee_id}">${e.full_name} (${e.position})</option>`
        ).join('');
        if (prevEmp && (d.employees || []).some(e => String(e.employee_id) === String(prevEmp))) {
            impEmpEl.value = prevEmp;
        } else if ((d.employees || []).some(e => e.employee_id === 4)) {
            impEmpEl.value = '4';
        }
    }

    const impProdEl = document.getElementById('impProdId');
    if (impProdEl && document.activeElement !== impProdEl) {
        const prevProd = impProdEl.value;
        const sortedForImport = [...(d.products || [])].sort((a, b) => {
            const aNeed = (Number(a.stock_quantity) === 0 || Number(a.price) === 0) ? 0 : 1;
            const bNeed = (Number(b.stock_quantity) === 0 || Number(b.price) === 0) ? 0 : 1;
            if (aNeed !== bNeed) return aNeed - bNeed;
            return b.product_id - a.product_id;
        });
        impProdEl.innerHTML = sortedForImport.map(p =>
            `<option value="${p.product_id}">#${p.product_id} - ${p.product_name} (Tồn: ${p.stock_quantity} | Giá: ${p.price > 0 ? vnd(p.price) : 'Chưa có giá'})</option>`
        ).join('');
        if (prevProd && sortedForImport.some(p => String(p.product_id) === String(prevProd))) {
            impProdEl.value = prevProd;
        }
    }
    // Khi tự động làm mới nền mỗi 4 giây: chỉ cập nhật dòng thông tin tồn kho, TUYỆT ĐỐI không ghi đè giá/số lượng Admin đang nhập!
    const formImportEl = document.getElementById('formImport');
    const dangNhapFormKho = formImportEl && formImportEl.contains(document.activeElement);
    const daCoGiaDangNhap = Boolean(document.getElementById('impPrice')?.value || document.getElementById('impSellPrice')?.value);
    khiChonSanPhamNhapKho(isBackground || dangNhapFormKho || daCoGiaDangNhap);

    hienThiBangPhieuNhapKho();

    document.getElementById('tbSupp').innerHTML = d.suppliers.map(s => `
    <tr>
<td class="text-muted">#${s.supplier_id}</td>
<td class="fw-bold text-dark">${s.supplier_name}</td>
<td>${s.phone}</td>
<td class="text-secondary">${s.address}</td>
<td class="text-end">
    <button class="btn btn-outline-danger btn-sm rounded-pill py-0 px-2" onclick="xoaNhaCungCap(${s.supplier_id})"><i class="fa-solid fa-trash"></i></button>
</td>
    </tr>`).join('');

    hienThiChuongTrinhKhuyenMai();

    const reviewsEl = document.getElementById('tbReviews');
    if (reviewsEl) {
        const revs = d.reviews || [];
        reviewsEl.innerHTML = revs.length === 0
            ? '<tr><td colspan="7" class="text-center text-muted py-4">Chưa có đánh giá sản phẩm nào</td></tr>'
            : revs.map(r => `
    <tr>
<td class="text-muted">#${r.review_id}</td>
<td class="fw-bold text-dark" title="${r.product_name || ''}">${r.product_name || 'SP #' + r.product_id}</td>
<td class="fw-semibold">${r.customer_name}</td>
<td class="text-warning fw-bold">${'★'.repeat(r.rating || 5)}</td>
<td class="text-secondary" title="${r.comment}">${r.comment}</td>
<td class="small text-muted">${dinhDangNgayGioNgan(r.created_at)}</td>
<td class="text-end">
    <button class="btn btn-outline-danger btn-sm rounded-pill py-0 px-2" onclick="xoaDanhGiaSanPham(${r.review_id})"><i class="fa-solid fa-trash"></i></button>
</td>
    </tr>`).join('');
    }

    timKiemKhachHang();

    document.getElementById('tbAddresses').innerHTML = d.addresses.map(a => `
    <tr>
<td class="text-muted">#${a.address_id}</td>
<td><span class="badge rounded-pill bg-light text-dark border">${a.username || 'User #' + a.user_id}</span></td>
<td class="fw-bold">${a.recipient_name}</td>
<td>${a.phone}</td>
<td title="${a.shipping_address}">${a.shipping_address}</td>
<td class="text-end">
    <button class="btn btn-outline-danger btn-sm rounded-pill py-0 px-2" onclick="xoaDiaChi(${a.address_id})"><i class="fa-solid fa-trash"></i></button>
</td>
    </tr>`).join('');

    timKiemNhanVien();
}

/** [CHỨC NĂNG] Tự động điền nhà cung cấp và gợi ý giá bán khi chọn thiết bị nhập kho */
function khiChonSanPhamNhapKho(chiCapNhatThongTin = false) {
    const pid = Number(document.getElementById('impProdId').value);
    const prod = cachedProducts.find(x => x.product_id === pid);
    if (!prod) return;
    document.getElementById('impProdCurrentInfo').innerHTML = `
    <div><b>Thiết bị:</b> ${prod.product_name} (${prod.supplier_name})</div>
    <div><b>Tồn kho hiện tại:</b> ${prod.stock_quantity} máy | <b>Giá bán:</b> <span class="text-danger fw-bold">${prod.price > 0 ? vnd(prod.price) : '0 ₫ (Chưa định giá)'}</span></div>
`;
    if (chiCapNhatThongTin) return;
    if (prod.price > 0) {
        document.getElementById('impSellPrice').value = prod.price;
        document.getElementById('impPrice').value = Math.round(prod.price * 0.82);
    } else {
        document.getElementById('impPrice').value = '';
        document.getElementById('impSellPrice').value = '';
    }
}

let importDraftItems = [];

/** [CHỨC NĂNG] Thêm 1 thiết bị vào danh sách tạm để lập 1 Phiếu nhập kho gồm nhiều sản phẩm */
function themDongVaoPhieuNhap() {
    const pid = Number(document.getElementById('impProdId')?.value || 0);
    const qty = Number(document.getElementById('impQty')?.value || 0);
    const importPrice = Number(document.getElementById('impPrice')?.value || 0);
    const sellingPrice = Number(document.getElementById('impSellPrice')?.value || 0);
    const prod = cachedProducts.find(x => x.product_id === pid);
    if (!prod) return thongBaoHeThong('Vui lòng chọn thiết bị nhập kho!', true);
    if (!Number.isInteger(qty) || qty <= 0) return thongBaoHeThong('Số lượng nhập phải là số nguyên lớn hơn 0!', true);
    if (importPrice <= 0) return thongBaoHeThong('Đơn giá nhập phải lớn hơn 0 VNĐ!', true);
    if (sellingPrice <= importPrice) return thongBaoHeThong('Giá bán mới phải lớn hơn giá vốn nhập!', true);

    const existing = importDraftItems.find(x => x.product_id === pid);
    if (existing) {
        existing.quantity += qty;
        existing.import_price = importPrice;
        existing.selling_price = sellingPrice;
    } else {
        importDraftItems.push({
            product_id: pid,
            product_name: prod.product_name,
            quantity: qty,
            import_price: importPrice,
            selling_price: sellingPrice
        });
    }
    hienThiDanhSachTamPhieuNhap();
    thongBaoHeThong(`Đã thêm "${prod.product_name}" (x${qty}) vào phiếu nhập hiện tại!`);
}

function xoaDongPhieuNhap(idx) {
    importDraftItems.splice(idx, 1);
    hienThiDanhSachTamPhieuNhap();
}

function xoaTatCaDongPhieuNhap() {
    importDraftItems = [];
    hienThiDanhSachTamPhieuNhap();
}

function hienThiDanhSachTamPhieuNhap() {
    const box = document.getElementById('importDraftBox');
    const tb = document.getElementById('tbImportDraft');
    const cnt = document.getElementById('lblImportDraftCount');
    const tot = document.getElementById('lblImportDraftTotal');
    if (!box || !tb) return;
    if (importDraftItems.length === 0) {
        box.style.display = 'none';
        tb.innerHTML = '';
        return;
    }
    box.style.display = 'block';
    if (cnt) cnt.innerText = importDraftItems.length;
    const sum = importDraftItems.reduce((s, x) => s + (x.quantity * x.import_price), 0);
    if (tot) tot.innerText = vnd(sum);
    tb.innerHTML = importDraftItems.map((it, idx) => `
        <tr>
            <td class="fw-semibold">${it.product_name}</td>
            <td class="text-center">+${it.quantity}</td>
            <td class="text-end">${vnd(it.import_price)}</td>
            <td class="text-end text-success fw-semibold">${vnd(it.selling_price)}</td>
            <td class="text-end fw-bold">${vnd(it.quantity * it.import_price)}</td>
            <td class="text-end"><button type="button" class="btn btn-outline-danger btn-sm py-0 px-1" onclick="xoaDongPhieuNhap(${idx})"><i class="fa-solid fa-xmark"></i></button></td>
        </tr>
    `).join('');
}

/** [CHỨC NĂNG] Tính gợi ý giá bán có biên lợi nhuận (+18%) từ giá nhập kho (ràng buộc Giá bán > Giá nhập) */
function goiYGiaBanTheoGiaNhap() {
    const importPrice = Number(document.getElementById('impPrice').value) || 0;
    if (importPrice > 0) {
        const suggested = Math.round((importPrice * 1.18) / 10000) * 10000;
        document.getElementById('impSellPrice').value = suggested;
        document.getElementById('impMarginHint').innerHTML = `Gợi ý giá bán (+18% lợi nhuận): <b>${vnd(suggested)}</b>`;
    }
}

/** [CHỨC NĂNG] Chuyển nhanh sang tab Nhập kho và chọn sẵn thiết bị đang sắp hết hàng */
function moNhanhFormNhapKhoSanPham(productId) {
    chuyenTabQuanTri('tab-import', document.getElementById('nav-tab-import'));
    document.getElementById('impProdId').value = productId;
    khiChonSanPhamNhapKho();
    document.getElementById('impPrice').focus();
}

/** [CHỨC NĂNG] Mở hộp thoại chỉnh sửa thông tin sản phẩm (SQL: UPDATE products) */
function moFormSuaSanPham(productId) {
    const p = cachedProducts.find(x => x.product_id === productId);
    if (!p) return;
    document.getElementById('editProdId').value = p.product_id;
    document.getElementById('editProdName').value = p.product_name;
    document.getElementById('editProdCat').value = p.category;
    document.getElementById('editProdSupp').value = p.supplier_name;
    document.getElementById('editProdPrice').value = p.price;
    document.getElementById('editProdStock').value = p.stock_quantity;
    document.getElementById('editProdImg').value = p.image_url || '';
    document.getElementById('editProdDesc').value = p.description || '';
    new bootstrap.Modal(document.getElementById('editProductModal')).show();
}

document.getElementById('formEditProduct').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('editProdId').value;
    const res = await fetch('/api/admin/products/' + id, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            product_name: document.getElementById('editProdName').value,
            category: document.getElementById('editProdCat').value,
            supplier_name: document.getElementById('editProdSupp').value,
            price: document.getElementById('editProdPrice').value,
            image_url: document.getElementById('editProdImg').value,
            description: document.getElementById('editProdDesc').value
        })
    });
    const d = await res.json();
    thongBaoHeThong(d.message, !d.success);
    if (d.success) {
        bootstrap.Modal.getInstance(document.getElementById('editProductModal')).hide();
        taiDuLieuQuanTri();
    }
});

/** [CHỨC NĂNG] Xóa sản phẩm qua API DELETE /api/admin/products/:id (kiểm tra ràng buộc khóa ngoại lịch sử đơn hàng) */
async function xoaSanPham(id) {
    if (!confirm("Bạn có chắc chắn muốn xóa thiết bị #" + id + " khỏi hệ thống?")) return;
    const res = await fetch('/api/admin/products/' + id, { method: 'DELETE' });
    const d = await res.json();
    thongBaoHeThong(d.message, !d.success);
    taiDuLieuQuanTri();
}

/** [CHỨC NĂNG] Xóa nhà cung cấp qua API DELETE /api/admin/suppliers/:id (SQL: DELETE FROM suppliers) */
async function xoaNhaCungCap(id) {
    if (!confirm("Xóa nhà cung cấp này?")) return;
    const res = await fetch('/api/admin/suppliers/' + id, { method: 'DELETE' });
    const d = await res.json();
    thongBaoHeThong(d.message, !d.success);
    taiDuLieuQuanTri();
}

/** [CHỨC NĂNG] Xóa mã khuyến mãi qua API DELETE /api/admin/promotions/:code (SQL: DELETE FROM promotions) */
async function xoaMaKhuyenMai(code) {
    if (!confirm("Xóa mã khuyến mãi " + code + "?")) return;
    const res = await fetch('/api/admin/promotions/' + code, { method: 'DELETE' });
    const d = await res.json();
    thongBaoHeThong(d.message, !d.success);
    taiDuLieuQuanTri();
}

/** [CHỨC NĂNG] Xóa hồ sơ nhân viên qua API DELETE /api/admin/employees/:id (SQL: DELETE FROM employees) */
async function xoaNhanVien(id) {
    if (!confirm("Xóa hồ sơ nhân viên này?")) return;
    const res = await fetch('/api/admin/employees/' + id, { method: 'DELETE' });
    const d = await res.json();
    thongBaoHeThong(d.message, !d.success);
    taiDuLieuQuanTri();
}

/** [CHỨC NĂNG] Xóa tài khoản khách hàng qua API DELETE /api/admin/users/:id (SQL: DELETE FROM users) */
async function xoaTaiKhoan(id) {
    if (!confirm("Xóa tài khoản người dùng này?")) return;
    const res = await fetch('/api/admin/users/' + id, { method: 'DELETE' });
    const d = await res.json();
    thongBaoHeThong(d.message, !d.success);
    taiDuLieuQuanTri();
}

/** [CHỨC NĂNG] Xóa địa chỉ giao hàng qua API DELETE /api/admin/addresses/:id (SQL: DELETE FROM customer_addresses) */
async function xoaDiaChi(id) {
    if (!confirm("Xóa địa chỉ này khỏi sổ?")) return;
    const res = await fetch('/api/admin/addresses/' + id, { method: 'DELETE' });
    const d = await res.json();
    thongBaoHeThong(d.message, !d.success);
    taiDuLieuQuanTri();
}

/** [CHỨC NĂNG] Xóa đánh giá vi phạm qua API DELETE /api/admin/reviews/:id (SQL: DELETE FROM product_reviews) */
async function xoaDanhGiaSanPham(id) {
    if (!confirm("Xóa nhận xét đánh giá này?")) return;
    const res = await fetch('/api/admin/reviews/' + id, { method: 'DELETE' });
    const d = await res.json();
    thongBaoHeThong(d.message, !d.success);
    taiDuLieuQuanTri();
}

/** [CHỨC NĂNG] Tạo và tải xuống file Excel mẫu (.xlsx) đúng cột để thử chức năng Đọc Excel */
function taiFileMauExcelSanPham() {
    const sampleRows = [
        { 'Tên sản phẩm': 'iPad Air M2 11 inch WiFi', 'Danh mục': 'Tablet', 'Nhà cung cấp': 'Apple Việt Nam', 'Mô tả': 'Chip Apple M2, màn hình Liquid Retina 11 inch, bộ nhớ 128GB.' },
        { 'Tên sản phẩm': 'Laptop ASUS ROG Zephyrus G16', 'Danh mục': 'Laptop', 'Nhà cung cấp': 'ASUS Việt Nam', 'Mô tả': 'Intel Core Ultra 9, RTX 4070 8GB, màn hình OLED 240Hz.' }
    ];
    const ws = XLSX.utils.json_to_sheet(sampleRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Mau_Import_San_Pham");
    XLSX.writeFile(wb, "Mau_Import_San_Pham_DienMayViet.xlsx");
}

/** [CHỨC NĂNG] Đọc file Excel (.xlsx/.csv) và gửi API POST /api/admin/products/bulk để INSERT hàng loạt vào SQLite */
function nhapExcelSanPham(event) {
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (e) => {
        try {
            const data = new Uint8Array(e.target.result);
            const workbook = XLSX.read(data, { type: 'array' });
            const firstSheetName = workbook.SheetNames[0];
            const worksheet = workbook.Sheets[firstSheetName];
            const jsonRows = XLSX.utils.sheet_to_json(worksheet);

            if (jsonRows.length === 0) {
                thongBaoHeThong("File Excel đang trống!", true);
                return;
            }

            const res = await fetch('/api/admin/products/bulk', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ products: jsonRows })
            });
            const d = await res.json();
            thongBaoHeThong(d.message, !d.success);
            event.target.value = '';
            taiDuLieuQuanTri();
        } catch (err) {
            thongBaoHeThong("Lỗi đọc file Excel: " + err.message, true);
        }
    };
    reader.readAsArrayBuffer(file);
}

/** [CHỨC NĂNG] Ghi toàn bộ danh mục thiết bị hiện có ra file Excel (.xlsx) tải về máy */
function xuatExcelSanPham() {
    if (typeof XLSX === 'undefined') {
        return thongBaoHeThong('Thư viện SheetJS (XLSX) chưa tải xong. Vui lòng thử lại!', true);
    }
    if (!cachedProducts || cachedProducts.length === 0) {
        return thongBaoHeThong('Danh sách thiết bị hiện đang trống, chưa có dữ liệu để xuất Excel!', true);
    }
    const rows = cachedProducts.map(p => ({
        'Mã SP': p.product_id,
        'Tên sản phẩm': p.product_name,
        'Danh mục': p.category,
        'Đơn giá niêm yết (VNĐ)': Number(p.price) || 0,
        'Tồn kho': Number(p.stock_quantity) || 0,
        'Nhà cung cấp': p.supplier_name,
        'Mô tả': p.description || ''
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [
        { wch: 8 }, { wch: 36 }, { wch: 16 }, { wch: 22 }, { wch: 10 }, { wch: 22 }, { wch: 48 }
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Danh_Sach_San_Pham");
    XLSX.writeFile(wb, `Danh_Sach_San_Pham_DienMayViet_${new Date().toISOString().slice(0, 10)}.xlsx`);
    hienThiThongBaoNoi('Xuất Excel thành công!', `Đã xuất <b>${rows.length} thiết bị</b> ra file Excel.`);
}

document.getElementById('formProduct').addEventListener('submit', async (e) => {
    e.preventDefault();
    const res = await fetch('/api/admin/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            product_name: document.getElementById('pName').value,
            category: document.getElementById('pCat').value,
            supplier_name: document.getElementById('pSupp').value,
            image_url: document.getElementById('pImg').value,
            description: document.getElementById('pDesc').value,
            price: 0,
            stock_quantity: 0
        })
    });
    const d = await res.json();
    thongBaoHeThong(d.message, !d.success);
    if (d.success) { e.target.reset(); taiDuLieuQuanTri(); }
});

document.getElementById('formImport').addEventListener('submit', async (e) => {
    e.preventDefault();
    const employeeId = document.getElementById('impEmpId')?.value || 4;
    const payload = importDraftItems.length > 0
        ? { employee_id: employeeId, items: importDraftItems }
        : {
            product_id: document.getElementById('impProdId').value,
            employee_id: employeeId,
            quantity: document.getElementById('impQty').value,
            import_price: document.getElementById('impPrice').value,
            selling_price: document.getElementById('impSellPrice').value
        };
    const res = await fetch('/api/admin/imports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const d = await res.json();
    thongBaoHeThong(d.message, !d.success);
    if (d.success) {
        importDraftItems = [];
        hienThiDanhSachTamPhieuNhap();
        taiDuLieuQuanTri();
    }
});

document.getElementById('formUser').addEventListener('submit', async (e) => {
    e.preventDefault();
    const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            username: document.getElementById('uName').value,
            password: document.getElementById('uPass').value,
            full_name: document.getElementById('uFull').value,
            phone: document.getElementById('uPhone').value,
            role: document.getElementById('uRole').value,
            default_address: document.getElementById('uAddr').value
        })
    });
    const d = await res.json();
    thongBaoHeThong(d.message, !d.success);
    if (d.success) { e.target.reset(); taiDuLieuQuanTri(); }
});

document.getElementById('formSupp').addEventListener('submit', async (e) => {
    e.preventDefault();
    const res = await fetch('/api/admin/suppliers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            supplier_name: document.getElementById('sName').value,
            phone: document.getElementById('sPhone').value,
            address: document.getElementById('sAddr').value
        })
    });
    const d = await res.json();
    thongBaoHeThong(d.message, !d.success);
    if (d.success) { e.target.reset(); taiDuLieuQuanTri(); }
});

// Xử lý submit Form Chương Trình Khuyến Mãi Lớn (SQL: INSERT / UPDATE promotion_campaigns)
document.getElementById('formCampaign')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
        const payload = {
            campaign_id: Number(document.getElementById('cpId').value) || 0,
            campaign_code: (document.getElementById('cpCode').value || '').trim().toUpperCase(),
            campaign_name: (document.getElementById('cpName').value || '').trim(),
            start_date: document.getElementById('cpStartDate').value,
            end_date: document.getElementById('cpEndDate').value,
            status: document.getElementById('cpStatus').value,
            description: (document.getElementById('cpDesc').value || '').trim()
        };
        const res = await fetch('/api/admin/campaigns', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const ct = res.headers.get('content-type') || '';
        if (!ct.includes('application/json')) {
            return thongBaoHeThong('Server hiện đang chạy phiên bản cũ chưa nạp API /api/admin/campaigns. Vui lòng tắt terminal cũ và chạy lại "npm run dev" hoặc "node server.js"!', true);
        }
        const d = await res.json();
        thongBaoHeThong(d.message || (d.success ? 'Đã lưu Chương trình KM!' : 'Không thể lưu Chương trình KM!'), !d.success);
        if (d.success) {
            const modalEl = document.getElementById('campaignFormModal');
            if (modalEl && typeof bootstrap !== 'undefined') bootstrap.Modal.getOrCreateInstance(modalEl).hide();
            await taiDuLieuQuanTri();
            const created = (cachedCampaigns || []).find(c => String(c.campaign_code).toUpperCase() === payload.campaign_code);
            if (created) chonChuongTrinhKhuyenMai(created.campaign_id);
        }
    } catch (err) {
        thongBaoHeThong('Lỗi kết nối khi lưu Chương trình KM: ' + err.message, true);
    }
});

document.getElementById('formPromo')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
        const promoType = document.getElementById('prCondType').value;
        const minOrderVal = promoType === 'ORDER_TOTAL' ? Number(document.getElementById('prMinOrder').value) : 0;
        const minQtyVal = promoType === 'COMBO_QTY' ? Math.max(2, Number(document.getElementById('prMinQty')?.value || 2)) : 1;
        const targetCat = promoType === 'PRODUCT' ? document.getElementById('prTargetCat').value : '';
        const targetProdId = promoType === 'PRODUCT' ? Number(document.getElementById('prTargetProd').value) : 0;
        const matchedProd = targetProdId > 0 ? (cachedProducts || []).find(p => p.product_id === targetProdId) : null;
        const targetProdName = promoType === 'PRODUCT'
            ? (matchedProd ? matchedProd.product_name : (targetCat ? `Danh mục ${targetCat}` : ''))
            : '';

        const res = await fetch('/api/admin/promotions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                campaign_id: Number(document.getElementById('prCampaignId')?.value) || (cachedCampaigns[0]?.campaign_id) || 1,
                promo_code: document.getElementById('prCode').value,
                discount_percent: document.getElementById('prPct').value,
                promo_type: promoType,
                condition_type: promoType === 'ORDER_TOTAL' ? 'MIN_ORDER' : (promoType === 'PRODUCT' ? 'PRODUCT' : (promoType === 'COMBO_QTY' ? 'COMBO_QTY' : 'NONE')),
                min_order_value: minOrderVal,
                min_qty: minQtyVal,
                target_category: targetCat,
                target_product_id: targetProdId,
                target_product_name: targetProdName,
                usage_limit: Number(document.getElementById('prUsageLimit')?.value || 0),
                max_discount_amount: Number(document.getElementById('prMaxDiscount')?.value || 0),
                per_user_limit: Number(document.getElementById('prPerUserLimit')?.value || 0),
                description: document.getElementById('prDesc').value
            })
        });
        const d = await res.json();
        thongBaoHeThong(d.message, !d.success);
        if (d.success) {
            selectedPromoCode = document.getElementById('prCode').value.trim().toUpperCase();
            const modalEl = document.getElementById('promoFormModal');
            if (modalEl && typeof bootstrap !== 'undefined') {
                bootstrap.Modal.getOrCreateInstance(modalEl).hide();
            }
            datLaiFormTaoVoucher();
            taiDuLieuQuanTri();
        }
    } catch (err) {
        thongBaoHeThong('Lỗi kết nối khi lưu Mã khuyến mãi: ' + err.message, true);
    }
});

document.getElementById('formEmp').addEventListener('submit', async (e) => {
    e.preventDefault();
    const res = await fetch('/api/admin/employees', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            full_name: document.getElementById('eName').value,
            position: document.getElementById('ePos').value,
            phone: document.getElementById('ePhone').value,
            salary: document.getElementById('eSal').value
        })
    });
    const d = await res.json();
    thongBaoHeThong(d.message, !d.success);
    if (d.success) { e.target.reset(); taiDuLieuQuanTri(); }
});

kiemTraPhienDangNhapAdmin();
setInterval(() => taiDuLieuQuanTri(false, true), 4000);
