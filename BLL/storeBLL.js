const khoSQL = require('../DAL/storeDAL');
const { hashPassword, verifyPassword } = require('../DAL/passwordUtil');

const CHUYEN_TRANG_THAI_HOP_LE = {
    'Chờ xác nhận': ['Đã xác nhận', 'Đang giao hàng', 'Hoàn thành', 'Đã hủy'],
    'Đã xác nhận': ['Đang giao hàng', 'Hoàn thành', 'Đã hủy'],
    'Đang giao hàng': ['Hoàn thành', 'Đã hủy'],
    'Hoàn thành': [],
    'Đã hủy': []
};

/**
 * ======================================================================================
 * TẦNG XỬ LÝ NGHIỆP VỤ (BUSINESS LOGIC LAYER - BLL)
 * File: BLL/storeBLL.js
 * Hệ thống: Điện Máy Việt — Mô hình 3 lớp (GUI -> Controller -> BLL -> DAL -> SQLite)
 *
 * ======================================================================================
 * MỤC LỤC CÁC HÀM NGHIỆP VỤ TIẾNG VIỆT CỰC ĐƠN GIẢN ĐỂ ÔN TẬP (BẤM Ctrl+F ĐỂ TÌM NHANH):
 *  1. dangNhap / taoTaiKhoanNguoiDung     -> Kiểm tra tài khoản, SĐT, mật khẩu
 *  2. layDuLieuQuanTriDayDu               -> Tổng hợp dữ liệu trang Admin
 *  3. layDuLieuCuaHangKhachHang           -> Tổng hợp dữ liệu cho Web Mua Hàng, Mobile & WPF App
 *  4. tinhTienGiamVoucher               -> Kiểm tra & tính tiền giảm cho 3 kiểu Voucher
 *  5. datHangThanhToan                  -> Đặt hàng (có/không login), trừ tồn kho (-SL), lưu Master-Detail
 *  6. adminCapNhatTrangThaiHoaDon         -> Duyệt đơn C1, chuyển trạng thái 1 chiều, hủy đơn hoàn tồn kho (+SL)
 *  7. huyDonHang                   -> Khách hủy đơn khi Chờ xác nhận & tự hoàn tồn kho (+SL)
 *  8. adminLapPhieuNhapKho                -> Nhập kho cộng tồn (+SL), kiểm tra Giá bán > Giá nhập
 *  9. layBaoCaoThongKeSQL                 -> Gọi toàn bộ 10 hàm SQL thống kê (Tháng/Quý/Năm, Nhập-Bán-Tồn, KH, NV)
 * 10. timKiemNangCaoBangSQL               -> Biên dịch Bộ lọc nâng cao (AND / OR / >= / <= / HAVING) thành SQL thật
 * ======================================================================================
 */

function layAnhMacDinhTheoDanhMuc(danhMuc, tenSP) {
    const ten = (tenSP || '').toLowerCase();
    const dm = (danhMuc || '').toLowerCase();
    if (ten.includes('iphone') || dm.includes('smart') || ten.includes('samsung') || ten.includes('galaxy') || ten.includes('xiaomi')) {
        return 'https://images.unsplash.com/photo-1510557880182-3d4d3cba35a5?w=600&fm=jpg&fit=crop&q=80';
    }
    if (ten.includes('macbook') || dm.includes('lap') || ten.includes('dell') || ten.includes('asus')) {
        return 'https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=600&fm=jpg&fit=crop&q=80';
    }
    if (ten.includes('ipad') || ten.includes('tab') || dm.includes('tablet')) {
        return 'https://images.unsplash.com/photo-1544244015-0df4b3ffc6b0?w=600&fm=jpg&fit=crop&q=80';
    }
    if (ten.includes('rtx') || ten.includes('card') || dm.includes('linh') || ten.includes('ssd') || ten.includes('màn hình')) {
        return 'https://images.unsplash.com/photo-1587202372775-e229f172b9d7?w=600&fm=jpg&fit=crop&q=80';
    }
    if (ten.includes('tai nghe') || ten.includes('airpods') || ten.includes('loa')) {
        return 'https://images.unsplash.com/photo-1600294037681-c80b4cb5b434?w=600&fm=jpg&fit=crop&q=80';
    }
    if (ten.includes('chuột') || ten.includes('mouse') || ten.includes('phím') || ten.includes('keyboard')) {
        return 'https://images.unsplash.com/photo-1615663245857-ac93bb7c39e7?w=600&fm=jpg&fit=crop&q=80';
    }
    return 'https://images.unsplash.com/photo-1544244015-0df4b3ffc6b0?w=600&fm=jpg&fit=crop&q=80';
}

function tachChuoiTomTatMonHang(chuoiMon) {
    if (!chuoiMon) return [];
    return String(chuoiMon).split(',').map(raw => {
        const m = raw.trim().match(/^(.*?)\s*\(x(\d+)\)$/i);
        if (m) return { product_name: m[1].trim(), quantity: parseInt(m[2], 10) || 1 };
        return raw.trim() ? { product_name: raw.trim(), quantity: 1 } : null;
    }).filter(Boolean);
}

class NghiepVuCuaHang {
    // ==================================================================================
    // 1. NGHIỆP VỤ ĐĂNG NHẬP & ĐĂNG KÝ TÀI KHOẢN
    // ==================================================================================

    async dangNhap(tenDangNhap, matKhau, vaiTroYeuCau) {
        if (!tenDangNhap || !matKhau) {
            throw new Error("Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.");
        }
        const nguoiDung = await khoSQL.kiemTraDangNhap(tenDangNhap.trim(), matKhau.trim());
        if (!nguoiDung) {
            throw new Error("Tên đăng nhập hoặc mật khẩu không chính xác.");
        }
        if (vaiTroYeuCau && nguoiDung.role !== vaiTroYeuCau) {
            throw new Error(`Tài khoản "${tenDangNhap}" có vai trò [${nguoiDung.role}], không thể đăng nhập vào cổng [${vaiTroYeuCau}].`);
        }
        return nguoiDung;
    }

    async xacThucAdmin(tenDangNhap, matKhau) {
        const user = await khoSQL.kiemTraDangNhap(tenDangNhap.trim(), matKhau.trim());
        return user && user.role === 'Admin' ? user : null;
    }

    async taoTaiKhoanNguoiDung(duLieu) {
        const { username, password, full_name, phone, role, email } = duLieu;
        if (!username || !password || !full_name || !phone) {
            throw new Error("Vui lòng điền đầy đủ họ tên, số điện thoại, tên đăng nhập và mật khẩu.");
        }
        const sdtSach = String(phone).replace(/[\s.-]/g, '');
        if (!/^0\d{9,10}$/.test(sdtSach)) {
            throw new Error("Số điện thoại không hợp lệ (phải bắt đầu bằng số 0 và gồm 10–11 chữ số).");
        }
        if (String(password).trim().length < 4) {
            throw new Error("Mật khẩu phải có ít nhất 4 ký tự.");
        }
        const vaiTro = role || 'Customer';
        if (vaiTro !== 'Admin' && vaiTro !== 'Customer') {
            throw new Error("Vai trò hợp lệ chỉ gồm Admin hoặc Customer.");
        }
        const daTonTai = await khoSQL.layTaiKhoanTheoTen(username.trim());
        if (daTonTai) {
            throw new Error(`Tên đăng nhập "${username}" đã được sử dụng, vui lòng chọn tên khác.`);
        }

        const diaChi = (duLieu.default_address || duLieu.address || '').trim();
        const mstCaNhan = String(duLieu.tax_code || '').trim() || (vaiTro === 'Admin' ? '0316889922' : ('80' + String(Date.now()).slice(-8)));
        const matKhauDaBam = hashPassword(String(password).trim());
        const kq = await khoSQL.themTaiKhoanMoi(username.trim(), matKhauDaBam, full_name.trim(), (email || '').trim(), sdtSach, vaiTro, diaChi, mstCaNhan);

        if (vaiTro === 'Customer' && diaChi !== '') {
            await khoSQL.themDiaChiMoi(kq.lastID, full_name.trim(), sdtSach, diaChi, 'Địa chỉ mặc định');
        }
        if (vaiTro === 'Customer') {
            await khoSQL.themThongBaoMoi(
                'Customer', kq.lastID,
                'Chào mừng bạn đến với Điện Máy Việt!',
                `Xin chào ${full_name.trim()}, bạn có thể dùng ngay mã SALE10 (Giảm 10% mọi đơn hàng) cho đơn hàng đầu tiên!`, ''
            );
        }
        return { user_id: kq.lastID, username: username.trim(), full_name: full_name.trim(), email: (email || '').trim(), phone: sdtSach, tax_code: mstCaNhan, role: vaiTro };
    }

    // ==================================================================================
    // 2. TỔNG HỢP DỮ LIỆU CHO WEB ADMIN & WEB/APP KHÁCH HÀNG
    // ==================================================================================

