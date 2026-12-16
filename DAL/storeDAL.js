const db = require('./db');
const sqlite3 = require('sqlite3');
const { isHashedPassword, hashPassword, verifyPassword } = require('./passwordUtil');
let hangDoiDatHang = Promise.resolve();

/**
 * ======================================================================================
 * TẦNG TRUY XUẤT DỮ LIỆU SQL (DATA ACCESS LAYER - DAL)
 * File: DAL/storeDAL.js
 * Hệ thống: Điện Máy Việt — Mô hình 3 lớp (GUI -> Controller -> BLL -> DAL -> SQLite)
 *
 * ======================================================================================
 * MỤC LỤC CÁC HÀM SQL TIẾNG VIỆT CỰC ĐƠN GIẢN ĐỂ ÔN TẬP (BẤM Ctrl+F ĐỂ TÌM NHANH):
 *
 *  [A] THỐNG KÊ TIỀN THEO THÁNG / QUÝ / NĂM (SQL SUM, COUNT, GROUP BY):
 *      1. tinhTongTienHoaDonTheoQuySQL       -> Tổng tiền hóa đơn chia 4 Quý (Q1..Q4)
 *      2. tinhTongTienHoaDonTheoThangSQL     -> Tổng tiền hóa đơn chia 12 Tháng (T1..T12)
 *      3. tinhTongTienHoaDonTheoNamSQL       -> Tổng tiền hóa đơn theo từng Năm
 *      4. tinhTongChiNhapKhoTheoQuySQL       -> Tổng tiền chi nhập kho chia 4 Quý
 *      5. tinhTongChiNhapKhoTheoThangSQL     -> Tổng tiền chi nhập kho chia 12 Tháng
 *      6. tinhThuChiBaNamGanNhatSQL          -> Tổng Thu - Tổng Chi - (Thu - Chi) 3 năm gần nhất
 *
 *  [B] LIÊN KẾT SẢN PHẨM <-> PHIẾU NHẬP KHO <-> HÓA ĐƠN <-> KHÁCH HÀNG <-> NHÂN VIÊN:
 *      7. thongKeSanPhamBanDuocBaoNhieuSQL   -> Sản phẩm X bán được bao nhiêu cái & doanh thu 4 Quý
 *      8. thongKeLienKetNhapBanTonSanPhamSQL -> Mỗi SP: Đã nhập bao nhiêu, Đã bán bao nhiêu, Tồn kho, Tiền nhập, Tiền bán, Lãi gộp
 *      9. tinhTongTienKhachHangMuaTheoQuySQL -> Tính tổng tiền từng Khách hàng mua trong Q1..Q4 & cả năm
 *     10. tinhDoanhSoNhanVienTheoQuySQL      -> Doanh số bán & tổng tiền nhập kho theo Nhân viên
 *
 *  [C] TÌM KIẾM & LỌC NÂNG CAO (AND / OR / > / < / >= / <= / HAVING):
 *     11. timKiemSanPhamSQL           -> Lọc sản phẩm theo nhiều danh mục (OR), giá >= <=, tồn kho >=
 *     12. timKiemHoaDonSQL            -> Lọc hóa đơn theo Trạng thái, Tiền >= <=, Tháng/Quý/Năm, Ngày, Khu vực (OR), Voucher
 *     13. timKiemKhachHangSQL         -> Lọc khách ở TP.HCM hoặc Hà Nội (OR) + HAVING tổng chi >= / số đơn >=
 *     14. timKiemPhieuNhapSQL         -> Lọc phiếu nhập kho liên kết sản phẩm & nhà cung cấp
 *     15. timKiemNhanVienSQL          -> Lọc nhân viên theo tên, chức vụ, lương >= <=
 *
 *  [D] CẬP NHẬT TỒN KHO 2 CHIỀU & LƯU CHỨNG TỪ:
 *     16. congTonKhoVaGiaKhiNhapHang         -> Nhập kho -> CỘNG tồn kho (+SL) và cập nhật giá bán
 *     17. truTonKhoKhiBanHang                -> Bán hàng -> TRỪ tồn kho (-SL)
 *     18. hoanTonKhoTheoMaSP                 -> Hủy đơn -> HOÀN lại tồn kho (+SL)
 *     19. taoHoaDonMoi / themChiTietHoaDon   -> Lưu Master Hóa đơn & SubForm Chi tiết Hóa đơn
 *     20. taoPhieuNhapKhoVaChiTiet           -> Lưu Master Phiếu nhập kho & SubForm Chi tiết nhập
 * ======================================================================================
 */

class KhoDuLieuSQL {
    constructor(connection = db) {
        this.db = connection;
    }

    async trongGiaoDichDatHang(thucHien) {
        const truocDo = hangDoiDatHang;
        let tiepTuc;
        hangDoiDatHang = new Promise(resolve => { tiepTuc = resolve; });
        await truocDo;
        try {
            const connection = new sqlite3.Database(this.db.filename, sqlite3.OPEN_READWRITE);
            connection.configure('busyTimeout', 5000);
            const giaoDich = new KhoDuLieuSQL(connection);
            let daBatDau = false;
            try {
                await giaoDich.chayLenhSQL('BEGIN IMMEDIATE');
                daBatDau = true;
                const ketQua = await thucHien(giaoDich);
                await giaoDich.chayLenhSQL('COMMIT');
                daBatDau = false;
                return ketQua;
            } catch (err) {
                if (daBatDau) {
                    try { await giaoDich.chayLenhSQL('ROLLBACK'); } catch (rollbackError) { console.error('Lỗi hoàn tác giao dịch đặt hàng:', rollbackError); }
                }
                throw err;
            } finally {
                await new Promise((resolve, reject) => connection.close(err => err ? reject(err) : resolve()));
            }
        } finally {
            tiepTuc();
        }
    }

    // --- HÀM LẤY THỜI GIAN HIỆN TẠI CHUẨN YYYY-MM-DD HH:mm:ss ---
    layThoiGianHienTai() {
        const d = new Date();
        const pad = (n) => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
    }

    // --- 3 HÀM NỀN TẢNG CHẠY CÂU LỆNH SQL TRONG SQLITE ---
    chayLenhSQL(sql, thamSo = []) {
        return new Promise((resolve, reject) => {
            this.db.run(sql, thamSo, function (err) {
                if (err) reject(err);
                else resolve({ lastID: this.lastID, changes: this.changes });
            });
        });
    }

    layDanhSachSQL(sql, thamSo = []) {
        return new Promise((resolve, reject) => {
            this.db.all(sql, thamSo, (err, rows) => {
                if (err) reject(err);
                else resolve(rows);
            });
        });
    }

    layMotDongSQL(sql, thamSo = []) {
        return new Promise((resolve, reject) => {
            this.db.get(sql, thamSo, (err, row) => {
                if (err) reject(err);
                else resolve(row);
            });
        });
    }

    // ==================================================================================
    // 1. QUẢN LÝ TÀI KHOẢN & VAI TRÒ (BẢNG users, roles)
    // ==================================================================================

    layDanhSachVaiTro() {
        return this.layDanhSachSQL("SELECT * FROM roles ORDER BY role_id ASC");
    }

    async kiemTraDangNhap(tenDangNhap, matKhau) {
        const sql = `
            SELECT user_id, username, password, full_name, COALESCE(email, '') AS email,
                   phone, COALESCE(address, '') AS address,
                   COALESCE(NULLIF(tax_code, ''), printf('8012345%03d', user_id)) AS tax_code,
                   role
            FROM users
            WHERE username = ?`;
        const row = await this.layMotDongSQL(sql, [tenDangNhap]);
        if (!row || !verifyPassword(matKhau, row.password)) return null;
        // Tự động nâng cấp mật khẩu cũ chưa băm sang chuẩn scrypt
        if (!isHashedPassword(row.password)) {
            await this.doiMatKhauTaiKhoan(row.user_id, hashPassword(matKhau));
        }
        const { password, ...userSafe } = row;
        return userSafe;
    }

    layTaiKhoanTheoTen(tenDangNhap) {
        return this.layMotDongSQL("SELECT * FROM users WHERE username = ?", [tenDangNhap]);
    }

    layTaiKhoanTheoMa(maNguoiDung) {
        return this.layMotDongSQL(
            "SELECT *, COALESCE(NULLIF(tax_code, ''), printf('8012345%03d', user_id)) AS tax_code FROM users WHERE user_id = ?",
            [maNguoiDung]
        );
    }

    layDanhSachTaiKhoan() {
        const sql = `
            SELECT user_id, username, full_name, COALESCE(email, '') AS email,
                   phone, COALESCE(address, '') AS address,
                   COALESCE(NULLIF(tax_code, ''), printf('8012345%03d', user_id)) AS tax_code,
                   role, created_at
            FROM users
            ORDER BY user_id DESC`;
        return this.layDanhSachSQL(sql);
    }

    themTaiKhoanMoi(tenDangNhap, matKhau, hoTen, email, sdt, vaiTro, diaChi = '', maSoThue = '') {
        const bayGio = this.layThoiGianHienTai();
        const mst = String(maSoThue || '').trim() || (vaiTro === 'Admin' ? '0316889922' : ('80' + String(Date.now()).slice(-8)));
        const sql = `
            INSERT INTO users (username, password, full_name, email, phone, address, tax_code, role, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`;
        return this.chayLenhSQL(sql, [tenDangNhap, matKhau, hoTen, email || '', sdt, diaChi || '', mst, vaiTro, bayGio]);
    }

