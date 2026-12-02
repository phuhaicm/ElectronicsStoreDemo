-- HỆ THỐNG QUẢN LÝ KINH DOANH THIẾT BỊ ĐIỆN TỬ (ĐIỆN MÁY VIỆT)
-- Mô hình 3 lớp (DAL - BLL - GUI) sử dụng SQLite (database_cnpm.db)

-- 1. Quản lý vai trò hệ thống (roles)
CREATE TABLE IF NOT EXISTS roles (
    role_id INTEGER PRIMARY KEY AUTOINCREMENT,
    role_name TEXT UNIQUE NOT NULL,
    description TEXT NOT NULL
);

-- 2. Quản lý tài khoản người dùng (users)
CREATE TABLE IF NOT EXISTS users (
    user_id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    full_name TEXT NOT NULL,
    email TEXT DEFAULT '',
    phone TEXT NOT NULL,
    role TEXT CHECK(role IN ('Admin', 'Customer')) NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 3. Quản lý nhân viên cửa hàng (employees)
CREATE TABLE IF NOT EXISTS employees (
    employee_id INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name TEXT NOT NULL,
    position TEXT NOT NULL,
    department TEXT DEFAULT 'Bán hàng',
    phone TEXT NOT NULL,
    email TEXT DEFAULT '',
    salary REAL NOT NULL,
    hire_date TEXT DEFAULT ''
);

-- 4. Quản lý sổ địa chỉ giao hàng của khách (customer_addresses)
CREATE TABLE IF NOT EXISTS customer_addresses (
    address_id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    recipient_name TEXT NOT NULL,
    phone TEXT NOT NULL,
    shipping_address TEXT NOT NULL,
    label TEXT DEFAULT 'Nhà riêng',
    is_default INTEGER DEFAULT 0,
    FOREIGN KEY (user_id) REFERENCES users(user_id)
);

-- 5. Quản lý nhà cung cấp thiết bị (suppliers)
CREATE TABLE IF NOT EXISTS suppliers (
    supplier_id INTEGER PRIMARY KEY AUTOINCREMENT,
    supplier_name TEXT NOT NULL,
    phone TEXT NOT NULL,
    email TEXT DEFAULT '',
    address TEXT NOT NULL
);

-- 6. Quản lý sản phẩm thiết bị điện tử (products)
CREATE TABLE IF NOT EXISTS products (
    product_id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_name TEXT NOT NULL,
    category TEXT NOT NULL,
    brand TEXT DEFAULT '',
    price REAL NOT NULL DEFAULT 0,
    stock_quantity INTEGER NOT NULL DEFAULT 0,
    supplier_name TEXT NOT NULL,
    warranty_months INTEGER DEFAULT 12,
    image_url TEXT,
    description TEXT
);

-- 7. Quản lý giỏ hàng trực tuyến (cart_items)
CREATE TABLE IF NOT EXISTS cart_items (
    cart_id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    quantity INTEGER NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(user_id),
    FOREIGN KEY (product_id) REFERENCES products(product_id)
);

-- 8. Quản lý danh sách sản phẩm yêu thích (wishlist)
CREATE TABLE IF NOT EXISTS wishlist (
    wishlist_id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, product_id),
    FOREIGN KEY (user_id) REFERENCES users(user_id),
    FOREIGN KEY (product_id) REFERENCES products(product_id)
);

-- 9. Quản lý chương trình khuyến mãi & Voucher (promotions)
CREATE TABLE IF NOT EXISTS promotions (
    promo_code TEXT PRIMARY KEY,
    discount_percent INTEGER NOT NULL,
    description TEXT NOT NULL,
    min_order_value REAL DEFAULT 0,
    condition_type TEXT DEFAULT 'NONE'
);

-- 10. Quản lý đơn đặt hàng (orders)
CREATE TABLE IF NOT EXISTS orders (
    order_id INTEGER PRIMARY KEY AUTOINCREMENT,
    invoice_code TEXT UNIQUE NOT NULL,
    user_id INTEGER NOT NULL,
    customer_name TEXT NOT NULL,
    shipping_address TEXT NOT NULL,
    items_summary TEXT NOT NULL,
    total_amount REAL NOT NULL,
    discount_amount REAL NOT NULL,
    final_amount REAL NOT NULL,
    payment_method TEXT NOT NULL,
    status TEXT DEFAULT 'Chờ xác nhận',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 11. Chi tiết từng dòng sản phẩm trong đơn hàng (order_details)
CREATE TABLE IF NOT EXISTS order_details (
    detail_id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL,
    product_id INTEGER DEFAULT 0,
    product_name TEXT NOT NULL,
    quantity INTEGER NOT NULL,
    unit_price REAL NOT NULL,
    line_total REAL NOT NULL,
    FOREIGN KEY (order_id) REFERENCES orders(order_id)
);

-- 12. Quản lý hóa đơn điện tử VAT (invoices)
CREATE TABLE IF NOT EXISTS invoices (
    invoice_id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER UNIQUE NOT NULL,
    invoice_code TEXT UNIQUE NOT NULL,
    tax_code TEXT DEFAULT '0316889922',
    issued_date DATETIME DEFAULT CURRENT_TIMESTAMP,
    issued_by TEXT DEFAULT 'Hệ thống Điện Máy Việt',
    payment_status TEXT DEFAULT 'Đã thanh toán',
    FOREIGN KEY (order_id) REFERENCES orders(order_id)
);

-- 13. Quản lý phiếu nhập kho (import_receipts)
CREATE TABLE IF NOT EXISTS import_receipts (
    receipt_id INTEGER PRIMARY KEY AUTOINCREMENT,
    supplier_name TEXT NOT NULL,
    product_name TEXT NOT NULL,
    quantity INTEGER NOT NULL,
    import_price REAL NOT NULL,
    total_cost REAL NOT NULL,
    import_date DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 14. Thông báo hệ thống thời gian thực (notifications)
CREATE TABLE IF NOT EXISTS notifications (
    notif_id INTEGER PRIMARY KEY AUTOINCREMENT,
    target_role TEXT NOT NULL,
    user_id INTEGER DEFAULT 0,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    order_code TEXT DEFAULT '',
    is_read INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 15. Đánh giá và nhận xét sản phẩm của khách hàng (product_reviews)
CREATE TABLE IF NOT EXISTS product_reviews (
    review_id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    customer_name TEXT NOT NULL,
    rating INTEGER NOT NULL DEFAULT 5,
    comment TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (product_id) REFERENCES products(product_id)
);
