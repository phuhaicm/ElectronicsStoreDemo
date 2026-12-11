const express = require('express');
const path = require('path');
const storeController = require('./Controllers/storeController');

/**
 * ======================================================================================
 * ĐIỂM KHỞI CHẠY SERVER HTTP (ROUTER ĐỊNH TUYẾN - MÔ HÌNH KIẾN TRÚC 3 LỚP / MVC)
 *   [GUI / View: public/admin.html, public/index.html, public/app.html, WPF Desktop App]
 *        <--> [Router: server.js]
 *        <--> [Controller: Controllers/storeController.js]
 *        <--> [BLL / Service: BLL/storeBLL.js]
 *        <--> [DAL / Repository: DAL/storeDAL.js & DAL/db.js]
 *        <--> [Database 3NF: SQLite database_cnpm.db]
 * ======================================================================================
 */

const app = express();
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// Định tuyến nhanh trang Web Mua Hàng & Web Quản Trị
app.get('/admin', (req, res) => res.redirect('/admin.html'));
app.get('/shop', (req, res) => res.redirect('/index.html'));

// =====================================================================
// 1. API XÁC THỰC & ĐĂNG KÝ (ADMIN & KHÁCH HÀNG)
// =====================================================================
app.post('/api/auth/login', (req, res) => storeController.login(req, res));
app.post('/api/auth/register', (req, res) => storeController.register(req, res));

// =====================================================================
// 2. API DÀNH CHO WEB ADMIN QUẢN TRỊ
// =====================================================================
app.get('/api/admin/data', (req, res) => storeController.getAdminData(req, res));
app.post('/api/admin/users', (req, res) => storeController.adminCreateUser(req, res));
app.delete('/api/admin/users/:id', (req, res) => storeController.adminDeleteUser(req, res));

app.post('/api/admin/products', (req, res) => storeController.adminAddProduct(req, res));
app.post('/api/admin/products/bulk', (req, res) => storeController.adminBulkImportProducts(req, res));
app.put('/api/admin/products/:id', (req, res) => storeController.adminUpdateProduct(req, res));
app.delete('/api/admin/products/:id', (req, res) => storeController.adminDeleteProduct(req, res));

app.post('/api/admin/imports', (req, res) => storeController.adminCreateImport(req, res));

app.post('/api/admin/employees', (req, res) => storeController.adminAddEmployee(req, res));
app.delete('/api/admin/employees/:id', (req, res) => storeController.adminDeleteEmployee(req, res));

app.post('/api/admin/suppliers', (req, res) => storeController.adminAddSupplier(req, res));
app.delete('/api/admin/suppliers/:id', (req, res) => storeController.adminDeleteSupplier(req, res));

app.post('/api/admin/campaigns', (req, res) => storeController.adminSaveCampaign(req, res));
app.delete('/api/admin/campaigns/:id', (req, res) => storeController.adminDeleteCampaign(req, res));
app.get('/api/admin/stats/sql', (req, res) => storeController.adminGetSqlStats(req, res));
app.get('/api/admin/search/sql', (req, res) => storeController.adminSqlSearch(req, res));

app.post('/api/admin/promotions', (req, res) => storeController.adminAddPromo(req, res));
app.delete('/api/admin/promotions/:code', (req, res) => storeController.adminDeletePromotion(req, res));
app.post('/api/admin/promotion-details', (req, res) => storeController.adminAddPromoDetail(req, res));
app.delete('/api/admin/promotion-details/:id', (req, res) => storeController.adminDeletePromoDetail(req, res));

app.put('/api/admin/orders/:id/status', (req, res) => storeController.adminUpdateOrderStatus(req, res));
app.delete('/api/admin/addresses/:id', (req, res) => storeController.adminDeleteAddress(req, res));
app.delete('/api/admin/reviews/:id', (req, res) => storeController.adminDeleteReview(req, res));

// =====================================================================
// 3. API DÀNH CHO WEB MUA HÀNG, MOBILE APP & NATIVE WPF DESKTOP APP
// =====================================================================
app.get(['/api/app/data', '/api/app/data/:userId'], (req, res) => storeController.getCustomerData(req, res));
app.post('/api/app/wishlist/toggle', (req, res) => storeController.toggleWishlist(req, res));
app.post('/api/app/cart', (req, res) => storeController.addToCart(req, res));
app.put('/api/app/cart/:id', (req, res) => storeController.updateCartQty(req, res));
app.delete('/api/app/cart/:id', (req, res) => storeController.removeCartItem(req, res));

app.post('/api/app/address', (req, res) => storeController.addAddress(req, res));
app.delete('/api/app/address/:id', (req, res) => storeController.deleteAddress(req, res));

app.put('/api/app/profile/:id', (req, res) => storeController.updateProfile(req, res));
app.put('/api/app/change-password/:id', (req, res) => storeController.changePassword(req, res));

app.post('/api/app/checkout', (req, res) => storeController.checkout(req, res));
app.post('/api/app/guest-orders', (req, res) => storeController.getGuestOrders(req, res));
app.post('/api/app/orders/:id/cancel', (req, res) => storeController.cancelOrder(req, res));
app.post('/api/app/orders/:id/reorder', (req, res) => storeController.reorder(req, res));
app.post('/api/app/reviews', (req, res) => storeController.addReview(req, res));

app.post('/api/notifications/read', (req, res) => storeController.markNotificationsRead(req, res));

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
