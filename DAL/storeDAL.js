const db = require('./db');

/**
 * ======================================================================================
 * TẦNG TRUY XUẤT DỮ LIỆU (DATA ACCESS LAYER - DAL)
 * File: DAL/storeDAL.js
 * Nhiệm vụ: Chịu trách nhiệm trực tiếp thực thi các câu lệnh SQL (SELECT, INSERT, UPDATE, DELETE)
 * tương tác với CSDL SQLite (database_cnpm.db). Tách biệt hoàn toàn với tầng BLL và GUI.
 * ======================================================================================
 */

class StoreDAL {
    // --- HÀM LẤY THỜI GIAN ĐỊA PHƯƠNG CHUẨN (YYYY-MM-DD HH:mm:ss) ---
    getLocalTimeStr() {
        const d = new Date();
        const pad = (n) => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
    }

    // --- CÁC PHƯƠNG THỨC NỀN TẢNG THỰC THI SQL TRONG SQLITE ---
    
    runQuery(sql, params = []) {
        return new Promise((resolve, reject) => {
            db.run(sql, params, function(err) {
                if (err) reject(err);
                else resolve({ lastID: this.lastID, changes: this.changes });
            });
        });
    }

    getAll(sql, params = []) {
        return new Promise((resolve, reject) => {
            db.all(sql, params, (err, rows) => {
                if (err) reject(err);
                else resolve(rows);
            });
        });
    }

    getOne(sql, params = []) {
        return new Promise((resolve, reject) => {
            db.get(sql, params, (err, row) => {
                if (err) reject(err);
                else resolve(row);
            });
        });
    }

    // ==================================================================================
    // 1. QUẢN LÝ TÀI KHOẢN & VAI TRÒ (USERS & ROLES)
    // ==================================================================================

    /** [QUERY-00] SELECT roles */
    getRoles() {
        return this.getAll("SELECT * FROM roles ORDER BY role_id ASC");
    }

    /** [QUERY-01] SELECT users: Xác thực đăng nhập tài khoản */
    getUserByCredentials(username, password) {
        const sql = "SELECT user_id, username, full_name, COALESCE(email, '') as email, phone, COALESCE(address, '') as address, role FROM users WHERE username = ? AND password = ?";
        return this.getOne(sql, [username, password]);
    }

    /** [QUERY-02] SELECT users: Kiểm tra trùng tên đăng nhập */
    getUserByUsername(username) {
        const sql = "SELECT * FROM users WHERE username = ?";
        return this.getOne(sql, [username]);
    }

    /** [QUERY-02B] SELECT users: Lấy thông tin người dùng theo ID */
    getUserById(userId) {
        return this.getOne("SELECT * FROM users WHERE user_id = ?", [userId]);
    }

    /** [QUERY-03] SELECT users: Lấy toàn bộ danh sách tài khoản kèm địa chỉ */
    getUsers() {
        const sql = "SELECT user_id, username, full_name, COALESCE(email, '') as email, phone, COALESCE(address, '') as address, role, created_at FROM users ORDER BY user_id DESC";
        return this.getAll(sql);
    }

    /** [QUERY-04] INSERT users: Thêm tài khoản mới vào hệ thống */
    insertUser(username, password, fullName, email, phone, role, address = '') {
        const nowStr = this.getLocalTimeStr();
        const sql = "INSERT INTO users (username, password, full_name, email, phone, address, role, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)";
        return this.runQuery(sql, [username, password, fullName, email || '', phone, address || '', role, nowStr]);
    }

    /** [QUERY-04B] UPDATE users: Cập nhật thông tin hồ sơ */
    updateUserProfile(userId, fullName, phone, email = '') {
        return this.runQuery("UPDATE users SET full_name = ?, phone = ?, email = ? WHERE user_id = ?", [fullName, phone, email, userId]);
    }

    /** [QUERY-04C] UPDATE users: Đổi mật khẩu */
    updateUserPassword(userId, newPassword) {
        return this.runQuery("UPDATE users SET password = ? WHERE user_id = ?", [newPassword, userId]);
    }

    /** [QUERY-04D] DELETE users: Xóa tài khoản người dùng */
    deleteUser(userId) {
        const sql = "DELETE FROM users WHERE user_id = ?";
        return this.runQuery(sql, [userId]);
    }

