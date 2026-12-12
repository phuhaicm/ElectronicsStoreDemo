const express = require('express');
const path = require('path');
const dieuKhien = require('./Controllers/storeController');

/**
 * ======================================================================================
 * ĐIỂM KHỞI CHẠY SERVER HTTP (ROUTER ĐỊNH TUYẾN - MÔ HÌNH 3 LỚP / MVC)
 *   [GUI: admin.html, index.html, app.html, WPF Desktop App]
 *        <--> [Router: server.js]
 *        <--> [Controller: Controllers/storeController.js]
 *        <--> [BLL: BLL/storeBLL.js]
 *        <--> [DAL SQL: DAL/storeDAL.js & DAL/db.js]
 *        <--> [Database 3NF: SQLite database_cnpm.db]
 * ======================================================================================
 */

const app = express();
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Tắt cache trình duyệt để giao diện HTML/CSS/JS và API luôn hiển thị bản mới nhất
app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.set('Pragma', 'no-cache');
    res.set('Expires', '0');
    next();
});

app.use(express.static(path.join(__dirname, 'public'), { etag: false, maxAge: 0 }));

// Định tuyến nhanh trang Web Mua Hàng & Web Quản Trị
app.get('/admin', (req, res) => res.redirect('/admin.html'));
app.get('/shop', (req, res) => res.redirect('/index.html'));

// =====================================================================
// 1. API XÁC THỰC & ĐĂNG KÝ (ADMIN & KHÁCH HÀNG)
// =====================================================================
app.post('/api/auth/login', (req, res) => dieuKhien.xuLyDangNhap(req, res));
app.post('/api/auth/register', (req, res) => dieuKhien.xuLyDangKy(req, res));

// =====================================================================
// 2. API DÀNH CHO WEB ADMIN QUẢN TRỊ
// =====================================================================
app.get('/api/admin/data', (req, res) => dieuKhien.layDuLieuAdmin(req, res));
app.post('/api/admin/users', (req, res) => dieuKhien.adminTaoTaiKhoan(req, res));
app.delete('/api/admin/users/:id', (req, res) => dieuKhien.adminXoaTaiKhoan(req, res));

app.post('/api/admin/products', (req, res) => dieuKhien.adminThemSanPham(req, res));
app.post('/api/admin/products/bulk', (req, res) => dieuKhien.adminNhapExcelSanPham(req, res));
app.put('/api/admin/products/:id', (req, res) => dieuKhien.adminSuaSanPham(req, res));
app.delete('/api/admin/products/:id', (req, res) => dieuKhien.adminXoaSanPham(req, res));

app.post('/api/admin/imports', (req, res) => dieuKhien.adminLapPhieuNhap(req, res));

app.post('/api/admin/employees', (req, res) => dieuKhien.adminThemNhanVien(req, res));
app.delete('/api/admin/employees/:id', (req, res) => dieuKhien.adminXoaNhanVien(req, res));

app.post('/api/admin/suppliers', (req, res) => dieuKhien.adminThemNhaCungCap(req, res));
app.delete('/api/admin/suppliers/:id', (req, res) => dieuKhien.adminXoaNhaCungCap(req, res));

app.post('/api/admin/campaigns', (req, res) => dieuKhien.adminLuuChuongTrinhKM(req, res));
app.delete('/api/admin/campaigns/:id', (req, res) => dieuKhien.adminXoaChuongTrinhKM(req, res));
app.get('/api/admin/stats/sql', (req, res) => dieuKhien.layThongKeSQL(req, res));
app.get('/api/admin/search/sql', (req, res) => dieuKhien.timKiemNangCaoSQL(req, res));

app.post('/api/admin/promotions', (req, res) => dieuKhien.adminLuuMaKhuyenMai(req, res));
app.delete('/api/admin/promotions/:code', (req, res) => dieuKhien.adminXoaMaKhuyenMai(req, res));
app.post('/api/admin/promotion-details', (req, res) => dieuKhien.adminThemChiTietKM(req, res));
app.delete('/api/admin/promotion-details/:id', (req, res) => dieuKhien.adminXoaChiTietKM(req, res));

app.put('/api/admin/orders/:id/status', (req, res) => dieuKhien.adminCapNhatTrangThaiDon(req, res));
app.delete('/api/admin/addresses/:id', (req, res) => dieuKhien.adminXoaDiaChi(req, res));
app.delete('/api/admin/reviews/:id', (req, res) => dieuKhien.adminXoaDanhGia(req, res));

// =====================================================================
// 3. API DÀNH CHO WEB MUA HÀNG, MOBILE APP & NATIVE WPF DESKTOP APP
// =====================================================================
app.get(['/api/app/data', '/api/app/data/:userId'], (req, res) => dieuKhien.layDuLieuKhachHang(req, res));
app.post('/api/app/wishlist/toggle', (req, res) => dieuKhien.batTatYeuThich(req, res));
app.post('/api/app/cart', (req, res) => dieuKhien.themVaoGio(req, res));
app.put('/api/app/cart/:id', (req, res) => dieuKhien.capNhatSoLuongGio(req, res));
app.delete('/api/app/cart/:id', (req, res) => dieuKhien.xoaMonGioHang(req, res));

app.post('/api/app/address', (req, res) => dieuKhien.themDiaChi(req, res));
app.delete('/api/app/address/:id', (req, res) => dieuKhien.xoaDiaChiKhach(req, res));

app.put('/api/app/profile/:id', (req, res) => dieuKhien.capNhatHoSoKhach(req, res));
app.put('/api/app/change-password/:id', (req, res) => dieuKhien.doiMatKhauKhach(req, res));

app.post('/api/app/checkout', (req, res) => dieuKhien.datHangThanhToan(req, res));
app.post('/api/app/guest-orders', (req, res) => dieuKhien.layDonKhachVangLai(req, res));
app.post('/api/app/orders/:id/cancel', (req, res) => dieuKhien.khachHuyDon(req, res));
app.post('/api/app/orders/:id/reorder', (req, res) => dieuKhien.khachMuaLaiDon(req, res));
app.post('/api/app/reviews', (req, res) => dieuKhien.khachGuiDanhGia(req, res));

app.post('/api/notifications/read', (req, res) => dieuKhien.danhDauDaDocThongBao(req, res));

const PORT = 3000;
if (require.main === module) {
    app.listen(PORT, () => {
        console.log(`========================================================================`);
        console.log(`🛒 WEB MUA HÀNG KHÁCH HÀNG:           http://localhost:${PORT}/`);
        console.log(`🖥️  WEB ADMIN QUẢN TRỊ:                http://localhost:${PORT}/admin.html`);
        console.log(`📱 WEB MOBILE APP KHÁCH HÀNG:         http://localhost:${PORT}/app.html`);
        console.log(`💻 NATIVE APP WINDOWS (.EXE):         CustomerDesktopApp/bin/Release/DienMayVietApp.exe`);
        console.log(`========================================================================`);
    });
}

module.exports = app;
