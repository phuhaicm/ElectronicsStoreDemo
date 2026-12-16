const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const { isHashedPassword, hashPassword } = require('./passwordUtil');

/**
 * ======================================================================================
 * TẦNG KẾT NỐI VÀ KHỞI TẠO CƠ SỞ DỮ LIỆU (DATABASE CONFIGURATION - DAL)
 * File: DAL/db.js
 * Hệ thống: Điện Máy Việt - Quản lý kinh doanh thiết bị điện tử (Mô hình 3 lớp)
 * ======================================================================================
 */

const dbPath = path.resolve(__dirname, '../database_cnpm.db');
const db = new sqlite3.Database(dbPath);

db.serialize(() => {
    // [SCHEMA-01] Vai trò hệ thống (roles)
    db.run(`CREATE TABLE IF NOT EXISTS roles (
        role_id INTEGER PRIMARY KEY AUTOINCREMENT,
        role_name TEXT UNIQUE NOT NULL,
        description TEXT NOT NULL
    )`);

    // [SCHEMA-02] Quản lý tài khoản người dùng (users)
    db.run(`CREATE TABLE IF NOT EXISTS users (
        user_id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE NOT NULL,
        password TEXT NOT NULL,
        full_name TEXT NOT NULL,
        email TEXT DEFAULT '',
        phone TEXT NOT NULL,
        role TEXT CHECK(role IN ('Admin', 'Customer')) NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
    db.run(`ALTER TABLE users ADD COLUMN email TEXT DEFAULT ''`, () => {});
    db.run(`ALTER TABLE users ADD COLUMN address TEXT DEFAULT ''`, () => {});
    db.run(`ALTER TABLE users ADD COLUMN tax_code TEXT DEFAULT ''`, () => {});
    db.run(`ALTER TABLE users ADD COLUMN created_at TEXT DEFAULT '2026-01-10 08:00:00'`, () => {});

    // [SCHEMA-03] Quản lý nhân viên (employees)
    db.run(`CREATE TABLE IF NOT EXISTS employees (
        employee_id INTEGER PRIMARY KEY AUTOINCREMENT,
        full_name TEXT NOT NULL,
        position TEXT NOT NULL,
        department TEXT DEFAULT 'Bán hàng',
        phone TEXT NOT NULL,
        email TEXT DEFAULT '',
        salary REAL NOT NULL,
        hire_date TEXT DEFAULT '2025-01-15'
    )`);
    db.run(`ALTER TABLE employees ADD COLUMN department TEXT DEFAULT 'Bán hàng'`, () => {});
    db.run(`ALTER TABLE employees ADD COLUMN email TEXT DEFAULT ''`, () => {});
    db.run(`ALTER TABLE employees ADD COLUMN hire_date TEXT DEFAULT '2025-01-15'`, () => {});

    // [SCHEMA-04] Quản lý sổ địa chỉ khách hàng (customer_addresses)
    db.run(`CREATE TABLE IF NOT EXISTS customer_addresses (
        address_id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        recipient_name TEXT NOT NULL,
        phone TEXT NOT NULL,
        shipping_address TEXT NOT NULL,
        label TEXT DEFAULT 'Nhà riêng',
        is_default INTEGER DEFAULT 0
    )`);
    db.run(`ALTER TABLE customer_addresses ADD COLUMN label TEXT DEFAULT 'Nhà riêng'`, () => {});
    db.run(`ALTER TABLE customer_addresses ADD COLUMN is_default INTEGER DEFAULT 0`, () => {});

    // [SCHEMA-05] Quản lý nhà cung cấp (suppliers)
    db.run(`CREATE TABLE IF NOT EXISTS suppliers (
        supplier_id INTEGER PRIMARY KEY AUTOINCREMENT,
        supplier_name TEXT UNIQUE NOT NULL,
        phone TEXT NOT NULL,
        email TEXT DEFAULT '',
        address TEXT NOT NULL
    )`);
    db.run(`ALTER TABLE suppliers ADD COLUMN email TEXT DEFAULT ''`, () => {});

    // [SCHEMA-06] Quản lý sản phẩm thiết bị điện tử (products)
    db.run(`CREATE TABLE IF NOT EXISTS products (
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
    )`);
    db.run(`ALTER TABLE products ADD COLUMN supplier_id INTEGER DEFAULT 1`, () => {});
    db.run(`ALTER TABLE products ADD COLUMN brand TEXT DEFAULT ''`, () => {});
    db.run(`ALTER TABLE products ADD COLUMN warranty_months INTEGER DEFAULT 12`, () => {});
    db.run(`ALTER TABLE products ADD COLUMN image_url TEXT`, () => {});
    db.run(`ALTER TABLE products ADD COLUMN description TEXT`, () => {});

    // [SCHEMA-07] Quản lý giỏ hàng trực tuyến (cart_items)
    db.run(`CREATE TABLE IF NOT EXISTS cart_items (
        cart_id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        product_id INTEGER NOT NULL,
        quantity INTEGER NOT NULL
    )`);

    // [SCHEMA-08] Quản lý danh sách yêu thích (wishlist)
    db.run(`CREATE TABLE IF NOT EXISTS wishlist (
        wishlist_id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        product_id INTEGER NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(user_id, product_id)
    )`);

    // [SCHEMA-08B] Quản lý Chương trình Khuyến mãi Lớn (promotion_campaigns - Master cấp 1)
    // Quan hệ 1-N: 1 Chương trình khuyến mãi lớn chứa nhiều Mã khuyến mãi (promotions) chia theo 3 kiểu rõ ràng
    db.run(`CREATE TABLE IF NOT EXISTS promotion_campaigns (
        campaign_id INTEGER PRIMARY KEY AUTOINCREMENT,
        campaign_code TEXT UNIQUE NOT NULL,
        campaign_name TEXT NOT NULL,
        start_date TEXT NOT NULL,
        end_date TEXT NOT NULL,
        status TEXT DEFAULT 'Đang diễn ra',
        description TEXT DEFAULT ''
    )`);

    // [SCHEMA-09] Quản lý các Mã khuyến mãi / Voucher (promotions - Thuộc 1 Chương trình khuyến mãi)
    // Phân chia rõ 3 kiểu khuyến mãi trong từng chương trình:
    //   1. ORDER_TOTAL  : Khuyến mãi theo Tổng tiền đơn hàng
    //   2. PRODUCT      : Khuyến mãi theo Sản phẩm / Danh mục (kèm bảng con promotion_details)
    //   3. COMBO_QTY / NO_CONDITION : Khuyến mãi Mua gộp Combo số lượng / Toàn sàn
    db.run(`CREATE TABLE IF NOT EXISTS promotions (
        promo_code TEXT PRIMARY KEY,
        campaign_id INTEGER DEFAULT 1,
        discount_percent INTEGER NOT NULL,
        description TEXT NOT NULL,
        min_order_value REAL DEFAULT 0,
        condition_type TEXT DEFAULT 'NONE',
        promo_type TEXT DEFAULT 'NO_CONDITION',
        target_category TEXT DEFAULT '',
        target_product_id INTEGER DEFAULT 0,
        target_product_name TEXT DEFAULT '',
        FOREIGN KEY (campaign_id) REFERENCES promotion_campaigns(campaign_id)
    )`);
    db.run(`ALTER TABLE promotions ADD COLUMN campaign_id INTEGER DEFAULT 1`, () => {});
    db.run(`ALTER TABLE promotions ADD COLUMN min_order_value REAL DEFAULT 0`, () => {});
    db.run(`ALTER TABLE promotions ADD COLUMN condition_type TEXT DEFAULT 'NONE'`, () => {});
    db.run(`ALTER TABLE promotions ADD COLUMN min_qty INTEGER DEFAULT 1`, () => {});
    db.run(`ALTER TABLE promotions ADD COLUMN promo_type TEXT DEFAULT 'NO_CONDITION'`, () => {});
    db.run(`ALTER TABLE promotions ADD COLUMN target_category TEXT DEFAULT ''`, () => {});
    db.run(`ALTER TABLE promotions ADD COLUMN target_product_id INTEGER DEFAULT 0`, () => {});
    db.run(`ALTER TABLE promotions ADD COLUMN target_product_name TEXT DEFAULT ''`, () => {});
    db.run(`ALTER TABLE promotions ADD COLUMN usage_limit INTEGER DEFAULT 0`, () => {});
    db.run(`ALTER TABLE promotions ADD COLUMN max_discount_amount REAL DEFAULT 0`, () => {});
    db.run(`ALTER TABLE promotions ADD COLUMN per_user_limit INTEGER DEFAULT 0`, () => {});

    // [SCHEMA-09B] Chi tiết khuyến mãi theo sản phẩm (promotion_details - SubForm của promotions)
    db.run(`CREATE TABLE IF NOT EXISTS promotion_details (
        promo_detail_id INTEGER PRIMARY KEY AUTOINCREMENT,
        promo_code TEXT NOT NULL,
        product_id INTEGER NOT NULL,
        product_name TEXT NOT NULL,
        min_qty INTEGER DEFAULT 1,
        discount_percent INTEGER NOT NULL,
        note TEXT DEFAULT '',
        FOREIGN KEY (promo_code) REFERENCES promotions(promo_code) ON DELETE CASCADE,
        FOREIGN KEY (product_id) REFERENCES products(product_id)
    )`);

    // [SCHEMA-10] Quản lý đơn đặt hàng (orders)
    db.run(`CREATE TABLE IF NOT EXISTS orders (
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
        promo_code TEXT DEFAULT '',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
    db.run("ALTER TABLE orders ADD COLUMN status TEXT DEFAULT 'Chờ xác nhận'", () => {});
    db.run("ALTER TABLE orders ADD COLUMN promo_code TEXT DEFAULT ''", () => {});
    db.run("ALTER TABLE orders ADD COLUMN employee_id INTEGER DEFAULT 1", () => {});

    // [SCHEMA-11] Chi tiết từng sản phẩm trong đơn hàng (order_details)
    db.run(`CREATE TABLE IF NOT EXISTS order_details (
        detail_id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id INTEGER NOT NULL,
        product_id INTEGER DEFAULT 0,
        product_name TEXT NOT NULL,
        quantity INTEGER NOT NULL,
        unit_price REAL NOT NULL,
        line_total REAL NOT NULL
    )`);

    // [SCHEMA-12] Quản lý hóa đơn điện tử VAT (invoices)
    db.run(`CREATE TABLE IF NOT EXISTS invoices (
        invoice_id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id INTEGER UNIQUE NOT NULL,
        user_id INTEGER DEFAULT 0,
        employee_id INTEGER DEFAULT 1,
        invoice_code TEXT UNIQUE NOT NULL,
        tax_code TEXT DEFAULT '0316889922',
        issued_date DATETIME DEFAULT CURRENT_TIMESTAMP,
        issued_by TEXT DEFAULT 'Hệ thống Điện Máy Việt',
        payment_status TEXT DEFAULT 'Đã thanh toán'
    )`);
    db.run("ALTER TABLE invoices ADD COLUMN user_id INTEGER DEFAULT 0", () => {});
    db.run("ALTER TABLE invoices ADD COLUMN employee_id INTEGER DEFAULT 1", () => {});

    // [SCHEMA-13] Quản lý phiếu nhập hàng (import_receipts) & Chi tiết phiếu nhập (import_details)
    db.run(`CREATE TABLE IF NOT EXISTS import_receipts (
        receipt_id INTEGER PRIMARY KEY AUTOINCREMENT,
        supplier_id INTEGER DEFAULT 1,
        employee_id INTEGER DEFAULT 2,
        product_id INTEGER DEFAULT 0,
        supplier_name TEXT NOT NULL,
        product_name TEXT NOT NULL,
        quantity INTEGER NOT NULL,
        import_price REAL NOT NULL,
        total_cost REAL NOT NULL,
        import_date DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
    db.run("ALTER TABLE import_receipts ADD COLUMN supplier_id INTEGER DEFAULT 1", () => {});
    db.run("ALTER TABLE import_receipts ADD COLUMN employee_id INTEGER DEFAULT 2", () => {});
    db.run("ALTER TABLE import_receipts ADD COLUMN product_id INTEGER DEFAULT 0", () => {});

    db.run(`CREATE TABLE IF NOT EXISTS import_details (
        import_detail_id INTEGER PRIMARY KEY AUTOINCREMENT,
        receipt_id INTEGER NOT NULL,
        product_id INTEGER NOT NULL,
        product_name TEXT NOT NULL,
        quantity INTEGER NOT NULL,
        import_price REAL NOT NULL,
        line_total REAL NOT NULL,
        FOREIGN KEY (receipt_id) REFERENCES import_receipts(receipt_id) ON DELETE CASCADE
    )`);

    // [SCHEMA-14] Thông báo thời gian thực (notifications)
    db.run(`CREATE TABLE IF NOT EXISTS notifications (
        notif_id INTEGER PRIMARY KEY AUTOINCREMENT,
        target_role TEXT NOT NULL,
        user_id INTEGER DEFAULT 0,
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        order_code TEXT DEFAULT '',
        is_read INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    // [SCHEMA-14B] Trạng thái đã đọc thông báo chung theo từng tài khoản (tránh khách A đọc làm mất chưa đọc của khách B)
    db.run(`CREATE TABLE IF NOT EXISTS notification_reads (
        user_id INTEGER NOT NULL,
        notif_id INTEGER NOT NULL,
        read_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (user_id, notif_id)
    )`);

    // [SCHEMA-15] Đánh giá và nhận xét sản phẩm (product_reviews)
    db.run(`CREATE TABLE IF NOT EXISTS product_reviews (
        review_id INTEGER PRIMARY KEY AUTOINCREMENT,
        product_id INTEGER NOT NULL,
        user_id INTEGER NOT NULL,
        customer_name TEXT NOT NULL,
        rating INTEGER NOT NULL DEFAULT 5,
        comment TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    // ==================================================================================
    // SEED DỮ LIỆU ĐẦY ĐỦ CHO TOÀN BỘ 15 BẢNG
    // ==================================================================================

    // 1. Vai trò hệ thống
    db.run(`INSERT OR IGNORE INTO roles (role_name, description) VALUES ('Admin', 'Quản trị viên toàn quyền hệ thống')`);
    db.run(`INSERT OR IGNORE INTO roles (role_name, description) VALUES ('Customer', 'Khách hàng mua sắm trực tuyến')`);

    // 2. Tài khoản & Khách hàng mẫu đa tỉnh thành (TP.HCM, Hà Nội, Đà Nẵng, Cần Thơ - Phục vụ tìm kiếm nâng cao "tphcm hoặc hà nội")
    db.run(`INSERT OR IGNORE INTO users (username, password, full_name, email, phone, address, role) VALUES ('admin', '123456', 'Quản Trị Viên Hệ Thống', 'admin@dienmayviet.vn', '0901234567', '33 Lê Duẩn, Quận 1, TP.HCM', 'Admin')`);
    db.run(`INSERT OR IGNORE INTO users (username, password, full_name, email, phone, address, role) VALUES ('khachhang1', '123456', 'Lê Nguyễn Phú Hải', 'phuhai.le@gmail.com', '0988777666', '273 An Dương Vương, Quận 5, TP.HCM', 'Customer')`);
    db.run(`INSERT OR IGNORE INTO users (username, password, full_name, email, phone, address, role) VALUES ('nguyenvanan', '123456', 'Nguyễn Văn An', 'an.nguyen@gmail.com', '0912345678', '45 Lê Lợi, Quận 1, TP.HCM', 'Customer')`);
    db.run(`INSERT OR IGNORE INTO users (username, password, full_name, email, phone, address, role) VALUES ('tranthibinh', '123456', 'Trần Thị Bình', 'binh.tran@gmail.com', '0938112233', '88 Cầu Giấy, Quận Cầu Giấy, Hà Nội', 'Customer')`);
    db.run(`INSERT OR IGNORE INTO users (username, password, full_name, email, phone, address, role) VALUES ('phamgiahuy', '123456', 'Phạm Gia Huy', 'giahuy.pham@gmail.com', '0977445566', '120 Phố Huế, Quận Hai Bà Trưng, Hà Nội', 'Customer')`);
    db.run(`INSERT OR IGNORE INTO users (username, password, full_name, email, phone, address, role) VALUES ('vohoangyen', '123456', 'Võ Hoàng Yến', 'hoangyen.vo@gmail.com', '0909887766', '102 Điện Biên Phủ, Quận Thanh Khê, Đà Nẵng', 'Customer')`);
    db.run(`INSERT OR IGNORE INTO users (username, password, full_name, email, phone, address, role) VALUES ('dangquockhanh', '123456', 'Đặng Quốc Khánh', 'khanh.dq@gmail.com', '0966554433', '18 Tràng Tiền, Quận Hoàn Kiếm, Hà Nội', 'Customer')`);
    db.run(`INSERT OR IGNORE INTO users (username, password, full_name, email, phone, address, role) VALUES ('hoangminhtuan', '123456', 'Hoàng Minh Tuấn', 'tuan.hm@gmail.com', '0944332211', '56 Nguyễn Trãi, Quận Ninh Kiều, Cần Thơ', 'Customer')`);

    db.run(`UPDATE users SET email = 'admin@dienmayviet.vn', address = '33 Lê Duẩn, Quận 1, TP.HCM' WHERE username = 'admin' AND (address IS NULL OR address = '')`);
    db.run(`UPDATE users SET email = 'phuhai.le@gmail.com', address = '273 An Dương Vương, Quận 5, TP.HCM' WHERE username = 'khachhang1' AND (address IS NULL OR address = '')`);
    db.run(`UPDATE users SET address = '45 Lê Lợi, Quận 1, TP.HCM' WHERE username = 'nguyenvanan' AND (address IS NULL OR address = '')`);
    db.run(`UPDATE users SET address = '88 Cầu Giấy, Quận Cầu Giấy, Hà Nội' WHERE username = 'tranthibinh'`);
    db.run(`UPDATE users SET address = '120 Phố Huế, Quận Hai Bà Trưng, Hà Nội' WHERE username = 'phamgiahuy'`);
    db.run(`UPDATE users SET address = '102 Điện Biên Phủ, Quận Thanh Khê, Đà Nẵng' WHERE username = 'vohoangyen'`);

    // 3. Nhà cung cấp (6 đơn vị lớn)
    const suppliersSeed = [
        ['Apple Việt Nam', '18001127', 'partner@apple.com.vn', 'Tòa nhà Deutsches Haus, 33 Lê Duẩn, Quận 1, TP.HCM'],
        ['Samsung Electronics VN', '1800588889', 'b2b@samsung.com.vn', 'KCN Yên Phong I, Bắc Ninh'],
        ['ASUS Việt Nam', '18006588', 'channel@asus.com.vn', '285 Cách Mạng Tháng 8, Quận 10, TP.HCM'],
        ['Dell Technologies Việt Nam', '1800545455', 'sales@dell.com.vn', 'Bitexco Financial Tower, Quận 1, TP.HCM'],
        ['Sony Electronics Việt Nam', '1800588885', 'support@sony.com.vn', 'Tòa nhà Pearl Plaza, Bình Thạnh, TP.HCM'],
        ['Logitech Việt Nam', '18006680', 'distribution@logitech.vn', '72 Lê Thánh Tôn, Quận 1, TP.HCM']
    ];
    for (const s of suppliersSeed) {
        db.get("SELECT supplier_id FROM suppliers WHERE supplier_name = ?", [s[0]], (err, row) => {
            if (!row) {
                db.run("INSERT INTO suppliers (supplier_name, phone, email, address) VALUES (?, ?, ?, ?)", s);
            } else {
                db.run("UPDATE suppliers SET email = ? WHERE supplier_id = ? AND (email IS NULL OR email = '')", [s[2], row.supplier_id]);
            }
        });
    }

    // 4. Nhân viên cửa hàng (6 nhân viên đầy đủ bộ phận)
    db.get("SELECT COUNT(*) as count FROM employees", (err, row) => {
        if (row && row.count <= 2) {
            const extraEmployees = [
                ['Nguyễn Hoàng Tuấn', 'Kỹ thuật viên phần cứng', 'Kỹ thuật & Bảo hành', '0905111222', 'tuan.nh@dienmayviet.vn', 13500000, '2024-03-10'],
                ['Phạm Thu Trang', 'Kế toán kho & Công nợ', 'Tài chính - Kho', '0905333444', 'trang.pt@dienmayviet.vn', 12000000, '2024-05-20'],
                ['Lê Minh Khôi', 'Chuyên viên tư vấn Laptop', 'Kinh doanh', '0908222333', 'khoi.lm@dienmayviet.vn', 14000000, '2024-07-01'],
                ['Trần Ngọc Anh', 'Trưởng ca bán hàng', 'Kinh doanh', '0918444555', 'anh.tn@dienmayviet.vn', 16500000, '2023-11-12'],
                ['Huỳnh Tấn Phát', 'Nhân viên giao nhận & Lắp đặt', 'Kho vận', '0933666777', 'phat.ht@dienmayviet.vn', 10500000, '2025-02-01'],
                ['Đỗ Khánh Vy', 'Chăm sóc khách hàng', 'Hậu mãi', '0944888999', 'vy.dk@dienmayviet.vn', 11500000, '2025-04-15']
            ];
            for (const emp of extraEmployees) {
                db.get("SELECT employee_id FROM employees WHERE full_name = ?", [emp[0]], (e2, r2) => {
                    if (!r2) {
                        db.run("INSERT INTO employees (full_name, position, department, phone, email, salary, hire_date) VALUES (?, ?, ?, ?, ?, ?, ?)", emp);
                    } else {
                        db.run("UPDATE employees SET department = ?, email = ?, hire_date = ? WHERE employee_id = ?", [emp[2], emp[4], emp[6], r2.employee_id]);
                    }
                });
            }
        }
    });

    // 5. Sổ địa chỉ khách hàng
    db.get("SELECT COUNT(*) as count FROM customer_addresses", (err, row) => {
        if (row && row.count <= 1) {
            const addrSeed = [
                [2, 'Lê Nguyễn Phú Hải', '0988777666', '273 An Dương Vương, Phường 3, Quận 5, TP.HCM', 'Trường / Nhà riêng', 1],
                [2, 'Lê Nguyễn Phú Hải', '0988777666', '105 Bà Huyện Thanh Quan, Phường 9, Quận 3, TP.HCM', 'Văn phòng', 0],
                [3, 'Nguyễn Văn An', '0912345678', '45 Lê Lợi, Phường Bến Nghé, Quận 1, TP.HCM', 'Nhà riêng', 1],
                [4, 'Trần Thị Bình', '0938112233', '19 Nguyễn Văn Cừ, Phường 2, Quận 5, TP.HCM', 'Nhà riêng', 1],
                [5, 'Phạm Gia Huy', '0977445566', '88 Võ Văn Tần, Phường 6, Quận 3, TP.HCM', 'Công ty', 1],
                [6, 'Võ Hoàng Yến', '0909887766', '102 Điện Biên Phủ, Bình Thạnh, TP.HCM', 'Nhà riêng', 1]
            ];
            for (const a of addrSeed) {
                db.get("SELECT address_id FROM customer_addresses WHERE user_id = ? AND shipping_address = ?", [a[0], a[3]], (e2, r2) => {
                    if (!r2) {
                        db.run("INSERT INTO customer_addresses (user_id, recipient_name, phone, shipping_address, label, is_default) VALUES (?, ?, ?, ?, ?, ?)", a);
                    }
                });
            }
        }
    });

    // 6. Danh mục 15 Sản phẩm thiết bị công nghệ chính hãng
    const catalogProducts = [
        {
            name: 'iPhone 16 Pro Max 256GB',
            category: 'Smartphone',
            brand: 'Apple',
            price: 32990000,
            stock: 15,
            supplier: 'Apple Việt Nam',
            warranty: 12,
            img: 'https://images.unsplash.com/photo-1510557880182-3d4d3cba35a5?w=600&fm=jpg&fit=crop&q=80',
            desc: 'iPhone 16 Pro Max 256GB chính hãng VN/A sử dụng chip Apple A18 Pro tiến trình 3nm, cụm 3 camera 48MP Fusion quay 4K 120fps Dolby Vision, màn hình Super Retina XDR 6.9 inch ProMotion 120Hz, khung Titan cấp 5 siêu bền nhẹ.'
        },
        {
            name: 'MacBook Air M3 13 inch',
            category: 'Laptop',
            brand: 'Apple',
            price: 26500000,
            stock: 8,
            supplier: 'Apple Việt Nam',
            warranty: 12,
            img: 'https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=600&fm=jpg&fit=crop&q=80',
            desc: 'MacBook Air 13 inch M3 (RAM 16GB, SSD 256GB) thiết kế nhôm nguyên khối siêu mỏng 11.3mm, màn hình Liquid Retina sắc nét, thời lượng pin lên đến 18 giờ, hỗ trợ Wi-Fi 6E và MagSafe 3 tiện lợi.'
        },
        {
            name: 'Samsung Galaxy S24 Ultra',
            category: 'Smartphone',
            brand: 'Samsung',
            price: 27990000,
            stock: 12,
            supplier: 'Samsung Electronics VN',
            warranty: 12,
            img: 'https://images.unsplash.com/photo-1610945415295-d9bbf067e59c?w=600&fm=jpg&fit=crop&q=80',
            desc: 'Samsung Galaxy S24 Ultra 256GB trang bị Snapdragon 8 Gen 3 for Galaxy, bút S-Pen tích hợp, camera 200MP zoom quang 100x, màn hình Dynamic AMOLED 2X 6.8 inch chống phản chiếu chuẩn QHD+.'
        },
        {
            name: 'Card đồ họa ASUS ROG RTX 4070',
            category: 'Linh kiện PC',
            brand: 'ASUS',
            price: 18500000,
            stock: 6,
            supplier: 'ASUS Việt Nam',
            warranty: 36,
            img: 'https://images.unsplash.com/photo-1587202372775-e229f172b9d7?w=600&fm=jpg&fit=crop&q=80',
            desc: 'ASUS ROG Strix GeForce RTX 4070 OC Edition 12GB GDDR6X kiến trúc Ada Lovelace, hệ thống 3 quạt Axial-tech tản nhiệt êm ái, hỗ trợ DLSS 3 và Ray Tracing thế hệ 3 cho đồ họa và gaming 2K/4K.'
        },
        {
            name: 'Tai nghe Bluetooth AirPods Pro 2',
            category: 'Phụ kiện',
            brand: 'Apple',
            price: 5490000,
            stock: 14,
            supplier: 'Apple Việt Nam',
            warranty: 12,
            img: 'https://images.unsplash.com/photo-1600294037681-c80b4cb5b434?w=600&fm=jpg&fit=crop&q=80',
            desc: 'Apple AirPods Pro thế hệ 2 cổng USB-C dùng chip H2 chống ồn chủ động ANC gấp 2 lần, chế độ Xuyên âm thích ứng, Âm thanh không gian cá nhân hóa và hộp sạc MagSafe chống bụi nước IP54.'
        },
        {
            name: 'Chuột Gaming Logitech G502',
            category: 'Phụ kiện',
            brand: 'Logitech',
            price: 1290000,
            stock: 18,
            supplier: 'Logitech Việt Nam',
            warranty: 24,
            img: 'https://images.unsplash.com/photo-1615663245857-ac93bb7c39e7?w=600&fm=jpg&fit=crop&q=80',
            desc: 'Logitech G502 HERO cảm biến quang học 25.600 DPI không làm mượt gia tốc, 11 nút bấm lập trình G-HUB, 5 khối tạ điều chỉnh trọng tâm và đèn RGB LIGHTSYNC 16.8 triệu màu.'
        },
        {
            name: 'Bàn phím cơ DareU EK87',
            category: 'Phụ kiện',
            brand: 'DareU',
            price: 0,
            stock: 0,
            supplier: 'ASUS Việt Nam',
            warranty: 24,
            img: 'https://images.unsplash.com/photo-1587829741301-dc798b83add3?w=600&fm=jpg&fit=crop&q=80',
            desc: 'Bàn phím cơ DareU EK87 TKL (87 phím) dùng D-Switch cơ học bền bỉ 50 triệu lần nhấn, keycap ABS Double-shot chống mờ ký tự, LED nền Rainbow nhiều chế độ.'
        },
        {
            name: 'iPad Pro M4 11 inch WiFi 256GB',
            category: 'Tablet',
            brand: 'Apple',
            price: 27490000,
            stock: 9,
            supplier: 'Apple Việt Nam',
            warranty: 12,
            img: 'https://images.unsplash.com/photo-1544244015-0df4b3ffc6b0?w=600&fm=jpg&fit=crop&q=80',
            desc: 'iPad Pro 11 inch chip Apple M4 siêu mỏng chỉ 5.3mm, màn hình Ultra Retina XDR Tandem OLED 120Hz chuẩn màu chuyên nghiệp, tương thích Apple Pencil Pro và Magic Keyboard.'
        },
        {
            name: 'Laptop ASUS ROG Strix G16 RTX 4060',
            category: 'Laptop',
            brand: 'ASUS',
            price: 31990000,
            stock: 7,
            supplier: 'ASUS Việt Nam',
            warranty: 24,
            img: 'https://images.unsplash.com/photo-1603302576837-37561b2e2302?w=600&fm=jpg&fit=crop&q=80',
            desc: 'ASUS ROG Strix G16 trang bị Intel Core i7-13650HX, GPU RTX 4060 8GB, RAM 16GB DDR5, SSD 512GB, màn hình 16 inch FHD+ 165Hz 100% sRGB chuyên game và kỹ thuật đồ họa.'
        },
        {
            name: 'Laptop Dell XPS 13 9340 Core Ultra 7',
            category: 'Laptop',
            brand: 'Dell',
            price: 36490000,
            stock: 5,
            supplier: 'Dell Technologies Việt Nam',
            warranty: 24,
            img: 'https://images.unsplash.com/photo-1593642632559-0c6d3fc62b89?w=600&fm=jpg&fit=crop&q=80',
            desc: 'Dell XPS 13 9340 thiết kế nhôm CNC tinh xảo trọng lượng chỉ 1.17kg, vi xử lý Intel Core Ultra 7 tích hợp NPU AI, RAM 16GB LPDDR5x, SSD 1TB NVMe và màn hình InfinityEdge 3K cảm ứng.'
        },
        {
            name: 'Samsung Galaxy Tab S9 FE 5G',
            category: 'Tablet',
            brand: 'Samsung',
            price: 10990000,
            stock: 11,
            supplier: 'Samsung Electronics VN',
            warranty: 12,
            img: 'https://images.unsplash.com/photo-1561154464-82e9adf32764?w=600&fm=jpg&fit=crop&q=80',
            desc: 'Galaxy Tab S9 FE đi kèm sẵn bút S-Pen kháng nước bụi IP68, màn hình 10.9 inch 90Hz Vision Booster, pin lớn 8000mAh sạc nhanh 45W phục vụ học tập và ghi chú.'
        },
        {
            name: 'Màn hình ASUS TUF Gaming 27 inch 2K',
            category: 'Linh kiện PC',
            brand: 'ASUS',
            price: 6890000,
            stock: 10,
            supplier: 'ASUS Việt Nam',
            warranty: 36,
            img: 'https://images.unsplash.com/photo-1527443224154-c4a3942d3acf?w=600&fm=jpg&fit=crop&q=80',
            desc: 'Màn hình ASUS TUF Gaming VG27AQ3A 27 inch QHD (2560x1440) tấm nền Fast IPS 180Hz, tốc độ phản hồi 1ms GTG, hỗ trợ G-SYNC Compatible và HDR10 chân thực.'
        },
        {
            name: 'Ổ cứng SSD Samsung 990 PRO 1TB NVMe',
            category: 'Linh kiện PC',
            brand: 'Samsung',
            price: 2950000,
            stock: 22,
            supplier: 'Samsung Electronics VN',
            warranty: 60,
            img: 'https://images.unsplash.com/photo-1597872200969-2b65d56bd16b?w=600&fm=jpg&fit=crop&q=80',
            desc: 'SSD chuẩn PCIe 4.0 x4 NVMe M.2 tốc độ đọc tuần tự lên tới 7.450 MB/s, ghi 6.900 MB/s, bộ điều khiển mạ niken tản nhiệt tối ưu cho PC Workstation và PlayStation 5.'
        },
        {
            name: 'Loa Bluetooth Sony ULT Field 5',
            category: 'Phụ kiện',
            brand: 'Sony',
            price: 4290000,
            stock: 9,
            supplier: 'Sony Electronics Việt Nam',
            warranty: 12,
            img: 'https://images.unsplash.com/photo-1608043152269-423dbba4e7e1?w=600&fm=jpg&fit=crop&q=80',
            desc: 'Loa di động Sony ULT Power Sound âm trầm sâu bùng nổ, chuẩn chống nước bụi IP67, thời lượng pin 25 giờ liên tục, hỗ trợ ghép đôi Party Connect và sạc ngược cho điện thoại.'
        },
        {
            name: 'iPhone 15 128GB Chính Hãng VN/A',
            category: 'Smartphone',
            brand: 'Apple',
            price: 19490000,
            stock: 14,
            supplier: 'Apple Việt Nam',
            warranty: 12,
            img: 'https://images.unsplash.com/photo-1510557880182-3d4d3cba35a5?w=600&fm=jpg&fit=crop&q=80',
            desc: 'iPhone 15 128GB sở hữu màn hình Dynamic Island 6.1 inch OLED Super Retina XDR, camera chính 48MP chụp chân dung thế hệ mới, chip A16 Bionic mạnh mẽ và cổng kết nối USB-C.'
        }
    ];

    for (const p of catalogProducts) {
        db.get("SELECT product_id FROM products WHERE product_name = ?", [p.name], (err, row) => {
            if (!row) {
                db.run(
                    `INSERT INTO products (product_name, category, brand, price, stock_quantity, supplier_name, warranty_months, image_url, description)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                    [p.name, p.category, p.brand, p.price, p.stock, p.supplier, p.warranty, p.img, p.desc]
                );
            } else {
                db.run(
                    `UPDATE products SET brand = ?, warranty_months = ?, image_url = ?, description = ? WHERE product_id = ?`,
                    [p.brand, p.warranty, p.img, p.desc, row.product_id]
                );
            }
        });
    }
    db.run("UPDATE products SET price = 1290000, stock_quantity = 18 WHERE product_name LIKE '%Logitech G502%' AND price = 0");

    // Đồng bộ khóa ngoại supplier_id cho bảng products (Không lủng CSDL)
    db.run(`UPDATE products SET supplier_id = COALESCE((SELECT s.supplier_id FROM suppliers s WHERE s.supplier_name = products.supplier_name LIMIT 1), 1)`);

    // 7. Seed CHUẨN 1 CHƯƠNG TRÌNH KHUYẾN MÃI LỚN MẶC ĐỊNH (CTKM-2026-DMV) GỒM ĐỦ 3 KIỂU KHUYẾN MÃI
    // Seed 1 Chương trình khuyến mãi mặc định chỉ khi bảng promotion_campaigns hoàn toàn trống (KHÔNG xóa CTKM đã tạo)
    db.get("SELECT COUNT(*) as cnt FROM promotion_campaigns", (eCp, rCp) => {
        if (rCp && rCp.cnt === 0) {
            db.run(
                `INSERT INTO promotion_campaigns (campaign_id, campaign_code, campaign_name, start_date, end_date, status, description)
                 VALUES (1, 'CTKM-2026-DMV', 'Chương Trình Siêu Ưu Đãi Điện Máy Việt 2026', '2026-01-01', '2026-12-31', 'Đang diễn ra',
                         'Chương trình khuyến mãi chuẩn duy nhất của hệ thống, quản lý tập trung đủ 3 kiểu khuyến mãi: Theo Tổng tiền đơn hàng, Theo Sản phẩm/Danh mục và Mua gộp Combo / Toàn sàn.')`
            );
        }
    });

    // Chỉ seed 6 mã mẫu (mỗi kiểu 2 mã gọn gàng thuộc Chương trình CTKM-2026-DMV) khi bảng promotions đang trống hoặc vừa dọn dẹp
    db.get("SELECT COUNT(*) as cnt FROM promotions", (ePr, rPr) => {
        if (rPr && rPr.cnt === 0) {
            const promoSeeds = [
                // Kiểu 1: Khuyến mãi theo Tổng tiền đơn hàng (ORDER_TOTAL)
                ['DON15TR',   1, 15, 'Giảm 15% cho đơn hàng có tổng tiền từ 15.000.000 ₫', 15000000, 1, 'MIN_ORDER', 'ORDER_TOTAL', '', 0, 'Đơn từ 15 triệu'],
                ['VIP25',     1, 25, 'Đặc quyền VIP giảm 25% cho đơn hàng từ 50.000.000 ₫', 50000000, 1, 'MIN_ORDER', 'ORDER_TOTAL', '', 0, 'Đơn từ 50 triệu'],
                // Kiểu 2: Khuyến mãi theo Sản phẩm / Danh mục (PRODUCT)
                ['PHONE15',   1, 15, 'Giảm ngay 15% áp dụng riêng cho dòng sản phẩm Smartphone', 0, 1, 'PRODUCT', 'PRODUCT', 'Smartphone', 0, 'Danh mục Smartphone'],
                ['PHUKIEN20', 1, 20, 'Giảm sốc 20% áp dụng riêng cho dòng Phụ kiện công nghệ', 0, 1, 'PRODUCT', 'PRODUCT', 'Phụ kiện', 0, 'Danh mục Phụ kiện'],
                // Kiểu 3: Khuyến mãi Mua gộp Combo / Toàn sàn (COMBO_QTY & NO_CONDITION)
                ['COMBO2SP',  1, 12, 'Mua gộp từ 2 sản phẩm trở lên giảm ngay 12% toàn đơn', 0, 2, 'COMBO_QTY', 'COMBO_QTY', '', 0, 'Mua từ 2 sản phẩm'],
                ['SALE10',    1, 10, 'Giảm trực tiếp 10% không điều kiện cho mọi đơn hàng', 0, 1, 'NONE', 'NO_CONDITION', '', 0, 'Toàn bộ sản phẩm']
            ];
            for (const p of promoSeeds) {
                db.run(
                    `INSERT OR IGNORE INTO promotions
                     (promo_code, campaign_id, discount_percent, description, min_order_value, min_qty, condition_type, promo_type, target_category, target_product_id, target_product_name)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                    p
                );
            }
        } else {
            // Đảm bảo các mã hiện có không bị mồ côi campaign_id sau khi dọn chương trình cũ
            db.run(`UPDATE promotions SET campaign_id = COALESCE((SELECT campaign_id FROM promotion_campaigns ORDER BY campaign_id ASC LIMIT 1), 1)
                    WHERE campaign_id NOT IN (SELECT campaign_id FROM promotion_campaigns)`);
        }
    });

    // Seed dữ liệu SubForm promotion_details (Chi tiết khuyến mãi theo từng sản phẩm)
    db.get("SELECT COUNT(*) as cnt FROM promotion_details", (ePd, rPd) => {
        if (rPd && rPd.cnt === 0) {
            const pdSeeds = [
                ['PHONE15', 'iPhone 16 Pro Max 256GB', 1, 15, 'Giảm 15% trực tiếp trên dòng flagship Apple'],
                ['PHONE15', 'Samsung Galaxy S24 Ultra', 1, 15, 'Giảm 15% kèm bút S-Pen chính hãng'],
                ['PHONE15', 'iPhone 15 128GB Chính Hãng VN/A', 1, 15, 'Giảm 15% dòng iPhone 15 tiêu chuẩn'],
                ['LAPTOP12', 'MacBook Air M3 13 inch', 1, 12, 'Ưu đãi học sinh - sinh viên khối CNTT'],
                ['LAPTOP12', 'Laptop ASUS ROG Strix G16 RTX 4060', 1, 12, 'Ưu đãi dòng Laptop Gaming hiệu năng cao'],
                ['LAPTOP12', 'Laptop Dell XPS 13 9340 Core Ultra 7', 1, 12, 'Ưu đãi dòng Ultrabook doanh nhân'],
                ['PHUKIEN20', 'Tai nghe Bluetooth AirPods Pro 2', 1, 20, 'Trợ giá phụ kiện âm thanh chính hãng'],
                ['PHUKIEN20', 'Chuột Gaming Logitech G502', 1, 20, 'Giảm 20% phụ kiện gaming'],
                ['PHUKIEN20', 'Loa Bluetooth Sony ULT Field 5', 1, 20, 'Giảm 20% loa di động chống nước']
            ];
            for (const pd of pdSeeds) {
                db.get("SELECT product_id FROM products WHERE product_name = ?", [pd[1]], (eP, prod) => {
                    if (prod) {
                        db.run(
                            "INSERT INTO promotion_details (promo_code, product_id, product_name, min_qty, discount_percent, note) VALUES (?, ?, ?, ?, ?, ?)",
                            [pd[0], prod.product_id, pd[1], pd[2], pd[3], pd[4]]
                        );
                    }
                });
            }
        }
    });

    // 8. Lịch sử phiếu nhập kho (8 phiếu từ nhiều nhà cung cấp)
    db.get("SELECT COUNT(*) as count FROM import_receipts", (err, row) => {
        if (row && row.count <= 2) {
            const importSeeds = [
                ['Apple Việt Nam', 'iPhone 16 Pro Max 256GB', 15, 28000000, 420000000, '2026-01-05 09:00:00'],
                ['Apple Việt Nam', 'MacBook Air M3 13 inch', 12, 22500000, 270000000, '2026-01-12 10:30:00'],
                ['Samsung Electronics VN', 'Samsung Galaxy S24 Ultra', 15, 23800000, 357000000, '2026-02-08 14:15:00'],
                ['ASUS Việt Nam', 'Card đồ họa ASUS ROG RTX 4070', 10, 15500000, 155000000, '2026-03-19 11:00:00'],
                ['Apple Việt Nam', 'iPad Pro M4 11 inch WiFi 256GB', 10, 23400000, 234000000, '2026-05-11 09:45:00'],
                ['ASUS Việt Nam', 'Laptop ASUS ROG Strix G16 RTX 4060', 8, 27200000, 217600000, '2026-07-04 16:00:00'],
                ['Dell Technologies Việt Nam', 'Laptop Dell XPS 13 9340 Core Ultra 7', 6, 31000000, 186000000, '2026-08-22 10:15:00'],
                ['Sony Electronics Việt Nam', 'Loa Bluetooth Sony ULT Field 5', 12, 3400000, 40800000, '2026-10-18 13:50:00']
            ];
            for (const imp of importSeeds) {
                db.get("SELECT receipt_id FROM import_receipts WHERE product_name = ? AND import_price = ?", [imp[1], imp[3]], (e2, r2) => {
                    if (!r2) {
                        db.run(
                            "INSERT INTO import_receipts (supplier_name, product_name, quantity, import_price, total_cost, import_date) VALUES (?, ?, ?, ?, ?, ?)",
                            imp
                        );
                    }
                });
            }
        }
    });

    // 9. Đơn hàng trải đều 4 Quý năm hiện hành (2026) + Bảng order_details + Bảng invoices
    db.get("SELECT COUNT(*) as count FROM orders", (err, row) => {
        if (row && row.count < 6) {
            const oStmt = db.prepare(`
                INSERT OR IGNORE INTO orders 
                (invoice_code, user_id, customer_name, shipping_address, items_summary, total_amount, discount_amount, final_amount, payment_method, status, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `);

            // Quý 1/2026
            oStmt.run('HD-2601', 2, 'Lê Nguyễn Phú Hải', '273 An Dương Vương, Quận 5, TP.HCM', 'iPhone 16 Pro Max 256GB (x1), Tai nghe Bluetooth AirPods Pro 2 (x1)', 38480000, 3848000, 34632000, 'VNPay QR', 'Hoàn thành', '2026-01-18 09:15:00');
            oStmt.run('HD-2602', 3, 'Nguyễn Văn An', '45 Lê Lợi, Quận 1, TP.HCM', 'MacBook Air M3 13 inch (x1)', 26500000, 0, 26500000, 'Chuyển khoản Ngân hàng', 'Hoàn thành', '2026-02-14 14:30:00');
            oStmt.run('HD-2603', 4, 'Trần Thị Bình', '19 Nguyễn Văn Cừ, Quận 5, TP.HCM', 'Samsung Galaxy S24 Ultra (x1), Chuột Gaming Logitech G502 (x2)', 30570000, 3057000, 27513000, 'Ví MoMo', 'Hoàn thành', '2026-03-22 16:45:00');

            // Quý 2/2026
            oStmt.run('HD-2604', 5, 'Phạm Gia Huy', '88 Võ Văn Tần, Quận 3, TP.HCM', 'Card đồ họa ASUS ROG RTX 4070 (x2)', 37000000, 5550000, 31450000, 'VNPay QR', 'Hoàn thành', '2026-04-10 11:20:00');
            oStmt.run('HD-2605', 2, 'Lê Nguyễn Phú Hải', '273 An Dương Vương, Quận 5, TP.HCM', 'iPhone 16 Pro Max 256GB (x1), MacBook Air M3 13 inch (x1)', 59490000, 14872500, 44617500, 'VNPay QR', 'Hoàn thành', '2026-05-19 15:10:00');
            oStmt.run('HD-2606', 6, 'Võ Hoàng Yến', '102 Điện Biên Phủ, Bình Thạnh, TP.HCM', 'Samsung Galaxy S24 Ultra (x1), Tai nghe Bluetooth AirPods Pro 2 (x2)', 38970000, 3897000, 35073000, 'Thanh toán khi nhận hàng (COD)', 'Hoàn thành', '2026-06-25 10:05:00');

            // Quý 3/2026
            oStmt.run('HD-2607', 4, 'Trần Thị Bình', '19 Nguyễn Văn Cừ, Quận 5, TP.HCM', 'MacBook Air M3 13 inch (x2)', 53000000, 10600000, 42400000, 'Chuyển khoản Ngân hàng', 'Hoàn thành', '2026-07-12 08:50:00');
            oStmt.run('HD-2608', 3, 'Nguyễn Văn An', '45 Lê Lợi, Quận 1, TP.HCM', 'Card đồ họa ASUS ROG RTX 4070 (x1), Chuột Gaming Logitech G502 (x3)', 22370000, 2237000, 20133000, 'Ví MoMo', 'Hoàn thành', '2026-08-21 19:30:00');
            oStmt.run('HD-2609', 2, 'Lê Nguyễn Phú Hải', '273 An Dương Vương, Quận 5, TP.HCM', 'iPhone 16 Pro Max 256GB (x2)', 65980000, 16495000, 49485000, 'VNPay QR', 'Hoàn thành', '2026-09-15 13:40:00');

            // Quý 4/2026 (Đơn mới nhất chờ Admin xác nhận C1)
            oStmt.run('HD-9801', 2, 'Lê Nguyễn Phú Hải', '273 An Dương Vương, Phường 3, Quận 5, TP.HCM', 'iPad Pro M4 11 inch WiFi 256GB (x1), Tai nghe Bluetooth AirPods Pro 2 (x1)', 32980000, 3298000, 29682000, 'VNPay QR', 'Chờ xác nhận', '2026-11-18 09:30:00');
            oStmt.run('HD-9802', 5, 'Phạm Gia Huy', '88 Võ Văn Tần, Quận 3, TP.HCM', 'Laptop ASUS ROG Strix G16 RTX 4060 (x1), Chuột Gaming Logitech G502 (x1)', 33280000, 3328000, 29952000, 'Thanh toán khi nhận hàng (COD)', 'Chờ xác nhận', '2026-11-18 11:15:00');
            oStmt.run('HD-9803', 6, 'Võ Hoàng Yến', '102 Điện Biên Phủ, Bình Thạnh, TP.HCM', 'Laptop Dell XPS 13 9340 Core Ultra 7 (x1)', 36490000, 7298000, 29192000, 'Ví MoMo', 'Chờ xác nhận', '2026-11-18 13:10:00');
            oStmt.finalize();
        }
    });

    // Bổ sung Phiếu nhập kho 3 năm gần nhất (2024 - 2025 - 2026) phục vụ thống kê Thu - Chi 3 năm
    const multiYearImports = [
        ['Apple Việt Nam', 'iPhone 15 128GB Chính Hãng VN/A', 12, 16000000, 192000000, '2024-02-15 09:30:00', 2],
        ['ASUS Việt Nam', 'Màn hình ASUS TUF Gaming 27 inch 2K', 10, 5400000, 54000000, '2024-06-20 14:00:00', 2],
        ['Samsung Electronics VN', 'Samsung Galaxy Tab S9 FE 5G', 10, 8800000, 88000000, '2024-10-12 10:15:00', 2],
        ['Apple Việt Nam', 'MacBook Air M3 13 inch', 8, 22200000, 177600000, '2025-02-10 09:00:00', 2],
        ['Samsung Electronics VN', 'Samsung Galaxy S24 Ultra', 8, 23500000, 188000000, '2025-05-18 15:20:00', 2],
        ['Dell Technologies Việt Nam', 'Laptop Dell XPS 13 9340 Core Ultra 7', 5, 30500000, 152500000, '2025-08-25 11:10:00', 2],
        ['Logitech Việt Nam', 'Chuột Gaming Logitech G502', 20, 950000, 19000000, '2025-11-09 16:00:00', 2]
    ];
    for (const imp of multiYearImports) {
        db.get("SELECT receipt_id FROM import_receipts WHERE import_date = ?", [imp[5]], (eImp, rImp) => {
            if (!rImp) {
                db.run(
                    "INSERT INTO import_receipts (supplier_name, product_name, quantity, import_price, total_cost, import_date, employee_id) VALUES (?, ?, ?, ?, ?, ?, ?)",
                    imp
                );
            }
        });
    }

    // Bổ sung Đơn hàng lịch sử năm 2024 & 2025 + Đơn 2026 phủ đủ Top 10+ sản phẩm & đa nhân viên, đa tỉnh thành
    const historicalAndExtraOrders = [
        // Năm 2024 (Q1 - Q4)
        ['HD-2401', 2, 3, 'Lê Nguyễn Phú Hải', '273 An Dương Vương, Quận 5, TP.HCM', 'iPhone 15 128GB Chính Hãng VN/A (x2), Tai nghe Bluetooth AirPods Pro 2 (x1)', 44470000, 4447000, 40023000, 'VNPay QR', 'Hoàn thành', 'SALE10', '2024-02-22 10:20:00'],
        ['HD-2402', 4, 4, 'Trần Thị Bình', '88 Cầu Giấy, Quận Cầu Giấy, Hà Nội', 'MacBook Air M3 13 inch (x2), Chuột Gaming Logitech G502 (x2)', 55580000, 8337000, 47243000, 'Chuyển khoản Ngân hàng', 'Hoàn thành', 'DON15TR', '2024-05-14 14:45:00'],
        ['HD-2403', 5, 3, 'Phạm Gia Huy', '120 Phố Huế, Quận Hai Bà Trưng, Hà Nội', 'Card đồ họa ASUS ROG RTX 4070 (x2), Màn hình ASUS TUF Gaming 27 inch 2K (x2)', 50780000, 5078000, 45702000, 'VNPay QR', 'Hoàn thành', 'SALE10', '2024-08-19 16:10:00'],
        ['HD-2404', 6, 4, 'Võ Hoàng Yến', '102 Điện Biên Phủ, Quận Thanh Khê, Đà Nẵng', 'Samsung Galaxy Tab S9 FE 5G (x3), Loa Bluetooth Sony ULT Field 5 (x2)', 41550000, 4155000, 37395000, 'Ví MoMo', 'Hoàn thành', 'SALE10', '2024-11-25 11:05:00'],
        // Năm 2025 (Q1 - Q4)
        ['HD-2501', 3, 4, 'Nguyễn Văn An', '45 Lê Lợi, Quận 1, TP.HCM', 'iPhone 16 Pro Max 256GB (x2)', 65980000, 16495000, 49485000, 'VNPay QR', 'Hoàn thành', 'VIP25', '2025-02-18 09:30:00'],
        ['HD-2502', 4, 3, 'Trần Thị Bình', '88 Cầu Giấy, Quận Cầu Giấy, Hà Nội', 'Laptop ASUS ROG Strix G16 RTX 4060 (x2)', 63980000, 12796000, 51184000, 'Chuyển khoản Ngân hàng', 'Hoàn thành', 'SGU20', '2025-05-24 15:00:00'],
        ['HD-2503', 5, 6, 'Phạm Gia Huy', '120 Phố Huế, Quận Hai Bà Trưng, Hà Nội', 'Samsung Galaxy S24 Ultra (x2), Ổ cứng SSD Samsung 990 PRO 1TB NVMe (x2)', 61880000, 9282000, 52598000, 'VNPay QR', 'Hoàn thành', 'DON15TR', '2025-08-11 10:40:00'],
        ['HD-2504', 2, 4, 'Lê Nguyễn Phú Hải', '273 An Dương Vương, Quận 5, TP.HCM', 'Laptop Dell XPS 13 9340 Core Ultra 7 (x2), Tai nghe Bluetooth AirPods Pro 2 (x2)', 83960000, 20990000, 62970000, 'VNPay QR', 'Hoàn thành', 'VIP25', '2025-11-16 14:25:00'],
        // Năm 2026 (Q1 - Q4 phủ đủ Top 10+ SP)
        ['HD-2610', 3, 3, 'Nguyễn Văn An', '45 Lê Lợi, Quận 1, TP.HCM', 'iPad Pro M4 11 inch WiFi 256GB (x1), Ổ cứng SSD Samsung 990 PRO 1TB NVMe (x2)', 33390000, 3339000, 30051000, 'VNPay QR', 'Hoàn thành', 'SALE10', '2026-01-25 10:15:00'],
        ['HD-2611', 5, 4, 'Phạm Gia Huy', '120 Phố Huế, Quận Hai Bà Trưng, Hà Nội', 'Laptop ASUS ROG Strix G16 RTX 4060 (x1), Màn hình ASUS TUF Gaming 27 inch 2K (x1)', 38880000, 3888000, 34992000, 'Chuyển khoản Ngân hàng', 'Hoàn thành', 'SALE10', '2026-03-08 15:40:00'],
        ['HD-2612', 6, 3, 'Võ Hoàng Yến', '102 Điện Biên Phủ, Quận Thanh Khê, Đà Nẵng', 'Laptop Dell XPS 13 9340 Core Ultra 7 (x1), Loa Bluetooth Sony ULT Field 5 (x2)', 45070000, 6760500, 38309500, 'VNPay QR', 'Hoàn thành', 'DON15TR', '2026-04-22 14:20:00'],
        ['HD-2613', 4, 6, 'Trần Thị Bình', '88 Cầu Giấy, Quận Cầu Giấy, Hà Nội', 'iPhone 15 128GB Chính Hãng VN/A (x2), Samsung Galaxy Tab S9 FE 5G (x1)', 49970000, 4997000, 44973000, 'Ví MoMo', 'Hoàn thành', 'SALE10', '2026-06-14 09:50:00'],
        ['HD-2614', 2, 4, 'Lê Nguyễn Phú Hải', '273 An Dương Vương, Quận 5, TP.HCM', 'iPad Pro M4 11 inch WiFi 256GB (x1), Laptop ASUS ROG Strix G16 RTX 4060 (x1)', 59480000, 11896000, 47584000, 'VNPay QR', 'Hoàn thành', 'SGU20', '2026-07-28 16:10:00'],
        ['HD-2615', 3, 3, 'Nguyễn Văn An', '45 Lê Lợi, Quận 1, TP.HCM', 'Laptop Dell XPS 13 9340 Core Ultra 7 (x1), Màn hình ASUS TUF Gaming 27 inch 2K (x2), Ổ cứng SSD Samsung 990 PRO 1TB NVMe (x3)', 59120000, 5912000, 53208000, 'Chuyển khoản Ngân hàng', 'Hoàn thành', 'SALE10', '2026-09-05 11:30:00'],
        ['HD-2616', 5, 5, 'Phạm Gia Huy', '120 Phố Huế, Quận Hai Bà Trưng, Hà Nội', 'iPhone 15 128GB Chính Hãng VN/A (x1), Samsung Galaxy Tab S9 FE 5G (x2), Loa Bluetooth Sony ULT Field 5 (x1)', 45760000, 4576000, 41184000, 'Ví MoMo', 'Hoàn thành', 'SALE10', '2026-10-12 10:05:00'],
        ['HD-2617', 6, 4, 'Võ Hoàng Yến', '102 Điện Biên Phủ, Quận Thanh Khê, Đà Nẵng', 'Màn hình ASUS TUF Gaming 27 inch 2K (x1), Ổ cứng SSD Samsung 990 PRO 1TB NVMe (x2), Loa Bluetooth Sony ULT Field 5 (x1)', 17080000, 854000, 16226000, 'Thanh toán khi nhận hàng (COD)', 'Chờ xác nhận', 'FREESHIP5', '2026-11-20 14:45:00'],
        // Bổ sung đơn hàng cuối năm 2026 ĐA TRẠNG THÁI (Chờ xác nhận, Đã xác nhận, Đang giao hàng, Đã hủy) để hiển thị đầy đủ trên trang 1
        ['HD-2620', 2, 3, 'Lê Nguyễn Phú Hải', '273 An Dương Vương, Quận 5, TP.HCM', 'iPhone 16 Pro Max 256GB (x1), Tai nghe Bluetooth AirPods Pro 2 (x1)', 38480000, 5772000, 32708000, 'VNPay QR', 'Chờ xác nhận', 'DON15TR', '2026-12-08 10:15:00'],
        ['HD-2621', 4, 4, 'Trần Thị Bình', '88 Cầu Giấy, Quận Cầu Giấy, Hà Nội', 'Samsung Galaxy S24 Ultra (x1)', 27990000, 4198500, 23791500, 'Ví MoMo', 'Chờ xác nhận', 'PHONE15', '2026-12-08 09:05:00'],
        ['HD-2622', 3, 5, 'Nguyễn Văn An', '45 Lê Lợi, Quận 1, TP.HCM', 'MacBook Air M3 13 inch (x1), Chuột Gaming Logitech G502 (x1)', 27790000, 3334800, 24455200, 'Chuyển khoản Ngân hàng', 'Đã xác nhận', 'LAPTOP12', '2026-12-07 16:40:00'],
        ['HD-2623', 5, 3, 'Phạm Gia Huy', '120 Phố Huế, Quận Hai Bà Trưng, Hà Nội', 'Laptop ASUS ROG Strix G16 RTX 4060 (x1)', 31990000, 6398000, 25592000, 'VNPay QR', 'Đang giao hàng', 'SGU20', '2026-12-06 14:20:00'],
        ['HD-2624', 6, 4, 'Võ Hoàng Yến', '102 Điện Biên Phủ, Quận Thanh Khê, Đà Nẵng', 'iPad Pro M4 11 inch WiFi 256GB (x1), Loa Bluetooth Sony ULT Field 5 (x1)', 31780000, 3813600, 27966400, 'Thanh toán khi nhận hàng (COD)', 'Đang giao hàng', 'COMBO2SP', '2026-12-05 11:10:00'],
        ['HD-2625', 3, 6, 'Nguyễn Văn An', '45 Lê Lợi, Quận 1, TP.HCM', 'Card đồ họa ASUS ROG RTX 4070 (x1)', 18500000, 1850000, 16650000, 'Thanh toán khi nhận hàng (COD)', 'Đã hủy', 'SALE10', '2026-12-04 15:30:00'],
        ['HD-2626', 4, 5, 'Trần Thị Bình', '88 Cầu Giấy, Quận Cầu Giấy, Hà Nội', 'iPhone 15 128GB Chính Hãng VN/A (x1), Tai nghe Bluetooth AirPods Pro 2 (x1)', 24980000, 1249000, 23731000, 'Ví MoMo', 'Đã xác nhận', 'FREESHIP5', '2026-12-03 08:45:00']
    ];
    for (const eo of historicalAndExtraOrders) {
        db.run(
            `INSERT OR IGNORE INTO orders
             (invoice_code, user_id, employee_id, customer_name, shipping_address, items_summary, total_amount, discount_amount, final_amount, payment_method, status, promo_code, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            eo
        );
    }
    db.run(`INSERT OR IGNORE INTO orders (invoice_code, user_id, employee_id, customer_name, shipping_address, items_summary, total_amount, discount_amount, final_amount, payment_method, status, promo_code, created_at)
            SELECT 'HD-2618', user_id, 3, 'Đặng Quốc Khánh', '18 Tràng Tiền, Quận Hoàn Kiếm, Hà Nội', 'MacBook Air M3 13 inch (x1), Chuột Gaming Logitech G502 (x1)', 27790000, 2779000, 25011000, 'VNPay QR', 'Hoàn thành', 'COMBO2SP', '2026-10-25 09:20:00'
            FROM users WHERE username = 'dangquockhanh'`);
    db.run(`INSERT OR IGNORE INTO orders (invoice_code, user_id, employee_id, customer_name, shipping_address, items_summary, total_amount, discount_amount, final_amount, payment_method, status, promo_code, created_at)
            SELECT 'HD-2619', user_id, 5, 'Hoàng Minh Tuấn', '56 Nguyễn Trãi, Quận Ninh Kiều, Cần Thơ', 'iPad Pro M4 11 inch WiFi 256GB (x1), Tai nghe Bluetooth AirPods Pro 2 (x1)', 32980000, 3298000, 29682000, 'Chuyển khoản Ngân hàng', 'Hoàn thành', 'COMBO2SP', '2026-11-05 15:35:00'
            FROM users WHERE username = 'hoangminhtuan'`);
    db.run(`UPDATE orders SET user_id = (SELECT user_id FROM users WHERE username = 'dangquockhanh') WHERE invoice_code = 'HD-2618' AND EXISTS (SELECT 1 FROM users WHERE username = 'dangquockhanh')`);
    db.run(`UPDATE orders SET user_id = (SELECT user_id FROM users WHERE username = 'hoangminhtuan') WHERE invoice_code = 'HD-2619' AND EXISTS (SELECT 1 FROM users WHERE username = 'hoangminhtuan')`);
    // Đồng bộ chuẩn 100% khóa ngoại user_id theo đúng họ tên tài khoản khách hàng (tránh lệch ID tự tăng)
    db.run(`UPDATE orders SET user_id = (SELECT u.user_id FROM users u WHERE u.full_name = orders.customer_name AND u.role = 'Customer' LIMIT 1)
            WHERE EXISTS (SELECT 1 FROM users u WHERE u.full_name = orders.customer_name AND u.role = 'Customer')`);
    db.run(`UPDATE customer_addresses SET user_id = (SELECT u.user_id FROM users u WHERE u.full_name = customer_addresses.recipient_name AND u.role = 'Customer' LIMIT 1)
            WHERE EXISTS (SELECT 1 FROM users u WHERE u.full_name = customer_addresses.recipient_name AND u.role = 'Customer')`);

    // Phân bổ nhân viên phụ trách (employee_id 1..6) cho các đơn hàng cũ và đồng bộ khóa ngoại cho import_receipts / import_details
    db.run(`UPDATE orders SET employee_id = ((order_id % 6) + 1) WHERE employee_id IS NULL OR employee_id <= 1`);
    db.run(`UPDATE import_receipts SET supplier_id = COALESCE((SELECT s.supplier_id FROM suppliers s WHERE s.supplier_name = import_receipts.supplier_name LIMIT 1), 1)`);
    db.run(`UPDATE import_receipts SET product_id = COALESCE((SELECT p.product_id FROM products p WHERE p.product_name = import_receipts.product_name LIMIT 1), 0)`);
    db.run(`UPDATE import_receipts SET employee_id = ((receipt_id % 6) + 1) WHERE employee_id IS NULL OR employee_id = 0`);

    db.all("SELECT * FROM import_receipts", (eIr, irs) => {
        if (!irs) return;
        for (const ir of irs) {
            db.get("SELECT COUNT(*) as cnt FROM import_details WHERE receipt_id = ?", [ir.receipt_id], (eId, rId) => {
                if (rId && rId.cnt === 0) {
                    db.run(
                        "INSERT INTO import_details (receipt_id, product_id, product_name, quantity, import_price, line_total) VALUES (?, ?, ?, ?, ?, ?)",
                        [ir.receipt_id, ir.product_id || 1, ir.product_name, ir.quantity, ir.import_price, ir.total_cost]
                    );
                }
            });
        }
    });

    // Tự động đồng bộ bảng invoices (kèm user_id, employee_id) và order_details từ các đơn hàng có sẵn
    db.all("SELECT * FROM orders", (err, orders) => {
        if (!orders) return;
        for (const ord of orders) {
            db.run(
                `INSERT OR IGNORE INTO invoices (order_id, user_id, employee_id, invoice_code, tax_code, issued_date, issued_by, payment_status)
                 VALUES (?, ?, ?, ?, '0316889922', ?, 'Hệ thống Điện Máy Việt', ?)`,
                [ord.order_id, ord.user_id || 0, ord.employee_id || 1, ord.invoice_code, ord.created_at, ord.status === 'Hoàn thành' ? 'Đã quyết toán' : (ord.status === 'Đã hủy' ? 'Đã hủy' : 'Chờ xử lý')]
            );
            db.run(`UPDATE invoices SET user_id = ?, employee_id = ? WHERE order_id = ?`, [ord.user_id || 0, ord.employee_id || 1, ord.order_id]);

            db.get("SELECT COUNT(*) as cnt FROM order_details WHERE order_id = ?", [ord.order_id], (e2, r2) => {
                if (r2 && r2.cnt === 0 && ord.items_summary) {
                    const parts = String(ord.items_summary).split(',');
                    for (const part of parts) {
                        const match = part.trim().match(/^(.*?)\s*\(x(\d+)\)$/i);
                        if (match) {
                            const pName = match[1].trim();
                            const qty = parseInt(match[2], 10) || 1;
                            db.get("SELECT product_id, price FROM products WHERE product_name = ?", [pName], (e3, prod) => {
                                const pid = prod ? prod.product_id : 0;
                                const uPrice = prod && prod.price > 0 ? prod.price : Math.round(ord.total_amount / qty);
                                db.run(
                                    "INSERT INTO order_details (order_id, product_id, product_name, quantity, unit_price, line_total) VALUES (?, ?, ?, ?, ?, ?)",
                                    [ord.order_id, pid, pName, qty, uPrice, uPrice * qty]
                                );
                            });
                        }
                    }
                }
            });
        }
    });

    // 10. Yêu thích mẫu (wishlist)
    db.run(`INSERT OR IGNORE INTO wishlist (user_id, product_id) VALUES (2, 1)`);
    db.run(`INSERT OR IGNORE INTO wishlist (user_id, product_id) VALUES (2, 2)`);
    db.run(`INSERT OR IGNORE INTO wishlist (user_id, product_id) VALUES (2, 8)`);

    // 11. Thông báo mẫu (thay tên cửa hàng sạch sẽ)
    db.run("UPDATE notifications SET title = REPLACE(title, 'TechStore', 'Điện Máy Việt'), message = REPLACE(message, 'TechStore', 'Điện Máy Việt')");
    db.get("SELECT COUNT(*) as count FROM notifications", (err, row) => {
        if (row && row.count === 0) {
            const nStmt = db.prepare(`INSERT INTO notifications (target_role, user_id, title, message, order_code, is_read, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`);
            nStmt.run('Admin', 0, 'Đơn hàng mới #HD-9803 chờ xác nhận', 'Khách hàng Võ Hoàng Yến vừa đặt đơn #HD-9803 (29.192.000 ₫). Nhấn nút C1 để xác nhận ngay.', 'HD-9803', 0, '2026-11-18 13:10:05');
            nStmt.run('Admin', 0, 'Đơn hàng mới #HD-9802 chờ xác nhận', 'Khách hàng Phạm Gia Huy vừa đặt đơn #HD-9802 (29.952.000 ₫). Nhấn nút C1 để xác nhận ngay.', 'HD-9802', 0, '2026-11-18 11:15:05');
            nStmt.run('Customer', 2, 'Đặt hàng thành công #HD-9801', 'Đơn hàng #HD-9801 trị giá 29.682.000 ₫ của bạn đã được tiếp nhận và đang chờ cửa hàng xác nhận.', 'HD-9801', 0, '2026-11-18 09:30:05');
            nStmt.run('Customer', 2, 'Ưu đãi thành viên Điện Máy Việt', 'Nhập mã SALE10 giảm ngay 10% cho mọi đơn hàng, hoặc SGU20 giảm 20% cho đơn hàng từ 20 triệu đồng.', '', 0, '2026-11-18 08:00:00');
            nStmt.finalize();
        }
    });

    // 12. Đánh giá sản phẩm mẫu
    db.get("SELECT COUNT(*) as count FROM product_reviews", (err, row) => {
        if (row && row.count <= 3) {
            const revSeeds = [
                [1, 2, 'Lê Nguyễn Phú Hải', 5, 'Máy chính hãng VN/A nguyên seal, màn hình 120Hz siêu mượt, giao hàng nhanh trong ngày.', '2026-11-10 14:20:00'],
                [1, 3, 'Nguyễn Văn An', 5, 'Camera quay video rất nét, khung Titan cầm nhẹ tay hơn hẳn thế hệ trước.', '2026-11-11 09:10:00'],
                [2, 3, 'Nguyễn Văn An', 5, 'MacBook Air M3 mỏng nhẹ, làm việc cả ngày không cần mang theo sạc.', '2026-11-12 09:15:00'],
                [3, 4, 'Trần Thị Bình', 5, 'Bút S-Pen ghi chú tiện lợi, zoom xa vẫn giữ được độ chi tiết cao.', '2026-11-14 16:40:00'],
                [4, 5, 'Phạm Gia Huy', 5, 'Card chạy cực mát và êm, chiến game 2K Max Setting mượt mà.', '2026-11-15 11:30:00'],
                [5, 6, 'Võ Hoàng Yến', 5, 'Chống ồn chủ động quá tốt khi ngồi quán cà phê hoặc đi máy bay.', '2026-11-16 15:45:00'],
                [6, 2, 'Lê Nguyễn Phú Hải', 5, 'Chuột cầm ôm tay, mắt đọc chuẩn xác và có tạ điều chỉnh trọng lượng rất thích.', '2026-11-16 20:00:00'],
                [8, 2, 'Lê Nguyễn Phú Hải', 5, 'Màn hình OLED trên iPad Pro M4 hiển thị màu sắc quá xuất sắc.', '2026-11-17 10:20:00'],
                [13, 5, 'Phạm Gia Huy', 5, 'Tốc độ đọc ghi đúng chuẩn PCIe 4.0, khởi động Windows cực nhanh.', '2026-11-17 18:10:00']
            ];
            for (const r of revSeeds) {
                db.get("SELECT review_id FROM product_reviews WHERE product_id = ? AND customer_name = ?", [r[0], r[2]], (e2, r2) => {
                    if (!r2) {
                        db.run("INSERT INTO product_reviews (product_id, user_id, customer_name, rating, comment, created_at) VALUES (?, ?, ?, ?, ?, ?)", r);
                    }
                });
            }
        }
    });
    // 13. Đồng bộ MST VAT cá nhân riêng cho từng tài khoản và hóa đơn (phân biệt MST cửa hàng 0316889922 vs MST riêng từng khách)
    db.run(`UPDATE users SET tax_code = CASE WHEN role = 'Admin' THEN '0316889922' ELSE printf('8012345%03d', user_id) END WHERE COALESCE(tax_code, '') = '' OR (role = 'Customer' AND tax_code = '0316889922')`);
    db.run(`UPDATE invoices SET tax_code = COALESCE((SELECT NULLIF(u.tax_code, '') FROM users u WHERE u.user_id = invoices.user_id), 'Khách lẻ (Cá nhân)') WHERE tax_code = '0316889922' OR COALESCE(tax_code, '') = ''`);

    // 14. Tự động băm (scrypt) mọi mật khẩu văn bản thuần cũ trong bảng users (bảo mật mật khẩu tại DB)
    db.all("SELECT user_id, password FROM users", (err, rows) => {
        if (err || !Array.isArray(rows)) return;
        for (const u of rows) {
            if (u && u.password && !isHashedPassword(u.password)) {
                db.run("UPDATE users SET password = ? WHERE user_id = ?", [hashPassword(u.password), u.user_id]);
            }
        }
    });
});

module.exports = db;