    // ==================================================================================
    // 2. QUẢN LÝ SẢN PHẨM (PRODUCTS)
    // ==================================================================================

    /** [QUERY-05] SELECT products: Lấy toàn bộ danh sách sản phẩm */
    getProducts() {
        const sql = "SELECT * FROM products ORDER BY product_id DESC";
        return this.getAll(sql);
    }

    /** [QUERY-06] SELECT products: Lấy chi tiết sản phẩm theo ID */
    getProductById(id) {
        const sql = "SELECT * FROM products WHERE product_id = ?";
        return this.getOne(sql, [id]);
    }

    /** [QUERY-07] INSERT products: Thêm sản phẩm mới vào danh mục */
    addProduct(productName, category, price, stockQuantity, supplierName, imageUrl = null, description = null, brand = '', warrantyMonths = 12) {
        const sql = "INSERT INTO products (product_name, category, brand, price, stock_quantity, supplier_name, warranty_months, image_url, description) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)";
        return this.runQuery(sql, [productName, category, brand, price, stockQuantity, supplierName, warrantyMonths, imageUrl, description]);
    }

    /** [QUERY-07B] UPDATE products: Cập nhật thông tin sản phẩm */
    updateProduct(productId, productName, category, price, stockQuantity, supplierName, imageUrl, description, brand = '', warrantyMonths = 12) {
        const sql = "UPDATE products SET product_name = ?, category = ?, brand = ?, price = ?, stock_quantity = ?, supplier_name = ?, warranty_months = ?, image_url = ?, description = ? WHERE product_id = ?";
        return this.runQuery(sql, [productName, category, brand, price, stockQuantity, supplierName, warrantyMonths, imageUrl, description, productId]);
    }

    /** [QUERY-07C] DELETE products: Xóa sản phẩm khỏi danh mục */
    deleteProduct(productId) {
        const sql = "DELETE FROM products WHERE product_id = ?";
        return this.runQuery(sql, [productId]);
    }

    /** [QUERY-08] UPDATE products: Cập nhật tồn kho và giá bán khi LẬP PHIẾU NHẬP HÀNG */
    updateProductStockAndPrice(productId, addQuantity, newSellingPrice = null) {
        if (newSellingPrice !== null && Number(newSellingPrice) > 0) {
            const sql = "UPDATE products SET stock_quantity = stock_quantity + ?, price = ? WHERE product_id = ?";
            return this.runQuery(sql, [addQuantity, Number(newSellingPrice), productId]);
        } else {
            const sql = "UPDATE products SET stock_quantity = stock_quantity + ? WHERE product_id = ?";
            return this.runQuery(sql, [addQuantity, productId]);
        }
    }

    /** [QUERY-09] UPDATE products: Trừ tồn kho khi khách hàng đặt mua thành công */
    deductProductStock(productId, quantity) {
        const sql = "UPDATE products SET stock_quantity = stock_quantity - ? WHERE product_id = ?";
        return this.runQuery(sql, [quantity, productId]);
    }

    /** [QUERY-09B] UPDATE products: Hoàn lại tồn kho khi hủy đơn hàng */
    restoreProductStockById(productId, quantity) {
        return this.runQuery("UPDATE products SET stock_quantity = stock_quantity + ? WHERE product_id = ?", [quantity, productId]);
    }

    restoreProductStockByName(productName, quantity) {
        const sql = "UPDATE products SET stock_quantity = stock_quantity + ? WHERE product_name = ?";
        return this.runQuery(sql, [quantity, productName]);
    }

    /** [QUERY-09C] Kiểm tra ràng buộc khóa ngoại trước khi xóa danh mục (Không làm lủng dữ liệu lịch sử) */
    async countProductUsage(productId) {
        const r1 = await this.getOne("SELECT COUNT(*) as cnt FROM order_details WHERE product_id = ?", [productId]);
        const r2 = await this.getOne("SELECT COUNT(*) as cnt FROM import_details WHERE product_id = ?", [productId]);
        return (r1?.cnt || 0) + (r2?.cnt || 0);
    }

    async countSupplierProducts(supplierId) {
        const sup = await this.getOne("SELECT supplier_name FROM suppliers WHERE supplier_id = ?", [supplierId]);
        if (!sup) return 0;
        const r = await this.getOne("SELECT COUNT(*) as cnt FROM products WHERE supplier_id = ? OR supplier_name = ?", [supplierId, sup.supplier_name]);
        return r?.cnt || 0;
    }

