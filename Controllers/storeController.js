const nghiepVu = require('../BLL/storeBLL');

/**
 * ======================================================================================
 * TẦNG ĐIỀU KHIỂN API (CONTROLLER LAYER - 100% HÀM TIẾNG VIỆT ĐƠN GIẢN)
 * File: Controllers/storeController.js
 * Luồng 3 lớp: [GUI Web/App] -> [server.js] -> [storeController.js] -> [storeBLL.js] -> [storeDAL.js]
 * ======================================================================================
 */

class DieuKhienCuaHang {
    // 1. Xác thực & Đăng ký
    async xuLyDangNhap(req, res) {
        try {
            const user = await nghiepVu.dangNhap(req.body.username, req.body.password, req.body.required_role);
            res.json({ success: true, message: "Đăng nhập thành công!", user });
        } catch (e) { res.status(400).json({ success: false, message: e.message }); }
    }

    async xuLyDangKy(req, res) {
        try {
            const user = await nghiepVu.taoTaiKhoanNguoiDung({ ...req.body, role: 'Customer' });
            res.json({ success: true, message: "Đăng ký tài khoản thành công! Chào mừng bạn đến với Điện Máy Việt.", user });
        } catch (e) { res.status(400).json({ success: false, message: e.message }); }
    }

    // 2. Quản trị Hệ thống (Web Admin)
    async layDuLieuAdmin(req, res) {
        try { res.json({ success: true, data: await nghiepVu.layDuLieuQuanTriDayDu() }); }
        catch (e) { res.status(400).json({ success: false, message: e.message }); }
    }

    async adminThemTaiKhoan(req, res) {
        try { await nghiepVu.taoTaiKhoanNguoiDung(req.body); res.json({ success: true, message: "Đã tạo tài khoản mới thành công!" }); }
        catch (e) { res.status(400).json({ success: false, message: e.message }); }
    }

    async adminXoaTaiKhoan(req, res) {
        try { await nghiepVu.adminXoaTaiKhoan(req.params.id); res.json({ success: true, message: "Đã xóa tài khoản!" }); }
        catch (e) { res.status(400).json({ success: false, message: e.message }); }
    }

    async adminThemSanPham(req, res) {
        try { await nghiepVu.adminThemSanPham(req.body); res.json({ success: true, message: "Đã thêm thiết bị mới! Giá và tồn kho mặc định là 0 cho đến khi nhập kho." }); }
        catch (e) { res.status(400).json({ success: false, message: e.message }); }
    }

    async adminNhapExcelSanPham(req, res) {
        try {
            const kq = await nghiepVu.adminNhapSanPhamTuExcel(req.body.products);
            res.json({ success: true, message: `Đã đọc file Excel thành công: Nhập ${kq.insertedCount}/${kq.total} sản phẩm!`, result: kq });
        } catch (e) { res.status(400).json({ success: false, message: e.message }); }
    }

    async adminCapNhatSanPham(req, res) {
        try { await nghiepVu.adminCapNhatSanPham(req.params.id, req.body); res.json({ success: true, message: "Đã cập nhật thông tin sản phẩm!" }); }
        catch (e) { res.status(400).json({ success: false, message: e.message }); }
    }

    async adminXoaSanPham(req, res) {
        try { await nghiepVu.adminXoaSanPham(req.params.id); res.json({ success: true, message: "Đã xóa sản phẩm!" }); }
        catch (e) { res.status(400).json({ success: false, message: e.message }); }
    }

    async adminLapPhieuNhapKho(req, res) {
        try {
            const kq = await nghiepVu.adminLapPhieuNhapKho(req.body);
            res.json({
                success: true,
                message: `Đã lập phiếu nhập kho #PN-${kq.receiptId} (${kq.itemCount} mặt hàng, +${kq.totalQty} SP, tổng chi ${kq.totalCost.toLocaleString('vi-VN')} ₫)!`,
                data: kq
            });
        }
        catch (e) { res.status(400).json({ success: false, message: e.message }); }
    }