    async layDuLieuQuanTriDayDu() {
        const [products, users, employees, suppliers, campaigns, promotions, orders, imports, addresses, notifications, reviews, orderDetails, invoices, roles, importDetails, promotionDetails] = await Promise.all([
            khoSQL.layDanhSachSanPham(),
            khoSQL.layDanhSachTaiKhoan(),
            khoSQL.layDanhSachNhanVien(),
            khoSQL.layDanhSachNhaCungCap(),
            khoSQL.layDanhSachChuongTrinhKM(),
            khoSQL.layDanhSachMaKhuyenMai(),
            khoSQL.layDanhSachHoaDon(),
            khoSQL.layDanhSachPhieuNhapKho(),
            khoSQL.layTatCaDiaChiKemTaiKhoan(),
            khoSQL.layDanhSachThongBao('Admin'),
            khoSQL.layTatCaDanhGia(),
            khoSQL.layChiTietTatCaHoaDon(),
            khoSQL.layDanhSachHoaDonVAT(),
            khoSQL.layDanhSachVaiTro(),
            khoSQL.layChiTietTatCaPhieuNhap(),
            khoSQL.layTatCaChiTietKhuyenMai()
        ]);

        // Bổ sung ảnh & mô tả mặc định nếu trống
        for (const p of products) {
            if (!p.image_url) p.image_url = layAnhMacDinhTheoDanhMuc(p.category, p.product_name);
            if (!p.description) p.description = `${p.product_name} chính hãng phân phối bởi ${p.supplier_name}. Bảo hành ${p.warranty_months || 12} tháng.`;
        }

        // Gắn SubForm details cho 3 cặp Master-Detail: Hóa đơn, Phiếu nhập, Khuyến mãi
        const ganSubForm = (dsCha, dsCon, khoa) => {
            const nhom = {};
            for (const c of dsCon) { (nhom[c[khoa]] = nhom[c[khoa]] || []).push(c); }
            for (const cha of dsCha) cha.details = nhom[cha[khoa]] || [];
        };
        ganSubForm(orders, orderDetails, 'order_id');
        ganSubForm(imports, importDetails, 'receipt_id');
        ganSubForm(promotions, promotionDetails, 'promo_code');

        const donHoanThanh = orders.filter(o => o.status === 'Hoàn thành');
        const donDangXuLy = orders.filter(o => ['Chờ xác nhận', 'Đã xác nhận', 'Đang giao hàng'].includes(o.status));
        const currentYear = new Date().getFullYear();

        const totalRevenue = donHoanThanh.reduce((s, o) => s + (Number(o.final_amount) || 0), 0);
        const totalDiscount = donHoanThanh.reduce((s, o) => s + (Number(o.discount_amount) || 0), 0);
        const processingRevenue = donDangXuLy.reduce((s, o) => s + (Number(o.final_amount) || 0), 0);
        const processingOrdersCount = donDangXuLy.length;
        const totalImportCost = imports.reduce((s, i) => s + (Number(i.total_cost) || 0), 0);
        const totalStock = products.reduce((s, p) => s + (Number(p.stock_quantity) || 0), 0);
        const totalInventoryValue = products.reduce((s, p) => s + ((Number(p.price) || 0) * (Number(p.stock_quantity) || 0)), 0);
        const pendingOrdersCount = orders.filter(o => o.status === 'Chờ xác nhận').length;

        // Lấy nhanh 2 bảng thống kê SQL chính cho năm hiện hành
        const [threeYearStats, productImportSalesStats] = await Promise.all([
            khoSQL.tinhThuChiBaNamGanNhatSQL([currentYear - 2, currentYear - 1, currentYear]),
            khoSQL.thongKeLienKetNhapBanTonSanPhamSQL(`${currentYear}-01-01 00:00:00`, `${currentYear}-12-31 23:59:59`)
        ]);

        return {
            currentYear, totalRevenue, totalDiscount, processingRevenue, processingOrdersCount, totalImportCost, totalInventoryValue,
            totalStock, pendingOrdersCount,
            threeYearStats, productImportSalesStats,
            products, users, employees, suppliers, campaigns, promotions, promotionDetails,
            orders, orderDetails, invoices, roles, imports, importDetails, addresses, notifications, reviews
        };
    }

    async layDuLieuCuaHangKhachHang(maKH, dsMaDonKhachLe = []) {
        const uid = Number(maKH || 0);
        const [products, cart, addresses, campaigns, promotions, promotionDetails, allOrders, notifications, reviews, wishlist, allDetails] = await Promise.all([
            khoSQL.layDanhSachSanPham(),
            uid ? khoSQL.layGioHangTheoKhach(uid) : Promise.resolve([]),
            uid ? khoSQL.layDiaChiTheoKhach(uid) : Promise.resolve([]),
            khoSQL.layChuongTrinhKMDangDienRa(),
            khoSQL.layMaKhuyenMaiChoKhachHang(),
            khoSQL.layTatCaChiTietKhuyenMai(),
            khoSQL.layDanhSachHoaDon(),
            khoSQL.layDanhSachThongBao('Customer', uid, dsMaDonKhachLe),
            khoSQL.layTatCaDanhGia(),
            uid ? khoSQL.layDanhSachYeuThich(uid) : Promise.resolve([]),
            khoSQL.layChiTietTatCaHoaDon()
        ]);

        const mapCTKM = {};
        for (const pd of promotionDetails) { (mapCTKM[pd.promo_code] = mapCTKM[pd.promo_code] || []).push(pd); }
        for (const pr of promotions) pr.details = mapCTKM[pr.promo_code] || [];

        const wishlistProductIds = wishlist.map(w => w.product_id);
        const donHopLeIds = new Set(allOrders.filter(o => o.status !== 'Đã hủy').map(o => o.order_id));
        const daBanTheoSP = {};
        for (const d of allDetails) {
            if (donHopLeIds.has(d.order_id)) daBanTheoSP[d.product_id] = (daBanTheoSP[d.product_id] || 0) + Number(d.quantity || 0);
        }

        for (const p of products) {
            if (!p.image_url) p.image_url = layAnhMacDinhTheoDanhMuc(p.category, p.product_name);
            else p.image_url = p.image_url.replace('auto=format', 'fm=jpg').replace('photo-1695048133142-1a20484d2569', 'photo-1510557880182-3d4d3cba35a5');
            if (!p.description) p.description = `${p.product_name} chính hãng từ ${p.supplier_name}. Bảo hành ${p.warranty_months || 12} tháng, đổi mới 30 ngày.`;
            const dg = reviews.filter(r => r.product_id === p.product_id);
            p.review_count = dg.length;
            p.avg_rating = dg.length > 0 ? Number((dg.reduce((s, r) => s + Number(r.rating), 0) / dg.length).toFixed(1)) : null;
            p.is_wishlisted = wishlistProductIds.includes(p.product_id);
            p.sold_count = daBanTheoSP[p.product_id] || 0;
        }

        const chiTietTheoHD = {};
        for (const d of allDetails) { (chiTietTheoHD[d.order_id] = chiTietTheoHD[d.order_id] || []).push(d); }
        const myOrders = uid ? allOrders.filter(o => o.user_id === uid).map(o => ({ ...o, details: chiTietTheoHD[o.order_id] || [] })) : [];
        const cartTotal = cart.reduce((s, i) => s + (i.price * i.quantity), 0);

        return { products, cart, cartTotal, addresses, campaigns, promotions, myOrders, notifications, reviews, wishlistProductIds };
    }

    // ==================================================================================
    // 3. NGHIỆP VỤ GIỎ HÀNG, KHUYẾN MÃI 3 KIỂU & ĐẶT HÀNG TẠO HÓA ĐƠN
    // ==================================================================================

    async batTatYeuThich(maKH, maSP) {
        if (!maKH) throw new Error("Vui lòng đăng nhập để lưu sản phẩm yêu thích.");
        return await khoSQL.batTatSanPhamYeuThich(Number(maKH), Number(maSP));
    }

    async themVaoGioHang(maKH, maSP, soLuong = 1) {
        const sp = await khoSQL.laySanPhamTheoMa(maSP);
        if (!sp) throw new Error("Sản phẩm không tồn tại.");
        if (sp.price <= 0) throw new Error(`Sản phẩm "${sp.product_name}" đang chờ nhập kho định giá, chưa mở bán.`);
        if (sp.stock_quantity < soLuong) throw new Error(`"${sp.product_name}" chỉ còn ${sp.stock_quantity} sản phẩm trong kho.`);

        const daCo = await khoSQL.layMotMonTrongGio(maKH, maSP);
        if (daCo) {
            const slMoi = daCo.quantity + Number(soLuong);
            if (slMoi > sp.stock_quantity) throw new Error(`Số lượng trong giỏ (${slMoi}) vượt quá tồn kho (${sp.stock_quantity}).`);
            await khoSQL.capNhatSoLuongGioHang(daCo.cart_id, slMoi);
            return { cart_id: daCo.cart_id, product_id: Number(maSP), quantity: slMoi };
        }
        const kq = await khoSQL.themVaoGioHang(maKH, maSP, soLuong);
        return { cart_id: kq.lastID, product_id: Number(maSP), quantity: Number(soLuong) };
    }

    async capNhatSoLuongGioHang(maGio, soLuong, maKH = null) {
        const sl = Number(soLuong);
        if (!Number.isFinite(sl) || !Number.isInteger(sl)) {
            throw new Error("Số lượng sản phẩm phải là số nguyên hợp lệ.");
        }
        const mon = await khoSQL.layMonGioTheoCartId(Number(maGio));
        if (!mon) throw new Error("Sản phẩm không tồn tại trong giỏ hàng.");
        if (maKH !== null && maKH !== undefined && Number(mon.user_id) !== Number(maKH)) {
            throw new Error("Bạn không có quyền chỉnh sửa giỏ hàng của tài khoản khác.");
        }
        if (sl <= 0) return await khoSQL.xoaMonKhoiGioHang(Number(maGio));
        if (Number(mon.price) <= 0) {
            throw new Error(`Sản phẩm "${mon.product_name}" đang chờ nhập kho định giá, chưa mở bán.`);
        }
        if (sl > Number(mon.stock_quantity)) {
            throw new Error(`"${mon.product_name}" chỉ còn ${mon.stock_quantity} sản phẩm trong kho.`);
        }
        return await khoSQL.capNhatSoLuongGioHang(Number(maGio), sl);
    }

    async xoaMonKhoiGioHang(maGio, maKH = null) {
        if (maKH !== null && maKH !== undefined) {
            const mon = await khoSQL.layMonGioTheoCartId(Number(maGio));
            if (mon && Number(mon.user_id) !== Number(maKH)) {
                throw new Error("Bạn không có quyền xóa giỏ hàng của tài khoản khác.");
            }
        }
        return await khoSQL.xoaMonKhoiGioHang(Number(maGio));
    }