    async countUserOrders(userId) {
        const r = await this.getOne("SELECT COUNT(*) as cnt FROM orders WHERE user_id = ?", [userId]);
        return r?.cnt || 0;
    }

    async countEmployeeUsage(employeeId) {
        const r1 = await this.getOne("SELECT COUNT(*) as cnt FROM orders WHERE employee_id = ?", [employeeId]);
        const r2 = await this.getOne("SELECT COUNT(*) as cnt FROM import_receipts WHERE employee_id = ?", [employeeId]);
        return (r1?.cnt || 0) + (r2?.cnt || 0);
    }

    // ==================================================================================
    // 3. QUẢN LÝ PHIẾU NHẬP HÀNG & CHI TIẾT PHIẾU NHẬP (IMPORT_RECEIPTS & IMPORT_DETAILS)
    // ==================================================================================

    /** [QUERY-10] SELECT import_receipts kèm tên nhân viên kho */
    getImports() {
        const sql = `
            SELECT ir.*, COALESCE(e.full_name, 'Phạm Thu Trang') as employee_name
            FROM import_receipts ir
            LEFT JOIN employees e ON ir.employee_id = e.employee_id
            ORDER BY ir.receipt_id DESC`;
        return this.getAll(sql);
    }

    /** [QUERY-10B] SELECT import_details (SubForm của import_receipts) */
    getAllImportDetails() {
        return this.getAll("SELECT * FROM import_details ORDER BY import_detail_id DESC");
    }

    /** [QUERY-11] INSERT import_receipts & import_details */
    async insertImportReceipt(supplierName, productName, quantity, importPrice, totalCost, productId = 0, employeeId = 2) {
        const nowStr = this.getLocalTimeStr();
        const sup = await this.getOne("SELECT supplier_id FROM suppliers WHERE supplier_name = ?", [supplierName]);
        const supId = sup ? sup.supplier_id : 1;
        const sql = "INSERT INTO import_receipts (supplier_id, employee_id, product_id, supplier_name, product_name, quantity, import_price, total_cost, import_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)";
        const res = await this.runQuery(sql, [supId, employeeId || 2, productId || 0, supplierName, productName, quantity, importPrice, totalCost, nowStr]);
        if (res && res.lastID) {
            await this.runQuery(
                "INSERT INTO import_details (receipt_id, product_id, product_name, quantity, import_price, line_total) VALUES (?, ?, ?, ?, ?, ?)",
                [res.lastID, productId || 0, productName, quantity, importPrice, totalCost]
            );
        }
        return res;
    }

    // ==================================================================================
    // 4. QUẢN LÝ ĐƠN HÀNG, CHI TIẾT ĐƠN & HÓA ĐƠN VAT (ORDERS, ORDER_DETAILS, INVOICES)
    // ==================================================================================

    /** [QUERY-12] SELECT orders: Ưu tiên hóa đơn mới nhất lên đầu + JOIN nhân viên & khách hàng */
    getOrders() {
        const sql = `
            SELECT o.*,
                   COALESCE(i.tax_code, '0316889922') as tax_code,
                   COALESCE(i.payment_status, 'Chờ xử lý') as invoice_payment_status,
                   COALESCE(e.full_name, 'Trần Ngọc Anh') as employee_name,
                   COALESCE(u.phone, '') as user_phone
            FROM orders o
            LEFT JOIN invoices i ON o.order_id = i.order_id
            LEFT JOIN employees e ON o.employee_id = e.employee_id
            LEFT JOIN users u ON o.user_id = u.user_id
            ORDER BY o.order_id DESC`;
        return this.getAll(sql);
    }

    /** [QUERY-12B] SELECT orders: Lấy chi tiết 1 đơn hàng theo ID */
    getOrderById(orderId) {
        return this.getOne("SELECT * FROM orders WHERE order_id = ?", [orderId]);
    }

    /** [QUERY-12C] SELECT order_details: Lấy toàn bộ chi tiết dòng hàng */
    getAllOrderDetails() {
        return this.getAll("SELECT * FROM order_details ORDER BY detail_id DESC");
    }

