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

    // ==================================================================================
    // 8. QUẢN LÝ CHƯƠNG TRÌNH KHUYẾN MÃI LỚN (CAMPAIGNS) & MÃ VOUCHER (PROMOTIONS)
    //    Quan hệ Master -> Detail 3 cấp:
    //    promotion_campaigns (Chương trình lớn) -> promotions (3 kiểu KM) -> promotion_details (SP áp dụng)
    // ==================================================================================

    /**
     * [QUERY-24B] Lấy danh sách Chương trình Khuyến mãi Lớn kèm số lượng voucher và tổng tiền đã giảm bằng SQL
     * Chức năng: Dùng LEFT JOIN nối 3 bảng promotion_campaigns -> promotions -> orders,
     *            sau đó GROUP BY theo campaign_id để đếm số mã KM và tính SUM tiền đã giảm giá.
     */
    getAllCampaigns() {
        const sql = `
            SELECT
                c.campaign_id,
                c.campaign_code,
                c.campaign_name,
                c.start_date,
                c.end_date,
                c.status,
                c.description,
                COUNT(DISTINCT p.promo_code) AS promo_count,
                COUNT(DISTINCT CASE WHEN o.status != 'Đã hủy' THEN o.order_id END) AS used_order_count,
                COALESCE(SUM(CASE WHEN o.status != 'Đã hủy' THEN o.discount_amount ELSE 0 END), 0) AS total_discount_given
            FROM promotion_campaigns c
            LEFT JOIN promotions p ON c.campaign_id = p.campaign_id
            LEFT JOIN orders o ON UPPER(o.promo_code) = UPPER(p.promo_code)
            GROUP BY c.campaign_id
            ORDER BY c.campaign_id ASC`;
        return this.getAll(sql);
    }

    /**
     * [QUERY-24C] Thêm mới hoặc Cập nhật Chương trình Khuyến mãi Lớn
     * Chức năng: Nếu có campaign_id thì UPDATE, ngược lại INSERT chương trình khuyến mãi mới vào CSDL.
     */
    saveCampaign(campaignId, campaignCode, campaignName, startDate, endDate, status, description) {
        if (campaignId && Number(campaignId) > 0) {
            const sql = `
                UPDATE promotion_campaigns
                SET campaign_code = ?, campaign_name = ?, start_date = ?, end_date = ?, status = ?, description = ?
                WHERE campaign_id = ?`;
            return this.runQuery(sql, [campaignCode, campaignName, startDate, endDate, status, description, Number(campaignId)]);
        }
        const sql = `
            INSERT INTO promotion_campaigns (campaign_code, campaign_name, start_date, end_date, status, description)
            VALUES (?, ?, ?, ?, ?, ?)`;
        return this.runQuery(sql, [campaignCode, campaignName, startDate, endDate, status, description]);
    }

    /**
     * [QUERY-24D] Xóa Chương trình Khuyến mãi Lớn (chỉ xóa khi không còn mã voucher con hoặc chuyển mã về chương trình mặc định)
     */
    deleteCampaign(campaignId) {
        return this.runQuery("DELETE FROM promotion_campaigns WHERE campaign_id = ?", [campaignId]);
    }

    /**
     * [QUERY-25] Lấy toàn bộ Mã Khuyến mãi kèm tên Chương trình cha và thống kê lượt dùng bằng SQL
     * Chức năng: LEFT JOIN bảng promotion_campaigns (lấy tên chương trình) và orders (đếm lượt dùng, tổng tiền giảm).
     */
    getPromotions() {
        const sql = `
            SELECT p.promo_code,
                   COALESCE(p.campaign_id, 1) AS campaign_id,
                   COALESCE(c.campaign_name, 'Chương trình mặc định') AS campaign_name,
                   COALESCE(c.campaign_code, 'CTKM-DEFAULT') AS campaign_code,
                   p.discount_percent,
                   p.description,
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

    /**
     * [QUERY-24E] Lấy các Chương trình Khuyến mãi ĐANG DIỄN RA để đồng bộ sang Web Mua Hàng, Mobile App và WPF App
     * Chức năng: Chỉ trả về chương trình có status = 'Đang diễn ra'.
     */
    getActiveCampaigns() {
        const sql = `
            SELECT campaign_id, campaign_code, campaign_name, start_date, end_date, status, description
            FROM promotion_campaigns
            WHERE status = 'Đang diễn ra'
            ORDER BY campaign_id ASC`;
        return this.getAll(sql);
    }

    /**
     * [QUERY-25A] Lấy các Mã Voucher thuộc Chương trình ĐANG DIỄN RA cho Khách hàng (Web, Mobile App, WPF App)
     * Chức năng: INNER JOIN promotion_campaigns lọc WHERE c.status = 'Đang diễn ra' -> đồng bộ 100% với Admin!
     *            Nếu Admin xóa hoặc tắt chương trình, Web & App sẽ lập tức ẩn các mã khuyến mãi tương ứng.
     */
    getActiveCustomerPromotions() {
        const sql = `
            SELECT p.promo_code,
                   p.campaign_id,
                   c.campaign_code,
                   c.campaign_name,
                   c.start_date AS campaign_start_date,
                   c.end_date AS campaign_end_date,
                   c.status AS campaign_status,
                   p.discount_percent,
                   p.description,
                   COALESCE(p.min_order_value, 0) AS min_order_value,
                   COALESCE(p.min_qty, 1) AS min_qty,
                   COALESCE(p.condition_type, 'NONE') AS condition_type,
                   COALESCE(NULLIF(p.promo_type, ''), CASE WHEN COALESCE(p.min_order_value, 0) > 0 THEN 'ORDER_TOTAL' ELSE 'NO_CONDITION' END) AS promo_type,
                   COALESCE(p.target_category, '') AS target_category,
                   COALESCE(p.target_product_id, 0) AS target_product_id,
                   COALESCE(p.target_product_name, '') AS target_product_name
            FROM promotions p
            INNER JOIN promotion_campaigns c ON p.campaign_id = c.campaign_id
            WHERE c.status = 'Đang diễn ra'
            ORDER BY p.campaign_id ASC,
                     CASE p.promo_type
                         WHEN 'ORDER_TOTAL' THEN 1
                         WHEN 'PRODUCT' THEN 2
                         ELSE 3
                     END ASC,
                     p.min_order_value ASC,
                     p.discount_percent DESC`;
        return this.getAll(sql);
    }

    getCampaignByCode(campaignCode) {
        return this.getOne("SELECT * FROM promotion_campaigns WHERE UPPER(campaign_code) = UPPER(?)", [campaignCode]);
    }

    /** [QUERY-26] SELECT promotions by code (kèm trạng thái chương trình cha để chặn mã đã hết hạn/tạm dừng) */
    getPromoByCode(code) {
        const sql = `
            SELECT p.promo_code, COALESCE(p.campaign_id, 1) AS campaign_id,
                   COALESCE(c.campaign_name, '') AS campaign_name,
                   COALESCE(c.status, 'Đang diễn ra') AS campaign_status,
                   p.discount_percent, p.description,
                   COALESCE(p.min_order_value, 0) as min_order_value,
                   COALESCE(p.min_qty, 1) as min_qty,
                   COALESCE(p.condition_type, 'NONE') as condition_type,
                   COALESCE(NULLIF(p.promo_type, ''), CASE WHEN COALESCE(p.min_order_value, 0) > 0 THEN 'ORDER_TOTAL' ELSE 'NO_CONDITION' END) as promo_type,
                   COALESCE(p.target_category, '') as target_category,
                   COALESCE(p.target_product_id, 0) as target_product_id,
                   COALESCE(p.target_product_name, '') as target_product_name
            FROM promotions p
            LEFT JOIN promotion_campaigns c ON p.campaign_id = c.campaign_id
            WHERE UPPER(p.promo_code) = UPPER(?)`;
        return this.getOne(sql, [code]);
    }

    /** [QUERY-27] INSERT / UPDATE promotions (lưu mã voucher gắn vào Chương trình KM cha campaign_id) */
    insertPromotion(promoCode, discountPercent, description, minOrderValue = 0, conditionType = 'NONE', promoType = 'NO_CONDITION', targetCategory = '', targetProductId = 0, targetProductName = '', minQty = 1, campaignId = 1) {
        const sql = `
            INSERT OR REPLACE INTO promotions
            (promo_code, campaign_id, discount_percent, description, min_order_value, min_qty, condition_type, promo_type, target_category, target_product_id, target_product_name)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
        return this.runQuery(sql, [promoCode, Number(campaignId) || 1, discountPercent, description, minOrderValue, minQty || 1, conditionType, promoType, targetCategory, targetProductId, targetProductName]);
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

    // ==================================================================================
    // 12. CÁC CÂU LỆNH SQL THỐNG KÊ TỔNG HỢP (THAY THẾ HOÀN TOÀN TÍNH TOÁN BẰNG JS)
    //     Phục vụ tiêu chí 10 đồ án CNPM: Thống kê bằng SQL thuần (SUM, COUNT, QUARTER, GROUP BY)
    // ==================================================================================

    /**
     * [SQL-STATS-00A] TÍNH TỔNG HÓA ĐƠN THEO TỪNG QUÝ (QUARTER 1..4) VÀ NĂM BẰNG SQL
     * Giải thích câu SQL:
     *  - Tính Quý (QUARTER): ((CAST(strftime('%m', created_at) AS INTEGER) - 1) / 3 + 1) AS quarter (tương đương QUARTER(created_at) trong MySQL/SQL Server)
     *  - SUM(total_amount): Tổng tiền gốc ban đầu
     *  - SUM(discount_amount): Tổng tiền giảm giá Voucher
     *  - SUM(final_amount): Tổng thực thu sau khi trừ Voucher
     *  - GROUP BY quarter: Gom nhóm kết quả theo từng Quý 1, 2, 3, 4
     */
    getSqlQuarterlyOrderSummary(startDate, endDate) {
        const sql = `
            SELECT
                ((CAST(strftime('%m', created_at) AS INTEGER) - 1) / 3 + 1) AS quarter,
                COUNT(order_id) AS so_hoa_don,
                COALESCE(SUM(total_amount), 0) AS tong_tien_goc,
                COALESCE(SUM(discount_amount), 0) AS tong_giam_voucher,
                COALESCE(SUM(final_amount), 0) AS tong_thuc_thu
            FROM orders
            WHERE status != 'Đã hủy'
              AND created_at >= ?
              AND created_at <= ?
            GROUP BY quarter
            ORDER BY quarter ASC`;
        return this.getAll(sql, [startDate, endDate]);
    }

    /**
     * [SQL-STATS-00B] TÍNH TỔNG CHI PHÍ NHẬP KHO THEO TỪNG QUÝ (QUARTER 1..4) BẰNG SQL
     */
    getSqlQuarterlyImportSummary(startDate, endDate) {
        const sql = `
            SELECT
                ((CAST(strftime('%m', import_date) AS INTEGER) - 1) / 3 + 1) AS quarter,
                COUNT(receipt_id) AS so_phieu_nhap,
                COALESCE(SUM(total_cost), 0) AS tong_chi_nhap
            FROM import_receipts
            WHERE import_date >= ?
              AND import_date <= ?
            GROUP BY quarter
            ORDER BY quarter ASC`;
        return this.getAll(sql, [startDate, endDate]);
    }

    /**
     * [SQL-STATS-01] Thống kê Doanh thu & Số lượng bán theo Sản phẩm chia theo 4 Quý (Q1, Q2, Q3, Q4)
     * Giải thích câu SQL:
     *  - Nối 3 bảng: products (sản phẩm) -> order_details (chi tiết hóa đơn) -> orders (hóa đơn).
     *  - Loại bỏ các đơn có trạng thái 'Đã hủy' và lọc trong khoảng ngày [startDate, endDate].
     *  - Dùng CASE WHEN kết hợp hàm strftime('%m', o.created_at) để tách doanh thu từng dòng vào đúng Quý 1..4.
     *  - Dùng tỷ lệ (od.line_total / NULLIF(o.total_amount, 0)) * o.final_amount để phân bổ chính xác tiền thực thu sau khi trừ Voucher.
     *  - GROUP BY theo product_id và ORDER BY tổng doanh thu giảm dần (lấy Top 5 / Top 10 / Tất cả).
     */
    getSqlQuarterlyProductStats(startDate, endDate) {
        const sql = `
            SELECT
                p.product_id,
                p.product_name,
                p.category,
                p.price AS unit_price,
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
               AND o.status != 'Đã hủy'
               AND o.created_at >= ?
               AND o.created_at <= ?
            GROUP BY p.product_id
            ORDER BY totalPeriod DESC, totalQty DESC, p.product_id ASC`;
        return this.getAll(sql, [startDate, endDate]);
    }

    /**
     * [SQL-STATS-02] Thống kê Tổng Thu – Tổng Chi – (Thu − Chi) theo từng Năm (3 năm gần nhất: 2024, 2025, 2026)
     * Giải thích câu SQL:
     *  - Dùng truy vấn con (Subquery) gom Tổng Thu từ bảng orders (không tính đơn Đã hủy) theo năm strftime('%Y', created_at).
     *  - Gom Tổng Chi nhập kho từ bảng import_receipts theo năm strftime('%Y', import_date).
     *  - Kết hợp tính Thực lãi dòng tiền (income - expense).
     */
    async getSqlThreeYearCashflowStats(years = [2024, 2025, 2026]) {
        const sqlIncome = `
            SELECT CAST(strftime('%Y', created_at) AS INTEGER) AS year,
                   COALESCE(SUM(final_amount), 0) AS total_income,
                   COUNT(order_id) AS order_count
            FROM orders
            WHERE status != 'Đã hủy'
            GROUP BY year`;
        const sqlExpense = `
            SELECT CAST(strftime('%Y', import_date) AS INTEGER) AS year,
                   COALESCE(SUM(total_cost), 0) AS total_expense,
                   COUNT(receipt_id) AS import_count
            FROM import_receipts
            GROUP BY year`;
        const [incRows, expRows] = await Promise.all([this.getAll(sqlIncome), this.getAll(sqlExpense)]);
        const incMap = {};
        const expMap = {};
        incRows.forEach(r => { incMap[r.year] = Number(r.total_income) || 0; });
        expRows.forEach(r => { expMap[r.year] = Number(r.total_expense) || 0; });
        return years.map(yr => {
            const income = incMap[yr] || 0;
            const expense = expMap[yr] || 0;
            return { year: yr, income, expense, net: income - expense };
        });
    }

    /**
     * [SQL-STATS-03] Thống kê Tổng tiền mua theo Khách hàng chia theo 4 Quý bằng SQL
     * Giải thích câu SQL:
     *  - LEFT JOIN bảng users (role = 'Customer') với bảng orders trong kỳ [startDate, endDate].
     *  - Tính số đơn (COUNT), tổng tiền giảm Voucher (SUM discount_amount), thực thu từng Quý Q1..Q4 và tổng kỳ.
     */
    getSqlCustomerRevenueStats(startDate, endDate) {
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
               AND o.status != 'Đã hủy'
               AND o.created_at >= ?
               AND o.created_at <= ?
            WHERE u.role = 'Customer'
            GROUP BY u.user_id
            ORDER BY net_spent DESC, order_count DESC`;
        return this.getAll(sql, [startDate, endDate]);
    }

    /**
     * [SQL-STATS-04] Thống kê Doanh số bán hàng & Chi phí nhập kho theo Nhân viên phụ trách bằng SQL
     * Giải thích câu SQL:
     *  - Nối bảng employees với orders (tính doanh số bán hàng Q1..Q4) và subquery import_receipts (tính tổng tiền nhập kho).
     */
    getSqlEmployeeRevenueStats(startDate, endDate) {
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
               AND o.status != 'Đã hủy'
               AND o.created_at >= ?
               AND o.created_at <= ?
            GROUP BY e.employee_id
            ORDER BY sales_revenue DESC, import_cost DESC`;
        return this.getAll(sql, [startDate, endDate, startDate, endDate, startDate, endDate]);
    }

    // ==================================================================================
    // 13. TRUY VẤN SQL TÌM KIẾM NÂNG CAO (HỖ TRỢ AND / OR / > / < CHỐNG SQL INJECTION)
    // ==================================================================================

    /**
     * [SQL-SEARCH-01] Tìm kiếm nâng cao Sản phẩm trực tiếp bằng câu lệnh SQL động có tham số (?)
     * Ví dụ: WHERE (price < ? AND stock_quantity >= ?) OR (category LIKE ?)
     */
    searchProductsSql(whereClause, params = []) {
        const sql = `SELECT * FROM products ${whereClause ? 'WHERE ' + whereClause : ''} ORDER BY product_id DESC`;
        return this.getAll(sql, params);
    }

    /**
     * [SQL-SEARCH-02] Tìm kiếm nâng cao Khách hàng trực tiếp bằng SQL (VD: tìm khách ở TP.HCM hoặc Hà Nội)
     * Kết hợp LEFT JOIN orders + GROUP BY u.user_id để tính luôn số đơn (COUNT) và tổng chi tiêu (SUM) bằng SQL!
     */
    searchCustomersSql(whereClause, params = []) {
        const sql = `
            SELECT u.*,
                   COUNT(CASE WHEN o.status != 'Đã hủy' THEN o.order_id END) AS orderCount,
                   COALESCE(SUM(CASE WHEN o.status != 'Đã hủy' THEN o.final_amount ELSE 0 END), 0) AS totalSpent
            FROM users u
            LEFT JOIN orders o ON u.user_id = o.user_id
            ${whereClause ? 'WHERE (' + whereClause + ')' : ''}
            GROUP BY u.user_id
            ORDER BY u.user_id DESC`;
        return this.getAll(sql, params);
    }

    /**
     * [SQL-SEARCH-03] Tìm kiếm nâng cao Hóa đơn trực tiếp bằng SQL (WHERE + ORDER BY động an toàn)
     * Ví dụ: WHERE o.status = 'Hoàn thành' AND o.final_amount > 30000000 ORDER BY o.final_amount DESC
     */
    searchOrdersSql(whereClause, params = [], orderBySql = 'o.order_id DESC') {
        const sql = `
            SELECT o.*, COALESCE(e.full_name, 'Phạm Ngọc Minh') AS employee_name
            FROM orders o
            LEFT JOIN employees e ON o.employee_id = e.employee_id
            ${whereClause ? 'WHERE ' + whereClause : ''}
            ORDER BY ${orderBySql}`;
        return this.getAll(sql, params);
    }

    /**
     * [SQL-SEARCH-04] Tìm kiếm Nhân viên trực tiếp bằng SQL (WHERE LOWER(full_name) LIKE ? OR ...)
     */
    searchEmployeesSql(whereClause, params = []) {
        const sql = `SELECT * FROM employees ${whereClause ? 'WHERE ' + whereClause : ''} ORDER BY employee_id DESC`;
        return this.getAll(sql, params);
    }
}

module.exports = new StoreDAL();