    async themDiaChiKhachHang(maKH, tenNguoiNhan, sdt, diaChiGiao, nhan = 'Nhà riêng') {
        if (!tenNguoiNhan || !sdt || !diaChiGiao) throw new Error("Vui lòng điền đầy đủ họ tên, SĐT và địa chỉ giao hàng.");
        return await khoSQL.themDiaChiMoi(maKH, tenNguoiNhan.trim(), sdt.trim(), diaChiGiao.trim(), nhan.trim());
    }

    /** [NGHIỆP VỤ 3 KIỂU KHUYẾN MÃI + TRẦN GIẢM TỐI ĐA]: 1. Theo Tổng tiền đơn | 2. Theo Sản phẩm/Danh mục | 3. Combo số lượng / Toàn sàn */
    tinhTienGiamVoucher(voucher, dsMonChon, tongTienGoc) {
        const pct = Number(voucher.discount_percent);
        if (!Number.isFinite(pct) || pct <= 0 || pct > 90) throw new Error(`Mã "${voucher.promo_code}" có mức giảm không hợp lệ.`);
        const kieu = (voucher.promo_type || (Number(voucher.min_order_value) > 0 ? 'ORDER_TOTAL' : 'NO_CONDITION')).toUpperCase();
        if (!['COMBO_QTY', 'PRODUCT', 'ORDER_TOTAL', 'NO_CONDITION'].includes(kieu)) throw new Error(`Mã "${voucher.promo_code}" có loại khuyến mãi không hợp lệ.`);
        const donToiThieu = Number(voucher.min_order_value) || 0;
        const slToiThieu = Math.max(1, Number(voucher.min_qty) || 1);
        const giamToiDa = Number(voucher.max_discount_amount) || 0;
        const apTranGiam = (tienGiam) => (giamToiDa > 0 ? Math.min(tienGiam, giamToiDa) : tienGiam);

        if (kieu === 'COMBO_QTY') {
            const tongSL = dsMonChon.reduce((s, i) => s + (Number(i.quantity) || 0), 0);
            if (tongSL < slToiThieu) throw new Error(`Mã "${voucher.promo_code}" yêu cầu mua gộp từ ${slToiThieu} sản phẩm (hiện chọn ${tongSL} SP).`);
            return apTranGiam(Math.round((tongTienGoc * pct) / 100));
        }
        if (kieu === 'PRODUCT') {
            const maSPMucTieu = Number(voucher.target_product_id) || 0;
            const dmMucTieu = String(voucher.target_category || '').trim().toLowerCase();
            const tapMaSubForm = Array.isArray(voucher.details) && voucher.details.length > 0 ? new Set(voucher.details.map(d => Number(d.product_id))) : null;
            if (!maSPMucTieu && !dmMucTieu && !tapMaSubForm) throw new Error(`Mã "${voucher.promo_code}" chưa có sản phẩm hoặc danh mục áp dụng.`);
            const monKhop = dsMonChon.filter(item => {
                if (maSPMucTieu > 0) return Number(item.product_id) === maSPMucTieu;
                if (dmMucTieu) return String(item.category || '').trim().toLowerCase() === dmMucTieu;
                if (tapMaSubForm) return tapMaSubForm.has(Number(item.product_id));
                return true;
            });
            if (monKhop.length === 0) {
                throw new Error(`Mã "${voucher.promo_code}" chỉ áp dụng cho ${voucher.target_product_name || voucher.target_category || 'sản phẩm chỉ định'}.`);
            }
            const tongNhomHopLe = monKhop.reduce((s, i) => s + (Number(i.price) * Number(i.quantity)), 0);
            return apTranGiam(Math.round((tongNhomHopLe * pct) / 100));
        }
        if (kieu === 'ORDER_TOTAL' || donToiThieu > 0) {
            if (donToiThieu > 0 && tongTienGoc < donToiThieu) {
                throw new Error(`Mã "${voucher.promo_code}" yêu cầu đơn tối thiểu ${donToiThieu.toLocaleString('vi-VN')} ₫ (thiếu ${(donToiThieu - tongTienGoc).toLocaleString('vi-VN')} ₫).`);
            }
            return apTranGiam(Math.round((tongTienGoc * pct) / 100));
        }
        return apTranGiam(Math.round((tongTienGoc * pct) / 100));
    }

    /** [NGHIỆP VỤ ĐẶT HÀNG & TẠO HÓA ĐƠN]: Kiểm tra tồn kho -> Tính Voucher -> Trừ tồn kho (-SL) -> Lưu Master-Detail */
    async datHangThanhToan(maKH, tenKhach, diaChi, maVoucher, phuongThucTT, dsMaGioChon = null, dsMonKhachLe = null, sdtKhach = '') {
        return khoSQL.trongGiaoDichDatHang(khoGiaoDich => this.datHangTrongGiaoDich(khoGiaoDich, maKH, tenKhach, diaChi, maVoucher, phuongThucTT, dsMaGioChon, dsMonKhachLe, sdtKhach));
    }

    async datHangTrongGiaoDich(khoSQL, maKH, tenKhach, diaChi, maVoucher, phuongThucTT, dsMaGioChon, dsMonKhachLe, sdtKhach) {
        const uid = Number(maKH || 0);
        let dsMon = [];
        let laTachDon = false;
        const laKhachKhongLogin = Array.isArray(dsMonKhachLe) && dsMonKhachLe.length > 0;

        if (laKhachKhongLogin) {
            for (const g of dsMonKhachLe) {
                const sp = await khoSQL.laySanPhamTheoMa(Number(g.product_id));
                if (!sp) throw new Error(`Sản phẩm #${g.product_id} không tồn tại.`);
                if (sp.price <= 0) throw new Error(`Sản phẩm "${sp.product_name}" chưa định giá.`);
                dsMon.push({ cart_id: 0, product_id: sp.product_id, product_name: sp.product_name, category: sp.category, price: Number(sp.price), stock_quantity: Number(sp.stock_quantity), quantity: g.quantity === undefined ? 1 : Number(g.quantity) });
            }
        } else {
            if (!uid) throw new Error("Giỏ hàng đang trống! Hãy thêm sản phẩm trước khi thanh toán.");
            const toanBoGio = await khoSQL.layGioHangTheoKhach(uid);
            if (toanBoGio.length === 0) throw new Error("Giỏ hàng đang trống!");
            dsMon = toanBoGio;
            if (Array.isArray(dsMaGioChon)) {
                if (dsMaGioChon.length === 0) throw new Error("Vui lòng tích chọn ít nhất 1 sản phẩm để đặt hàng!");
                const tapChon = new Set(dsMaGioChon.map(Number));
                dsMon = toanBoGio.filter(i => tapChon.has(Number(i.cart_id)));
                laTachDon = true;
                if (dsMon.length === 0) throw new Error("Không tìm thấy sản phẩm đã chọn trong giỏ hàng.");
            }
        }

        const sdtSach = String(sdtKhach || '').replace(/[\s.-]/g, '');
        const diaChiSach = String(diaChi || '').trim();
        if (sdtSach && !/^0\d{9,10}$/.test(sdtSach)) throw new Error("Số điện thoại không hợp lệ (bắt đầu bằng 0, 10–11 số).");
        if (!diaChiSach || diaChiSach.length < 5) throw new Error("Vui lòng nhập đầy đủ địa chỉ giao hàng.");
        const tenHienThi = String(tenKhach || '').trim() ? (sdtSach ? `${String(tenKhach).trim()} (${sdtSach})` : String(tenKhach).trim()) : 'Khách vãng lai';

        // 1. Kiểm tra tồn kho & cộng tổng tiền gốc
        let tongTienGoc = 0;
        const dsTomTat = [];
        for (const item of dsMon) {
            if (!Number.isSafeInteger(Number(item.quantity)) || Number(item.quantity) <= 0) throw new Error(`Số lượng "${item.product_name}" không hợp lệ.`);
            if (!Number.isFinite(Number(item.price)) || Number(item.price) <= 0) throw new Error(`Sản phẩm "${item.product_name}" chưa định giá.`);
            if (item.quantity > item.stock_quantity) throw new Error(`"${item.product_name}" không đủ tồn kho (Còn: ${item.stock_quantity}).`);
            tongTienGoc += item.price * item.quantity;
            dsTomTat.push(`${item.product_name} (x${item.quantity})`);
        }

        // 2. Kiểm tra & trừ Voucher nếu có chọn
        let tienGiam = 0;
        let maDaDung = '';
        if (maVoucher && String(maVoucher).trim() !== '') {
            const codeSach = String(maVoucher).trim().toUpperCase();
            const voucher = await khoSQL.layMaKhuyenMaiTheoCode(codeSach);
            if (!voucher) throw new Error(`Mã khuyến mãi "${codeSach}" không hợp lệ hoặc đã bị Admin xóa.`);
            if (voucher.campaign_status !== 'Đang diễn ra') {
                throw new Error(`Mã "${codeSach}" thuộc chương trình "${voucher.campaign_name}" hiện [${voucher.campaign_status}], không thể dùng!`);
            }
            if (!voucher.campaign_in_date) throw new Error(`Mã "${codeSach}" chưa đến hoặc đã hết thời gian áp dụng.`);
            const gioiHanTong = Number(voucher.usage_limit) || 0;
            if (gioiHanTong > 0) {
                const daDungTong = await khoSQL.demLuotDungVoucher(voucher.promo_code);
                if (daDungTong >= gioiHanTong) {
                    throw new Error(`Mã "${voucher.promo_code}" đã hết lượt sử dụng (tối đa ${gioiHanTong} lượt).`);
                }
            }
            const gioiHanMoiKhach = Number(voucher.per_user_limit) || 0;
            if (gioiHanMoiKhach > 0) {
                if (uid <= 0) {
                    throw new Error(`Mã "${voucher.promo_code}" giới hạn mỗi tài khoản tối đa ${gioiHanMoiKhach} lần, vui lòng đăng nhập để sử dụng.`);
                }
                const daDungKhach = await khoSQL.demLuotDungVoucherTheoKhach(voucher.promo_code, uid);
                if (daDungKhach >= gioiHanMoiKhach) {
                    throw new Error(`Bạn đã sử dụng mã "${voucher.promo_code}" đạt giới hạn tối đa ${gioiHanMoiKhach} lần.`);
                }
            }
            voucher.details = await khoSQL.layChiTietKhuyenMaiTheoCode(voucher.promo_code);
            tienGiam = this.tinhTienGiamVoucher(voucher, dsMon, tongTienGoc);
            maDaDung = voucher.promo_code;
        }

        const thucThu = Math.max(0, tongTienGoc - tienGiam);
        let maHoaDon = '';
        for (let attempt = 0; attempt < 10; attempt++) {
            const ungVien = "HD-" + Math.floor(1000 + Math.random() * 9000);
            if (!(await khoSQL.kiemTraMaHoaDonTonTai(ungVien))) {
                maHoaDon = ungVien;
                break;
            }
        }
        if (!maHoaDon) {
            maHoaDon = "HD-" + String(Date.now()).slice(-6) + String(Math.floor(10 + Math.random() * 90));
        }
        const tomTatStr = dsTomTat.join(", ");

        // 3. Trừ tồn kho từng sản phẩm (-SL)
        for (const item of dsMon) {
            const kq = await khoSQL.truTonKhoKhiBanHang(item.product_id, item.quantity);
            if (kq.changes !== 1) throw new Error(`"${item.product_name}" không đủ tồn kho.`);
        }

        // 4. Lưu Master Hóa đơn + SubForm Chi tiết Hóa đơn + Hóa đơn VAT
        const kqHD = await khoSQL.taoHoaDonMoi(maHoaDon, uid, tenHienThi, diaChiSach, tomTatStr, tongTienGoc, tienGiam, thucThu, phuongThucTT || 'Thanh toán khi nhận hàng (COD)', 'Chờ xác nhận', maDaDung, 3);
        const chiTietDaTao = [];
        for (const item of dsMon) {
            const thanhTien = item.price * item.quantity;
            await khoSQL.themChiTietHoaDon(kqHD.lastID, item.product_id, item.product_name, item.quantity, item.price, thanhTien);
            chiTietDaTao.push({ product_id: item.product_id, product_name: item.product_name, quantity: item.quantity, unit_price: item.price, line_total: thanhTien });
        }
        let mstKhach = 'Khách lẻ (Cá nhân)';
        if (uid > 0) {
            const tk = await khoSQL.layTaiKhoanTheoMa(uid);
            if (tk && tk.tax_code) mstKhach = tk.tax_code;
        }
        await khoSQL.taoHoaDonVAT(kqHD.lastID, maHoaDon, 'Chờ xác nhận', uid, 3, mstKhach);

        // 5. Xóa món đã mua khỏi giỏ hàng (giữ lại món không tích chọn -> Tách đơn kiểu Shopee)
        if (!laKhachKhongLogin && uid > 0) {
            if (laTachDon) await khoSQL.xoaNhieuMonTrongGio(uid, dsMon.map(i => i.cart_id));
            else await khoSQL.xoaToanBoGioHang(uid);
        }

        // 6. Gửi thông báo cho Khách hàng và Admin
        await khoSQL.themThongBaoMoi('Customer', uid, `Đặt hàng thành công #${maHoaDon}`, `Đơn hàng #${maHoaDon} tổng thanh toán ${thucThu.toLocaleString('vi-VN')} ₫ đã được gửi tới cửa hàng.`, maHoaDon);
        await khoSQL.themThongBaoMoi('Admin', 0, `Đơn hàng mới #${maHoaDon} chờ xác nhận`, `Khách hàng ${tenHienThi} vừa đặt đơn #${maHoaDon} trị giá ${thucThu.toLocaleString('vi-VN')} ₫. Bấm C1 để xác nhận ngay.`, maHoaDon);

        return { orderId: kqHD.lastID, invoiceCode: maHoaDon, promoCode: maDaDung, totalAmount: tongTienGoc, discountAmount: tienGiam, finalAmount: thucThu, itemsSummary: tomTatStr, details: chiTietDaTao, status: 'Chờ xác nhận' };
    }

