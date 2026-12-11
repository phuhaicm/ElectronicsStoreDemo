const bll = require('../BLL/storeBLL');

/**
 * ======================================================================================
 * TẦNG ĐIỀU KHIỂN (CONTROLLER LAYER - MÔ HÌNH 3 LỚP KẾT HỢP MVC)
 * File: Controllers/storeController.js
 * Luồng kiến trúc chuẩn:
 *   [GUI / View: Web Admin, Web Khách Hàng, WPF App]
 *        <--> [Controller: storeController.js]
 *        <--> [BLL / Service: storeBLL.js]
 *        <--> [DAL / Repository: storeDAL.js]
 *        <--> [SQLite Database: database_cnpm.db]
 * ======================================================================================
 */

class StoreController {
    // 1. Xác thực & Đăng ký
    async login(req, res) {
        try {
            const user = await bll.login(req.body.username, req.body.password, req.body.required_role);
            res.json({ success: true, message: "Đăng nhập thành công!", user });
        } catch (e) {
            res.status(400).json({ success: false, message: e.message });
        }
    }

    async register(req, res) {
        try {
            const user = await bll.createUserAccount({ ...req.body, role: 'Customer' });
            res.json({ success: true, message: "Đăng ký tài khoản thành công! Chào mừng bạn đến với Điện Máy Việt.", user });
        } catch (e) {
            res.status(400).json({ success: false, message: e.message });
        }
    }

    // 2. Quản trị Hệ thống (Web Admin)
    async getAdminData(req, res) {
        try {
            const data = await bll.getAdminFullData();
            res.json({ success: true, data });
        } catch (e) {
            res.status(400).json({ success: false, message: e.message });
        }
    }

    async adminCreateUser(req, res) {
        try {
            await bll.createUserAccount(req.body);
            res.json({ success: true, message: "Đã tạo tài khoản mới thành công!" });
        } catch (e) {
            res.status(400).json({ success: false, message: e.message });
        }
    }

    async adminAddProduct(req, res) {
        try {
            await bll.adminAddProduct(req.body);
            res.json({ success: true, message: "Đã thêm thiết bị mới! Đơn giá và tồn kho mặc định là 0 cho đến khi lập Phiếu Nhập Kho." });
        } catch (e) {
            res.status(400).json({ success: false, message: e.message });
        }
    }

    async adminBulkImportProducts(req, res) {
        try {
            const result = await bll.adminImportProductsFromExcel(req.body.products);
            res.json({
                success: true,
                message: `Đã đọc file Excel thành công: Nhập ${result.insertedCount}/${result.total} sản phẩm vào danh mục!`,
                result
            });
        } catch (e) {
            res.status(400).json({ success: false, message: e.message });
        }
    }

    async adminCreateImport(req, res) {
        try {
            await bll.adminCreateImport(req.body);
            res.json({ success: true, message: "Đã lập phiếu nhập kho, tự động tăng tồn kho và cập nhật đơn giá bán!" });
        } catch (e) {
            res.status(400).json({ success: false, message: e.message });
        }
    }

    async adminAddEmployee(req, res) {
        try {
            await bll.adminAddEmployee(req.body);
            res.json({ success: true, message: "Đã lưu hồ sơ nhân viên mới!" });
        } catch (e) {
            res.status(400).json({ success: false, message: e.message });
        }
    }

    async adminAddSupplier(req, res) {
        try {
            await bll.adminAddSupplier(req.body);
            res.json({ success: true, message: "Đã thêm nhà cung cấp mới!" });
        } catch (e) {
            res.status(400).json({ success: false, message: e.message });
        }
    }

    async adminAddPromo(req, res) {
        try {
            await bll.adminAddPromo(req.body);
            res.json({ success: true, message: "Đã lưu chương trình khuyến mãi!" });
        } catch (e) {
            res.status(400).json({ success: false, message: e.message });
        }
    }

    async adminAddPromoDetail(req, res) {
        try {
            await bll.adminAddPromoDetail(req.body);
            res.json({ success: true, message: "Đã thêm dòng sản phẩm vào SubForm Chi tiết khuyến mãi!" });
        } catch (e) {
            res.status(400).json({ success: false, message: e.message });
        }
    }

    async adminDeletePromoDetail(req, res) {
        try {
            await bll.adminDeletePromoDetail(req.params.id);
            res.json({ success: true, message: "Đã xóa dòng chi tiết khuyến mãi!" });
        } catch (e) {
            res.status(400).json({ success: false, message: e.message });
        }
    }

    async adminUpdateProduct(req, res) {
        try {
            await bll.adminUpdateProduct(req.params.id, req.body);
            res.json({ success: true, message: "Đã cập nhật thông tin sản phẩm!" });
        } catch (e) {
            res.status(400).json({ success: false, message: e.message });
        }
    }