    /** [QUERY-12D] SELECT invoices: Lấy toàn bộ hóa đơn VAT */
    getInvoices() {
        return this.getAll("SELECT * FROM invoices ORDER BY invoice_id DESC");
    }

    /** [QUERY-13] INSERT orders: Lưu đơn hàng mới (có khóa ngoại user_id & employee_id) */
    insertOrder(invoiceCode, userId, customerName, shippingAddress, itemsSummary, totalAmount, discountAmount, finalAmount, paymentMethod, status = 'Chờ xác nhận', promoCode = '', employeeId = 3) {
        const nowStr = this.getLocalTimeStr();
        const sql = `INSERT INTO orders (invoice_code, user_id, employee_id, customer_name, shipping_address, items_summary, total_amount, discount_amount, final_amount, payment_method, status, promo_code, created_at)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
        return this.runQuery(sql, [invoiceCode, userId, employeeId || 3, customerName, shippingAddress, itemsSummary, totalAmount, discountAmount, finalAmount, paymentMethod, status, promoCode || '', nowStr]);
    }

    /** [QUERY-12F] SELECT orders cho khách vãng lai (theo danh sách mã HĐ hoặc số điện thoại) */
    getOrdersByCodesOrPhone(invoiceCodes = [], phone = '') {
        const codes = Array.isArray(invoiceCodes) ? invoiceCodes.filter(Boolean).map(c => String(c).trim()) : [];
        const cleanPhone = String(phone || '').trim();
        const conds = [];
        const params = [];
        if (codes.length > 0) {
            conds.push(`o.invoice_code IN (${codes.map(() => '?').join(',')})`);
            params.push(...codes);
        }
        if (cleanPhone.length >= 6) {
            conds.push(`(o.customer_name LIKE ? OR o.shipping_address LIKE ?)`);
            params.push(`%${cleanPhone}%`, `%${cleanPhone}%`);
        }
        if (conds.length === 0) return Promise.resolve([]);
        const sql = `
            SELECT o.*, COALESCE(i.tax_code, '0316889922') as tax_code, COALESCE(i.payment_status, 'Chờ xử lý') as invoice_payment_status
            FROM orders o
            LEFT JOIN invoices i ON o.order_id = i.order_id
            WHERE ${conds.join(' OR ')}
            ORDER BY o.order_id DESC`;
        return this.getAll(sql, params);
    }

    /** [QUERY-13A] INSERT order_details & invoices */
    insertOrderDetail(orderId, productId, productName, quantity, unitPrice, lineTotal) {
        return this.runQuery(
            "INSERT INTO order_details (order_id, product_id, product_name, quantity, unit_price, line_total) VALUES (?, ?, ?, ?, ?, ?)",
            [orderId, productId, productName, quantity, unitPrice, lineTotal]
        );
    }

    insertInvoice(orderId, invoiceCode, paymentStatus = 'Chờ xử lý', userId = 0, employeeId = 3) {
        const nowStr = this.getLocalTimeStr();
        return this.runQuery(
            "INSERT INTO invoices (order_id, user_id, employee_id, invoice_code, tax_code, issued_date, issued_by, payment_status) VALUES (?, ?, ?, ?, '0316889922', ?, 'Hệ thống Điện Máy Việt', ?)",
            [orderId, userId || 0, employeeId || 3, invoiceCode, nowStr, paymentStatus]
        );
    }

    /** [QUERY-13B] UPDATE orders & invoices status (cập nhật cả nhân viên xác nhận) */
    updateOrderStatus(orderId, status, employeeId = null) {
        const invStatus = status === 'Hoàn thành' ? 'Đã quyết toán' : (status === 'Đã hủy' ? 'Đã hủy' : 'Đã xác nhận');
        this.runQuery("UPDATE invoices SET payment_status = ? WHERE order_id = ?", [invStatus, orderId]);
        if (employeeId) {
            return this.runQuery("UPDATE orders SET status = ?, employee_id = ? WHERE order_id = ?", [status, employeeId, orderId]);
        }
        return this.runQuery("UPDATE orders SET status = ? WHERE order_id = ?", [status, orderId]);
    }

    // ==================================================================================
    // 5. QUẢN LÝ GIỎ HÀNG & DANH SÁCH YÊU THÍCH (CART_ITEMS & WISHLIST)
    // ==================================================================================

    /** [QUERY-14] SELECT cart_items */
    getCartByUser(userId) {
        const sql = `
            SELECT c.cart_id, c.product_id, c.quantity, p.product_name, p.price, p.stock_quantity, p.category, p.image_url
            FROM cart_items c
            JOIN products p ON c.product_id = p.product_id
            WHERE c.user_id = ?`;
        return this.getAll(sql, [userId]);
    }

    /** [QUERY-15] SELECT cart_items single */
    getCartItem(userId, productId) {
        return this.getOne("SELECT * FROM cart_items WHERE user_id = ? AND product_id = ?", [userId, productId]);
    }

    /** [QUERY-16] INSERT cart_items */
    insertCartItem(userId, productId, quantity) {
        return this.runQuery("INSERT INTO cart_items (user_id, product_id, quantity) VALUES (?, ?, ?)", [userId, productId, quantity]);
    }

    /** [QUERY-17] UPDATE cart_items */
    updateCartItemQuantity(cartId, quantity) {
        return this.runQuery("UPDATE cart_items SET quantity = ? WHERE cart_id = ?", [quantity, cartId]);
    }

    /** [QUERY-18] DELETE cart_items */
    deleteCartItem(cartId) {
        return this.runQuery("DELETE FROM cart_items WHERE cart_id = ?", [cartId]);
    }

    /** [QUERY-19] DELETE cart_items all by user */
    clearUserCart(userId) {
        return this.runQuery("DELETE FROM cart_items WHERE user_id = ?", [userId]);
    }

    /** [QUERY-19A] DELETE cart_items selected IDs (Tách đơn hàng giống Shopee) */
    deleteCartItemsByIds(userId, cartIds) {
        if (!Array.isArray(cartIds) || cartIds.length === 0) return Promise.resolve({ changes: 0 });
        const placeholders = cartIds.map(() => '?').join(',');
        const sql = `DELETE FROM cart_items WHERE user_id = ? AND cart_id IN (${placeholders})`;
        return this.runQuery(sql, [userId, ...cartIds]);
    }

    /** [QUERY-12E] SELECT order_details by orderId */
    getOrderDetailsByOrderId(orderId) {
        return this.getAll("SELECT * FROM order_details WHERE order_id = ?", [orderId]);
    }

    /** [QUERY-19B] WISHLIST */
    getWishlistByUser(userId) {
        return this.getAll("SELECT w.wishlist_id, w.product_id, w.created_at FROM wishlist w WHERE w.user_id = ? ORDER BY w.wishlist_id DESC", [userId]);
    }

    async toggleWishlistItem(userId, productId) {
        const existing = await this.getOne("SELECT wishlist_id FROM wishlist WHERE user_id = ? AND product_id = ?", [userId, productId]);
        if (existing) {
            await this.runQuery("DELETE FROM wishlist WHERE wishlist_id = ?", [existing.wishlist_id]);
            return { added: false };
        } else {
            const nowStr = this.getLocalTimeStr();
            await this.runQuery("INSERT INTO wishlist (user_id, product_id, created_at) VALUES (?, ?, ?)", [userId, productId, nowStr]);
            return { added: true };
        }
    }

    // ==================================================================================
    // 6. SỔ ĐỊA CHỈ KHÁCH HÀNG (CUSTOMER_ADDRESSES)
    // ==================================================================================

    /** [QUERY-20] SELECT customer_addresses by user */
    getAddressesByUser(userId) {
        return this.getAll("SELECT * FROM customer_addresses WHERE user_id = ? ORDER BY is_default DESC, address_id DESC", [userId]);
    }

    /** [QUERY-21] SELECT all customer_addresses with username */
    getAllAddressesWithUser() {
        const sql = `
            SELECT a.*, u.username 
            FROM customer_addresses a 
            LEFT JOIN users u ON a.user_id = u.user_id 
            ORDER BY a.address_id DESC`;
        return this.getAll(sql);
    }

    /** [QUERY-22] INSERT customer_addresses */
    insertAddress(userId, recipientName, phone, shippingAddress, label = 'Nhà riêng') {
        return this.runQuery(
            "INSERT INTO customer_addresses (user_id, recipient_name, phone, shipping_address, label) VALUES (?, ?, ?, ?, ?)",
            [userId, recipientName, phone, shippingAddress, label]
        );
    }

    /** [QUERY-22B] DELETE customer_addresses */
    deleteAddress(addressId, userId = null) {
        if (userId) {
            return this.runQuery("DELETE FROM customer_addresses WHERE address_id = ? AND user_id = ?", [addressId, userId]);
        }
        return this.runQuery("DELETE FROM customer_addresses WHERE address_id = ?", [addressId]);
    }

    // ==================================================================================
    // 7. QUẢN LÝ NHÀ CUNG CẤP (SUPPLIERS)
    // ==================================================================================

    /** [QUERY-23] SELECT suppliers */
    getSuppliers() {
        return this.getAll("SELECT * FROM suppliers ORDER BY supplier_id DESC");
    }

    /** [QUERY-24] INSERT suppliers */
    insertSupplier(supplierName, phone, address, email = '') {
        return this.runQuery("INSERT INTO suppliers (supplier_name, phone, email, address) VALUES (?, ?, ?, ?)", [supplierName, phone, email, address]);
    }

    /** [QUERY-24B] DELETE suppliers */
    deleteSupplier(supplierId) {
        return this.runQuery("DELETE FROM suppliers WHERE supplier_id = ?", [supplierId]);
    }

    // ==================================================================================
    // 8. QUẢN LÝ KHUYẾN MÃI / VOUCHER (PROMOTIONS)
    // ==================================================================================

    /** [QUERY-25] SELECT promotions */
    getPromotions() {
        const sql = `
            SELECT promo_code, discount_percent, description,
                   COALESCE(min_order_value, 0) as min_order_value,
                   COALESCE(min_qty, 1) as min_qty,
                   COALESCE(condition_type, 'NONE') as condition_type,
                   COALESCE(NULLIF(promo_type, ''), CASE WHEN COALESCE(min_order_value, 0) > 0 THEN 'ORDER_TOTAL' ELSE 'NO_CONDITION' END) as promo_type,
                   COALESCE(target_category, '') as target_category,
                   COALESCE(target_product_id, 0) as target_product_id,
                   COALESCE(target_product_name, '') as target_product_name
            FROM promotions
            ORDER BY promo_type ASC, min_order_value ASC, discount_percent ASC`;
        return this.getAll(sql);
    }

    /** [QUERY-25B] SELECT promotion_details (SubForm chi tiết khuyến mãi) */
    getAllPromotionDetails() {
        return this.getAll("SELECT * FROM promotion_details ORDER BY promo_detail_id DESC");
    }

    getPromotionDetailsByCode(promoCode) {
        return this.getAll("SELECT * FROM promotion_details WHERE promo_code = ? ORDER BY promo_detail_id DESC", [promoCode]);
    }

    insertPromotionDetail(promoCode, productId, productName, minQty = 1, discountPercent = 10, note = '') {
        return this.runQuery(
            "INSERT INTO promotion_details (promo_code, product_id, product_name, min_qty, discount_percent, note) VALUES (?, ?, ?, ?, ?, ?)",
            [promoCode, productId, productName, minQty, discountPercent, note]
        );
    }

    deletePromotionDetail(detailId) {
        return this.runQuery("DELETE FROM promotion_details WHERE promo_detail_id = ?", [detailId]);
    }

    /** [QUERY-26] SELECT promotions by code */
    getPromoByCode(code) {
        const sql = `
            SELECT promo_code, discount_percent, description,
                   COALESCE(min_order_value, 0) as min_order_value,
                   COALESCE(min_qty, 1) as min_qty,
                   COALESCE(condition_type, 'NONE') as condition_type,
                   COALESCE(NULLIF(promo_type, ''), CASE WHEN COALESCE(min_order_value, 0) > 0 THEN 'ORDER_TOTAL' ELSE 'NO_CONDITION' END) as promo_type,
                   COALESCE(target_category, '') as target_category,
                   COALESCE(target_product_id, 0) as target_product_id,
                   COALESCE(target_product_name, '') as target_product_name
            FROM promotions
            WHERE promo_code = ?`;
        return this.getOne(sql, [code]);
    }

    /** [QUERY-27] INSERT / UPDATE promotions */
    insertPromotion(promoCode, discountPercent, description, minOrderValue = 0, conditionType = 'NONE', promoType = 'NO_CONDITION', targetCategory = '', targetProductId = 0, targetProductName = '', minQty = 1) {
        const sql = `
            INSERT OR REPLACE INTO promotions
            (promo_code, discount_percent, description, min_order_value, min_qty, condition_type, promo_type, target_category, target_product_id, target_product_name)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
        return this.runQuery(sql, [promoCode, discountPercent, description, minOrderValue, minQty || 1, conditionType, promoType, targetCategory, targetProductId, targetProductName]);
    }