    async adminThemNhanVien(req, res) {
        try { await nghiepVu.adminThemNhanVien(req.body); res.json({ success: true, message: "Đã lưu hồ sơ nhân viên mới!" }); }
        catch (e) { res.status(400).json({ success: false, message: e.message }); }
    }

    async adminXoaNhanVien(req, res) {
        try { await nghiepVu.adminXoaNhanVien(req.params.id); res.json({ success: true, message: "Đã xóa hồ sơ nhân viên!" }); }
        catch (e) { res.status(400).json({ success: false, message: e.message }); }
    }

    async adminThemNhaCungCap(req, res) {
        try { await nghiepVu.adminThemNhaCungCap(req.body); res.json({ success: true, message: "Đã thêm nhà cung cấp mới!" }); }
        catch (e) { res.status(400).json({ success: false, message: e.message }); }
    }

    async adminXoaNhaCungCap(req, res) {
        try { await nghiepVu.adminXoaNhaCungCap(req.params.id); res.json({ success: true, message: "Đã xóa nhà cung cấp!" }); }
        catch (e) { res.status(400).json({ success: false, message: e.message }); }
    }

    async adminLuuChuongTrinhKM(req, res) {
        try { await nghiepVu.adminLuuChuongTrinhKM(req.body); res.json({ success: true, message: "Đã lưu Chương trình Khuyến mãi thành công!" }); }
        catch (e) { res.status(400).json({ success: false, message: e.message }); }
    }

    async adminXoaChuongTrinhKM(req, res) {
        try { await nghiepVu.adminXoaChuongTrinhKM(req.params.id); res.json({ success: true, message: "Đã xóa Chương trình Khuyến mãi!" }); }
        catch (e) { res.status(400).json({ success: false, message: e.message }); }
    }

    async adminLuuMaKhuyenMai(req, res) {
        try { await nghiepVu.adminLuuMaKhuyenMai(req.body); res.json({ success: true, message: "Đã lưu mã khuyến mãi!" }); }
        catch (e) { res.status(400).json({ success: false, message: e.message }); }
    }

    async adminXoaMaKhuyenMai(req, res) {
        try { await nghiepVu.adminXoaMaKhuyenMai(req.params.code); res.json({ success: true, message: "Đã xóa mã khuyến mãi!" }); }
        catch (e) { res.status(400).json({ success: false, message: e.message }); }
    }

    async adminThemChiTietKM(req, res) {
        try { await nghiepVu.adminThemChiTietKM(req.body); res.json({ success: true, message: "Đã thêm dòng sản phẩm vào SubForm Chi tiết khuyến mãi!" }); }
        catch (e) { res.status(400).json({ success: false, message: e.message }); }
    }

    async adminXoaChiTietKM(req, res) {
        try { await nghiepVu.adminXoaChiTietKM(req.params.id); res.json({ success: true, message: "Đã xóa dòng chi tiết khuyến mãi!" }); }
        catch (e) { res.status(400).json({ success: false, message: e.message }); }
    }

    async adminCapNhatTrangThaiHoaDon(req, res) {
        try {
            const kq = await nghiepVu.adminCapNhatTrangThaiHoaDon(req.params.id, req.body.status, req.body.employee_id);
            res.json({ success: true, message: `Đã cập nhật hóa đơn #${kq.invoiceCode} sang trạng thái [${req.body.status}]!`, data: kq });
        } catch (e) { res.status(400).json({ success: false, message: e.message }); }
    }

    async adminXoaDiaChi(req, res) {
        try { await nghiepVu.adminXoaDiaChi(req.params.id); res.json({ success: true, message: "Đã xóa địa chỉ!" }); }
        catch (e) { res.status(400).json({ success: false, message: e.message }); }
    }

    async adminXoaDanhGia(req, res) {
        try { await nghiepVu.adminXoaDanhGia(req.params.id); res.json({ success: true, message: "Đã xóa đánh giá!" }); }
        catch (e) { res.status(400).json({ success: false, message: e.message }); }
    }