    async adminDeleteProduct(req, res) {
        try {
            await bll.adminDeleteProduct(req.params.id);
            res.json({ success: true, message: "Đã xóa sản phẩm khỏi danh mục!" });
        } catch (e) {
            res.status(400).json({ success: false, message: e.message });
        }
    }

    async adminUpdateOrderStatus(req, res) {
        try {
            const result = await bll.adminUpdateOrderStatus(req.params.id, req.body.status, req.body.employee_id);
            res.json({
                success: true,
                message: `Đã cập nhật hóa đơn #${result.invoiceCode} sang trạng thái [${req.body.status}]!`,
                data: result
            });
        } catch (e) {
            res.status(400).json({ success: false, message: e.message });
        }
    }

    async adminDeleteSupplier(req, res) {
        try {
            await bll.adminDeleteSupplier(req.params.id);
            res.json({ success: true, message: "Đã xóa nhà cung cấp!" });
        } catch (e) {
            res.status(400).json({ success: false, message: e.message });
        }
    }

    async adminDeletePromotion(req, res) {
        try {
            await bll.adminDeletePromotion(req.params.code);
            res.json({ success: true, message: "Đã xóa mã khuyến mãi!" });
        } catch (e) {
            res.status(400).json({ success: false, message: e.message });
        }
    }

    /** [CTRL-CAMPAIGN-01] Lưu (Thêm/Sửa) Chương trình Khuyến mãi Lớn */
    async adminSaveCampaign(req, res) {
        try {
            await bll.adminSaveCampaign(req.body);
            res.json({ success: true, message: "Đã lưu Chương trình Khuyến mãi thành công!" });
        } catch (e) {
            res.status(400).json({ success: false, message: e.message });
        }
    }

    /** [CTRL-CAMPAIGN-02] Xóa Chương trình Khuyến mãi Lớn */
    async adminDeleteCampaign(req, res) {
        try {
            await bll.adminDeleteCampaign(req.params.id);
            res.json({ success: true, message: "Đã xóa Chương trình Khuyến mãi!" });
        } catch (e) {
            res.status(400).json({ success: false, message: e.message });
        }
    }

    /** [CTRL-SQL-STATS] API trả về Báo cáo Thống kê tính trực tiếp bằng SQLite SQL */
    async adminGetSqlStats(req, res) {
        try {
            const data = await bll.getSqlStatisticsReport(req.query.startDate, req.query.endDate);
            res.json({ success: true, data });
        } catch (e) {
            res.status(400).json({ success: false, message: e.message });
        }
    }

    /** [CTRL-SQL-SEARCH] API Tìm kiếm nâng cao AND/OR/>/< thực thi trực tiếp bằng SQL */
    async adminSqlSearch(req, res) {
        try {
            const entity = req.query.entity || 'products';
            const q = req.query.q || '';
            const status = req.query.status || 'ALL';
            const sort = req.query.sort || 'newest';
            const result = await bll.searchAdvancedBySql(entity, q, { status, sort });
            res.json({ success: true, data: result });
        } catch (e) {
            res.status(400).json({ success: false, message: e.message });
        }
    }

    async adminDeleteEmployee(req, res) {
        try {
            await bll.adminDeleteEmployee(req.params.id);
            res.json({ success: true, message: "Đã xóa hồ sơ nhân viên!" });
        } catch (e) {
            res.status(400).json({ success: false, message: e.message });
        }
    }

    async adminDeleteUser(req, res) {
        try {
            await bll.adminDeleteUser(req.params.id);
            res.json({ success: true, message: "Đã xóa tài khoản!" });
        } catch (e) {
            res.status(400).json({ success: false, message: e.message });
        }
    }

    async adminDeleteAddress(req, res) {
        try {
            await bll.adminDeleteAddress(req.params.id);
            res.json({ success: true, message: "Đã xóa địa chỉ!" });
        } catch (e) {
            res.status(400).json({ success: false, message: e.message });
        }
    }

    async adminDeleteReview(req, res) {
        try {
            await bll.adminDeleteReview(req.params.id);
            res.json({ success: true, message: "Đã xóa đánh giá!" });
        } catch (e) {
            res.status(400).json({ success: false, message: e.message });
        }
    }

    // 3. Khách hàng (Web Mua Hàng, App Desktop WPF & Mobile App)
    async getCustomerData(req, res) {
        try {
            res.json({ success: true, data: await bll.getCustomerAppData(req.params.userId || 0) });
        } catch (e) {
            res.status(400).json({ success: false, message: e.message });
        }
    }

    async toggleWishlist(req, res) {
        try {
            const result = await bll.toggleWishlist(req.body.user_id, req.body.product_id);
            res.json({
                success: true,
                message: result.added ? "Đã thêm vào danh sách Yêu thích!" : "Đã bỏ khỏi danh sách Yêu thích!",
                data: result
            });
        } catch (e) {
            res.status(400).json({ success: false, message: e.message });
        }
    }