    async layDonHangKhachVangLai(dsMaHD = [], sdt = '') {
        const dsDon = await khoSQL.layHoaDonKhachVangLai(dsMaHD, sdt);
        if (!dsDon || dsDon.length === 0) return [];
        const tatCaCT = await khoSQL.layChiTietTatCaHoaDon();
        const nhomCT = {};
        for (const d of tatCaCT) { (nhomCT[d.order_id] = nhomCT[d.order_id] || []).push(d); }
        return dsDon.map(o => ({ ...o, details: nhomCT[o.order_id] || [] }));
    }

    async muaLaiDonHang(maHD, maKH) {
        const hd = await khoSQL.layHoaDonTheoMa(Number(maHD));
        if (!hd) throw new Error("Không tìm thấy đơn hàng để mua lại.");
        const targetUid = Number(maKH || 0);
        if (targetUid <= 0 || Number(hd.user_id) !== targetUid) {
            throw new Error("Bạn không có quyền mua lại đơn hàng của tài khoản khác.");
        }
        const chiTiet = await khoSQL.layChiTietHoaDonTheoMa(Number(maHD));
        const dsSP = await khoSQL.layDanhSachSanPham();
        const dsMon = chiTiet.length > 0 ? chiTiet : tachChuoiTomTatMonHang(hd.items_summary);

        const daThem = [];
        const boQua = [];
        for (const m of dsMon) {
            const sp = (m.product_id ? dsSP.find(p => p.product_id === m.product_id) : null) || dsSP.find(p => p.product_name.toLowerCase() === String(m.product_name || '').toLowerCase());
            if (!sp || sp.price <= 0 || sp.stock_quantity <= 0) { boQua.push(m.product_name); continue; }
            const daCo = await khoSQL.layMotMonTrongGio(targetUid, sp.product_id);
            if (daCo) {
                await khoSQL.capNhatSoLuongGioHang(daCo.cart_id, Math.min(daCo.quantity + (Number(m.quantity) || 1), sp.stock_quantity));
                daThem.push(daCo.cart_id);
            } else {
                const kq = await khoSQL.themVaoGioHang(targetUid, sp.product_id, Math.min(Number(m.quantity) || 1, sp.stock_quantity));
                if (kq?.lastID) daThem.push(kq.lastID);
            }
        }
        if (daThem.length === 0) throw new Error("Các sản phẩm trong đơn này hiện đã hết hàng.");
        return { cart_ids: daThem, skipped: boQua };
    }

    async huyDonHang(maHD, maKH, maHoaDonText = '') {
        return khoSQL.trongGiaoDichDatHang(async (khoGD) => {
            const hd = await khoGD.layHoaDonTheoMa(Number(maHD));
            if (!hd) throw new Error("Không tìm thấy đơn hàng.");
            const laChuDon = (Number(maKH) > 0 && Number(hd.user_id) === Number(maKH)) || (Number(hd.user_id) === 0 && maHoaDonText && maHoaDonText.trim() === String(hd.invoice_code).trim());
            if (!laChuDon) throw new Error("Bạn không có quyền hủy đơn hàng này.");
            if (hd.status !== 'Chờ xác nhận') throw new Error(`Chỉ được hủy khi đơn đang "Chờ xác nhận" (Hiện tại: ${hd.status}).`);

            // Cập nhật nguyên tử có điều kiện để chặn hoàn kho 2 lần khi bấm hủy đồng thời
            const kq = await khoGD.capNhatTrangThaiHoaDonCoDieuKien(hd.order_id, 'Chờ xác nhận', 'Đã hủy');
            if (!kq || kq.changes !== 1) {
                throw new Error("Đơn hàng đã được hủy hoặc thay đổi trạng thái trước đó.");
            }
            const chiTiet = await khoGD.layChiTietHoaDonTheoMa(hd.order_id);
            for (const d of chiTiet) {
                if (d.product_id > 0) await khoGD.hoanTonKhoTheoMaSP(d.product_id, d.quantity);
                else await khoGD.hoanTonKhoTheoTenSP(d.product_name, d.quantity);
            }
            await khoGD.themThongBaoMoi('Customer', Number(maKH) || 0, `Đã hủy đơn #${hd.invoice_code}`, `Đơn #${hd.invoice_code} đã được hủy thành công.`, hd.invoice_code);
            await khoGD.themThongBaoMoi('Admin', 0, `Khách hủy đơn #${hd.invoice_code}`, `Khách ${hd.customer_name} đã hủy đơn #${hd.invoice_code}. Hệ thống đã hoàn kho.`, hd.invoice_code);
            return { success: true };
        });
    }

    async guiDanhGiaSanPham(duLieu) {
        const maSP = Number(duLieu.product_id) || 0;
        const uid = Number(duLieu.user_id) || 0;
        if (!maSP || !duLieu.comment || !String(duLieu.comment).trim()) throw new Error("Vui lòng nhập nội dung đánh giá.");
        if (uid <= 0) throw new Error("Vui lòng đăng nhập tài khoản để gửi đánh giá sản phẩm.");
        const daMua = await khoSQL.kiemTraKhachDaMuaSanPham(uid, maSP);
        if (!daMua) {
            throw new Error("Chỉ khách hàng đã mua và hoàn thành đơn hàng chứa sản phẩm này mới có thể đánh giá.");
        }
        const daDanhGia = await khoSQL.kiemTraKhachDaDanhGiaSanPham(uid, maSP);
        if (daDanhGia) {
            throw new Error("Bạn đã đánh giá sản phẩm này rồi! Mỗi khách hàng chỉ được đánh giá 1 lần cho mỗi sản phẩm.");
        }
        const sao = Math.min(5, Math.max(1, Number(duLieu.rating) || 5));
        const tk = await khoSQL.layTaiKhoanTheoMa(uid);
        const tenKhach = (tk?.full_name || duLieu.customer_name || 'Khách mua hàng').trim();
        return await khoSQL.themDanhGiaSanPham(maSP, uid, tenKhach, sao, String(duLieu.comment).trim());
    }

