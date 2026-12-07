-- ======================================================================================
-- HỆ THỐNG QUẢN LÝ KINH DOANH THIẾT BỊ ĐIỆN TỬ (ĐIỆN MÁY VIỆT)
-- Mô hình 3 lớp kết hợp MVC (GUI/View - Controller - BLL - DAL - SQLite Database)
-- Chuẩn hóa CSDL dạng chuẩn 3 (3NF): Tuyệt đối không ngược khóa ngoại ("không lủng DB")
--   + Khách hàng (users) & Nhân viên (employees) KHÔNG chứa mã hóa đơn.
--   + Hóa đơn / Đơn hàng (orders, invoices) chứa khóa ngoại user_id (Mã KH) & employee_id (Mã NV).
--   + Đầy đủ 3 cặp bảng Master-Detail:
--       1. orders (1)          ---> (N) order_details
--       2. import_receipts (1) ---> (N) import_details
--       3. promotions (1)      ---> (N) promotion_details
-- ======================================================================================

PRAGMA foreign_keys = ON;

-- 1. Bảng Vai trò hệ thống (roles)
CREATE TABLE IF NOT EXISTS roles (
    role_id INTEGER PRIMARY KEY AUTOINCREMENT,
    role_name TEXT UNIQUE NOT NULL,
    description TEXT NOT NULL
);

-- 2. Bảng Tài khoản & Khách hàng (users) - Không chứa mã hóa đơn
CREATE TABLE IF NOT EXISTS users (
    user_id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    full_name TEXT NOT NULL,
    email TEXT DEFAULT '',
    phone TEXT NOT NULL,
    address TEXT DEFAULT '',
    role TEXT CHECK(role IN ('Admin', 'Customer')) NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (role) REFERENCES roles(role_name)
);

-- 3. Bảng Nhân viên cửa hàng (employees) - Không chứa mã hóa đơn
CREATE TABLE IF NOT EXISTS employees (
    employee_id INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name TEXT NOT NULL,
    position TEXT NOT NULL,
    department TEXT DEFAULT 'Kinh doanh',
    phone TEXT NOT NULL,
    email TEXT DEFAULT '',
    salary REAL NOT NULL CHECK(salary > 0),
    hire_date TEXT DEFAULT '2024-01-15'
);

-- 4. Bảng Sổ địa chỉ giao hàng của khách (customer_addresses: N địa chỉ thuộc 1 user_id)
CREATE TABLE IF NOT EXISTS customer_addresses (
    address_id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    recipient_name TEXT NOT NULL,
    phone TEXT NOT NULL,
    shipping_address TEXT NOT NULL,
    label TEXT DEFAULT 'Nhà riêng',
    is_default INTEGER DEFAULT 0,
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
);

-- 5. Bảng Nhà cung cấp thiết bị (suppliers)
CREATE TABLE IF NOT EXISTS suppliers (
    supplier_id INTEGER PRIMARY KEY AUTOINCREMENT,
    supplier_name TEXT UNIQUE NOT NULL,
    phone TEXT NOT NULL,
    email TEXT DEFAULT '',
    address TEXT NOT NULL
);

-- 6. Bảng Sản phẩm thiết bị điện tử (products: N sản phẩm thuộc 1 supplier_id)
CREATE TABLE IF NOT EXISTS products (
    product_id INTEGER PRIMARY KEY AUTOINCREMENT,
    supplier_id INTEGER,
    product_name TEXT NOT NULL,
    category TEXT NOT NULL,
    brand TEXT DEFAULT '',
    price REAL NOT NULL DEFAULT 0 CHECK(price >= 0),
    stock_quantity INTEGER NOT NULL DEFAULT 0 CHECK(stock_quantity >= 0),
    supplier_name TEXT NOT NULL,
    warranty_months INTEGER DEFAULT 12,
    image_url TEXT,
    description TEXT,
    FOREIGN KEY (supplier_id) REFERENCES suppliers(supplier_id)
);

-- 7. Bảng Giỏ hàng trực tuyến (cart_items)
CREATE TABLE IF NOT EXISTS cart_items (
    cart_id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    quantity INTEGER NOT NULL CHECK(quantity > 0),
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(product_id) ON DELETE CASCADE
);

-- 8. Bảng Danh sách yêu thích (wishlist)
CREATE TABLE IF NOT EXISTS wishlist (
    wishlist_id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, product_id),
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(product_id) ON DELETE CASCADE
);

-- 9. Bảng Chương trình Khuyến mãi Master (promotions) - Hỗ trợ 4 loại: NO_CONDITION, ORDER_TOTAL, PRODUCT, COMBO_QTY
CREATE TABLE IF NOT EXISTS promotions (
    promo_code TEXT PRIMARY KEY,
    discount_percent INTEGER NOT NULL CHECK(discount_percent BETWEEN 1 AND 90),
    description TEXT NOT NULL,
    min_order_value REAL DEFAULT 0,
    min_qty INTEGER DEFAULT 1,
    condition_type TEXT DEFAULT 'NONE',
    promo_type TEXT DEFAULT 'NO_CONDITION',
    target_category TEXT DEFAULT '',
    target_product_id INTEGER DEFAULT 0,
    target_product_name TEXT DEFAULT ''
);