    /** [QUERY-27B] DELETE promotions */
    deletePromotion(promoCode) {
        return this.runQuery("DELETE FROM promotions WHERE promo_code = ?", [promoCode]);
    }

    // ==================================================================================
    // 9. QUẢN LÝ NHÂN VIÊN (EMPLOYEES)
    // ==================================================================================

    /** [QUERY-28] SELECT employees */
    getEmployees() {
        return this.getAll("SELECT * FROM employees ORDER BY employee_id DESC");
    }

    /** [QUERY-29] INSERT employees */
    insertEmployee(fullName, position, phone, salary, department = 'Bán hàng', email = '') {
        const hireDate = this.getLocalTimeStr().substring(0, 10);
        const sql = "INSERT INTO employees (full_name, position, department, phone, email, salary, hire_date) VALUES (?, ?, ?, ?, ?, ?, ?)";
        return this.runQuery(sql, [fullName, position, department, phone, email, salary, hireDate]);
    }

    /** [QUERY-29B] DELETE employees */
    deleteEmployee(employeeId) {
        return this.runQuery("DELETE FROM employees WHERE employee_id = ?", [employeeId]);
    }

    // ==================================================================================
    // 10. QUẢN LÝ THÔNG BÁO (NOTIFICATIONS)
    // ==================================================================================