    async khachCapNhatHoSo(maKH, hoTen, sdt, email = '', maSoThue = null) {
        if (!hoTen || !sdt) throw new Error("Vui lòng nhập đầy đủ họ tên và SĐT.");
        await khoSQL.capNhatHoSoTaiKhoan(Number(maKH), hoTen.trim(), sdt.trim(), (email || '').trim(), maSoThue);
        const account = await khoSQL.layTaiKhoanTheoMa(Number(maKH));
        if (!account) throw new Error("Tài khoản không tồn tại.");
        const { password, ...user } = account;
        return user;
    }

    async khachDoiMatKhau(maKH, matKhauCu, matKhauMoi) {
        if (!matKhauCu || !matKhauMoi || String(matKhauMoi).trim().length < 4) throw new Error("Mật khẩu mới phải từ 4 ký tự trở lên.");
        const nd = await khoSQL.layTaiKhoanTheoMa(Number(maKH));
        if (!nd || !verifyPassword(String(matKhauCu).trim(), nd.password)) throw new Error("Mật khẩu hiện tại không đúng.");
        return await khoSQL.doiMatKhauTaiKhoan(Number(maKH), hashPassword(String(matKhauMoi).trim()));
    }

    async khachXoaDiaChi(maDiaChi, maKH) { return await khoSQL.xoaDiaChi(Number(maDiaChi), Number(maKH)); }
    async danhDauDaDocThongBao(vaiTro, maKH = 0, dsMaDonKhachLe = []) { return await khoSQL.danhDauDaDocThongBao(vaiTro, Number(maKH) || 0, dsMaDonKhachLe); }

    // ==================================================================================
    // 4. NGHIỆP VỤ QUẢN TRỊ ADMIN (SẢN PHẨM, NHẬP KHO, HÓA ĐƠN, KHUYẾN MÃI, EXCEL)
    // ==================================================================================

    async adminThemSanPham(duLieu) {
        if (!duLieu.product_name?.trim()) throw new Error("Vui lòng nhập tên thiết bị.");
        if (!duLieu.category?.trim()) throw new Error("Vui lòng chọn danh mục.");
        if (!duLieu.supplier_name?.trim()) throw new Error("Vui lòng chọn nhà cung cấp.");
        const gia = Number(duLieu.price) || 0;
        if (gia < 0) throw new Error("Giá bán không được âm.");
        const anh = duLieu.image_url || layAnhMacDinhTheoDanhMuc(duLieu.category, duLieu.product_name);
        const moTa = duLieu.description || `${duLieu.product_name} chính hãng từ ${duLieu.supplier_name}.`;
        // Tồn kho sản phẩm mới luôn khởi tạo = 0 để mọi phát sinh tồn kho đều đi qua Phiếu Nhập Kho (+SL)
        return await khoSQL.themSanPhamMoi(duLieu.product_name.trim(), duLieu.category.trim(), gia, 0, duLieu.supplier_name.trim(), anh, moTa, duLieu.brand || '', Number(duLieu.warranty_months) || 12);
    }

    async adminCapNhatSanPham(maSP, duLieu) {
        const cu = await khoSQL.laySanPhamTheoMa(Number(maSP));
        if (!cu) throw new Error("Không tìm thấy sản phẩm cần sửa.");
        if (duLieu.price !== undefined && Number(duLieu.price) < 0) throw new Error("Giá bán không được âm.");
        // Khóa sửa trực tiếp tồn kho tại Form sửa SP để đảm bảo báo cáo Nhập - Bán - Tồn luôn khớp tuyệt đối
        if (duLieu.stock_quantity !== undefined && duLieu.stock_quantity !== '' && Number(duLieu.stock_quantity) !== Number(cu.stock_quantity)) {
            throw new Error("Không được sửa trực tiếp tồn kho tại đây! Vui lòng lập Phiếu Nhập Kho (+SL) hoặc xử lý Hóa đơn để thay đổi tồn kho.");
        }
        return await khoSQL.capNhatSanPham(
            Number(maSP),
            duLieu.product_name ? String(duLieu.product_name).trim() : cu.product_name,
            duLieu.category ? String(duLieu.category).trim() : cu.category,
            duLieu.price !== undefined ? Number(duLieu.price) : cu.price,
            cu.stock_quantity,
            duLieu.supplier_name ? String(duLieu.supplier_name).trim() : cu.supplier_name,
            duLieu.image_url ? String(duLieu.image_url).trim() : cu.image_url,
            duLieu.description ? String(duLieu.description).trim() : cu.description,
            duLieu.brand || cu.brand || '',
            duLieu.warranty_months !== undefined ? Number(duLieu.warranty_months) : (cu.warranty_months || 12)
        );
    }

    async adminXoaSanPham(maSP) {
        const daDung = await khoSQL.demSanPhamDaSuDung(Number(maSP));
        if (daDung > 0) throw new Error("Không thể xóa thiết bị đã phát sinh trong Hóa đơn hoặc Phiếu nhập kho!");
        await khoSQL.xoaDuLieuPhuSanPham(Number(maSP));
        return await khoSQL.xoaSanPham(Number(maSP));
    }

    /** [NGHIỆP VỤ LẬP PHIẾU NHẬP KHO]: Hỗ trợ 1 hoặc nhiều SP trong 1 phiếu + Transaction nguyên tử + Giá bán > Giá nhập */
    async adminLapPhieuNhapKho(duLieu) {
        const maNV = Number(duLieu.employee_id) || 2;
        const dsRaw = Array.isArray(duLieu.items) && duLieu.items.length > 0
            ? duLieu.items
            : [{ product_id: duLieu.product_id, quantity: duLieu.quantity, import_price: duLieu.import_price, selling_price: duLieu.selling_price }];

        return khoSQL.trongGiaoDichDatHang(async (khoGD) => {
            const dsHopLe = [];
            for (const row of dsRaw) {
                const maSP = Number(row.product_id);
                const sl = Number(row.quantity);
                const giaNhap = Number(row.import_price);
                const giaBanMoi = row.selling_price !== undefined && row.selling_price !== '' && row.selling_price !== null ? Number(row.selling_price) : null;

                if (!Number.isSafeInteger(sl) || sl <= 0) throw new Error("Số lượng nhập kho phải là số nguyên lớn hơn 0.");
                if (!Number.isFinite(giaNhap) || giaNhap <= 0) throw new Error("Đơn giá nhập phải lớn hơn 0 VNĐ.");
                const sp = await khoGD.laySanPhamTheoMa(maSP);
                if (!sp) throw new Error(`Không tìm thấy sản phẩm #${maSP} cần nhập kho.`);
                if (giaBanMoi !== null && (!Number.isFinite(giaBanMoi) || giaBanMoi <= giaNhap)) {
                    throw new Error(`Giá bán "${sp.product_name}" (${Number(giaBanMoi).toLocaleString('vi-VN')} ₫) phải lớn hơn giá vốn nhập (${giaNhap.toLocaleString('vi-VN')} ₫).`);
                }
                if (giaBanMoi === null && Number(sp.price) <= giaNhap) {
                    throw new Error(`Vui lòng nhập Giá bán mới cho "${sp.product_name}" lớn hơn giá vốn nhập (${giaNhap.toLocaleString('vi-VN')} ₫).`);
                }

                dsHopLe.push({
                    product_id: maSP,
                    product_name: sp.product_name,
                    supplier_name: sp.supplier_name,
                    quantity: sl,
                    import_price: giaNhap,
                    selling_price: giaBanMoi,
                    line_total: sl * giaNhap
                });
            }

            const kqPhieu = await khoGD.taoPhieuNhapNhieuSanPham(maNV, dsHopLe);
            for (const item of dsHopLe) {
                await khoGD.congTonKhoVaGiaKhiNhapHang(item.product_id, item.quantity, item.selling_price);
            }
            return { success: true, receiptId: kqPhieu.lastID, itemCount: dsHopLe.length, totalQty: kqPhieu.totalQty, totalCost: kqPhieu.totalCost };
        });
    }

    async adminNhapSanPhamTuExcel(dsSanPham) {
        if (!Array.isArray(dsSanPham) || dsSanPham.length === 0) throw new Error("File Excel không chứa dữ liệu.");
        let demThem = 0;
        const loi = [];
        for (let i = 0; i < dsSanPham.length; i++) {
            const m = dsSanPham[i];
            const ten = m.product_name || m['Tên sản phẩm'] || m['Tên thiết bị'];
            if (!ten || !String(ten).trim()) { loi.push(`Dòng ${i + 2}: Thiếu tên SP`); continue; }
            const dm = m.category || m['Danh mục'] || 'Khác';
            const ncc = m.supplier_name || m['Nhà cung cấp'] || 'Apple Việt Nam';
            const gia = Number(m.price || m['Giá bán'] || m['Đơn giá'] || 0) || 0;
            if (gia < 0) { loi.push(`Dòng ${i + 2}: Giá bán không được âm`); continue; }
            const moTa = String(m.description || m['Mô tả'] || '').trim() || `${ten} nhập từ Excel.`;
            // Tồn kho mặc định = 0 để mọi tăng tồn kho đều có Phiếu Nhập Kho tương ứng (đảm bảo cân đối Nhập-Bán-Tồn)
            await khoSQL.themSanPhamMoi(String(ten).trim(), String(dm).trim(), gia, 0, String(ncc).trim(), layAnhMacDinhTheoDanhMuc(dm, ten), moTa);
            demThem++;
        }
        return { insertedCount: demThem, total: dsSanPham.length, errors: loi };
    }