    capNhatHoSoTaiKhoan(maNguoiDung, hoTen, sdt, email = '', maSoThue = null) {
        if (maSoThue !== null && maSoThue !== undefined) {
            return this.chayLenhSQL(
                "UPDATE users SET full_name = ?, phone = ?, email = ?, tax_code = ? WHERE user_id = ?",
                [hoTen, sdt, email, String(maSoThue).trim(), maNguoiDung]
            );
        }
        return this.chayLenhSQL(
            "UPDATE users SET full_name = ?, phone = ?, email = ? WHERE user_id = ?",
            [hoTen, sdt, email, maNguoiDung]
        );
    }

    doiMatKhauTaiKhoan(maNguoiDung, matKhauMoi) {
        return this.chayLenhSQL("UPDATE users SET password = ? WHERE user_id = ?", [matKhauMoi, maNguoiDung]);
    }

    xoaTaiKhoan(maNguoiDung) {
        return this.chayLenhSQL("DELETE FROM users WHERE user_id = ?", [maNguoiDung]);
    }

    // ==================================================================================
    // 2. QUẢN LÝ SẢN PHẨM & CẬP NHẬT TỒN KHO 2 CHIỀU (BẢNG products)
    // ==================================================================================

    layDanhSachSanPham() {
        return this.layDanhSachSQL("SELECT * FROM products ORDER BY product_id DESC");
    }

    laySanPhamTheoMa(maSP) {
        return this.layMotDongSQL("SELECT * FROM products WHERE product_id = ?", [maSP]);
    }

    themSanPhamMoi(tenSP, danhMuc, giaBan, tonKho, nhaCungCap, hinhAnh = null, moTa = null, thuongHieu = '', baoHanhThang = 12) {
        const sql = `
            INSERT INTO products (product_name, category, brand, price, stock_quantity, supplier_name, warranty_months, image_url, description)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`;
        return this.chayLenhSQL(sql, [tenSP, danhMuc, thuongHieu, giaBan, tonKho, nhaCungCap, baoHanhThang, hinhAnh, moTa]);
    }

    capNhatSanPham(maSP, tenSP, danhMuc, giaBan, tonKho, nhaCungCap, hinhAnh, moTa, thuongHieu = '', baoHanhThang = 12) {
        const sql = `
            UPDATE products
            SET product_name = ?, category = ?, brand = ?, price = ?, stock_quantity = ?,
                supplier_name = ?, warranty_months = ?, image_url = ?, description = ?
            WHERE product_id = ?`;
        return this.chayLenhSQL(sql, [tenSP, danhMuc, thuongHieu, giaBan, tonKho, nhaCungCap, baoHanhThang, hinhAnh, moTa, maSP]);
    }

    xoaSanPham(maSP) {
        return this.chayLenhSQL("DELETE FROM products WHERE product_id = ?", [maSP]);
    }

    async xoaDuLieuPhuSanPham(maSP) {
        await this.chayLenhSQL("DELETE FROM cart_items WHERE product_id = ?", [maSP]);
        await this.chayLenhSQL("DELETE FROM wishlist WHERE product_id = ?", [maSP]);
        await this.chayLenhSQL("DELETE FROM promotion_details WHERE product_id = ?", [maSP]);
        await this.chayLenhSQL("DELETE FROM product_reviews WHERE product_id = ?", [maSP]);
    }

    /** [NHẬP HÀNG -> CỘNG TỒN KHO + CẬP NHẬT GIÁ BÁN] */
    congTonKhoVaGiaKhiNhapHang(maSP, soLuongNhap, giaBanMoi = null) {
        if (giaBanMoi !== null && Number(giaBanMoi) > 0) {
            return this.chayLenhSQL(
                "UPDATE products SET stock_quantity = stock_quantity + ?, price = ? WHERE product_id = ?",
                [soLuongNhap, Number(giaBanMoi), maSP]
            );
        }
        return this.chayLenhSQL(
            "UPDATE products SET stock_quantity = stock_quantity + ? WHERE product_id = ?",
            [soLuongNhap, maSP]
        );
    }

    /** [BÁN HÀNG -> TRỪ TỒN KHO (-SL)] */
    truTonKhoKhiBanHang(maSP, soLuongBan) {
        return this.chayLenhSQL(
            "UPDATE products SET stock_quantity = stock_quantity - ? WHERE product_id = ? AND stock_quantity >= ?",
            [soLuongBan, maSP, soLuongBan]
        );
    }

    /** [HỦY ĐƠN -> HOÀN LẠI TỒN KHO (+SL)] */
    hoanTonKhoTheoMaSP(maSP, soLuong) {
        return this.chayLenhSQL(
            "UPDATE products SET stock_quantity = stock_quantity + ? WHERE product_id = ?",
            [soLuong, maSP]
        );
    }

    hoanTonKhoTheoTenSP(tenSP, soLuong) {
        return this.chayLenhSQL(
            "UPDATE products SET stock_quantity = stock_quantity + ? WHERE product_name = ?",
            [soLuong, tenSP]
        );
    }

    /** [KIỂM TRA RÀNG BUỘC KHÓA NGOẠI TRƯỚC KHI XÓA] */
    async demSanPhamDaSuDung(maSP) {
        const r1 = await this.layMotDongSQL("SELECT COUNT(*) AS cnt FROM order_details WHERE product_id = ?", [maSP]);
        const r2 = await this.layMotDongSQL("SELECT COUNT(*) AS cnt FROM import_details WHERE product_id = ?", [maSP]);
        return (r1?.cnt || 0) + (r2?.cnt || 0);
    }

    async demSanPhamTheoNhaCungCap(maNCC) {
        const sup = await this.layMotDongSQL("SELECT supplier_name FROM suppliers WHERE supplier_id = ?", [maNCC]);
        if (!sup) return 0;
        const r = await this.layMotDongSQL(
            "SELECT COUNT(*) AS cnt FROM products WHERE supplier_id = ? OR supplier_name = ?",
            [maNCC, sup.supplier_name]
        );
        return r?.cnt || 0;
    }

    async demHoaDonTheoKhachHang(maKH) {
        const r = await this.layMotDongSQL("SELECT COUNT(*) AS cnt FROM orders WHERE user_id = ?", [maKH]);
        return r?.cnt || 0;
    }

    async demChungTuTheoNhanVien(maNV) {
        const r1 = await this.layMotDongSQL("SELECT COUNT(*) AS cnt FROM orders WHERE employee_id = ?", [maNV]);
        const r2 = await this.layMotDongSQL("SELECT COUNT(*) AS cnt FROM import_receipts WHERE employee_id = ?", [maNV]);
        return (r1?.cnt || 0) + (r2?.cnt || 0);
    }

    // ==================================================================================
    // 3. QUẢN LÝ PHIẾU NHẬP KHO & CHI TIẾT NHẬP (BẢNG import_receipts, import_details)
    //    Liên kết trực tiếp: import_receipts -> import_details -> products -> suppliers
    // ==================================================================================

    layDanhSachPhieuNhapKho() {
        const sql = `
            SELECT ir.*, COALESCE(e.full_name, 'Phạm Thu Trang') AS employee_name
            FROM import_receipts ir
            LEFT JOIN employees e ON ir.employee_id = e.employee_id
            ORDER BY ir.receipt_id DESC`;
        return this.layDanhSachSQL(sql);
    }

    layChiTietTatCaPhieuNhap() {
        return this.layDanhSachSQL("SELECT * FROM import_details ORDER BY import_detail_id DESC");
    }

    /** [LƯU PHIẾU NHẬP KHO MASTER + CHI TIẾT PHIẾU NHẬP SUBFORM] */
    async taoPhieuNhapKhoVaChiTiet(tenNCC, tenSP, soLuong, giaNhap, tongChi, maSP = 0, maNV = 2) {
        const bayGio = this.layThoiGianHienTai();
        const ncc = await this.layMotDongSQL("SELECT supplier_id FROM suppliers WHERE supplier_name = ?", [tenNCC]);
        const maNCC = ncc ? ncc.supplier_id : 1;

        const sqlMaster = `
            INSERT INTO import_receipts (supplier_id, employee_id, product_id, supplier_name, product_name, quantity, import_price, total_cost, import_date)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`;
        const kq = await this.chayLenhSQL(sqlMaster, [maNCC, maNV || 2, maSP || 0, tenNCC, tenSP, soLuong, giaNhap, tongChi, bayGio]);

        if (kq && kq.lastID) {
            await this.chayLenhSQL(
                "INSERT INTO import_details (receipt_id, product_id, product_name, quantity, import_price, line_total) VALUES (?, ?, ?, ?, ?, ?)",
                [kq.lastID, maSP || 0, tenSP, soLuong, giaNhap, tongChi]
            );
        }
        return kq;
    }