    /** [API THỐNG KÊ SQL]: Trả về toàn bộ thống kê Tháng/Quý/Năm, Top 10 SP, Liên kết Nhập-Bán-Tồn, Khách hàng, Nhân viên */
    async layThongKeSQL(req, res) {
        try { res.json({ success: true, data: await nghiepVu.layBaoCaoThongKeSQL(req.query.startDate, req.query.endDate) }); }
        catch (e) { res.status(400).json({ success: false, message: e.message }); }
    }

    /** [API TÌM KIẾM & LỌC NÂNG CAO SQL]: Thực thi WHERE / HAVING động cho Hóa đơn, Sản phẩm, Khách hàng, Phiếu nhập, NV */
    async timKiemNangCaoSQL(req, res) {
        try {
            const kq = await nghiepVu.timKiemNangCaoBangSQL(req.query.entity || 'products', req.query.q || '', {
                status: req.query.status || 'ALL',
                sort: req.query.sort || 'newest',
                logic: req.query.logic || 'AND',
                payment: req.query.payment || 'ALL',
                voucher: req.query.voucher || 'ALL',
                minAmount: req.query.minAmount,
                maxAmount: req.query.maxAmount,
                year: req.query.year || 'ALL',
                quarter: req.query.quarter || 'ALL',
                month: req.query.month || 'ALL',
                dateFrom: req.query.dateFrom || '',
                dateTo: req.query.dateTo || '',
                regions: req.query.regions || '',
                categories: req.query.categories || '',
                minPrice: req.query.minPrice,
                maxPrice: req.query.maxPrice,
                minStock: req.query.minStock,
                priceZero: req.query.priceZero,
                role: req.query.role || 'ALL',
                minSpent: req.query.minSpent,
                minOrders: req.query.minOrders
            });
            res.json({ success: true, data: kq });
        } catch (e) { res.status(400).json({ success: false, message: e.message }); }
    }

    // 3. Khách hàng (Web Mua Hàng, Mobile App & App Desktop WPF)
    async layDuLieuKhachHang(req, res) {
        try {
            const guestCodes = String(req.query.guestCodes || '').split(',').map(s => s.trim()).filter(Boolean);
            res.json({ success: true, data: await nghiepVu.layDuLieuCuaHangKhachHang(req.params.userId || 0, guestCodes) });
        }
        catch (e) { res.status(400).json({ success: false, message: e.message }); }
    }

    async batTatYeuThich(req, res) {
        try {
            const kq = await nghiepVu.batTatYeuThich(req.body.user_id, req.body.product_id);
            res.json({ success: true, message: kq.added ? "Đã thêm vào Yêu thích!" : "Đã bỏ khỏi Yêu thích!", data: kq });
        } catch (e) { res.status(400).json({ success: false, message: e.message }); }
    }

    async themVaoGioHang(req, res) {
        try { res.json({ success: true, message: "Đã thêm vào giỏ hàng!", data: await nghiepVu.themVaoGioHang(req.body.user_id, req.body.product_id, req.body.quantity) }); }
        catch (e) { res.status(400).json({ success: false, message: e.message }); }
    }

    async capNhatSoLuongGioHang(req, res) {
        try { await nghiepVu.capNhatSoLuongGioHang(req.params.id, req.body.quantity, req.customerUserId ?? null); res.json({ success: true, message: "Đã cập nhật số lượng!" }); }
        catch (e) { res.status(400).json({ success: false, message: e.message }); }
    }

    async xoaMonKhoiGioHang(req, res) {
        try { await nghiepVu.xoaMonKhoiGioHang(req.params.id, req.customerUserId ?? null); res.json({ success: true, message: "Đã xóa khỏi giỏ hàng!" }); }
        catch (e) { res.status(400).json({ success: false, message: e.message }); }
    }

    async themDiaChi(req, res) {
        try { await nghiepVu.themDiaChiKhachHang(req.body.user_id, req.body.recipient_name, req.body.phone, req.body.shipping_address, req.body.label); res.json({ success: true, message: "Đã lưu địa chỉ!" }); }
        catch (e) { res.status(400).json({ success: false, message: e.message }); }
    }