    /** [NGHIỆP VỤ DUYỆT / CHUYỂN TRẠNG THÁI HÓA ĐƠN 1 CHIỀU NGHIÊM NGẶT & HOÀN TỒN KHO NGUYÊN TỬ KHI HỦY] */
    async adminCapNhatTrangThaiHoaDon(maHD, trangThaiMoi, maNV = null) {
        const mucTieu = String(trangThaiMoi || '').trim();
        if (!Object.prototype.hasOwnProperty.call(CHUYEN_TRANG_THAI_HOP_LE, mucTieu)) {
            throw new Error(`Trạng thái "${mucTieu}" không hợp lệ.`);
        }
        return khoSQL.trongGiaoDichDatHang(async (khoGD) => {
            const hd = await khoGD.layHoaDonTheoMa(Number(maHD));
            if (!hd) throw new Error("Không tìm thấy hóa đơn.");
            if (hd.status === mucTieu) {
                return { success: true, orderId: hd.order_id, status: mucTieu, invoiceCode: hd.invoice_code };
            }
            const dsChoPhep = CHUYEN_TRANG_THAI_HOP_LE[hd.status] || [];
            if (!dsChoPhep.includes(mucTieu)) {
                if (hd.status === 'Đã hủy') throw new Error("Đơn đã hủy và hoàn kho, không thể mở lại!");
                if (hd.status === 'Hoàn thành') throw new Error("Đơn đã Hoàn thành quyết toán, không thể chuyển ngược trạng thái hay hủy!");
                throw new Error(`Không thể chuyển ngược trạng thái đơn từ "${hd.status}" sang "${mucTieu}" (chỉ cho phép chuyển tiến 1 chiều)!`);
            }

            // Cập nhật nguyên tử theo trạng thái cũ để tránh hoàn kho trùng lặp khi có 2 yêu cầu hủy đồng thời
            const kq = await khoGD.capNhatTrangThaiHoaDonCoDieuKien(hd.order_id, hd.status, mucTieu, maNV ? Number(maNV) : null);
            if (!kq || kq.changes !== 1) {
                throw new Error("Trạng thái đơn hàng vừa thay đổi bởi thao tác khác, vui lòng tải lại.");
            }
            if (mucTieu === 'Đã hủy') {
                const chiTiet = await khoGD.layChiTietHoaDonTheoMa(hd.order_id);
                for (const d of chiTiet) {
                    if (d.product_id > 0) await khoGD.hoanTonKhoTheoMaSP(d.product_id, d.quantity);
                    else await khoGD.hoanTonKhoTheoTenSP(d.product_name, d.quantity);
                }
            }
            await khoGD.themThongBaoMoi('Customer', Number(hd.user_id) || 0, `Cập nhật đơn hàng #${hd.invoice_code}`, `Đơn hàng #${hd.invoice_code} (${Number(hd.final_amount).toLocaleString('vi-VN')} ₫) đã chuyển trạng thái: ${mucTieu}.`, hd.invoice_code);
            return { success: true, orderId: hd.order_id, status: mucTieu, invoiceCode: hd.invoice_code };
        });
    }

    async adminThemNhanVien(duLieu) {
        if (!duLieu.full_name || !duLieu.position || !duLieu.phone) throw new Error("Vui lòng nhập đầy đủ họ tên, chức vụ và SĐT nhân viên.");
        const sdtSach = String(duLieu.phone).replace(/[\s.-]/g, '');
        if (!/^0\d{9,10}$/.test(sdtSach)) throw new Error("Số điện thoại nhân viên không hợp lệ (bắt đầu bằng 0, 10–11 số).");
        const luong = Number(duLieu.salary) || 0;
        if (luong <= 0) throw new Error("Lương cơ bản của nhân viên phải lớn hơn 0 VNĐ.");
        return await khoSQL.themNhanVienMoi(duLieu.full_name.trim(), duLieu.position.trim(), sdtSach, luong, duLieu.department || 'Bán hàng', duLieu.email || '');
    }

    async adminThemNhaCungCap(duLieu) {
        if (!duLieu.supplier_name || !duLieu.phone || !duLieu.address) throw new Error("Vui lòng nhập đầy đủ tên, SĐT và địa chỉ nhà cung cấp.");
        const tenNCC = duLieu.supplier_name.trim();
        const trung = await khoSQL.layNhaCungCapTheoTen(tenNCC);
        if (trung) throw new Error(`Nhà cung cấp "${tenNCC}" đã tồn tại trong hệ thống!`);
        return await khoSQL.themNhaCungCap(tenNCC, duLieu.phone.trim(), duLieu.address.trim(), duLieu.email || '');
    }

    async adminLuuChuongTrinhKM(duLieu) {
        const id = Number(duLieu.campaign_id || 0);
        const ma = String(duLieu.campaign_code || '').trim().toUpperCase();
        const ten = String(duLieu.campaign_name || '').trim();
        const tu = String(duLieu.start_date || '').trim();
        const den = String(duLieu.end_date || '').trim();
        if (!ma || !ten || !tu || !den) throw new Error("Vui lòng nhập đầy đủ Mã, Tên và Thời gian Chương trình khuyến mãi.");
        if (tu > den) throw new Error("Ngày bắt đầu không được lớn hơn ngày kết thúc!");
        const trung = await khoSQL.layChuongTrinhKMTheoMa(ma);
        if (trung && Number(trung.campaign_id) !== id) throw new Error(`Mã chương trình "${ma}" đã tồn tại!`);
        return await khoSQL.luuChuongTrinhKM(id, ma, ten, tu, den, String(duLieu.status || 'Đang diễn ra'), String(duLieu.description || '').trim());
    }

    async adminXoaChuongTrinhKM(idCTKM) {
        const dsKM = await khoSQL.layDanhSachMaKhuyenMai();
        const soCon = dsKM.filter(p => Number(p.campaign_id) === Number(idCTKM)).length;
        if (soCon > 0) throw new Error(`Không thể xóa! Chương trình này đang chứa ${soCon} mã khuyến mãi con.`);
        return await khoSQL.xoaChuongTrinhKM(Number(idCTKM));
    }

    async adminLuuMaKhuyenMai(duLieu) {
        const maCode = String(duLieu.promo_code || '').trim().toUpperCase();
        const phanTram = Number(duLieu.discount_percent);
        if (!maCode || !phanTram || phanTram <= 0 || phanTram > 90) throw new Error("Mã giảm giá không hợp lệ (1% – 90%).");
        const kieu = String(duLieu.promo_type || duLieu.condition_type || 'NO_CONDITION').toUpperCase();
        const donToiThieu = kieu === 'ORDER_TOTAL' ? Math.max(0, Number(duLieu.min_order_value) || 0) : 0;
        const slToiThieu = kieu === 'COMBO_QTY' ? Math.max(2, Number(duLieu.min_qty) || 2) : 1;
        const maSP = kieu === 'PRODUCT' ? Number(duLieu.target_product_id) || 0 : 0;
        let tenSP = String(duLieu.target_product_name || '').trim();
        if (maSP > 0 && !tenSP) { const sp = await khoSQL.laySanPhamTheoMa(maSP); if (sp) tenSP = sp.product_name; }

        const gioiHanLuot = Math.max(0, Number(duLieu.usage_limit) || 0);
        const giamToiDa = Math.max(0, Number(duLieu.max_discount_amount) || 0);
        const gioiHanMoiKhach = Math.max(0, Number(duLieu.per_user_limit) || 0);

        const kq = await khoSQL.luuMaKhuyenMai(maCode, phanTram, String(duLieu.description || '').trim(), donToiThieu, kieu === 'ORDER_TOTAL' ? 'MIN_ORDER' : 'NONE', kieu, kieu === 'PRODUCT' ? String(duLieu.target_category || '').trim() : '', maSP, tenSP, slToiThieu, Number(duLieu.campaign_id) || 1, gioiHanLuot, giamToiDa, gioiHanMoiKhach);
        if (kieu === 'PRODUCT' && maSP > 0) {
            const dsCT = await khoSQL.layChiTietKhuyenMaiTheoCode(maCode);
            const daCo = dsCT.some(d => Number(d.product_id) === maSP);
            if (!daCo) await khoSQL.themChiTietKhuyenMai(maCode, maSP, tenSP, 1, phanTram, 'Áp dụng theo SP chỉ định');
        }
        return kq;
    }

    async adminThemChiTietKM(duLieu) {
        const sp = await khoSQL.laySanPhamTheoMa(Number(duLieu.product_id));
        if (!sp) throw new Error("Sản phẩm không tồn tại.");
        return await khoSQL.themChiTietKhuyenMai(String(duLieu.promo_code).trim().toUpperCase(), sp.product_id, sp.product_name, Math.max(1, Number(duLieu.min_qty) || 1), Math.min(90, Math.max(1, Number(duLieu.discount_percent) || 10)), (duLieu.note || '').trim());
    }

    async adminXoaChiTietKM(id) { return await khoSQL.xoaChiTietKhuyenMai(Number(id)); }
    async adminXoaMaKhuyenMai(code) {
        const maSach = String(code || '').trim().toUpperCase();
        const daDung = await khoSQL.demLuotDungVoucher(maSach);
        if (daDung > 0) {
            throw new Error(`Không thể xóa mã khuyến mãi "${maSach}" vì đã phát sinh trong ${daDung} hóa đơn!`);
        }
        return await khoSQL.xoaMaKhuyenMai(maSach);
    }
    async adminXoaNhaCungCap(id) {
        const dem = await khoSQL.demSanPhamTheoNhaCungCap(Number(id));
        if (dem > 0) throw new Error(`Không thể xóa Nhà cung cấp đang liên kết với ${dem} sản phẩm!`);
        return await khoSQL.xoaNhaCungCap(Number(id));
    }
    async adminXoaNhanVien(id) {
        const dem = await khoSQL.demChungTuTheoNhanVien(Number(id));
        if (dem > 0) throw new Error(`Không thể xóa Nhân viên đã phụ trách ${dem} chứng từ!`);
        return await khoSQL.xoaNhanVien(Number(id));
    }
    async adminXoaTaiKhoan(id) {
        if (Number(id) === 1) throw new Error("Không thể xóa tài khoản Quản trị viên gốc.");
        const dem = await khoSQL.demHoaDonTheoKhachHang(Number(id));
        if (dem > 0) throw new Error(`Không thể xóa Khách hàng đã phát sinh ${dem} hóa đơn!`);
        return await khoSQL.xoaTaiKhoan(Number(id));
    }
    async adminXoaDiaChi(id) { return await khoSQL.xoaDiaChi(Number(id)); }
    async adminXoaDanhGia(id) { return await khoSQL.xoaDanhGiaSanPham(Number(id)); }