    /** [QUERY-30] SELECT notifications */
    getNotifications(targetRole, userId = 0) {
        if (targetRole === 'Admin') {
            return this.getAll("SELECT * FROM notifications WHERE target_role = 'Admin' ORDER BY notif_id DESC LIMIT 30");
        } else {
            return this.getAll("SELECT * FROM notifications WHERE target_role = 'Customer' AND (user_id = ? OR user_id = 0) ORDER BY notif_id DESC LIMIT 30", [userId]);
        }
    }

    /** [QUERY-31] INSERT notifications */
    insertNotification(targetRole, userId, title, message, orderCode = '') {
        const nowStr = this.getLocalTimeStr();
        return this.runQuery(
            "INSERT INTO notifications (target_role, user_id, title, message, order_code, is_read, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)",
            [targetRole, userId, title, message, orderCode, nowStr]
        );
    }

    /** [QUERY-32] UPDATE notifications read status */
    markNotificationsRead(targetRole, userId = 0) {
        if (targetRole === 'Admin') {
            return this.runQuery("UPDATE notifications SET is_read = 1 WHERE target_role = 'Admin'");
        } else {
            return this.runQuery("UPDATE notifications SET is_read = 1 WHERE target_role = 'Customer' AND (user_id = ? OR user_id = 0)", [userId]);
        }
    }

    // ==================================================================================
    // 11. ĐÁNH GIÁ SẢN PHẨM (PRODUCT_REVIEWS)
    // ==================================================================================

    /** [QUERY-33] SELECT product_reviews */
    getAllReviews() {
        const sql = `
            SELECT r.*, p.product_name
            FROM product_reviews r
            LEFT JOIN products p ON r.product_id = p.product_id
            ORDER BY r.review_id DESC`;
        return this.getAll(sql);
    }

    /** [QUERY-34] INSERT product_reviews */
    insertReview(productId, userId, customerName, rating, comment) {
        const nowStr = this.getLocalTimeStr();
        return this.runQuery(
            "INSERT INTO product_reviews (product_id, user_id, customer_name, rating, comment, created_at) VALUES (?, ?, ?, ?, ?, ?)",
            [productId, userId, customerName, rating, comment, nowStr]
        );
    }

    /** [QUERY-35] DELETE product_reviews */
    deleteReview(reviewId) {
        return this.runQuery("DELETE FROM product_reviews WHERE review_id = ?", [reviewId]);
    }
}

module.exports = new StoreDAL();
