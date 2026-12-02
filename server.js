const express = require('express');
const path = require('path');
const bll = require('./BLL/storeBLL');

const app = express();
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// Trang chủ mặc định trên Web là Trang Quản Trị (Web Admin)
app.get('/', (req, res) => res.redirect('/admin.html'));

// =====================================================================
// 1. API ĐĂNG NHẬP & ĐĂNG KÝ (ADMIN & KHÁCH HÀNG)
// =====================================================================
app.post('/api/auth/login', async (req, res) => {
    try {
        const user = await bll.login(req.body.username, req.body.password, req.body.required_role);
        res.json({ success: true, message: `Đăng nhập thành công!`, user });
    } catch (e) {
        res.status(400).json({ success: false, message: e.message });
    }
});

app.post('/api/auth/register', async (req, res) => {
    try {
        const user = await bll.createUserAccount({ ...req.body, role: 'Customer' });
        res.json({ success: true, message: "Đăng ký tài khoản thành công! Chào mừng bạn đến với Điện Máy Việt.", user });
    } catch (e) {
        res.status(400).json({ success: false, message: e.message });
    }
});

// =====================================================================
// 2. API DÀNH CHO WEB ADMIN QUẢN TRỊ
// =====================================================================
app.get('/api/admin/data', async (req, res) => {
    try {
        const data = await bll.getAdminFullData();
        res.json({ success: true, data });
    } catch (e) {
        res.status(400).json({ success: false, message: e.message });
    }
});

app.post('/api/admin/users', async (req, res) => {
    try {
        await bll.createUserAccount(req.body);
        res.json({ success: true, message: "Đã tạo tài khoản mới thành công!" });
    } catch (e) {
        res.status(400).json({ success: false, message: e.message });
    }
});

app.post('/api/admin/products', async (req, res) => {
    try {
        await bll.adminAddProduct(req.body);
        res.json({ success: true, message: "Đã thêm thiết bị mới! Đơn giá và tồn kho mặc định là 0 cho đến khi lập Phiếu Nhập Kho." });
    } catch (e) {
        res.status(400).json({ success: false, message: e.message });
    }
});

app.post('/api/admin/products/bulk', async (req, res) => {
    try {
        const result = await bll.adminImportProductsFromExcel(req.body.products);
        res.json({
            success: true,
            message: `Đã nhập thành công ${result.insertedCount}/${result.total} sản phẩm từ file Excel!`,
            result
        });
    } catch (e) {
        res.status(400).json({ success: false, message: e.message });
    }
});

app.post('/api/admin/imports', async (req, res) => {
    try {
        await bll.adminCreateImport(req.body);
        res.json({ success: true, message: "Đã lập phiếu nhập kho, cộng tồn kho và cập nhật đơn giá bán!" });
    } catch (e) {
        res.status(400).json({ success: false, message: e.message });
    }
});

app.post('/api/admin/employees', async (req, res) => {
    try {
        await bll.adminAddEmployee(req.body);
        res.json({ success: true, message: "Đã thêm nhân viên mới!" });
    } catch (e) {
        res.status(400).json({ success: false, message: e.message });
    }
});

app.post('/api/admin/suppliers', async (req, res) => {
    try {
        await bll.adminAddSupplier(req.body);
        res.json({ success: true, message: "Đã thêm nhà cung cấp mới!" });
    } catch (e) {
        res.status(400).json({ success: false, message: e.message });
    }
});

app.post('/api/admin/promotions', async (req, res) => {
    try {
        await bll.adminAddPromo(req.body);
        res.json({ success: true, message: "Đã phát hành mã khuyến mãi mới!" });
    } catch (e) {
        res.status(400).json({ success: false, message: e.message });
    }
});

app.put('/api/admin/products/:id', async (req, res) => {
    try {
        await bll.adminUpdateProduct(req.params.id, req.body);
        res.json({ success: true, message: "Đã cập nhật thông tin sản phẩm!" });
    } catch (e) {
        res.status(400).json({ success: false, message: e.message });
    }
});