    async addToCart(req, res) {
        try {
            const result = await bll.addToCart(req.body.user_id, req.body.product_id, req.body.quantity);
            res.json({ success: true, message: "Đã thêm sản phẩm vào giỏ hàng!", data: result });
        } catch (e) {
            res.status(400).json({ success: false, message: e.message });
        }
    }

    async updateCartQty(req, res) {
        try {
            await bll.updateCartQuantity(req.params.id, req.body.quantity);
            res.json({ success: true, message: "Đã cập nhật số lượng!" });
        } catch (e) {
            res.status(400).json({ success: false, message: e.message });
        }
    }

    async removeCartItem(req, res) {
        try {
            await bll.removeCartItem(req.params.id);
            res.json({ success: true, message: "Đã xóa khỏi giỏ hàng!" });
        } catch (e) {
            res.status(400).json({ success: false, message: e.message });
        }
    }

    async addAddress(req, res) {
        try {
            await bll.addCustomerAddress(req.body.user_id, req.body.recipient_name, req.body.phone, req.body.shipping_address, req.body.label);
            res.json({ success: true, message: "Đã lưu địa chỉ nhận hàng!" });
        } catch (e) {
            res.status(400).json({ success: false, message: e.message });
        }
    }

    async deleteAddress(req, res) {
        try {
            await bll.customerDeleteAddress(req.params.id, req.query.userId || req.body?.user_id);
            res.json({ success: true, message: "Đã xóa địa chỉ!" });
        } catch (e) {
            res.status(400).json({ success: false, message: e.message });
        }
    }

    async updateProfile(req, res) {
        try {
            const updated = await bll.customerUpdateProfile(req.params.id, req.body.full_name, req.body.phone, req.body.email);
            res.json({ success: true, message: "Cập nhật thông tin tài khoản thành công!", user: updated });
        } catch (e) {
            res.status(400).json({ success: false, message: e.message });
        }
    }

    async changePassword(req, res) {
        try {
            await bll.customerChangePassword(req.params.id, req.body.old_password, req.body.new_password);
            res.json({ success: true, message: "Đổi mật khẩu thành công!" });
        } catch (e) {
            res.status(400).json({ success: false, message: e.message });
        }
    }

    async checkout(req, res) {
        try {
            const result = await bll.checkoutFromApp(
                req.body.user_id || 0,
                req.body.customer_name,
                req.body.shipping_address,
                req.body.promo_code,
                req.body.payment_method,
                req.body.selected_cart_ids,
                req.body.guest_items,
                req.body.customer_phone
            );
            res.json({
                success: true,
                message: `Đặt hàng thành công! Mã đơn #${result.invoiceCode} (${result.finalAmount.toLocaleString('vi-VN')} ₫) đã gửi tới cửa hàng. Tồn kho đã tự động trừ!`,
                data: result
            });
        } catch (e) {
            res.status(400).json({ success: false, message: e.message });
        }
    }

    async getGuestOrders(req, res) {
        try {
            const orders = await bll.getGuestOrders(req.body.invoice_codes || [], req.body.phone || '');
            res.json({ success: true, data: orders });
        } catch (e) {
            res.status(400).json({ success: false, message: e.message });
        }
    }

    async cancelOrder(req, res) {
        try {
            await bll.customerCancelOrder(req.params.id, req.body.user_id || 0, req.body.invoice_code || '');
            res.json({ success: true, message: "Đã hủy đơn hàng và hoàn lại tồn kho!" });
        } catch (e) {
            res.status(400).json({ success: false, message: e.message });
        }
    }

    async reorder(req, res) {
        try {
            const result = await bll.reorderFromOrder(req.params.id, req.body.user_id);
            const skipNote = (result.skipped && result.skipped.length > 0)
                ? ` (Bỏ qua hết hàng: ${result.skipped.join(', ')})`
                : '';
            res.json({
                success: true,
                message: `Đã thêm lại sản phẩm vào giỏ hàng!${skipNote}`,
                data: result
            });
        } catch (e) {
            res.status(400).json({ success: false, message: e.message });
        }
    }

    async addReview(req, res) {
        try {
            await bll.customerAddReview(req.body);
            res.json({ success: true, message: "Cảm ơn bạn đã gửi nhận xét đánh giá!" });
        } catch (e) {
            res.status(400).json({ success: false, message: e.message });
        }
    }

    async markNotificationsRead(req, res) {
        try {
            await bll.markNotificationsRead(req.body.target_role, req.body.user_id || 0);
            res.json({ success: true });
        } catch (e) {
            res.status(400).json({ success: false, message: e.message });
        }
    }
}

module.exports = new StoreController();