    // ==================================================================================
    // 5. BÁO CÁO THỐNG KÊ SQL (THEO THÁNG / QUÝ / NĂM & LIÊN KẾT NHẬP - BÁN - TỒN)
    // ==================================================================================

    async layBaoCaoThongKeSQL(tuNgay, denNgay) {
        const namHienTai = new Date().getFullYear();
        const sDate = tuNgay || `${namHienTai}-01-01 00:00:00`;
        const eDate = denNgay || `${namHienTai}-12-31 23:59:59`;
        const namDangXem = Number(String(sDate).slice(0, 4)) || namHienTai;

        const [
            quarterOrderSummary,
            processingSummary,
            monthOrderSummary,
            yearOrderSummary,
            quarterImportSummary,
            monthImportSummary,
            productStats,
            productImportSalesStats,
            threeYearStats,
            customerStats,
            employeeStats
        ] = await Promise.all([
            khoSQL.tinhTongTienHoaDonTheoQuySQL(sDate, eDate),
            khoSQL.tinhTongDonDangXuLySQL(sDate, eDate),
            khoSQL.tinhTongTienHoaDonTheoThangSQL(namDangXem),
            khoSQL.tinhTongTienHoaDonTheoNamSQL(),
            khoSQL.tinhTongChiNhapKhoTheoQuySQL(sDate, eDate),
            khoSQL.tinhTongChiNhapKhoTheoThangSQL(namDangXem),
            khoSQL.thongKeSanPhamBanDuocBaoNhieuSQL(sDate, eDate),
            khoSQL.thongKeLienKetNhapBanTonSanPhamSQL(sDate, eDate),
            khoSQL.tinhThuChiBaNamGanNhatSQL([namHienTai - 2, namHienTai - 1, namHienTai]),
            khoSQL.tinhTongTienKhachHangMuaTheoQuySQL(sDate, eDate),
            khoSQL.tinhDoanhSoNhanVienTheoQuySQL(sDate, eDate)
        ]);

        const tongThu = quarterOrderSummary.reduce((s, r) => s + (Number(r.tong_thuc_thu) || 0), 0);
        const tongChi = quarterImportSummary.reduce((s, r) => s + (Number(r.tong_chi_nhap) || 0), 0);
        const tongSLBan = productStats.reduce((s, r) => s + (Number(r.totalQty) || 0), 0);
        const soDonDangXuLy = Number(processingSummary?.so_don_dang_xu_ly) || 0;
        const tongTienDangXuLy = Number(processingSummary?.tong_tien_dang_xu_ly) || 0;

        return {
            startDate: sDate,
            endDate: eDate,
            summary: { income: tongThu, expense: tongChi, net: tongThu - tongChi, units: tongSLBan, pendingCount: soDonDangXuLy, pendingAmount: tongTienDangXuLy },
            processingSummary: { count: soDonDangXuLy, amount: tongTienDangXuLy },
            quarterOrderSummary,
            monthOrderSummary,
            yearOrderSummary,
            quarterImportSummary,
            monthImportSummary,
            productStats,
            productImportSalesStats,
            threeYearStats,
            customerStats,
            employeeStats
        };
    }

    // ==================================================================================
    // 6. TÌM KIẾM & LỌC NÂNG CAO BẰNG SQL (AND / OR / > / < / >= / <= / HAVING)
    //    Dùng chung cho Admin (Hóa đơn, SP, Khách hàng, Phiếu nhập, NV) + Web + App!
    // ==================================================================================