    /** [LƯU PHIẾU NHẬP KHO NHIỀU SẢN PHẨM (1 MASTER -> N CHI TIẾT SUBFORM TRONG 1 GIAO DỊCH)] */
    async taoPhieuNhapNhieuSanPham(maNV = 2, dsMonNhap = []) {
        const bayGio = this.layThoiGianHienTai();
        const dau = dsMonNhap[0];
        const dsTenNCC = [...new Set(dsMonNhap.map(m => m.supplier_name).filter(Boolean))];
        const tenNCC = dsTenNCC.join(', ') || 'Apple Việt Nam';
        const ncc = await this.layMotDongSQL("SELECT supplier_id FROM suppliers WHERE supplier_name = ?", [dau.supplier_name]);
        const maNCC = ncc ? ncc.supplier_id : 1;
        const tongSL = dsMonNhap.reduce((s, m) => s + Number(m.quantity), 0);
        const tongChi = dsMonNhap.reduce((s, m) => s + Number(m.line_total), 0);
        const donGiaTB = tongSL > 0 ? Math.round(tongChi / tongSL) : 0;
        const tenSPTomTat = dsMonNhap.length === 1
            ? dau.product_name
            : `${dau.product_name} (+${dsMonNhap.length - 1} SP khác)`;

        const sqlMaster = `
            INSERT INTO import_receipts (supplier_id, employee_id, product_id, supplier_name, product_name, quantity, import_price, total_cost, import_date)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`;
        const kq = await this.chayLenhSQL(sqlMaster, [maNCC, maNV || 2, dau.product_id || 0, tenNCC, tenSPTomTat, tongSL, donGiaTB, tongChi, bayGio]);

        if (kq && kq.lastID) {
            for (const m of dsMonNhap) {
                await this.chayLenhSQL(
                    "INSERT INTO import_details (receipt_id, product_id, product_name, quantity, import_price, line_total) VALUES (?, ?, ?, ?, ?, ?)",
                    [kq.lastID, m.product_id, m.product_name, m.quantity, m.import_price, m.line_total]
                );
            }
        }
        return { lastID: kq?.lastID || 0, totalCost: tongChi, totalQty: tongSL, itemCount: dsMonNhap.length };
    }

    // ==================================================================================
    // 4. QUẢN LÝ HÓA ĐƠN & CHI TIẾT HÓA ĐƠN (BẢNG orders, order_details, invoices)
    // ==================================================================================

    layDanhSachHoaDon() {
        const sql = `
            SELECT o.*,
                   COALESCE(NULLIF(u.tax_code, ''), NULLIF(i.tax_code, ''), 'Khách lẻ (Cá nhân)') AS tax_code,
                   '0316889922' AS store_tax_code,
                   COALESCE(i.payment_status, 'Chờ xử lý') AS invoice_payment_status,
                   COALESCE(e.full_name, 'Trần Ngọc Anh') AS employee_name,
                   COALESCE(u.phone, '') AS user_phone
            FROM orders o
            LEFT JOIN invoices i ON o.order_id = i.order_id
            LEFT JOIN employees e ON o.employee_id = e.employee_id
            LEFT JOIN users u ON o.user_id = u.user_id
            ORDER BY o.order_id DESC`;
        return this.layDanhSachSQL(sql);
    }

    layHoaDonTheoMa(maHD) {
        return this.layMotDongSQL("SELECT * FROM orders WHERE order_id = ?", [maHD]);
    }

    async kiemTraMaHoaDonTonTai(maHoaDon) {
        const r = await this.layMotDongSQL("SELECT 1 AS ok FROM orders WHERE invoice_code = ?", [maHoaDon]);
        return Boolean(r);
    }

    layChiTietTatCaHoaDon() {
        return this.layDanhSachSQL("SELECT * FROM order_details ORDER BY detail_id DESC");
    }

    layChiTietHoaDonTheoMa(maHD) {
        return this.layDanhSachSQL("SELECT * FROM order_details WHERE order_id = ?", [maHD]);
    }

    layDanhSachHoaDonVAT() {
        return this.layDanhSachSQL("SELECT * FROM invoices ORDER BY invoice_id DESC");
    }