-- 10. Bảng Chi tiết Khuyến mãi SubForm (promotion_details: N dòng điều kiện sản phẩm thuộc 1 promo_code)
CREATE TABLE IF NOT EXISTS promotion_details (
    promo_detail_id INTEGER PRIMARY KEY AUTOINCREMENT,
    promo_code TEXT NOT NULL,
    product_id INTEGER NOT NULL,
    product_name TEXT NOT NULL,
    min_qty INTEGER DEFAULT 1,
    discount_percent INTEGER NOT NULL,
    note TEXT DEFAULT '',
    FOREIGN KEY (promo_code) REFERENCES promotions(promo_code) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(product_id)
);

-- 11. Bảng Đơn đặt hàng / Hóa đơn Master (orders) - Chứa khóa ngoại user_id (Mã KH), employee_id (Mã NV), promo_code
CREATE TABLE IF NOT EXISTS orders (
    order_id INTEGER PRIMARY KEY AUTOINCREMENT,
    invoice_code TEXT UNIQUE NOT NULL,
    user_id INTEGER DEFAULT 0,
    employee_id INTEGER DEFAULT 1,
    promo_code TEXT DEFAULT '',
    customer_name TEXT NOT NULL,
    shipping_address TEXT NOT NULL,
    items_summary TEXT NOT NULL,
    total_amount REAL NOT NULL CHECK(total_amount >= 0),
    discount_amount REAL NOT NULL DEFAULT 0 CHECK(discount_amount >= 0),
    final_amount REAL NOT NULL CHECK(final_amount >= 0),
    payment_method TEXT NOT NULL,
    status TEXT DEFAULT 'Chờ xác nhận',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(user_id),
    FOREIGN KEY (employee_id) REFERENCES employees(employee_id),
    FOREIGN KEY (promo_code) REFERENCES promotions(promo_code)
);

-- 12. Bảng Chi tiết Hóa đơn SubForm (order_details: N món hàng thuộc 1 order_id)
CREATE TABLE IF NOT EXISTS order_details (
    detail_id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    product_name TEXT NOT NULL,
    quantity INTEGER NOT NULL CHECK(quantity > 0),
    unit_price REAL NOT NULL CHECK(unit_price >= 0),
    line_total REAL NOT NULL CHECK(line_total >= 0),
    FOREIGN KEY (order_id) REFERENCES orders(order_id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(product_id)
);

-- 13. Bảng Hóa đơn điện tử VAT (invoices: Tham chiếu tới orders, users, employees)
CREATE TABLE IF NOT EXISTS invoices (
    invoice_id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER UNIQUE NOT NULL,
    user_id INTEGER DEFAULT 0,
    employee_id INTEGER DEFAULT 1,
    invoice_code TEXT UNIQUE NOT NULL,
    tax_code TEXT DEFAULT '0316889922',
    issued_date DATETIME DEFAULT CURRENT_TIMESTAMP,
    issued_by TEXT DEFAULT 'Hệ thống Điện Máy Việt',
    payment_status TEXT DEFAULT 'Chờ xử lý',
    FOREIGN KEY (order_id) REFERENCES orders(order_id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(user_id),
    FOREIGN KEY (employee_id) REFERENCES employees(employee_id)
);

-- 14. Bảng Phiếu nhập kho Master (import_receipts: Tham chiếu tới suppliers & employees)
CREATE TABLE IF NOT EXISTS import_receipts (
    receipt_id INTEGER PRIMARY KEY AUTOINCREMENT,
    supplier_id INTEGER DEFAULT 1,
    employee_id INTEGER DEFAULT 2,
    product_id INTEGER DEFAULT 0,
    supplier_name TEXT NOT NULL,
    product_name TEXT NOT NULL,
    quantity INTEGER NOT NULL CHECK(quantity > 0),
    import_price REAL NOT NULL CHECK(import_price > 0),
    total_cost REAL NOT NULL CHECK(total_cost > 0),
    import_date DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (supplier_id) REFERENCES suppliers(supplier_id),
    FOREIGN KEY (employee_id) REFERENCES employees(employee_id),
    FOREIGN KEY (product_id) REFERENCES products(product_id)
);

-- 15. Bảng Chi tiết Phiếu nhập SubForm (import_details)
CREATE TABLE IF NOT EXISTS import_details (
    import_detail_id INTEGER PRIMARY KEY AUTOINCREMENT,
    receipt_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    product_name TEXT NOT NULL,
    quantity INTEGER NOT NULL CHECK(quantity > 0),
    import_price REAL NOT NULL CHECK(import_price > 0),
    line_total REAL NOT NULL CHECK(line_total > 0),
    FOREIGN KEY (receipt_id) REFERENCES import_receipts(receipt_id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(product_id)
);

-- 16. Bảng Thông báo thời gian thực (notifications)
CREATE TABLE IF NOT EXISTS notifications (
    notif_id INTEGER PRIMARY KEY AUTOINCREMENT,
    target_role TEXT NOT NULL,
    user_id INTEGER DEFAULT 0,
    order_id INTEGER DEFAULT 0,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    order_code TEXT DEFAULT '',
    is_read INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(user_id),
    FOREIGN KEY (order_id) REFERENCES orders(order_id)
);

-- 17. Bảng Đánh giá sản phẩm (product_reviews)
CREATE TABLE IF NOT EXISTS product_reviews (
    review_id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER NOT NULL,
    user_id INTEGER DEFAULT 0,
    customer_name TEXT NOT NULL,
    rating INTEGER NOT NULL DEFAULT 5 CHECK(rating BETWEEN 1 AND 5),
    comment TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (product_id) REFERENCES products(product_id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(user_id)
);