app.delete('/api/admin/products/:id', async (req, res) => {
    try {
        await bll.adminDeleteProduct(req.params.id);
        res.json({ success: true, message: "Đã xóa sản phẩm khỏi danh mục!" });
    } catch (e) {
        res.status(400).json({ success: false, message: e.message });
    }
});

app.put('/api/admin/orders/:id/status', async (req, res) => {
    try {
        const result = await bll.adminUpdateOrderStatus(req.params.id, req.body.status);
        res.json({
            success: true,
            message: `Đã xác nhận đơn hàng #${result.invoiceCode} (${req.body.status})!`,
            data: result
        });
    } catch (e) {
        res.status(400).json({ success: false, message: e.message });
    }
});

app.delete('/api/admin/suppliers/:id', async (req, res) => {
    try {
        await bll.adminDeleteSupplier(req.params.id);
        res.json({ success: true, message: "Đã xóa nhà cung cấp!" });
    } catch (e) {
        res.status(400).json({ success: false, message: e.message });
    }
});

app.delete('/api/admin/promotions/:code', async (req, res) => {
    try {
        await bll.adminDeletePromotion(req.params.code);
        res.json({ success: true, message: "Đã xóa mã khuyến mãi!" });
    } catch (e) {
        res.status(400).json({ success: false, message: e.message });
    }
});

app.delete('/api/admin/employees/:id', async (req, res) => {
    try {
        await bll.adminDeleteEmployee(req.params.id);
        res.json({ success: true, message: "Đã xóa hồ sơ nhân viên!" });
    } catch (e) {
        res.status(400).json({ success: false, message: e.message });
    }
});

app.delete('/api/admin/users/:id', async (req, res) => {
    try {
        await bll.adminDeleteUser(req.params.id);
        res.json({ success: true, message: "Đã xóa tài khoản!" });
    } catch (e) {
        res.status(400).json({ success: false, message: e.message });
    }
});

app.delete('/api/admin/addresses/:id', async (req, res) => {
    try {
        await bll.adminDeleteAddress(req.params.id);
        res.json({ success: true, message: "Đã xóa địa chỉ!" });
    } catch (e) {
        res.status(400).json({ success: false, message: e.message });
    }
});

app.delete('/api/admin/reviews/:id', async (req, res) => {
    try {
        await bll.adminDeleteReview(req.params.id);
        res.json({ success: true, message: "Đã xóa đánh giá!" });
    } catch (e) {
        res.status(400).json({ success: false, message: e.message });
    }
});

// =====================================================================
// 3. API DÀNH CHO APP KHÁCH HÀNG (WPF DESKTOP APP & MOBILE APP)
// =====================================================================
app.get(['/api/app/data', '/api/app/data/:userId'], async (req, res) => {
    try {
        res.json({ success: true, data: await bll.getCustomerAppData(req.params.userId || 0) });
    } catch (e) {
        res.status(400).json({ success: false, message: e.message });
    }
});

app.post('/api/app/wishlist/toggle', async (req, res) => {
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
});

app.post('/api/app/cart', async (req, res) => {
    try {
        const result = await bll.addToCart(req.body.user_id, req.body.product_id, req.body.quantity);
        res.json({ success: true, message: "Đã thêm sản phẩm vào giỏ hàng!", data: result });
    } catch (e) {
        res.status(400).json({ success: false, message: e.message });
    }
});

app.put('/api/app/cart/:id', async (req, res) => {
    try {
        await bll.updateCartQuantity(req.params.id, req.body.quantity);
        res.json({ success: true, message: "Đã cập nhật số lượng!" });
    } catch (e) {
        res.status(400).json({ success: false, message: e.message });
    }
});