    taoHoaDonMoi(maHoaDon, maKH, tenKhach, diaChiGiao, tomTatMon, tienGoc, tienGiamVoucher, thucThu, phuongThucTT, trangThai = 'Chờ xác nhận', maVoucher = '', maNV = 3) {
        const bayGio = this.layThoiGianHienTai();
        const sql = `
            INSERT INTO orders (invoice_code, user_id, employee_id, customer_name, shipping_address, items_summary, total_amount, discount_amount, final_amount, payment_method, status, promo_code, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
        return this.chayLenhSQL(sql, [maHoaDon, maKH, maNV || 3, tenKhach, diaChiGiao, tomTatMon, tienGoc, tienGiamVoucher, thucThu, phuongThucTT, trangThai, maVoucher || '', bayGio]);
    }

    themChiTietHoaDon(maHD, maSP, tenSP, soLuong, donGia, thanhTien) {
        return this.chayLenhSQL(
            "INSERT INTO order_details (order_id, product_id, product_name, quantity, unit_price, line_total) VALUES (?, ?, ?, ?, ?, ?)",
            [maHD, maSP, tenSP, soLuong, donGia, thanhTien]
        );
    }

    taoHoaDonVAT(maHD, maHoaDon, trangThaiTT = 'Chờ xử lý', maKH = 0, maNV = 3, maSoThueKhach = '') {
        const bayGio = this.layThoiGianHienTai();
        const mstKhach = String(maSoThueKhach || '').trim() || (Number(maKH) > 0 ? `8012345${String(maKH).padStart(3, '0')}` : 'Khách lẻ (Cá nhân)');
        return this.chayLenhSQL(
            "INSERT INTO invoices (order_id, user_id, employee_id, invoice_code, tax_code, issued_date, issued_by, payment_status) VALUES (?, ?, ?, ?, ?, ?, 'Hệ thống Điện Máy Việt', ?)",
            [maHD, maKH || 0, maNV || 3, maHoaDon, mstKhach, bayGio, trangThaiTT]
        );
    }

    async capNhatTrangThaiHoaDon(maHD, trangThaiMoi, maNV = null) {
        const trangThaiVAT = trangThaiMoi === 'Hoàn thành' ? 'Đã quyết toán' : (trangThaiMoi === 'Đã hủy' ? 'Đã hủy' : 'Đã xác nhận');
        await this.chayLenhSQL("UPDATE invoices SET payment_status = ? WHERE order_id = ?", [trangThaiVAT, maHD]);
        if (maNV) {
            return this.chayLenhSQL("UPDATE orders SET status = ?, employee_id = ? WHERE order_id = ?", [trangThaiMoi, maNV, maHD]);
        }
        return this.chayLenhSQL("UPDATE orders SET status = ? WHERE order_id = ?", [trangThaiMoi, maHD]);
    }

    /** [CẬP NHẬT TRẠNG THÁI CÓ ĐIỀU KIỆN NGUYÊN TỬ]: Chỉ đổi khi trạng thái cũ còn khớp -> chống hủy trùng / hoàn kho 2 lần */
    async capNhatTrangThaiHoaDonCoDieuKien(maHD, trangThaiCu, trangThaiMoi, maNV = null) {
        const kq = maNV
            ? await this.chayLenhSQL(
                "UPDATE orders SET status = ?, employee_id = ? WHERE order_id = ? AND status = ?",
                [trangThaiMoi, maNV, maHD, trangThaiCu]
            )
            : await this.chayLenhSQL(
                "UPDATE orders SET status = ? WHERE order_id = ? AND status = ?",
                [trangThaiMoi, maHD, trangThaiCu]
            );
        if (kq && kq.changes === 1) {
            const trangThaiVAT = trangThaiMoi === 'Hoàn thành' ? 'Đã quyết toán' : (trangThaiMoi === 'Đã hủy' ? 'Đã hủy' : 'Đã xác nhận');
            await this.chayLenhSQL("UPDATE invoices SET payment_status = ? WHERE order_id = ?", [trangThaiVAT, maHD]);
        }
        return kq;
    }

    layHoaDonKhachVangLai(danhSachMaHD = [], sdt = '') {
        const dsMa = Array.isArray(danhSachMaHD) ? danhSachMaHD.filter(Boolean).map(c => String(c).trim()) : [];
        const sdtSach = String(sdt || '').trim();
        const dieuKien = [];
        const thamSo = [];
        if (dsMa.length > 0) {
            dieuKien.push(`o.invoice_code IN (${dsMa.map(() => '?').join(',')})`);
            thamSo.push(...dsMa);
        }
        if (sdtSach.length >= 6) {
            dieuKien.push("(o.customer_name LIKE ? OR o.shipping_address LIKE ?)");
            thamSo.push(`%${sdtSach}%`, `%${sdtSach}%`);
        }
        if (dieuKien.length === 0) return Promise.resolve([]);
        const sql = `
            SELECT o.*, COALESCE(NULLIF(i.tax_code, ''), 'Khách lẻ (Cá nhân)') AS tax_code,
                   '0316889922' AS store_tax_code,
                   COALESCE(i.payment_status, 'Chờ xử lý') AS invoice_payment_status
            FROM orders o
            LEFT JOIN invoices i ON o.order_id = i.order_id
            WHERE o.user_id = 0 AND (${dieuKien.join(' OR ')})
            ORDER BY o.order_id DESC`;
        return this.layDanhSachSQL(sql, thamSo);
    }

    // ==================================================================================
    // 5. GIỎ HÀNG & YÊU THÍCH (BẢNG cart_items, wishlist)
    // ==================================================================================

    layGioHangTheoKhach(maKH) {
        const sql = `
            SELECT c.cart_id, c.product_id, c.quantity, p.product_name, p.price, p.stock_quantity, p.category, p.image_url
            FROM cart_items c
            JOIN products p ON c.product_id = p.product_id
            WHERE c.user_id = ?`;
        return this.layDanhSachSQL(sql, [maKH]);
    }

    layMotMonTrongGio(maKH, maSP) {
        return this.layMotDongSQL("SELECT * FROM cart_items WHERE user_id = ? AND product_id = ?", [maKH, maSP]);
    }

    layMonGioTheoCartId(maGio) {
        const sql = `
            SELECT c.cart_id, c.user_id, c.product_id, c.quantity, p.product_name, p.price, p.stock_quantity
            FROM cart_items c
            JOIN products p ON c.product_id = p.product_id
            WHERE c.cart_id = ?`;
        return this.layMotDongSQL(sql, [maGio]);
    }

    themVaoGioHang(maKH, maSP, soLuong) {
        return this.chayLenhSQL("INSERT INTO cart_items (user_id, product_id, quantity) VALUES (?, ?, ?)", [maKH, maSP, soLuong]);
    }

    capNhatSoLuongGioHang(maGio, soLuong) {
        return this.chayLenhSQL("UPDATE cart_items SET quantity = ? WHERE cart_id = ?", [soLuong, maGio]);
    }

    xoaMonKhoiGioHang(maGio) {
        return this.chayLenhSQL("DELETE FROM cart_items WHERE cart_id = ?", [maGio]);
    }

    xoaToanBoGioHang(maKH) {
        return this.chayLenhSQL("DELETE FROM cart_items WHERE user_id = ?", [maKH]);
    }

    xoaNhieuMonTrongGio(maKH, danhSachMaGio) {
        if (!Array.isArray(danhSachMaGio) || danhSachMaGio.length === 0) return Promise.resolve({ changes: 0 });
        const dauHoi = danhSachMaGio.map(() => '?').join(',');
        return this.chayLenhSQL(`DELETE FROM cart_items WHERE user_id = ? AND cart_id IN (${dauHoi})`, [maKH, ...danhSachMaGio]);
    }

    layDanhSachYeuThich(maKH) {
        return this.layDanhSachSQL("SELECT wishlist_id, product_id, created_at FROM wishlist WHERE user_id = ? ORDER BY wishlist_id DESC", [maKH]);
    }

    async batTatSanPhamYeuThich(maKH, maSP) {
        const daCo = await this.layMotDongSQL("SELECT wishlist_id FROM wishlist WHERE user_id = ? AND product_id = ?", [maKH, maSP]);
        if (daCo) {
            await this.chayLenhSQL("DELETE FROM wishlist WHERE wishlist_id = ?", [daCo.wishlist_id]);
            return { added: false };
        }
        await this.chayLenhSQL("INSERT INTO wishlist (user_id, product_id, created_at) VALUES (?, ?, ?)", [maKH, maSP, this.layThoiGianHienTai()]);
        return { added: true };
    }

    // ==================================================================================
    // 6. SỔ ĐỊA CHỈ & NHÀ CUNG CẤP (BẢNG customer_addresses, suppliers)
    // ==================================================================================

    layDiaChiTheoKhach(maKH) {
        return this.layDanhSachSQL("SELECT * FROM customer_addresses WHERE user_id = ? ORDER BY is_default DESC, address_id DESC", [maKH]);
    }

    layTatCaDiaChiKemTaiKhoan() {
        const sql = `
            SELECT a.*, u.username
            FROM customer_addresses a
            LEFT JOIN users u ON a.user_id = u.user_id
            ORDER BY a.address_id DESC`;
        return this.layDanhSachSQL(sql);
    }

    themDiaChiMoi(maKH, tenNguoiNhan, sdt, diaChiGiao, nhan = 'Nhà riêng') {
        return this.chayLenhSQL(
            "INSERT INTO customer_addresses (user_id, recipient_name, phone, shipping_address, label) VALUES (?, ?, ?, ?, ?)",
            [maKH, tenNguoiNhan, sdt, diaChiGiao, nhan]
        );
    }

    xoaDiaChi(maDiaChi, maKH = null) {
        if (maKH) return this.chayLenhSQL("DELETE FROM customer_addresses WHERE address_id = ? AND user_id = ?", [maDiaChi, maKH]);
        return this.chayLenhSQL("DELETE FROM customer_addresses WHERE address_id = ?", [maDiaChi]);
    }

    layDanhSachNhaCungCap() {
        return this.layDanhSachSQL("SELECT * FROM suppliers ORDER BY supplier_id DESC");
    }

    layNhaCungCapTheoTen(tenNCC) {
        return this.layMotDongSQL("SELECT * FROM suppliers WHERE LOWER(supplier_name) = LOWER(?)", [tenNCC]);
    }

    themNhaCungCap(tenNCC, sdt, diaChi, email = '') {
        return this.chayLenhSQL("INSERT INTO suppliers (supplier_name, phone, email, address) VALUES (?, ?, ?, ?)", [tenNCC, sdt, email, diaChi]);
    }

    xoaNhaCungCap(maNCC) {
        return this.chayLenhSQL("DELETE FROM suppliers WHERE supplier_id = ?", [maNCC]);
    }

    // ==================================================================================
    // 7. CHƯƠNG TRÌNH KHUYẾN MÃI LỚN & 3 KIỂU VOUCHER (promotion_campaigns -> promotions -> promotion_details)
    // ==================================================================================

    layDanhSachChuongTrinhKM() {
        const sql = `
            SELECT
                c.campaign_id, c.campaign_code, c.campaign_name,
                c.start_date, c.end_date, c.status, c.description,
                COUNT(DISTINCT p.promo_code) AS promo_count,
                COUNT(DISTINCT CASE WHEN o.status != 'Đã hủy' THEN o.order_id END) AS used_order_count,
                COALESCE(SUM(CASE WHEN o.status != 'Đã hủy' THEN o.discount_amount ELSE 0 END), 0) AS total_discount_given
            FROM promotion_campaigns c
            LEFT JOIN promotions p ON c.campaign_id = p.campaign_id
            LEFT JOIN orders o ON UPPER(o.promo_code) = UPPER(p.promo_code)
            GROUP BY c.campaign_id
            ORDER BY c.campaign_id ASC`;
        return this.layDanhSachSQL(sql);
    }

    layChuongTrinhKMDangDienRa() {
        return this.layDanhSachSQL("SELECT * FROM promotion_campaigns WHERE status = 'Đang diễn ra' AND date(start_date) <= date('now', 'localtime') AND date(end_date) >= date('now', 'localtime') ORDER BY campaign_id ASC");
    }

    layChuongTrinhKMTheoMa(maCTKM) {
        return this.layMotDongSQL("SELECT * FROM promotion_campaigns WHERE UPPER(campaign_code) = UPPER(?)", [maCTKM]);
    }

    luuChuongTrinhKM(idCTKM, maCTKM, tenCTKM, ngayBatDau, ngayKetThuc, trangThai, moTa) {
        if (idCTKM && Number(idCTKM) > 0) {
            return this.chayLenhSQL(
                "UPDATE promotion_campaigns SET campaign_code = ?, campaign_name = ?, start_date = ?, end_date = ?, status = ?, description = ? WHERE campaign_id = ?",
                [maCTKM, tenCTKM, ngayBatDau, ngayKetThuc, trangThai, moTa, Number(idCTKM)]
            );
        }
        return this.chayLenhSQL(
            "INSERT INTO promotion_campaigns (campaign_code, campaign_name, start_date, end_date, status, description) VALUES (?, ?, ?, ?, ?, ?)",
            [maCTKM, tenCTKM, ngayBatDau, ngayKetThuc, trangThai, moTa]
        );
    }

    xoaChuongTrinhKM(idCTKM) {
        return this.chayLenhSQL("DELETE FROM promotion_campaigns WHERE campaign_id = ?", [idCTKM]);
    }

    layDanhSachMaKhuyenMai() {
        const sql = `
            SELECT p.*,
                   COALESCE(p.campaign_id, 1) AS campaign_id,
                   COALESCE(c.campaign_name, 'Chương trình mặc định') AS campaign_name,
                   COALESCE(c.campaign_code, 'CTKM-DEFAULT') AS campaign_code,
                   COALESCE(p.min_order_value, 0) AS min_order_value,
                   COALESCE(p.min_qty, 1) AS min_qty,
                   COALESCE(p.condition_type, 'NONE') AS condition_type,
                   COALESCE(NULLIF(p.promo_type, ''), CASE WHEN COALESCE(p.min_order_value, 0) > 0 THEN 'ORDER_TOTAL' ELSE 'NO_CONDITION' END) AS promo_type,
                   COALESCE(p.target_category, '') AS target_category,
                   COALESCE(p.target_product_id, 0) AS target_product_id,
                   COALESCE(p.target_product_name, '') AS target_product_name,
                   COUNT(DISTINCT CASE WHEN o.status != 'Đã hủy' THEN o.order_id END) AS used_order_count,
                   COALESCE(SUM(CASE WHEN o.status != 'Đã hủy' THEN o.discount_amount ELSE 0 END), 0) AS total_discount_given
            FROM promotions p
            LEFT JOIN promotion_campaigns c ON COALESCE(p.campaign_id, 1) = c.campaign_id
            LEFT JOIN orders o ON UPPER(o.promo_code) = UPPER(p.promo_code)
            GROUP BY p.promo_code
            ORDER BY p.campaign_id ASC, p.promo_type ASC, p.min_order_value ASC, p.discount_percent DESC`;
        return this.layDanhSachSQL(sql);
    }

    /** [ĐỒNG BỘ 100% ADMIN -> WEB & APP: Chỉ lấy Voucher thuộc Chương trình Đang diễn ra] */
    layMaKhuyenMaiChoKhachHang() {
        const sql = `
            SELECT p.*,
                   c.campaign_code, c.campaign_name,
                   c.start_date AS campaign_start_date, c.end_date AS campaign_end_date, c.status AS campaign_status,
                   COALESCE(p.min_order_value, 0) AS min_order_value,
                   COALESCE(p.min_qty, 1) AS min_qty,
                   COALESCE(p.condition_type, 'NONE') AS condition_type,
                   COALESCE(NULLIF(p.promo_type, ''), CASE WHEN COALESCE(p.min_order_value, 0) > 0 THEN 'ORDER_TOTAL' ELSE 'NO_CONDITION' END) AS promo_type,
                   COALESCE(p.target_category, '') AS target_category,
                   COALESCE(p.target_product_id, 0) AS target_product_id,
                   COALESCE(p.target_product_name, '') AS target_product_name,
                   (SELECT COUNT(*) FROM orders o WHERE UPPER(COALESCE(o.promo_code, '')) = UPPER(p.promo_code) AND o.status != 'Đã hủy') AS used_order_count
            FROM promotions p
            INNER JOIN promotion_campaigns c ON p.campaign_id = c.campaign_id
            WHERE c.status = 'Đang diễn ra'
              AND date(c.start_date) <= date('now', 'localtime')
              AND date(c.end_date) >= date('now', 'localtime')
            ORDER BY p.campaign_id ASC,
                     CASE p.promo_type WHEN 'ORDER_TOTAL' THEN 1 WHEN 'PRODUCT' THEN 2 ELSE 3 END ASC,
                     p.min_order_value ASC, p.discount_percent DESC`;
        return this.layDanhSachSQL(sql);
    }

    layMaKhuyenMaiTheoCode(maCode) {
        const sql = `
            SELECT p.*, COALESCE(p.campaign_id, 1) AS campaign_id,
                   COALESCE(c.campaign_name, '') AS campaign_name,
                   c.status AS campaign_status,
                   CASE WHEN date(c.start_date) <= date('now', 'localtime')
                          AND date(c.end_date) >= date('now', 'localtime') THEN 1 ELSE 0 END AS campaign_in_date,
                   COALESCE(p.min_order_value, 0) AS min_order_value,
                   COALESCE(p.min_qty, 1) AS min_qty,
                   COALESCE(p.condition_type, 'NONE') AS condition_type,
                   COALESCE(NULLIF(p.promo_type, ''), CASE WHEN COALESCE(p.min_order_value, 0) > 0 THEN 'ORDER_TOTAL' ELSE 'NO_CONDITION' END) AS promo_type,
                   COALESCE(p.target_category, '') AS target_category,
                   COALESCE(p.target_product_id, 0) AS target_product_id,
                   COALESCE(p.target_product_name, '') AS target_product_name
            FROM promotions p
            LEFT JOIN promotion_campaigns c ON p.campaign_id = c.campaign_id
            WHERE UPPER(p.promo_code) = UPPER(?)`;
        return this.layMotDongSQL(sql, [maCode]);
    }

    async demLuotDungVoucher(maCode) {
        const r = await this.layMotDongSQL(
            "SELECT COUNT(*) AS cnt FROM orders WHERE UPPER(COALESCE(promo_code, '')) = UPPER(?) AND status != 'Đã hủy'",
            [maCode]
        );
        return Number(r?.cnt || 0);
    }

    async demLuotDungVoucherTheoKhach(maCode, maKH) {
        const r = await this.layMotDongSQL(
            "SELECT COUNT(*) AS cnt FROM orders WHERE UPPER(COALESCE(promo_code, '')) = UPPER(?) AND user_id = ? AND status != 'Đã hủy'",
            [maCode, Number(maKH)]
        );
        return Number(r?.cnt || 0);
    }

    luuMaKhuyenMai(maCode, phanTramGiam, moTa, donToiThieu = 0, loaiDieuKien = 'NONE', kieuKM = 'NO_CONDITION', danhMucApDung = '', maSPApDung = 0, tenSPApDung = '', slToiThieu = 1, idCTKM = 1, gioiHanLuot = 0, giamToiDa = 0, gioiHanMoiKhach = 0) {
        const sql = `
            INSERT INTO promotions
            (promo_code, campaign_id, discount_percent, description, min_order_value, min_qty, condition_type, promo_type, target_category, target_product_id, target_product_name, usage_limit, max_discount_amount, per_user_limit)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(promo_code) DO UPDATE SET
                campaign_id = excluded.campaign_id,
                discount_percent = excluded.discount_percent,
                description = excluded.description,
                min_order_value = excluded.min_order_value,
                min_qty = excluded.min_qty,
                condition_type = excluded.condition_type,
                promo_type = excluded.promo_type,
                target_category = excluded.target_category,
                target_product_id = excluded.target_product_id,
                target_product_name = excluded.target_product_name,
                usage_limit = excluded.usage_limit,
                max_discount_amount = excluded.max_discount_amount,
                per_user_limit = excluded.per_user_limit`;
        return this.chayLenhSQL(sql, [maCode, Number(idCTKM) || 1, phanTramGiam, moTa, donToiThieu, slToiThieu || 1, loaiDieuKien, kieuKM, danhMucApDung, maSPApDung, tenSPApDung, Math.max(0, Number(gioiHanLuot) || 0), Math.max(0, Number(giamToiDa) || 0), Math.max(0, Number(gioiHanMoiKhach) || 0)]);
    }

    async xoaMaKhuyenMai(maCode) {
        await this.chayLenhSQL("DELETE FROM promotion_details WHERE promo_code = ?", [maCode]);
        return this.chayLenhSQL("DELETE FROM promotions WHERE promo_code = ?", [maCode]);
    }

    layTatCaChiTietKhuyenMai() {
        return this.layDanhSachSQL("SELECT * FROM promotion_details ORDER BY promo_detail_id DESC");
    }

    layChiTietKhuyenMaiTheoCode(maCode) {
        return this.layDanhSachSQL("SELECT * FROM promotion_details WHERE promo_code = ? ORDER BY promo_detail_id DESC", [maCode]);
    }

    themChiTietKhuyenMai(maCode, maSP, tenSP, slToiThieu = 1, phanTramGiam = 10, ghiChu = '') {
        return this.chayLenhSQL(
            "INSERT INTO promotion_details (promo_code, product_id, product_name, min_qty, discount_percent, note) VALUES (?, ?, ?, ?, ?, ?)",
            [maCode, maSP, tenSP, slToiThieu, phanTramGiam, ghiChu]
        );
    }

    xoaChiTietKhuyenMai(maChiTiet) {
        return this.chayLenhSQL("DELETE FROM promotion_details WHERE promo_detail_id = ?", [maChiTiet]);
    }

    // ==================================================================================
    // 8. NHÂN VIÊN, THÔNG BÁO & ĐÁNH GIÁ (employees, notifications, product_reviews)
    // ==================================================================================

    layDanhSachNhanVien() {
        return this.layDanhSachSQL("SELECT * FROM employees ORDER BY employee_id DESC");
    }

    themNhanVienMoi(hoTen, chucVu, sdt, luong, boPhan = 'Bán hàng', email = '') {
        const ngayVaoLam = this.layThoiGianHienTai().substring(0, 10);
        return this.chayLenhSQL(
            "INSERT INTO employees (full_name, position, department, phone, email, salary, hire_date) VALUES (?, ?, ?, ?, ?, ?, ?)",
            [hoTen, chucVu, boPhan, sdt, email, luong, ngayVaoLam]
        );
    }

    xoaNhanVien(maNV) {
        return this.chayLenhSQL("DELETE FROM employees WHERE employee_id = ?", [maNV]);
    }

    async layDanhSachThongBao(vaiTroNhan, maNguoiDung = 0, dsMaDonKhachLe = []) {
        if (vaiTroNhan === 'Admin') {
            return this.layDanhSachSQL("SELECT * FROM notifications WHERE target_role = 'Admin' ORDER BY notif_id DESC LIMIT 30");
        }
        const uid = Number(maNguoiDung || 0);
        if (uid > 0) {
            // Thành viên đã đăng nhập: theo dõi trạng thái đã đọc thông báo chung (user_id=0) RIÊNG theo từng tài khoản
            try {
                return await this.layDanhSachSQL(
                    `SELECT n.notif_id, n.target_role, n.user_id, n.title, n.message, n.order_code, n.created_at,
                            CASE WHEN n.user_id = 0 THEN CASE WHEN nr.notif_id IS NOT NULL THEN 1 ELSE 0 END ELSE n.is_read END AS is_read
                     FROM notifications n
                     LEFT JOIN notification_reads nr ON nr.notif_id = n.notif_id AND nr.user_id = ?
                     WHERE n.target_role = 'Customer' AND (n.user_id = ? OR (n.user_id = 0 AND COALESCE(n.order_code, '') = ''))
                     ORDER BY n.notif_id DESC LIMIT 30`,
                    [uid, uid]
                );
            } catch {
                return this.layDanhSachSQL(
                    "SELECT * FROM notifications WHERE target_role = 'Customer' AND (user_id = ? OR (user_id = 0 AND COALESCE(order_code, '') = '')) ORDER BY notif_id DESC LIMIT 30",
                    [uid]
                );
            }
        }
        // Khách lẻ chưa đăng nhập / vừa đăng xuất: chỉ xem thông báo chung + thông báo thuộc đúng mã đơn đặt ở phiên/thiết bị hiện tại
        const dsMa = Array.isArray(dsMaDonKhachLe) ? dsMaDonKhachLe.map(x => String(x || '').trim()).filter(Boolean) : [];
        if (dsMa.length > 0) {
            const placeholders = dsMa.map(() => '?').join(',');
            return this.layDanhSachSQL(
                `SELECT * FROM notifications WHERE target_role = 'Customer' AND user_id = 0 AND (COALESCE(order_code, '') = '' OR order_code IN (${placeholders})) ORDER BY notif_id DESC LIMIT 30`,
                dsMa
            );
        }
        return this.layDanhSachSQL(
            "SELECT * FROM notifications WHERE target_role = 'Customer' AND user_id = 0 AND COALESCE(order_code, '') = '' ORDER BY notif_id DESC LIMIT 30"
        );
    }

    themThongBaoMoi(vaiTroNhan, maNguoiDung, tieuDe, noiDung, maHoaDon = '') {
        return this.chayLenhSQL(
            "INSERT INTO notifications (target_role, user_id, title, message, order_code, is_read, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)",
            [vaiTroNhan, maNguoiDung, tieuDe, noiDung, maHoaDon, this.layThoiGianHienTai()]
        );
    }

    async danhDauDaDocThongBao(vaiTroNhan, maNguoiDung = 0, dsMaDonKhachLe = []) {
        if (vaiTroNhan === 'Admin') {
            return this.chayLenhSQL("UPDATE notifications SET is_read = 1 WHERE target_role = 'Admin'");
        }
        const uid = Number(maNguoiDung || 0);
        if (uid > 0) {
            // Đánh dấu đã đọc thông báo riêng của khách này + ghi nhận đã đọc thông báo chung vào bảng notification_reads (KHÔNG làm ảnh hưởng khách khác!)
            await this.chayLenhSQL("UPDATE notifications SET is_read = 1 WHERE target_role = 'Customer' AND user_id = ?", [uid]);
            await this.chayLenhSQL(
                `CREATE TABLE IF NOT EXISTS notification_reads (
                    user_id INTEGER NOT NULL,
                    notif_id INTEGER NOT NULL,
                    read_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (user_id, notif_id)
                )`
            );
            return this.chayLenhSQL(
                `INSERT OR IGNORE INTO notification_reads (user_id, notif_id, read_at)
                 SELECT ?, notif_id, ? FROM notifications
                 WHERE target_role = 'Customer' AND user_id = 0 AND COALESCE(order_code, '') = ''`,
                [uid, this.layThoiGianHienTai()]
            );
        }
        // Khách lẻ: chỉ đánh dấu đã đọc các thông báo thuộc mã đơn khách lẻ của phiên đó, tuyệt đối không cập nhật dòng broadcast chung
        const dsMa = Array.isArray(dsMaDonKhachLe) ? dsMaDonKhachLe.map(x => String(x || '').trim()).filter(Boolean) : [];
        if (dsMa.length > 0) {
            const placeholders = dsMa.map(() => '?').join(',');
            return this.chayLenhSQL(
                `UPDATE notifications SET is_read = 1 WHERE target_role = 'Customer' AND user_id = 0 AND order_code IN (${placeholders})`,
                dsMa
            );
        }
        return { changes: 0 };
    }

    async kiemTraKhachDaMuaSanPham(maKH, maSP) {
        const r = await this.layMotDongSQL(
            `SELECT COUNT(*) AS cnt
             FROM orders o
             JOIN order_details od ON o.order_id = od.order_id
             WHERE o.user_id = ? AND od.product_id = ? AND o.status = 'Hoàn thành'`,
            [Number(maKH), Number(maSP)]
        );
        return Number(r?.cnt || 0) > 0;
    }

    async kiemTraKhachDaDanhGiaSanPham(maKH, maSP) {
        const r = await this.layMotDongSQL(
            "SELECT COUNT(*) AS cnt FROM product_reviews WHERE user_id = ? AND product_id = ?",
            [Number(maKH), Number(maSP)]
        );
        return Number(r?.cnt || 0) > 0;
    }

    layTatCaDanhGia() {
        const sql = `
            SELECT r.*, p.product_name
            FROM product_reviews r
            LEFT JOIN products p ON r.product_id = p.product_id
            ORDER BY r.review_id DESC`;
        return this.layDanhSachSQL(sql);
    }

    themDanhGiaSanPham(maSP, maKH, tenKhach, soSao, binhLuan) {
        return this.chayLenhSQL(
            "INSERT INTO product_reviews (product_id, user_id, customer_name, rating, comment, created_at) VALUES (?, ?, ?, ?, ?, ?)",
            [maSP, maKH, tenKhach, soSao, binhLuan, this.layThoiGianHienTai()]
        );
    }

    xoaDanhGiaSanPham(maDanhGia) {
        return this.chayLenhSQL("DELETE FROM product_reviews WHERE review_id = ?", [maDanhGia]);
    }

    // ==================================================================================
    // 9. CÁC CÂU LỆNH SQL THỐNG KÊ CỰC ĐƠN GIẢN ĐỂ ÔN TẬP (THÁNG / QUÝ / NĂM & NHẬP-BÁN-TỒN)
    // ==================================================================================

    /**
     * [ÔN TẬP #1] TÍNH TỔNG TIỀN HÓA ĐƠN ĐÃ HOÀN THÀNH THEO 4 QUÝ (QUARTER 1..4)
     * Giải thích: Chỉ tính doanh thu thực nhận từ các đơn đã 'Hoàn thành', chia Quý bằng ((tháng - 1) / 3 + 1).
     */
    tinhTongTienHoaDonTheoQuySQL(tuNgay, denNgay) {
        const sql = `
            SELECT
                ((CAST(strftime('%m', created_at) AS INTEGER) - 1) / 3 + 1) AS quy,
                COUNT(order_id) AS so_hoa_don,
                COALESCE(SUM(total_amount), 0) AS tong_tien_goc,
                COALESCE(SUM(discount_amount), 0) AS tong_giam_voucher,
                COALESCE(SUM(final_amount), 0) AS tong_thuc_thu
            FROM orders
            WHERE status = 'Hoàn thành'
              AND created_at >= ?
              AND created_at <= ?
            GROUP BY quy
            ORDER BY quy ASC`;
        return this.layDanhSachSQL(sql, [tuNgay, denNgay]);
    }

    /** [BỔ SUNG MINH BẠCH]: Thống kê riêng nhóm đơn đang xử lý (Chờ xác nhận / Đã xác nhận / Đang giao hàng) */
    tinhTongDonDangXuLySQL(tuNgay, denNgay) {
        const sql = `
            SELECT
                COUNT(order_id) AS so_don_dang_xu_ly,
                COALESCE(SUM(final_amount), 0) AS tong_tien_dang_xu_ly
            FROM orders
            WHERE status IN ('Chờ xác nhận', 'Đã xác nhận', 'Đang giao hàng')
              AND created_at >= ?
              AND created_at <= ?`;
        return this.layMotDongSQL(sql, [tuNgay, denNgay]);
    }

    /**
     * [ÔN TẬP #2] TÍNH TỔNG TIỀN HÓA ĐƠN ĐÃ HOÀN THÀNH THEO TỪNG THÁNG (THÁNG 1..12) TRONG NĂM
     * Giải thích: Lấy tháng bằng strftime('%m', created_at) rồi SUM tiền gốc, voucher, thực thu của đơn 'Hoàn thành'.
     */
    tinhTongTienHoaDonTheoThangSQL(nam) {
        const sql = `
            SELECT
                CAST(strftime('%m', created_at) AS INTEGER) AS thang,
                COUNT(order_id) AS so_hoa_don,
                COALESCE(SUM(total_amount), 0) AS tong_tien_goc,
                COALESCE(SUM(discount_amount), 0) AS tong_giam_voucher,
                COALESCE(SUM(final_amount), 0) AS tong_thuc_thu
            FROM orders
            WHERE status = 'Hoàn thành'
              AND CAST(strftime('%Y', created_at) AS INTEGER) = ?
            GROUP BY thang
            ORDER BY thang ASC`;
        return this.layDanhSachSQL(sql, [Number(nam)]);
    }

    /**
     * [ÔN TẬP #3] TÍNH TỔNG TIỀN HÓA ĐƠN ĐÃ HOÀN THÀNH THEO TỪNG NĂM (2024, 2025, 2026)
     */
    tinhTongTienHoaDonTheoNamSQL() {
        const sql = `
            SELECT
                CAST(strftime('%Y', created_at) AS INTEGER) AS nam,
                COUNT(order_id) AS so_hoa_don,
                COALESCE(SUM(total_amount), 0) AS tong_tien_goc,
                COALESCE(SUM(discount_amount), 0) AS tong_giam_voucher,
                COALESCE(SUM(final_amount), 0) AS tong_thuc_thu
            FROM orders
            WHERE status = 'Hoàn thành'
            GROUP BY nam
            ORDER BY nam ASC`;
        return this.layDanhSachSQL(sql);
    }

    /**
     * [ÔN TẬP #4] TÍNH TỔNG TIỀN CHI NHẬP KHO THEO 4 QUÝ (QUARTER 1..4)
     */
    tinhTongChiNhapKhoTheoQuySQL(tuNgay, denNgay) {
        const sql = `
            SELECT
                ((CAST(strftime('%m', import_date) AS INTEGER) - 1) / 3 + 1) AS quy,
                COUNT(receipt_id) AS so_phieu_nhap,
                COALESCE(SUM(quantity), 0) AS tong_so_luong_nhap,
                COALESCE(SUM(total_cost), 0) AS tong_chi_nhap
            FROM import_receipts
            WHERE import_date >= ?
              AND import_date <= ?
            GROUP BY quy
            ORDER BY quy ASC`;
        return this.layDanhSachSQL(sql, [tuNgay, denNgay]);
    }

    /**
     * [ÔN TẬP #5] TÍNH TỔNG TIỀN CHI NHẬP KHO THEO 12 THÁNG TRONG NĂM
     */
    tinhTongChiNhapKhoTheoThangSQL(nam) {
        const sql = `
            SELECT
                CAST(strftime('%m', import_date) AS INTEGER) AS thang,
                COUNT(receipt_id) AS so_phieu_nhap,
                COALESCE(SUM(quantity), 0) AS tong_so_luong_nhap,
                COALESCE(SUM(total_cost), 0) AS tong_chi_nhap
            FROM import_receipts
            WHERE CAST(strftime('%Y', import_date) AS INTEGER) = ?
            GROUP BY thang
            ORDER BY thang ASC`;
        return this.layDanhSachSQL(sql, [Number(nam)]);
    }

    /**
     * [ÔN TẬP #6] SẢN PHẨM X BÁN ĐƯỢC BAO NHIÊU CÁI & DOANH THU CHIA 4 QUÝ (Q1, Q2, Q3, Q4)
     * Giải thích: Nối 3 bảng products -> order_details -> orders, loại đơn 'Đã hủy', gom nhóm theo product_id.
     */
    thongKeSanPhamBanDuocBaoNhieuSQL(tuNgay, denNgay) {
        const sql = `
            SELECT
                p.product_id,
                p.product_name,
                p.category,
                p.price AS unit_price,
                p.stock_quantity AS ton_kho,
                COALESCE(SUM(CASE WHEN o.order_id IS NOT NULL THEN od.quantity ELSE 0 END), 0) AS totalQty,
                ROUND(COALESCE(SUM(CASE WHEN o.order_id IS NOT NULL AND CAST(strftime('%m', o.created_at) AS INTEGER) BETWEEN 1 AND 3
                    THEN (od.line_total * 1.0 / NULLIF(o.total_amount, 0)) * o.final_amount ELSE 0 END), 0)) AS Q1,
                ROUND(COALESCE(SUM(CASE WHEN o.order_id IS NOT NULL AND CAST(strftime('%m', o.created_at) AS INTEGER) BETWEEN 4 AND 6
                    THEN (od.line_total * 1.0 / NULLIF(o.total_amount, 0)) * o.final_amount ELSE 0 END), 0)) AS Q2,
                ROUND(COALESCE(SUM(CASE WHEN o.order_id IS NOT NULL AND CAST(strftime('%m', o.created_at) AS INTEGER) BETWEEN 7 AND 9
                    THEN (od.line_total * 1.0 / NULLIF(o.total_amount, 0)) * o.final_amount ELSE 0 END), 0)) AS Q3,
                ROUND(COALESCE(SUM(CASE WHEN o.order_id IS NOT NULL AND CAST(strftime('%m', o.created_at) AS INTEGER) BETWEEN 10 AND 12
                    THEN (od.line_total * 1.0 / NULLIF(o.total_amount, 0)) * o.final_amount ELSE 0 END), 0)) AS Q4,
                ROUND(COALESCE(SUM(CASE WHEN o.order_id IS NOT NULL
                    THEN (od.line_total * 1.0 / NULLIF(o.total_amount, 0)) * o.final_amount ELSE 0 END), 0)) AS totalPeriod
            FROM products p
            LEFT JOIN order_details od ON p.product_id = od.product_id
            LEFT JOIN orders o
                ON od.order_id = o.order_id
               AND o.status = 'Hoàn thành'
               AND o.created_at >= ?
               AND o.created_at <= ?
            GROUP BY p.product_id
            ORDER BY totalPeriod DESC, totalQty DESC, p.product_id ASC`;
        return this.layDanhSachSQL(sql, [tuNgay, denNgay]);
    }

    /**
     * [ÔN TẬP #7 - CỰC QUAN TRỌNG] LIÊN KẾT SẢN PHẨM <-> PHIẾU NHẬP KHO <-> HÓA ĐƠN
     * Trả lời cùng lúc 4 câu hỏi vấn đáp phổ biến cho từng Sản phẩm X:
     *   1. Sản phẩm X đã NHẬP KHO bao nhiêu cái & hết bao nhiêu tiền nhập? (từ bảng import_details + import_receipts)
     *   2. Sản phẩm X đã BÁN ĐƯỢC bao nhiêu cái & thu về bao nhiêu tiền?   (từ bảng order_details + orders đã Hoàn thành)
     *   3. Sản phẩm X hiện còn TỒN KHO bao nhiêu cái?                     (từ bảng products)
     *   4. Lãi gộp ước tính (Tiền bán - Tiền nhập) là bao nhiêu?
     */
    thongKeLienKetNhapBanTonSanPhamSQL(tuNgay, denNgay) {
        const sql = `
            SELECT
                p.product_id,
                p.product_name,
                p.category,
                p.price AS gia_ban_hien_tai,
                p.stock_quantity AS ton_kho_hien_tai,
                COALESCE((
                    SELECT SUM(idt.quantity)
                    FROM import_details idt
                    JOIN import_receipts ir ON idt.receipt_id = ir.receipt_id
                    WHERE idt.product_id = p.product_id AND ir.import_date >= ? AND ir.import_date <= ?
                ), 0) AS so_luong_da_nhap,
                COALESCE((
                    SELECT SUM(idt.line_total)
                    FROM import_details idt
                    JOIN import_receipts ir ON idt.receipt_id = ir.receipt_id
                    WHERE idt.product_id = p.product_id AND ir.import_date >= ? AND ir.import_date <= ?
                ), 0) AS tong_tien_nhap,
                COALESCE((
                    SELECT SUM(od.quantity)
                    FROM order_details od
                    JOIN orders o ON od.order_id = o.order_id
                    WHERE od.product_id = p.product_id AND o.status = 'Hoàn thành'
                      AND o.created_at >= ? AND o.created_at <= ?
                ), 0) AS so_luong_da_ban,
                COALESCE((
                    SELECT SUM(od.line_total)
                    FROM order_details od
                    JOIN orders o ON od.order_id = o.order_id
                    WHERE od.product_id = p.product_id AND o.status = 'Hoàn thành'
                      AND o.created_at >= ? AND o.created_at <= ?
                ), 0) AS tong_tien_ban
            FROM products p
            ORDER BY so_luong_da_ban DESC, tong_tien_ban DESC`;
        return this.layDanhSachSQL(sql, [tuNgay, denNgay, tuNgay, denNgay, tuNgay, denNgay, tuNgay, denNgay]);
    }

    /**
     * [ÔN TẬP #8] TỔNG THU - TỔNG CHI - (THU TRỪ CHI) 3 NĂM GẦN NHẤT (2024, 2025, 2026)
     */
    async tinhThuChiBaNamGanNhatSQL(danhSachNam = [2024, 2025, 2026]) {
        const sqlThu = `
            SELECT CAST(strftime('%Y', created_at) AS INTEGER) AS year,
                   COALESCE(SUM(final_amount), 0) AS total_income
            FROM orders
            WHERE status = 'Hoàn thành'
            GROUP BY year`;
        const sqlChi = `
            SELECT CAST(strftime('%Y', import_date) AS INTEGER) AS year,
                   COALESCE(SUM(total_cost), 0) AS total_expense
            FROM import_receipts
            GROUP BY year`;
        const [bangThu, bangChi] = await Promise.all([this.layDanhSachSQL(sqlThu), this.layDanhSachSQL(sqlChi)]);
        const mapThu = {};
        const mapChi = {};
        bangThu.forEach(r => { mapThu[r.year] = Number(r.total_income) || 0; });
        bangChi.forEach(r => { mapChi[r.year] = Number(r.total_expense) || 0; });
        return danhSachNam.map(nam => {
            const income = mapThu[nam] || 0;
            const expense = mapChi[nam] || 0;
            return { year: nam, income, expense, net: income - expense };
        });
    }

    /**
     * [ÔN TẬP #9] TÍNH TỔNG TIỀN KHÁCH HÀNG MUA TRONG TỪNG QUÝ (Q1..Q4) & CẢ NĂM
     */
    tinhTongTienKhachHangMuaTheoQuySQL(tuNgay, denNgay) {
        const sql = `
            SELECT
                u.user_id,
                u.full_name AS name,
                COALESCE(u.address, '') AS address,
                COUNT(o.order_id) AS order_count,
                COALESCE(SUM(o.discount_amount), 0) AS discount_total,
                COALESCE(SUM(CASE WHEN CAST(strftime('%m', o.created_at) AS INTEGER) BETWEEN 1 AND 3 THEN o.final_amount ELSE 0 END), 0) AS Q1,
                COALESCE(SUM(CASE WHEN CAST(strftime('%m', o.created_at) AS INTEGER) BETWEEN 4 AND 6 THEN o.final_amount ELSE 0 END), 0) AS Q2,
                COALESCE(SUM(CASE WHEN CAST(strftime('%m', o.created_at) AS INTEGER) BETWEEN 7 AND 9 THEN o.final_amount ELSE 0 END), 0) AS Q3,
                COALESCE(SUM(CASE WHEN CAST(strftime('%m', o.created_at) AS INTEGER) BETWEEN 10 AND 12 THEN o.final_amount ELSE 0 END), 0) AS Q4,
                COALESCE(SUM(o.final_amount), 0) AS net_spent
            FROM users u
            LEFT JOIN orders o
                ON u.user_id = o.user_id
               AND o.status = 'Hoàn thành'
               AND o.created_at >= ?
               AND o.created_at <= ?
            WHERE u.role = 'Customer'
            GROUP BY u.user_id
            ORDER BY net_spent DESC, order_count DESC`;
        return this.layDanhSachSQL(sql, [tuNgay, denNgay]);
    }

    /**
     * [ÔN TẬP #10] TÍNH DOANH SỐ BÁN HÀNG & CHI PHÍ NHẬP KHO THEO NHÂN VIÊN (Q1..Q4)
     */
    tinhDoanhSoNhanVienTheoQuySQL(tuNgay, denNgay) {
        const sql = `
            SELECT
                e.employee_id,
                e.full_name,
                e.position,
                COUNT(DISTINCT o.order_id) AS order_count,
                COALESCE(SUM(CASE WHEN CAST(strftime('%m', o.created_at) AS INTEGER) BETWEEN 1 AND 3 THEN o.final_amount ELSE 0 END), 0) AS Q1,
                COALESCE(SUM(CASE WHEN CAST(strftime('%m', o.created_at) AS INTEGER) BETWEEN 4 AND 6 THEN o.final_amount ELSE 0 END), 0) AS Q2,
                COALESCE(SUM(CASE WHEN CAST(strftime('%m', o.created_at) AS INTEGER) BETWEEN 7 AND 9 THEN o.final_amount ELSE 0 END), 0) AS Q3,
                COALESCE(SUM(CASE WHEN CAST(strftime('%m', o.created_at) AS INTEGER) BETWEEN 10 AND 12 THEN o.final_amount ELSE 0 END), 0) AS Q4,
                COALESCE(SUM(o.final_amount), 0) AS sales_revenue,
                COALESCE((SELECT COUNT(*) FROM import_receipts ir WHERE ir.employee_id = e.employee_id AND ir.import_date >= ? AND ir.import_date <= ?), 0) AS import_count,
                COALESCE((SELECT SUM(ir.total_cost) FROM import_receipts ir WHERE ir.employee_id = e.employee_id AND ir.import_date >= ? AND ir.import_date <= ?), 0) AS import_cost
            FROM employees e
            LEFT JOIN orders o
                ON e.employee_id = o.employee_id
               AND o.status = 'Hoàn thành'
               AND o.created_at >= ?
               AND o.created_at <= ?
            GROUP BY e.employee_id
            ORDER BY sales_revenue DESC, import_cost DESC`;
        return this.layDanhSachSQL(sql, [tuNgay, denNgay, tuNgay, denNgay, tuNgay, denNgay]);
    }

    // ==================================================================================
    // 10. CÁC CÂU LỆNH SQL TÌM KIẾM & LỌC NÂNG CAO (AND / OR / > / < / >= / <= / HAVING)
    // ==================================================================================

    /** [ÔN TẬP #11] Lọc nâng cao Sản phẩm bằng SQL (nhiều danh mục OR, giá >= <=, tồn kho >=) */
    timKiemSanPhamSQL(dieuKienWhere, thamSo = [], sapXepSql = 'product_id DESC') {
        const sql = `SELECT * FROM products ${dieuKienWhere ? 'WHERE ' + dieuKienWhere : ''} ORDER BY ${sapXepSql}`;
        return this.layDanhSachSQL(sql, thamSo);
    }

    /** [ÔN TẬP #12] Lọc nâng cao Khách hàng bằng SQL (nhiều tỉnh OR + GROUP BY + HAVING SUM / COUNT) */
    timKiemKhachHangSQL(dieuKienWhere, thamSo = [], dieuKienHaving = '', thamSoHaving = []) {
        const sql = `
            SELECT u.user_id, u.username, u.full_name, COALESCE(u.email, '') AS email,
                   u.phone, COALESCE(u.address, '') AS address,
                   COALESCE(NULLIF(u.tax_code, ''), printf('8012345%03d', u.user_id)) AS tax_code,
                   u.role, u.created_at,
                   COUNT(CASE WHEN o.status = 'Hoàn thành' THEN o.order_id END) AS orderCount,
                   COALESCE(SUM(CASE WHEN o.status = 'Hoàn thành' THEN o.final_amount ELSE 0 END), 0) AS totalSpent
            FROM users u
            LEFT JOIN orders o ON u.user_id = o.user_id
            ${dieuKienWhere ? 'WHERE ' + dieuKienWhere : ''}
            GROUP BY u.user_id
            ${dieuKienHaving ? 'HAVING ' + dieuKienHaving : ''}
            ORDER BY u.user_id DESC`;
        return this.layDanhSachSQL(sql, [...thamSo, ...thamSoHaving]);
    }

    /** [ÔN TẬP #13] Lọc nâng cao Hóa đơn bằng SQL (Trạng thái, Thực thu >= <=, Tháng/Quý/Năm, Ngày, Khu vực OR, Voucher) */
    timKiemHoaDonSQL(dieuKienWhere, thamSo = [], sapXepSql = 'o.order_id DESC') {
        const sql = `
            SELECT o.*,
                   COALESCE(NULLIF(u.tax_code, ''), NULLIF(i.tax_code, ''), 'Khách lẻ (Cá nhân)') AS tax_code,
                   '0316889922' AS store_tax_code,
                   COALESCE(e.full_name, 'Phạm Ngọc Minh') AS employee_name
            FROM orders o
            LEFT JOIN invoices i ON o.order_id = i.order_id
            LEFT JOIN employees e ON o.employee_id = e.employee_id
            LEFT JOIN users u ON o.user_id = u.user_id
            ${dieuKienWhere ? 'WHERE ' + dieuKienWhere : ''}
            ORDER BY ${sapXepSql}`;
        return this.layDanhSachSQL(sql, thamSo);
    }

    /** [ÔN TẬP #14] Lọc nâng cao Phiếu nhập kho liên kết Sản phẩm & Nhà cung cấp bằng SQL */
    timKiemPhieuNhapSQL(dieuKienWhere, thamSo = []) {
        const sql = `
            SELECT ir.*, COALESCE(e.full_name, 'Phạm Thu Trang') AS employee_name,
                   COALESCE(p.category, '') AS category, COALESCE(p.stock_quantity, 0) AS ton_kho_hien_tai
            FROM import_receipts ir
            LEFT JOIN employees e ON ir.employee_id = e.employee_id
            LEFT JOIN products p ON ir.product_id = p.product_id
            ${dieuKienWhere ? 'WHERE ' + dieuKienWhere : ''}
            ORDER BY ir.receipt_id DESC`;
        return this.layDanhSachSQL(sql, thamSo);
    }

    /** [ÔN TẬP #15] Lọc nâng cao Nhân viên bằng SQL */
    timKiemNhanVienSQL(dieuKienWhere, thamSo = []) {
        const sql = `SELECT * FROM employees ${dieuKienWhere ? 'WHERE ' + dieuKienWhere : ''} ORDER BY employee_id DESC`;
        return this.layDanhSachSQL(sql, thamSo);
    }
}

module.exports = new KhoDuLieuSQL();