    async xoaDiaChiKhach(req, res) {
        try { await nghiepVu.khachXoaDiaChi(req.params.id, req.query.userId || req.body?.user_id); res.json({ success: true, message: "Đã xóa địa chỉ!" }); }
        catch (e) { res.status(400).json({ success: false, message: e.message }); }
    }

    async capNhatHoSoKhach(req, res) {
        try {
            const user = await nghiepVu.khachCapNhatHoSo(req.params.id, req.body.full_name, req.body.phone, req.body.email, req.body.tax_code);
            if (req.customerSession) req.customerSession.user = user;
            res.json({ success: true, message: "Cập nhật hồ sơ thành công!", user });
        }
        catch (e) { res.status(400).json({ success: false, message: e.message }); }
    }

    async doiMatKhauKhach(req, res) {
        try { await nghiepVu.khachDoiMatKhau(req.params.id, req.body.old_password, req.body.new_password); res.json({ success: true, message: "Đổi mật khẩu thành công!" }); }
        catch (e) { res.status(400).json({ success: false, message: e.message }); }
    }

    async datHangThanhToan(req, res) {
        try {
            const kq = await nghiepVu.datHangThanhToan(req.body.user_id || 0, req.body.customer_name, req.body.shipping_address, req.body.promo_code, req.body.payment_method, req.body.selected_cart_ids, req.body.guest_items, req.body.customer_phone);
            res.json({ success: true, message: `Đặt hàng thành công! Mã đơn #${kq.invoiceCode} (${kq.finalAmount.toLocaleString('vi-VN')} ₫). Cảm ơn quý khách đã mua sắm tại Điện Máy Việt!`, data: kq });
        } catch (e) { res.status(400).json({ success: false, message: e.message }); }
    }

    async layDonKhachVangLai(req, res) {
        try { res.json({ success: true, data: await nghiepVu.layDonHangKhachVangLai(req.body.invoice_codes || [], req.body.phone || '') }); }
        catch (e) { res.status(400).json({ success: false, message: e.message }); }
    }

    async huyDonHang(req, res) {
        try { await nghiepVu.huyDonHang(req.params.id, req.body.user_id || 0, req.body.invoice_code || ''); res.json({ success: true, message: "Đã hủy đơn hàng thành công!" }); }
        catch (e) { res.status(400).json({ success: false, message: e.message }); }
    }

    async muaLaiDonHang(req, res) {
        try {
            const kq = await nghiepVu.muaLaiDonHang(req.params.id, req.body.user_id);
            const ghiChu = kq.skipped?.length ? ` (Bỏ qua hết hàng: ${kq.skipped.join(', ')})` : '';
            res.json({ success: true, message: `Đã thêm lại sản phẩm vào giỏ hàng!${ghiChu}`, data: kq });
        } catch (e) { res.status(400).json({ success: false, message: e.message }); }
    }

    async guiDanhGiaSanPham(req, res) {
        try { await nghiepVu.guiDanhGiaSanPham(req.body); res.json({ success: true, message: "Cảm ơn bạn đã gửi nhận xét đánh giá!" }); }
        catch (e) { res.status(400).json({ success: false, message: e.message }); }
    }

    async danhDauDaDocThongBao(req, res) {
        try { await nghiepVu.danhDauDaDocThongBao(req.body.target_role, req.body.user_id, req.body.guest_codes || []); res.json({ success: true }); }
        catch (e) { res.status(400).json({ success: false, message: e.message }); }
    }

    async timKiemSanPham(req, res) {
        try {
            const kq = await nghiepVu.timKiemNangCaoBangSQL('products', req.query.q || '', {
                sort: req.query.sort || 'newest',
                logic: req.query.logic || 'AND',
                categories: req.query.categories || '',
                minPrice: req.query.minPrice,
                maxPrice: req.query.maxPrice,
                minStock: req.query.minStock,
                priceZero: req.query.priceZero
            });
            res.json({ success: true, data: kq });
        } catch (e) { res.status(400).json({ success: false, message: e.message }); }
    }
}

module.exports = new DieuKhienCuaHang();