app.delete('/api/app/cart/:id', async (req, res) => {
    try {
        await bll.removeCartItem(req.params.id);
        res.json({ success: true, message: "Đã xóa khỏi giỏ hàng!" });
    } catch (e) {
        res.status(400).json({ success: false, message: e.message });
    }
});

app.post('/api/app/address', async (req, res) => {
    try {
        await bll.addCustomerAddress(req.body.user_id, req.body.recipient_name, req.body.phone, req.body.shipping_address, req.body.label);
        res.json({ success: true, message: "Đã lưu địa chỉ nhận hàng!" });
    } catch (e) {
        res.status(400).json({ success: false, message: e.message });
    }
});

app.delete('/api/app/address/:id', async (req, res) => {
    try {
        await bll.customerDeleteAddress(req.params.id, req.query.userId || req.body.user_id);
        res.json({ success: true, message: "Đã xóa địa chỉ!" });
    } catch (e) {
        res.status(400).json({ success: false, message: e.message });
    }
});

app.put('/api/app/profile/:id', async (req, res) => {
    try {
        const updated = await bll.customerUpdateProfile(req.params.id, req.body.full_name, req.body.phone, req.body.email);
        res.json({ success: true, message: "Cập nhật thông tin tài khoản thành công!", user: updated });
    } catch (e) {
        res.status(400).json({ success: false, message: e.message });
    }
});

app.put('/api/app/change-password/:id', async (req, res) => {
    try {
        await bll.customerChangePassword(req.params.id, req.body.old_password, req.body.new_password);
        res.json({ success: true, message: "Đổi mật khẩu thành công!" });
    } catch (e) {
        res.status(400).json({ success: false, message: e.message });
    }
});

app.post('/api/app/checkout', async (req, res) => {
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
            message: `Đặt hàng thành công! Mã đơn #${result.invoiceCode} (${result.finalAmount.toLocaleString('vi-VN')} ₫) đã gửi tới cửa hàng. Mời bạn tiếp tục mua sắm!`,
            data: result
        });
    } catch (e) {
        res.status(400).json({ success: false, message: e.message });
    }
});

app.post('/api/app/guest-orders', async (req, res) => {
    try {
        const orders = await bll.getGuestOrders(req.body.invoice_codes || [], req.body.phone || '');
        res.json({ success: true, data: orders });
    } catch (e) {
        res.status(400).json({ success: false, message: e.message });
    }
});

app.post('/api/app/orders/:id/cancel', async (req, res) => {
    try {
        await bll.customerCancelOrder(req.params.id, req.body.user_id || 0, req.body.invoice_code || '');
        res.json({ success: true, message: "Đã hủy đơn hàng và hoàn lại tồn kho!" });
    } catch (e) {
        res.status(400).json({ success: false, message: e.message });
    }
});

app.post('/api/app/orders/:id/reorder', async (req, res) => {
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
});

app.post('/api/app/reviews', async (req, res) => {
    try {
        await bll.customerAddReview(req.body);
        res.json({ success: true, message: "Cảm ơn bạn đã gửi đánh giá sản phẩm!" });
    } catch (e) {
        res.status(400).json({ success: false, message: e.message });
    }
});

app.post('/api/notifications/read', async (req, res) => {
    try {
        await bll.markNotificationsRead(req.body.target_role || 'Customer', req.body.user_id || 0);
        res.json({ success: true });
    } catch (e) {
        res.status(400).json({ success: false, message: e.message });
    }
});

const PORT = 3000;
if (require.main === module) {
    app.listen(PORT, () => {
        console.log(`===================================================================`);
        console.log(`🖥️  WEB ADMIN QUẢN TRỊ:               http://localhost:${PORT}/admin.html`);
        console.log(`📱  APP KHÁCH HÀNG (DESKTOP .EXE):    CustomerDesktopApp/DienMayVietApp.exe`);
        console.log(`===================================================================`);
    });
}

module.exports = app;