    async timKiemNangCaoBangSQL(loaiBang, tuKhoaRaw = '', tuyChon = {}) {
        const q = String(tuKhoaRaw || '').trim();
        const trangThai = String(tuyChon.status || 'ALL').trim();
        const sapXep = String(tuyChon.sort || 'newest').trim();
        const kieuGhep = String(tuyChon.logic || 'AND').toUpperCase() === 'OR' ? 'OR' : 'AND';

        const mapSapXepHD = {
            amount_desc: 'o.final_amount DESC, o.order_id DESC',
            amount_asc: 'o.final_amount ASC, o.order_id DESC',
            code_asc: 'o.invoice_code ASC',
            oldest: 'o.order_id ASC',
            newest: 'o.order_id DESC'
        };
        const mapSapXepSP = {
            price_asc: 'price ASC, product_id DESC',
            price_desc: 'price DESC, product_id DESC',
            name: 'product_name ASC',
            newest: 'product_id DESC'
        };

        const thamSo = [];
        const dsDieuKienLoc = [];
        const dsHaving = [];
        const thamSoHaving = [];

        const tachDanhSach = (chuoi) => String(chuoi || '').split(',').map(s => s.trim()).filter(Boolean);
        const chuanHoaTinhThanh = (t) => {
            const l = t.toLowerCase();
            if (/tphcm|tp\.?hcm|hồ chí minh|ho chi minh|hcm/i.test(l)) return '%hcm%';
            if (/hà nội|ha noi|hn/i.test(l)) return '%hà nội%';
            if (/đà nẵng|da nang/i.test(l)) return '%đà nẵng%';
            if (/cần thơ|can tho/i.test(l)) return '%cần thơ%';
            return `%${l}%`;
        };

        // --- A. GHÉP CÁC ĐIỀU KIỆN TỪ GIAO DIỆN BỘ LỌC NÂNG CAO ---
        if (loaiBang === 'orders') {
            if (trangThai && trangThai !== 'ALL') { dsDieuKienLoc.push('o.status = ?'); thamSo.push(trangThai); }

            // Thanh toán (hỗ trợ chọn 1 hoặc nhiều cách nhau bởi dấu phẩy -> OR)
            const dsThanhToan = tachDanhSach(tuyChon.payment).filter(x => x !== 'ALL');
            if (dsThanhToan.length > 0) {
                const orTT = dsThanhToan.map(pm => { thamSo.push(`%${pm.toLowerCase()}%`); return 'LOWER(COALESCE(o.payment_method, "")) LIKE ?'; });
                dsDieuKienLoc.push(`(${orTT.join(' OR ')})`);
            }

            if (tuyChon.voucher === 'HAS_VOUCHER') dsDieuKienLoc.push("(COALESCE(o.promo_code, '') != '' OR COALESCE(o.discount_amount, 0) > 0)");
            else if (tuyChon.voucher === 'NO_VOUCHER') dsDieuKienLoc.push("(COALESCE(o.promo_code, '') = '' AND COALESCE(o.discount_amount, 0) = 0)");

            if (tuyChon.minAmount !== undefined && tuyChon.minAmount !== '' && !isNaN(Number(tuyChon.minAmount))) {
                dsDieuKienLoc.push('o.final_amount >= ?'); thamSo.push(Number(tuyChon.minAmount));
            }
            if (tuyChon.maxAmount !== undefined && tuyChon.maxAmount !== '' && !isNaN(Number(tuyChon.maxAmount))) {
                dsDieuKienLoc.push('o.final_amount <= ?'); thamSo.push(Number(tuyChon.maxAmount));
            }
            if (tuyChon.year && tuyChon.year !== 'ALL' && !isNaN(Number(tuyChon.year))) {
                dsDieuKienLoc.push("CAST(strftime('%Y', o.created_at) AS INTEGER) = ?"); thamSo.push(Number(tuyChon.year));
            }
            if (tuyChon.quarter && tuyChon.quarter !== 'ALL' && !isNaN(Number(tuyChon.quarter))) {
                dsDieuKienLoc.push("((CAST(strftime('%m', o.created_at) AS INTEGER) - 1) / 3 + 1) = ?"); thamSo.push(Number(tuyChon.quarter));
            }
            if (tuyChon.month && tuyChon.month !== 'ALL' && !isNaN(Number(tuyChon.month))) {
                dsDieuKienLoc.push("CAST(strftime('%m', o.created_at) AS INTEGER) = ?"); thamSo.push(Number(tuyChon.month));
            }
            if (tuyChon.dateFrom) { dsDieuKienLoc.push('o.created_at >= ?'); thamSo.push(`${String(tuyChon.dateFrom).trim()} 00:00:00`); }
            if (tuyChon.dateTo) { dsDieuKienLoc.push('o.created_at <= ?'); thamSo.push(`${String(tuyChon.dateTo).trim()} 23:59:59`); }

            const dsKhuVuc = tachDanhSach(tuyChon.regions);
            if (dsKhuVuc.length > 0) {
                const orKV = dsKhuVuc.map(r => { thamSo.push(chuanHoaTinhThanh(r)); return "LOWER(COALESCE(o.shipping_address, '')) LIKE ?"; });
                dsDieuKienLoc.push(`(${orKV.join(' OR ')})`);
            }
        } else if (loaiBang === 'products') {
            const dsDM = tachDanhSach(tuyChon.categories);
            if (dsDM.length > 0) {
                const orDM = dsDM.map(c => { thamSo.push(c.toLowerCase()); return 'LOWER(category) = ?'; });
                dsDieuKienLoc.push(`(${orDM.join(' OR ')})`);
            }
            if (tuyChon.priceZero === '1' || tuyChon.priceZero === true) {
                dsDieuKienLoc.push('price = 0');
            } else {
                if (tuyChon.minPrice !== undefined && tuyChon.minPrice !== '' && !isNaN(Number(tuyChon.minPrice))) {
                    dsDieuKienLoc.push('price >= ?'); thamSo.push(Number(tuyChon.minPrice));
                }
                if (tuyChon.maxPrice !== undefined && tuyChon.maxPrice !== '' && !isNaN(Number(tuyChon.maxPrice))) {
                    dsDieuKienLoc.push('price <= ?'); thamSo.push(Number(tuyChon.maxPrice));
                }
            }
            if (tuyChon.minStock !== undefined && tuyChon.minStock !== '' && !isNaN(Number(tuyChon.minStock))) {
                dsDieuKienLoc.push('stock_quantity >= ?'); thamSo.push(Number(tuyChon.minStock));
            }
        } else if (loaiBang === 'customers') {
            if (tuyChon.role && tuyChon.role !== 'ALL') { dsDieuKienLoc.push('u.role = ?'); thamSo.push(String(tuyChon.role).trim()); }
            const dsKhuVuc = tachDanhSach(tuyChon.regions);
            if (dsKhuVuc.length > 0) {
                const orKV = dsKhuVuc.map(r => { thamSo.push(chuanHoaTinhThanh(r)); return "LOWER(COALESCE(u.address, '')) LIKE ?"; });
                dsDieuKienLoc.push(`(${orKV.join(' OR ')})`);
            }
            if (tuyChon.minSpent !== undefined && tuyChon.minSpent !== '' && !isNaN(Number(tuyChon.minSpent))) {
                dsHaving.push("COALESCE(SUM(CASE WHEN o.status = 'Hoàn thành' THEN o.final_amount ELSE 0 END), 0) >= ?");
                thamSoHaving.push(Number(tuyChon.minSpent));
            }
            if (tuyChon.minOrders !== undefined && tuyChon.minOrders !== '' && !isNaN(Number(tuyChon.minOrders))) {
                dsHaving.push("COUNT(CASE WHEN o.status = 'Hoàn thành' THEN o.order_id END) >= ?");
                thamSoHaving.push(Number(tuyChon.minOrders));
            }
        } else if (loaiBang === 'imports') {
            if (tuyChon.year && tuyChon.year !== 'ALL') { dsDieuKienLoc.push("CAST(strftime('%Y', ir.import_date) AS INTEGER) = ?"); thamSo.push(Number(tuyChon.year)); }
            if (tuyChon.quarter && tuyChon.quarter !== 'ALL') { dsDieuKienLoc.push("((CAST(strftime('%m', ir.import_date) AS INTEGER) - 1) / 3 + 1) = ?"); thamSo.push(Number(tuyChon.quarter)); }
            if (tuyChon.minAmount !== undefined && tuyChon.minAmount !== '') { dsDieuKienLoc.push('ir.total_cost >= ?'); thamSo.push(Number(tuyChon.minAmount)); }
        }

        // --- B. BIÊN DỊCH THÊM TỪ KHÓA / BIỂU THỨC GÕ TAY (AND / OR / > / <) ---
        const dieuKienTuKhoa = [];
        if (q) {
            const chuan = q
                .replace(/\s+(hoặc|hoac)\s+/gi, ' || ')
                .replace(/\s+(và|va)\s+/gi, ' && ')
                .replace(/\s+OR\s+/gi, ' || ')
                .replace(/\s+AND\s+/gi, ' && ')
                .replace(/\s*&\s*/g, ' && ');
            const docSo = (s) => {
                const l = String(s).toLowerCase().replace(/,/g, '.').trim();
                if (l.endsWith('tr')) return parseFloat(l) * 1000000;
                if (l.endsWith('k')) return parseFloat(l) * 1000;
                return parseFloat(l) || 0;
            };
            const nhomOrSQL = [];
            for (const nhom of chuan.split('||').map(s => s.trim()).filter(Boolean)) {
                const nhomAndSQL = [];
                for (const tk of nhom.split('&&').map(s => s.trim()).filter(Boolean)) {
                    const ss = tk.match(/^([a-zA-ZÀ-ỹ_]+)\s*(>=|<=|>|<|=)\s*([0-9.,]+(?:tr|k)?)$/i);
                    if (ss) {
                        const cotRaw = ss[1].toLowerCase(), toanTu = ss[2], giaTri = docSo(ss[3]);
                        let cotSQL = '';
                        if (loaiBang === 'products') cotSQL = (cotRaw.includes('gia') || cotRaw.includes('price')) ? 'price' : ((cotRaw.includes('ton') || cotRaw.includes('sl')) ? 'stock_quantity' : '');
                        else if (loaiBang === 'orders') cotSQL = (cotRaw.includes('tien') || cotRaw.includes('thuc')) ? 'o.final_amount' : (cotRaw.includes('goc') ? 'o.total_amount' : (cotRaw.includes('giam') ? 'o.discount_amount' : ''));
                        else if (loaiBang === 'employees' && cotRaw.includes('luong')) cotSQL = 'salary';
                        else if (loaiBang === 'customers') {
                            if (cotRaw.includes('chi') || cotRaw.includes('tien')) { dsHaving.push(`COALESCE(SUM(CASE WHEN o.status = 'Hoàn thành' THEN o.final_amount ELSE 0 END), 0) ${toanTu} ?`); thamSoHaving.push(giaTri); continue; }
                            if (cotRaw.includes('don')) { dsHaving.push(`COUNT(CASE WHEN o.status = 'Hoàn thành' THEN o.order_id END) ${toanTu} ?`); thamSoHaving.push(giaTri); continue; }
                        }
                        if (cotSQL) { nhomAndSQL.push(`${cotSQL} ${toanTu} ?`); thamSo.push(giaTri); continue; }
                    }
                    let chuoiTim = tk.replace(/^(tìm|tim|khách hàng|khach hang|ở|o)\s+/gi, '').trim();
                    if (/tphcm|tp\.?hcm|hcm/i.test(chuoiTim)) chuoiTim = 'hcm';
                    if (/hà nội|ha noi|hn/i.test(chuoiTim)) chuoiTim = 'hà nội';
                    const mau = `%${chuoiTim.toLowerCase()}%`;
                    if (loaiBang === 'customers') {
                        nhomAndSQL.push("(LOWER(u.full_name) LIKE ? OR LOWER(COALESCE(u.address,'')) LIKE ? OR LOWER(u.phone) LIKE ? OR LOWER(u.username) LIKE ?)");
                        thamSo.push(mau, mau, mau, mau);
                    } else if (loaiBang === 'orders') {
                        nhomAndSQL.push("(LOWER(o.invoice_code) LIKE ? OR LOWER(o.customer_name) LIKE ? OR LOWER(o.status) LIKE ? OR LOWER(o.items_summary) LIKE ? OR LOWER(COALESCE(o.promo_code,'')) LIKE ? OR LOWER(COALESCE(o.shipping_address,'')) LIKE ?)");
                        thamSo.push(mau, mau, mau, mau, mau, mau);
                    } else if (loaiBang === 'imports') {
                        nhomAndSQL.push("(LOWER(ir.product_name) LIKE ? OR LOWER(ir.supplier_name) LIKE ?)");
                        thamSo.push(mau, mau);
                    } else if (loaiBang === 'employees') {
                        nhomAndSQL.push("(LOWER(full_name) LIKE ? OR LOWER(position) LIKE ? OR LOWER(phone) LIKE ?)");
                        thamSo.push(mau, mau, mau);
                    } else {
                        nhomAndSQL.push("(LOWER(product_name) LIKE ? OR LOWER(category) LIKE ? OR LOWER(COALESCE(brand,'')) LIKE ? OR LOWER(supplier_name) LIKE ?)");
                        thamSo.push(mau, mau, mau, mau);
                    }
                }
                if (nhomAndSQL.length > 0) nhomOrSQL.push(`(${nhomAndSQL.join(' AND ')})`);
            }
            if (nhomOrSQL.length > 0) dieuKienTuKhoa.push(`(${nhomOrSQL.join(' OR ')})`);
        }

        const dsPhanCuoi = [];
        if (dsDieuKienLoc.length > 0) dsPhanCuoi.push(dsDieuKienLoc.length > 1 ? `(${dsDieuKienLoc.join(` ${kieuGhep} `)})` : dsDieuKienLoc[0]);
        if (dieuKienTuKhoa.length > 0) dsPhanCuoi.push(dieuKienTuKhoa.join(' AND '));

        const whereSQL = dsPhanCuoi.join(' AND ');
        const havingSQL = dsHaving.join(` ${kieuGhep} `);

        let rows = [];
        if (loaiBang === 'customers') rows = await khoSQL.timKiemKhachHangSQL(whereSQL, thamSo, havingSQL, thamSoHaving);
        else if (loaiBang === 'orders') {
            rows = await khoSQL.timKiemHoaDonSQL(whereSQL, thamSo, mapSapXepHD[sapXep] || 'o.order_id DESC');
            const tatCaCT = await khoSQL.layChiTietTatCaHoaDon();
            const mapCT = {};
            for (const d of tatCaCT) { (mapCT[d.order_id] = mapCT[d.order_id] || []).push(d); }
            rows.forEach(o => { o.details = mapCT[o.order_id] || []; });
        } else if (loaiBang === 'imports') rows = await khoSQL.timKiemPhieuNhapSQL(whereSQL, thamSo);
        else if (loaiBang === 'employees') rows = await khoSQL.timKiemNhanVienSQL(whereSQL, thamSo);
        else rows = await khoSQL.timKiemSanPhamSQL(whereSQL, thamSo, mapSapXepSP[sapXep] || 'product_id DESC');

        const sqlPreview = (whereSQL ? `WHERE ${whereSQL}` : 'SELECT * (Tất cả)') + (havingSQL ? ` HAVING ${havingSQL}` : '');
        return { rows, sqlPreview, appliedFilters: true, params: [...thamSo, ...thamSoHaving] };
    }
}

module.exports = new NghiepVuCuaHang();
