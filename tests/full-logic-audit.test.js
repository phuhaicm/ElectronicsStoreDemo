const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const sqlite3 = require('sqlite3');

test('Full 10-fix logic, security, inventory, voucher, review and notification audit', async t => {
    const file = path.join(__dirname, `audit-${randomUUID()}.db`);
    fs.closeSync(fs.openSync(file, 'wx'));
    const db = new sqlite3.Database(file);
    const exec = sql => new Promise((resolve, reject) => db.exec(sql, err => err ? reject(err) : resolve()));
    const get = (sql, params = []) => new Promise((resolve, reject) => db.get(sql, params, (err, row) => err ? reject(err) : resolve(row)));
    const all = (sql, params = []) => new Promise((resolve, reject) => db.all(sql, params, (err, rows) => err ? reject(err) : resolve(rows)));
    let server;

    try {
        await exec(`
            CREATE TABLE roles (role_id INTEGER PRIMARY KEY, role_name TEXT UNIQUE, description TEXT);
            CREATE TABLE users (user_id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE, password TEXT, full_name TEXT, email TEXT DEFAULT '', phone TEXT, address TEXT DEFAULT '', tax_code TEXT DEFAULT '', role TEXT, created_at TEXT DEFAULT '2026-01-01 08:00:00');
            CREATE TABLE employees (employee_id INTEGER PRIMARY KEY AUTOINCREMENT, full_name TEXT, position TEXT, department TEXT DEFAULT 'Bán hàng', phone TEXT, email TEXT DEFAULT '', salary REAL, hire_date TEXT DEFAULT '2025-01-01');
            CREATE TABLE suppliers (supplier_id INTEGER PRIMARY KEY AUTOINCREMENT, supplier_name TEXT UNIQUE, phone TEXT, email TEXT DEFAULT '', address TEXT);
            CREATE TABLE products (product_id INTEGER PRIMARY KEY AUTOINCREMENT, product_name TEXT, category TEXT, brand TEXT DEFAULT '', price REAL DEFAULT 0, stock_quantity INTEGER DEFAULT 0, supplier_id INTEGER DEFAULT 1, supplier_name TEXT, warranty_months INTEGER DEFAULT 12, image_url TEXT DEFAULT '', description TEXT DEFAULT '');
            CREATE TABLE cart_items (cart_id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, product_id INTEGER, quantity INTEGER);
            CREATE TABLE wishlist (wishlist_id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, product_id INTEGER, created_at TEXT, UNIQUE(user_id, product_id));
            CREATE TABLE customer_addresses (address_id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, recipient_name TEXT, phone TEXT, shipping_address TEXT, label TEXT DEFAULT 'Nhà riêng', is_default INTEGER DEFAULT 0);
            CREATE TABLE promotion_campaigns (campaign_id INTEGER PRIMARY KEY AUTOINCREMENT, campaign_code TEXT UNIQUE, campaign_name TEXT, start_date TEXT, end_date TEXT, status TEXT, description TEXT DEFAULT '');
            CREATE TABLE promotions (promo_code TEXT PRIMARY KEY, campaign_id INTEGER, discount_percent REAL, description TEXT, min_order_value REAL DEFAULT 0, min_qty INTEGER DEFAULT 1, condition_type TEXT DEFAULT 'NONE', promo_type TEXT DEFAULT 'NO_CONDITION', target_category TEXT DEFAULT '', target_product_id INTEGER DEFAULT 0, target_product_name TEXT DEFAULT '', usage_limit INTEGER DEFAULT 0, max_discount_amount REAL DEFAULT 0, per_user_limit INTEGER DEFAULT 0);
            CREATE TABLE promotion_details (promo_detail_id INTEGER PRIMARY KEY AUTOINCREMENT, promo_code TEXT, product_id INTEGER, product_name TEXT DEFAULT '', min_qty INTEGER DEFAULT 1, discount_percent INTEGER DEFAULT 10, note TEXT DEFAULT '');
            CREATE TABLE orders (order_id INTEGER PRIMARY KEY AUTOINCREMENT, invoice_code TEXT UNIQUE, user_id INTEGER, employee_id INTEGER DEFAULT 1, customer_name TEXT, shipping_address TEXT, items_summary TEXT, total_amount REAL, discount_amount REAL, final_amount REAL, payment_method TEXT, status TEXT, promo_code TEXT DEFAULT '', created_at TEXT);
            CREATE TABLE order_details (detail_id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER, product_id INTEGER, product_name TEXT, quantity INTEGER, unit_price REAL, line_total REAL);
            CREATE TABLE invoices (invoice_id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER UNIQUE, user_id INTEGER DEFAULT 0, employee_id INTEGER DEFAULT 1, invoice_code TEXT UNIQUE, tax_code TEXT, issued_date TEXT, issued_by TEXT, payment_status TEXT);
            CREATE TABLE import_receipts (receipt_id INTEGER PRIMARY KEY AUTOINCREMENT, supplier_id INTEGER DEFAULT 1, employee_id INTEGER DEFAULT 2, product_id INTEGER DEFAULT 0, supplier_name TEXT, product_name TEXT, quantity INTEGER, import_price REAL, total_cost REAL, import_date TEXT);
            CREATE TABLE import_details (import_detail_id INTEGER PRIMARY KEY AUTOINCREMENT, receipt_id INTEGER, product_id INTEGER, product_name TEXT, quantity INTEGER, import_price REAL, line_total REAL);
            CREATE TABLE notifications (notif_id INTEGER PRIMARY KEY AUTOINCREMENT, target_role TEXT, user_id INTEGER DEFAULT 0, title TEXT, message TEXT, order_code TEXT DEFAULT '', is_read INTEGER DEFAULT 0, created_at TEXT);
            CREATE TABLE notification_reads (user_id INTEGER NOT NULL, notif_id INTEGER NOT NULL, read_at TEXT, PRIMARY KEY (user_id, notif_id));
            CREATE TABLE product_reviews (review_id INTEGER PRIMARY KEY AUTOINCREMENT, product_id INTEGER, user_id INTEGER, customer_name TEXT, rating INTEGER, comment TEXT, created_at TEXT);
        `);

        require.cache[require.resolve('../DAL/db')] = { id: require.resolve('../DAL/db'), filename: require.resolve('../DAL/db'), loaded: true, exports: db };
        const app = require('../server');
        server = await new Promise(resolve => {
            const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
        });
        const base = `http://127.0.0.1:${server.address().port}`;

        const api = async (method, urlPath, body = null, cookie = '') => {
            const headers = {};
            if (body !== null) headers['content-type'] = 'application/json';
            if (cookie) headers.cookie = cookie;
            const res = await fetch(`${base}${urlPath}`, {
                method,
                headers,
                body: body !== null ? JSON.stringify(body) : undefined
            });
            const text = await res.text();
            let json = null;
            try { json = JSON.parse(text); } catch { json = { raw: text }; }
            return { status: res.status, body: json, setCookie: res.headers.get('set-cookie') || '' };
        };

        const seedBase = async () => {
            await exec(`
                DELETE FROM product_reviews; DELETE FROM notification_reads; DELETE FROM notifications;
                DELETE FROM import_details; DELETE FROM import_receipts;
                DELETE FROM invoices; DELETE FROM order_details; DELETE FROM orders;
                DELETE FROM promotion_details; DELETE FROM promotions; DELETE FROM promotion_campaigns;
                DELETE FROM customer_addresses; DELETE FROM wishlist; DELETE FROM cart_items;
                DELETE FROM products; DELETE FROM suppliers; DELETE FROM employees; DELETE FROM users;
                INSERT INTO users (user_id, username, password, full_name, phone, address, tax_code, role) VALUES
                    (1, 'admin', '123456', 'Quản trị viên', '0900000001', 'TP.HCM', '0316889922', 'Admin'),
                    (2, 'khachA', '123456', 'Khách Hàng A', '0900000002', 'TP.HCM', '8012345002', 'Customer'),
                    (3, 'khachB', '123456', 'Khách Hàng B', '0900000003', 'Hà Nội', '8012345003', 'Customer');
                INSERT INTO employees (employee_id, full_name, position, phone, salary) VALUES
                    (1, 'NV Bán Hàng', 'Bán hàng', '0911111111', 12000000),
                    (2, 'NV Thủ Kho', 'Thủ kho', '0911111112', 11000000);
                INSERT INTO suppliers (supplier_id, supplier_name, phone, address) VALUES
                    (1, 'Apple Việt Nam', '18001127', 'TP.HCM'),
                    (2, 'Samsung Vina', '18005888', 'TP.HCM');
                INSERT INTO products (product_id, product_name, category, price, stock_quantity, supplier_id, supplier_name) VALUES
                    (1, 'iPhone 16 Pro', 'Smartphone', 30000000, 5, 1, 'Apple Việt Nam'),
                    (2, 'Galaxy S25 Ultra', 'Smartphone', 25000000, 4, 2, 'Samsung Vina'),
                    (3, 'MacBook Air M4', 'Laptop', 0, 0, 1, 'Apple Việt Nam');
                INSERT INTO promotion_campaigns (campaign_id, campaign_code, campaign_name, start_date, end_date, status) VALUES
                    (1, 'CTKM-2026', 'Siêu Ưu Đãi 2026', '2026-01-01', '2026-12-31', 'Đang diễn ra');
            `);
        };

        // [FIX 1 & FIX 4] Kiểm tra sửa lỗi cấu hình WPF RollForward và polling không reset form nhập kho
        await t.test('Fix #1 & #4: WPF RollForward Major & Admin Import polling guard', async () => {
            const csproj = fs.readFileSync(path.join(__dirname, '../CustomerDesktopApp/DienMayVietApp.csproj'), 'utf8');
            assert.match(csproj, /<RollForward>Major<\/RollForward>/);
            const adminJs = fs.readFileSync(path.join(__dirname, '../public/js/admin.js'), 'utf8');
            assert.match(adminJs, /setInterval\(\(\) => taiDuLieuQuanTri\(false, true\), 4000\)/);
            assert.match(adminJs, /function khiChonSanPhamNhapKho\(chiCapNhatThongTin = false\)/);
            assert.match(adminJs, /if \(chiCapNhatThongTin\) return;/);
        });

        // [FIX 9] Mã hóa mật khẩu scrypt + Session Cookie khách hàng + Chặn truy cập chéo 401/403
        await t.test('Fix #9: scrypt password hashing, customer session auth and ownership checks', async () => {
            await seedBase();
            // 1. Đăng ký mới phải lưu mật khẩu đã băm scrypt$, không bao giờ lưu plain-text
            const reg = await api('POST', '/api/auth/register', {
                username: 'khachMoi', password: 'matkhau999', full_name: 'Khách Mới', phone: '0987654321'
            });
            assert.equal(reg.status, 200);
            assert.match(reg.setCookie, /customer_session=/);
            assert.match(reg.setCookie, /HttpOnly/i);
            const storedNew = await get('SELECT password FROM users WHERE username = ?', ['khachMoi']);
            assert.match(storedNew.password, /^scrypt\$[a-f0-9]{32}\$[a-f0-9]{64}$/);

            // 2. Đăng nhập tài khoản cũ (plain-text) tự động nâng cấp lên scrypt$
            const loginA = await api('POST', '/api/auth/login', { username: 'khachA', password: '123456', required_role: 'Customer' });
            assert.equal(loginA.status, 200);
            const cookieA = loginA.setCookie.split(';')[0];
            const storedA = await get('SELECT password FROM users WHERE username = ?', ['khachA']);
            assert.match(storedA.password, /^scrypt\$/);

            // 3. Gọi API thành viên không có cookie -> 401
            assert.equal((await api('GET', '/api/app/data/2')).status, 401);
            assert.equal((await api('PUT', '/api/app/profile/2', { full_name: 'Hack', phone: '0911111111' })).status, 401);
            assert.equal((await api('POST', '/api/app/cart', { user_id: 2, product_id: 1, quantity: 1 })).status, 401);

            // 4. Khách A gọi dữ liệu/sửa hồ sơ của Khách B (user_id=3) -> 403 Forbidden
            assert.equal((await api('GET', '/api/app/data/3', null, cookieA)).status, 403);
            assert.equal((await api('PUT', '/api/app/profile/3', { full_name: 'Hack B', phone: '0911111111' }, cookieA)).status, 403);

            // 5. Khách A truy cập đúng tài khoản mình -> 200; khách vãng lai (/data/0) vẫn mở -> 200
            assert.equal((await api('GET', '/api/app/data/2', null, cookieA)).status, 200);
            assert.equal((await api('GET', '/api/app/data/0')).status, 200);

            // 6. Đăng xuất hủy session -> gọi lại /data/2 bị 401
            assert.equal((await api('POST', '/api/app/logout', {}, cookieA)).status, 200);
            assert.equal((await api('GET', '/api/app/data/2', null, cookieA)).status, 401);
        });

        // [FIX 2] Cập nhật số lượng giỏ hàng kiểm tra tồn kho & số nguyên
        await t.test('Fix #2: Cart quantity update validates stock and integer', async () => {
            await seedBase();
            const loginA = await api('POST', '/api/auth/login', { username: 'khachA', password: '123456', required_role: 'Customer' });
            const cookieA = loginA.setCookie.split(';')[0];

            const addRes = await api('POST', '/api/app/cart', { user_id: 2, product_id: 1, quantity: 2 }, cookieA);
            assert.equal(addRes.status, 200);
            const cartId = addRes.body.data.cart_id;

            // Vượt tồn kho (tồn = 5) -> 400
            const over = await api('PUT', `/api/app/cart/${cartId}`, { quantity: 99 }, cookieA);
            assert.equal(over.status, 400);
            assert.equal((await get('SELECT quantity FROM cart_items WHERE cart_id = ?', [cartId])).quantity, 2);

            // Số thập phân -> 400
            const dec = await api('PUT', `/api/app/cart/${cartId}`, { quantity: 2.5 }, cookieA);
            assert.equal(dec.status, 400);

            // Hợp lệ (<= 5) -> 200
            const ok = await api('PUT', `/api/app/cart/${cartId}`, { quantity: 5 }, cookieA);
            assert.equal(ok.status, 200);
            assert.equal((await get('SELECT quantity FROM cart_items WHERE cart_id = ?', [cartId])).quantity, 5);
        });

        // [FIX 3] Chuyển trạng thái hóa đơn 1 chiều nghiêm ngặt & chống hoàn kho 2 lần khi hủy đồng thời
        await t.test('Fix #3: Strict one-way order transitions & atomic concurrent cancel single-restock', async () => {
            await seedBase();
            const loginAdm = await api('POST', '/api/admin/login', { username: 'admin', password: '123456' });
            const cookieAdm = loginAdm.setCookie.split(';')[0];
            const loginA = await api('POST', '/api/auth/login', { username: 'khachA', password: '123456', required_role: 'Customer' });
            const cookieA = loginA.setCookie.split(';')[0];

            // Đặt đơn 1: 2 chiếc iPhone (tồn 5 -> 3)
            const order1 = await api('POST', '/api/app/checkout', {
                user_id: 0, customer_name: 'Khach Le', shipping_address: '123 Q1 TP.HCM',
                guest_items: [{ product_id: 1, quantity: 2 }]
            });
            assert.equal(order1.status, 200);
            const oid1 = order1.body.data.orderId;
            assert.equal((await get('SELECT stock_quantity FROM products WHERE product_id = 1')).stock_quantity, 3);

            // 6 request hủy ĐỒNG THỜI -> chỉ duy nhất 1 thành công, tồn kho hoàn đúng 1 lần (3 -> 5, KHÔNG phải 7/15!)
            const cancels = await Promise.all(
                Array.from({ length: 6 }, () => api('POST', `/api/app/orders/${oid1}/cancel`, {
                    user_id: 0, invoice_code: order1.body.data.invoiceCode
                }))
            );
            assert.equal(cancels.filter(r => r.status === 200).length, 1);
            assert.equal(cancels.filter(r => r.status === 400).length, 5);
            assert.equal((await get('SELECT stock_quantity FROM products WHERE product_id = 1')).stock_quantity, 5);

            // Đặt đơn 2 và kiểm tra khóa chuyển ngược 1 chiều
            const order2 = await api('POST', '/api/app/checkout', {
                user_id: 2, customer_name: 'Khach A', shipping_address: '123 Q1 TP.HCM',
                guest_items: [{ product_id: 1, quantity: 1 }]
            }, cookieA);
            const oid2 = order2.body.data.orderId;

            assert.equal((await api('PUT', `/api/admin/orders/${oid2}/status`, { status: 'Đã xác nhận' }, cookieAdm)).status, 200);
            assert.equal((await api('PUT', `/api/admin/orders/${oid2}/status`, { status: 'Chờ xác nhận' }, cookieAdm)).status, 400);
            assert.equal((await api('PUT', `/api/admin/orders/${oid2}/status`, { status: 'Đang giao hàng' }, cookieAdm)).status, 200);
            assert.equal((await api('PUT', `/api/admin/orders/${oid2}/status`, { status: 'Đã xác nhận' }, cookieAdm)).status, 400);
            assert.equal((await api('PUT', `/api/admin/orders/${oid2}/status`, { status: 'Hoàn thành' }, cookieAdm)).status, 200);
            // Hoàn thành bị khóa vĩnh viễn: không thể quay về Chờ xác nhận hay Đã hủy
            assert.equal((await api('PUT', `/api/admin/orders/${oid2}/status`, { status: 'Chờ xác nhận' }, cookieAdm)).status, 400);
            assert.equal((await api('PUT', `/api/admin/orders/${oid2}/status`, { status: 'Đã hủy' }, cookieAdm)).status, 400);
        });

        // [FIX 5] Phiếu nhập kho nhiều sản phẩm trong Transaction nguyên tử & Khóa sửa tay tồn kho
        await t.test('Fix #5: Multi-item atomic import receipt & lock manual stock edit', async () => {
            await seedBase();
            const loginAdm = await api('POST', '/api/admin/login', { username: 'admin', password: '123456' });
            const cookieAdm = loginAdm.setCookie.split(';')[0];

            // Khóa sửa trực tiếp tồn kho khi sửa SP
            const editStock = await api('PUT', '/api/admin/products/1', { price: 29500000, stock_quantity: 999 }, cookieAdm);
            assert.equal(editStock.status, 400);
            assert.equal((await get('SELECT stock_quantity FROM products WHERE product_id = 1')).stock_quantity, 5);

            // Sửa giá bán không đổi tồn kho -> 200
            const editPrice = await api('PUT', '/api/admin/products/1', { price: 29500000 }, cookieAdm);
            assert.equal(editPrice.status, 200);

            // Phiếu nhập 2 SP mà dòng 2 lỗi giá bán <= giá nhập -> rollback toàn bộ (dòng 1 không bị cộng tồn!)
            const badImp = await api('POST', '/api/admin/imports', {
                employee_id: 2,
                items: [
                    { product_id: 1, quantity: 3, import_price: 20000000, selling_price: 29500000 },
                    { product_id: 3, quantity: 2, import_price: 25000000, selling_price: 20000000 }
                ]
            }, cookieAdm);
            assert.equal(badImp.status, 400);
            assert.equal((await get('SELECT stock_quantity FROM products WHERE product_id = 1')).stock_quantity, 5);
            assert.equal((await get('SELECT COUNT(*) AS n FROM import_receipts')).n, 0);

            // Phiếu nhập 2 SP hợp lệ -> 1 Master + 2 Detail + cộng tồn kho cả 2 SP
            const goodImp = await api('POST', '/api/admin/imports', {
                employee_id: 2,
                items: [
                    { product_id: 1, quantity: 3, import_price: 20000000, selling_price: 30000000 },
                    { product_id: 3, quantity: 4, import_price: 22000000, selling_price: 27990000 }
                ]
            }, cookieAdm);
            assert.equal(goodImp.status, 200);
            assert.equal(goodImp.body.data.itemCount, 2);
            assert.equal((await get('SELECT stock_quantity FROM products WHERE product_id = 1')).stock_quantity, 8);
            assert.equal((await get('SELECT stock_quantity, price FROM products WHERE product_id = 3')).stock_quantity, 4);
            assert.equal((await get('SELECT COUNT(*) AS n FROM import_receipts')).n, 1);
            assert.equal((await get('SELECT COUNT(*) AS n FROM import_details')).n, 2);
        });

        // [FIX 6] Thống kê doanh thu chỉ tính đơn Hoàn thành + tách riêng đơn đang xử lý
        await t.test('Fix #6: Revenue stats strictly count Hoàn thành orders and separate processing orders', async () => {
            await seedBase();
            const loginAdm = await api('POST', '/api/admin/login', { username: 'admin', password: '123456' });
            const cookieAdm = loginAdm.setCookie.split(';')[0];

            await exec(`
                INSERT INTO orders (order_id, invoice_code, user_id, employee_id, customer_name, shipping_address, items_summary, total_amount, discount_amount, final_amount, payment_method, status, created_at) VALUES
                    (1, 'HD-1001', 2, 1, 'Khách A', 'TP.HCM', 'iPhone 16 Pro (x1)', 30000000, 0, 30000000, 'COD', 'Hoàn thành', '2026-03-10 10:00:00'),
                    (2, 'HD-1002', 2, 1, 'Khách A', 'TP.HCM', 'Galaxy S25 Ultra (x1)', 25000000, 0, 25000000, 'COD', 'Chờ xác nhận', '2026-03-11 10:00:00'),
                    (3, 'HD-1003', 3, 1, 'Khách B', 'Hà Nội', 'Galaxy S25 Ultra (x1)', 25000000, 0, 25000000, 'COD', 'Đang giao hàng', '2026-03-12 10:00:00'),
                    (4, 'HD-1004', 3, 1, 'Khách B', 'Hà Nội', 'iPhone 16 Pro (x1)', 30000000, 0, 30000000, 'COD', 'Đã hủy', '2026-03-13 10:00:00');
                INSERT INTO order_details (order_id, product_id, product_name, quantity, unit_price, line_total) VALUES
                    (1, 1, 'iPhone 16 Pro', 1, 30000000, 30000000),
                    (2, 2, 'Galaxy S25 Ultra', 1, 25000000, 25000000),
                    (3, 2, 'Galaxy S25 Ultra', 1, 25000000, 25000000),
                    (4, 1, 'iPhone 16 Pro', 1, 30000000, 30000000);
            `);
            const statsRes = await api('GET', '/api/admin/stats/sql?startDate=2026-01-01%2000:00:00&endDate=2026-12-31%2023:59:59', null, cookieAdm);
            assert.equal(statsRes.status, 200);
            // Doanh thu quyết toán chỉ tính HD-1001 = 30.000.000 (không tính Chờ xác nhận / Đang giao / Hủy!)
            assert.equal(statsRes.body.data.summary.income, 30000000);
            assert.equal(statsRes.body.data.summary.units, 1);
            // Đơn đang xử lý (HD-1002 + HD-1003) tách riêng = 2 đơn, 50.000.000
            assert.equal(statsRes.body.data.processingSummary.count, 2);
            assert.equal(statsRes.body.data.processingSummary.amount, 50000000);
        });

        // [FIX 7] Voucher có giới hạn lượt dùng, giới hạn mỗi khách & mức giảm tối đa (max_discount_amount)
        await t.test('Fix #7: Voucher usage_limit, per_user_limit and max_discount_amount cap', async () => {
            await seedBase();
            const loginAdm = await api('POST', '/api/admin/login', { username: 'admin', password: '123456' });
            const cookieAdm = loginAdm.setCookie.split(';')[0];
            const loginA = await api('POST', '/api/auth/login', { username: 'khachA', password: '123456', required_role: 'Customer' });
            const cookieA = loginA.setCookie.split(';')[0];
            const loginB = await api('POST', '/api/auth/login', { username: 'khachB', password: '123456', required_role: 'Customer' });
            const cookieB = loginB.setCookie.split(';')[0];

            // Tạo mã CAP2TR: giảm 20%, tối đa 2.000.000 đ, tổng tối đa 2 lượt, mỗi khách tối đa 1 lượt
            const mkPromo = await api('POST', '/api/admin/promotions', {
                campaign_id: 1, promo_code: 'CAP2TR', discount_percent: 20, promo_type: 'NO_CONDITION',
                usage_limit: 2, max_discount_amount: 2000000, per_user_limit: 1,
                description: 'Giảm 20% tối đa 2 triệu, 1 lần/khách'
            }, cookieAdm);
            assert.equal(mkPromo.status, 200);

            // Khách A dùng lần 1 trên đơn 30tr -> 20% là 6tr nhưng bị chặn trần = 2.000.000 đ!
            const ordA1 = await api('POST', '/api/app/checkout', {
                user_id: 2, customer_name: 'Khách A', shipping_address: '123 TP.HCM', promo_code: 'CAP2TR',
                guest_items: [{ product_id: 1, quantity: 1 }]
            }, cookieA);
            assert.equal(ordA1.status, 200);
            assert.equal(ordA1.body.data.discountAmount, 2000000);
            assert.equal(ordA1.body.data.finalAmount, 28000000);

            // Khách A dùng lần 2 -> bị chặn bởi per_user_limit = 1
            const ordA2 = await api('POST', '/api/app/checkout', {
                user_id: 2, customer_name: 'Khách A', shipping_address: '123 TP.HCM', promo_code: 'CAP2TR',
                guest_items: [{ product_id: 1, quantity: 1 }]
            }, cookieA);
            assert.equal(ordA2.status, 400);

            // Khách lẻ (chưa login) dùng mã giới hạn per_user_limit -> bị chặn
            const ordGuest = await api('POST', '/api/app/checkout', {
                user_id: 0, customer_name: 'Guest', shipping_address: '123 TP.HCM', promo_code: 'CAP2TR',
                guest_items: [{ product_id: 1, quantity: 1 }]
            });
            assert.equal(ordGuest.status, 400);

            // Khách B dùng lần 1 -> thành công (tổng lượt dùng đạt 2/2)
            const ordB1 = await api('POST', '/api/app/checkout', {
                user_id: 3, customer_name: 'Khách B', shipping_address: '456 Hà Nội', promo_code: 'CAP2TR',
                guest_items: [{ product_id: 1, quantity: 1 }]
            }, cookieB);
            assert.equal(ordB1.status, 200);

            // Đăng ký khách C thử dùng -> bị chặn vì hết usage_limit = 2
            const regC = await api('POST', '/api/auth/register', { username: 'khachC', password: '123456', full_name: 'Khách C', phone: '0900000099' });
            const cookieC = regC.setCookie.split(';')[0];
            const ordC = await api('POST', '/api/app/checkout', {
                user_id: regC.body.user.user_id, customer_name: 'Khách C', shipping_address: '789 Đà Nẵng', promo_code: 'CAP2TR',
                guest_items: [{ product_id: 1, quantity: 1 }]
            }, cookieC);
            assert.equal(ordC.status, 400);
        });

        // [FIX 8] Đánh giá yêu cầu đã đăng nhập, đã mua hoàn thành sản phẩm & chống spam trùng
        await t.test('Fix #8: Reviews require verified completed purchase and block duplicates', async () => {
            await seedBase();
            const loginA = await api('POST', '/api/auth/login', { username: 'khachA', password: '123456', required_role: 'Customer' });
            const cookieA = loginA.setCookie.split(';')[0];

            // Chưa đăng nhập -> 401
            assert.equal((await api('POST', '/api/app/reviews', { product_id: 1, user_id: 0, rating: 5, comment: 'Spam' })).status, 401);

            // Đã đăng nhập nhưng chưa mua SP 1 -> 400
            assert.equal((await api('POST', '/api/app/reviews', { product_id: 1, user_id: 2, rating: 5, comment: 'Chưa mua' }, cookieA)).status, 400);

            // Tạo đơn Hoàn thành chứa SP 1 cho Khách A
            await exec(`
                INSERT INTO orders (order_id, invoice_code, user_id, employee_id, customer_name, shipping_address, items_summary, total_amount, discount_amount, final_amount, payment_method, status, created_at)
                VALUES (10, 'HD-REV1', 2, 1, 'Khách A', 'TP.HCM', 'iPhone 16 Pro (x1)', 30000000, 0, 30000000, 'COD', 'Hoàn thành', '2026-05-01 10:00:00');
                INSERT INTO order_details (order_id, product_id, product_name, quantity, unit_price, line_total)
                VALUES (10, 1, 'iPhone 16 Pro', 1, 30000000, 30000000);
            `);

            // Đánh giá lần 1 -> 200
            assert.equal((await api('POST', '/api/app/reviews', { product_id: 1, user_id: 2, rating: 5, comment: 'Rất tốt!' }, cookieA)).status, 200);
            // Đánh giá lần 2 cùng SP -> 400 (chống spam trùng)
            assert.equal((await api('POST', '/api/app/reviews', { product_id: 1, user_id: 2, rating: 5, comment: 'Spam lần 2' }, cookieA)).status, 400);
        });

        // [FIX 10] Đánh dấu đã đọc thông báo chung (user_id=0) tách riêng từng tài khoản
        await t.test('Fix #10: Per-user broadcast notification read status isolation', async () => {
            await seedBase();
            const loginA = await api('POST', '/api/auth/login', { username: 'khachA', password: '123456', required_role: 'Customer' });
            const cookieA = loginA.setCookie.split(';')[0];
            const loginB = await api('POST', '/api/auth/login', { username: 'khachB', password: '123456', required_role: 'Customer' });
            const cookieB = loginB.setCookie.split(';')[0];

            await exec(`
                INSERT INTO notifications (target_role, user_id, title, message, order_code, is_read, created_at)
                VALUES ('Customer', 0, 'Khuyến mãi toàn sàn', 'Giảm 20% cuối tuần!', '', 0, '2026-05-01 09:00:00');
            `);

            // Trước khi đọc: cả A và B đều thấy is_read = 0
            const dataABefore = await api('GET', '/api/app/data/2', null, cookieA);
            const dataBBefore = await api('GET', '/api/app/data/3', null, cookieB);
            assert.equal(dataABefore.body.data.notifications[0].is_read, 0);
            assert.equal(dataBBefore.body.data.notifications[0].is_read, 0);

            // Khách A đánh dấu đã đọc
            const readA = await api('POST', '/api/notifications/read', { target_role: 'Customer', user_id: 2 }, cookieA);
            assert.equal(readA.status, 200);

            // Sau khi A đọc: A thấy is_read = 1, nhưng B vẫn thấy is_read = 0!
            const dataAAfter = await api('GET', '/api/app/data/2', null, cookieA);
            const dataBAfter = await api('GET', '/api/app/data/3', null, cookieB);
            assert.equal(dataAAfter.body.data.notifications[0].is_read, 1);
            assert.equal(dataBAfter.body.data.notifications[0].is_read, 0);
        });

        // [FULL AUDIT EXTRA] Reorder IDOR, Guest lookup isolation, Voucher UPSERT/Delete FK, Excel stock=0 & Validation
        await t.test('Deep Flow Audit: Reorder IDOR, guest lookup isolation, voucher upsert/FK, Excel & entity validation', async () => {
            await seedBase();
            const loginAdm = await api('POST', '/api/admin/login', { username: 'admin', password: '123456' });
            const cookieAdm = loginAdm.setCookie.split(';')[0];
            const loginA = await api('POST', '/api/auth/login', { username: 'khachA', password: '123456', required_role: 'Customer' });
            const cookieA = loginA.setCookie.split(';')[0];
            const loginB = await api('POST', '/api/auth/login', { username: 'khachB', password: '123456', required_role: 'Customer' });
            const cookieB = loginB.setCookie.split(';')[0];

            // 1. Khách A đặt 1 đơn -> Khách B KHÔNG thể mua lại đơn của Khách A (IDOR bị chặn)
            const ordA = await api('POST', '/api/app/checkout', {
                user_id: 2, customer_name: 'Khách A (0900000002)', shipping_address: '123 Q1 TP.HCM',
                guest_items: [{ product_id: 1, quantity: 1 }]
            }, cookieA);
            assert.equal(ordA.status, 200);
            const reorderB = await api('POST', `/api/app/orders/${ordA.body.data.orderId}/reorder`, { user_id: 3 }, cookieB);
            assert.equal(reorderB.status, 400);

            // 2. Tra cứu khách vãng lai theo SĐT của Khách A KHÔNG được trả về đơn thành viên của Khách A
            const guestLookup = await api('POST', '/api/app/guest-orders', { invoice_codes: [], phone: '0900000002' });
            assert.equal(guestLookup.status, 200);
            assert.equal(guestLookup.body.data.length, 0);

            // 3. Sửa Voucher kiểu PRODUCT 2 lần -> không nhân bản promotion_details & không xóa được voucher đã dùng
            await api('POST', '/api/admin/promotions', {
                campaign_id: 1, promo_code: 'SP10', discount_percent: 10, promo_type: 'PRODUCT',
                target_product_id: 1, description: 'Giảm 10% iPhone'
            }, cookieAdm);
            await api('POST', '/api/admin/promotions', {
                campaign_id: 1, promo_code: 'SP10', discount_percent: 12, promo_type: 'PRODUCT',
                target_product_id: 1, description: 'Giảm 12% iPhone (đã sửa)'
            }, cookieAdm);
            const pdCnt = await get("SELECT COUNT(*) AS n FROM promotion_details WHERE promo_code = 'SP10'");
            assert.equal(pdCnt.n, 1);

            // Dùng SP10 rồi thử xóa -> phải bị chặn 400
            const ordPromo = await api('POST', '/api/app/checkout', {
                user_id: 0, customer_name: 'Khách Lẻ', shipping_address: '99 Q1 TP.HCM', promo_code: 'SP10',
                guest_items: [{ product_id: 1, quantity: 1 }]
            });
            assert.equal(ordPromo.status, 200);
            const delUsedPromo = await api('DELETE', '/api/admin/promotions/SP10', null, cookieAdm);
            assert.equal(delUsedPromo.status, 400);

            // 4. Import Excel luôn khởi tạo tồn kho = 0 và bỏ qua dòng giá âm
            const excelRes = await api('POST', '/api/admin/products/bulk', {
                products: [
                    { 'Tên sản phẩm': 'SP Excel Hợp Lệ', 'Danh mục': 'Phụ kiện', 'Giá bán': 500000, 'Tồn kho': 99 },
                    { 'Tên sản phẩm': 'SP Giá Âm', 'Danh mục': 'Phụ kiện', 'Giá bán': -1000 }
                ]
            }, cookieAdm);
            assert.equal(excelRes.status, 200);
            assert.equal(excelRes.body.result.insertedCount, 1);
            const spExcel = await get("SELECT price, stock_quantity FROM products WHERE product_name = 'SP Excel Hợp Lệ'");
            assert.equal(spExcel.stock_quantity, 0);

            // 5. Thêm nhân viên SĐT sai hoặc lương <= 0 bị chặn; thêm NCC trùng bị chặn lịch sự
            assert.equal((await api('POST', '/api/admin/employees', { full_name: 'NV Sai', position: 'Bán hàng', phone: '123', salary: 10000000 }, cookieAdm)).status, 400);
            assert.equal((await api('POST', '/api/admin/suppliers', { supplier_name: 'Apple Việt Nam', phone: '0900000000', address: 'HCM' }, cookieAdm)).status, 400);
        });
    } finally {
        if (server) await new Promise(resolve => server.close(resolve));
        await new Promise((resolve, reject) => db.close(err => err ? reject(err) : resolve()));
        if (fs.existsSync(file)) fs.unlinkSync(file);
    }
});
