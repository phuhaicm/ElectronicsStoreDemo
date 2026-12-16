const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const sqlite3 = require('sqlite3');

test('checkout API uses isolated, atomic stock and voucher validation', async t => {
    const file = path.join(__dirname, `checkout-${randomUUID()}.db`);
    fs.closeSync(fs.openSync(file, 'wx'));
    const db = new sqlite3.Database(file);
    const exec = sql => new Promise((resolve, reject) => db.exec(sql, err => err ? reject(err) : resolve()));
    const get = (sql, params = []) => new Promise((resolve, reject) => db.get(sql, params, (err, row) => err ? reject(err) : resolve(row)));
    let server;
    try {
        await exec(`
            CREATE TABLE products (product_id INTEGER PRIMARY KEY, product_name TEXT, category TEXT, price REAL, stock_quantity INTEGER, image_url TEXT);
            CREATE TABLE cart_items (cart_id INTEGER PRIMARY KEY, user_id INTEGER, product_id INTEGER, quantity INTEGER);
            CREATE TABLE users (user_id INTEGER PRIMARY KEY, username TEXT, password TEXT, full_name TEXT, email TEXT, phone TEXT, address TEXT, tax_code TEXT, role TEXT);
            CREATE TABLE promotion_campaigns (campaign_id INTEGER PRIMARY KEY, campaign_name TEXT, status TEXT, start_date TEXT, end_date TEXT);
            CREATE TABLE promotions (promo_code TEXT PRIMARY KEY, campaign_id INTEGER, discount_percent REAL, description TEXT, min_order_value REAL, min_qty INTEGER, condition_type TEXT, promo_type TEXT, target_category TEXT, target_product_id INTEGER, target_product_name TEXT);
            CREATE TABLE promotion_details (promo_detail_id INTEGER PRIMARY KEY, promo_code TEXT, product_id INTEGER);
            CREATE TABLE orders (order_id INTEGER PRIMARY KEY, invoice_code TEXT UNIQUE, user_id INTEGER, employee_id INTEGER, customer_name TEXT, shipping_address TEXT, items_summary TEXT, total_amount REAL, discount_amount REAL, final_amount REAL, payment_method TEXT, status TEXT, promo_code TEXT, created_at TEXT);
            CREATE TABLE order_details (detail_id INTEGER PRIMARY KEY, order_id INTEGER, product_id INTEGER, product_name TEXT, quantity INTEGER, unit_price REAL, line_total REAL);
            CREATE TABLE invoices (invoice_id INTEGER PRIMARY KEY, order_id INTEGER UNIQUE, user_id INTEGER, employee_id INTEGER, invoice_code TEXT UNIQUE, tax_code TEXT, issued_date TEXT, issued_by TEXT, payment_status TEXT);
            CREATE TABLE notifications (target_role TEXT, user_id INTEGER, title TEXT, message TEXT, order_code TEXT, is_read INTEGER, created_at TEXT);
        `);
        require.cache[require.resolve('../DAL/db')] = { id: require.resolve('../DAL/db'), filename: require.resolve('../DAL/db'), loaded: true, exports: db };
        const app = require('../server');
        server = await new Promise(resolve => {
            const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
        });
        const checkout = async (body, cookie = '') => {
            const headers = { 'content-type': 'application/json' };
            if (cookie) headers.cookie = cookie;
            const res = await fetch(`http://127.0.0.1:${server.address().port}/api/app/checkout`, {
                method: 'POST', headers,
                body: JSON.stringify({ customer_name: 'Test', shipping_address: '123 Test Street', ...body })
            });
            return { status: res.status, body: await res.json() };
        };
        const loginUser7 = async () => {
            const res = await fetch(`http://127.0.0.1:${server.address().port}/api/auth/login`, {
                method: 'POST', headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ username: 'user7', password: 'secret7', required_role: 'Customer' })
            });
            assert.equal(res.status, 200);
            return res.headers.get('set-cookie').split(';')[0];
        };
        const reset = async () => exec(`
            DROP TRIGGER IF EXISTS fail_invoice;
            DELETE FROM notifications; DELETE FROM invoices; DELETE FROM order_details; DELETE FROM orders;
            DELETE FROM cart_items; DELETE FROM users; DELETE FROM promotion_details; DELETE FROM promotions;
            DELETE FROM promotion_campaigns; DELETE FROM products;
            INSERT INTO products VALUES (1, 'Phone', 'Phone', 100, 5, ''), (2, 'Laptop', 'Laptop', 200, 5, '');
            INSERT INTO users VALUES (7, 'user7', 'secret7', 'User 7', '', '0900000007', '', 'TAX7', 'Customer');
            INSERT INTO promotion_campaigns VALUES (1, 'Active', 'Đang diễn ra', '2000-01-01', '2099-12-31'), (2, 'Inactive', 'Đã kết thúc', '2000-01-01', '2099-12-31'), (3, 'Expired', 'Đang diễn ra', '2000-01-01', '2000-12-31'), (4, 'Future', 'Đang diễn ra', '2099-01-01', '2099-12-31');
        `);
        const guest = (quantity = 1) => ({ guest_items: [{ product_id: 1, quantity }] });

        await t.test('concurrent last-item orders allow exactly one sale', async () => {
            await reset();
            await exec('UPDATE products SET stock_quantity = 1 WHERE product_id = 1');
            const responses = await Promise.all(Array.from({ length: 8 }, () => checkout(guest())));
            assert.equal(responses.filter(r => r.status === 200).length, 1);
            assert.equal(responses.filter(r => r.status === 400).length, 7);
            assert.equal((await get('SELECT stock_quantity FROM products WHERE product_id = 1')).stock_quantity, 0);
            assert.equal((await get('SELECT COUNT(*) AS n FROM orders')).n, 1);
            assert.equal((await get('SELECT COUNT(*) AS n FROM order_details')).n, 1);
        });

        await t.test('duplicate product lines cannot oversell and rollback earlier deductions', async () => {
            await reset();
            const r = await checkout({ guest_items: [{ product_id: 1, quantity: 3 }, { product_id: 1, quantity: 3 }] });
            assert.equal(r.status, 400);
            assert.equal((await get('SELECT stock_quantity FROM products WHERE product_id = 1')).stock_quantity, 5);
            assert.equal((await get('SELECT COUNT(*) AS n FROM orders')).n, 0);
        });

        await t.test('failed invoice write rolls back stock, order, details and selected cart', async () => {
            await reset();
            await exec(`INSERT INTO cart_items VALUES (1, 7, 1, 2), (2, 7, 2, 1);
                CREATE TRIGGER fail_invoice BEFORE INSERT ON invoices BEGIN SELECT RAISE(FAIL, 'injected failure'); END;`);
            const cookie7 = await loginUser7();
            const r = await checkout({ user_id: 7, selected_cart_ids: [1] }, cookie7);
            assert.equal(r.status, 400);
            assert.equal((await get('SELECT stock_quantity FROM products WHERE product_id = 1')).stock_quantity, 5);
            for (const table of ['orders', 'order_details', 'invoices', 'notifications']) {
                assert.equal((await get(`SELECT COUNT(*) AS n FROM ${table}`)).n, 0);
            }
            assert.equal((await get('SELECT COUNT(*) AS n FROM cart_items')).n, 2);
        });

        await t.test('selected cart checkout keeps unselected items and creates complete order', async () => {
            await reset();
            await exec('INSERT INTO cart_items VALUES (1, 7, 1, 2), (2, 7, 2, 1)');
            const cookie7 = await loginUser7();
            const r = await checkout({ user_id: 7, selected_cart_ids: [1] }, cookie7);
            assert.equal(r.status, 200);
            assert.equal(r.body.data.finalAmount, 200);
            assert.equal((await get('SELECT stock_quantity FROM products WHERE product_id = 1')).stock_quantity, 3);
            assert.equal((await get('SELECT cart_id FROM cart_items')).cart_id, 2);
            assert.equal((await get('SELECT COUNT(*) AS n FROM invoices')).n, 1);
            assert.equal((await get('SELECT COUNT(*) AS n FROM notifications')).n, 2);
        });

        await t.test('rejects invalid quantities and unpriced cart products', async () => {
            await reset();
            const cookie7 = await loginUser7();
            for (const quantity of [0, -1, 1.5, 'abc', null]) {
                assert.equal((await checkout(guest(quantity))).status, 400);
            }
            await exec('INSERT INTO cart_items VALUES (1, 7, 1, -2)');
            assert.equal((await checkout({ user_id: 7 }, cookie7)).status, 400);
            await exec('UPDATE cart_items SET quantity = 1; UPDATE products SET price = 0 WHERE product_id = 1');
            assert.equal((await checkout({ user_id: 7 }, cookie7)).status, 400);
            assert.equal((await get('SELECT stock_quantity FROM products WHERE product_id = 1')).stock_quantity, 5);
        });

        await t.test('requires an active existing campaign and an admin-valid discount', async () => {
            await reset();
            await exec(`INSERT INTO promotions VALUES
                ('OFF', 2, 10, '', 0, 1, 'NONE', 'NO_CONDITION', '', 0, ''),
                ('ORPHAN', 99, 10, '', 0, 1, 'NONE', 'NO_CONDITION', '', 0, ''),
                ('EXPIRED', 3, 10, '', 0, 1, 'NONE', 'NO_CONDITION', '', 0, ''),
                ('FUTURE', 4, 10, '', 0, 1, 'NONE', 'NO_CONDITION', '', 0, ''),
                ('NOSCOPE', 1, 10, '', 0, 1, 'NONE', 'PRODUCT', '', 0, ''),
                ('UNKNOWN', 1, 10, '', 0, 1, 'NONE', 'UNKNOWN', '', 0, ''),
                ('BAD', 1, 100, '', 0, 1, 'NONE', 'NO_CONDITION', '', 0, '')`);
            for (const promo_code of ['OFF', 'ORPHAN', 'EXPIRED', 'FUTURE', 'NOSCOPE', 'UNKNOWN', 'BAD', 'MISSING']) {
                assert.equal((await checkout({ ...guest(), promo_code })).status, 400, promo_code);
            }
            assert.equal((await get('SELECT stock_quantity FROM products WHERE product_id = 1')).stock_quantity, 5);
        });

        await t.test('preserves order-total, combo and targeted-product voucher rules', async () => {
            await reset();
            await exec(`INSERT INTO promotions VALUES
                ('TOTAL', 1, 10, '', 200, 1, 'MIN_ORDER', 'ORDER_TOTAL', '', 0, ''),
                ('COMBO', 1, 20, '', 0, 2, 'NONE', 'COMBO_QTY', '', 0, ''),
                ('mixed', 1, 10, '', 0, 1, 'NONE', 'PRODUCT', '', 0, '');
                INSERT INTO promotion_details VALUES (1, 'mixed', 2);`);
            assert.equal((await checkout({ ...guest(), promo_code: 'TOTAL' })).status, 400);
            assert.equal((await checkout({ ...guest(), promo_code: 'COMBO' })).status, 400);
            assert.equal((await checkout({ ...guest(), promo_code: 'mixed' })).status, 400);
            const combo = await checkout({ ...guest(2), promo_code: 'combo' });
            assert.equal(combo.status, 200);
            assert.equal(combo.body.data.discountAmount, 40);
            const product = await checkout({ guest_items: [{ product_id: 1, quantity: 1 }, { product_id: 2, quantity: 1 }], promo_code: 'MIXED' });
            assert.equal(product.status, 200);
            assert.equal(product.body.data.discountAmount, 20);
            const total = await checkout({ ...guest(2), promo_code: 'total' });
            assert.equal(total.status, 200, JSON.stringify(total.body));
            assert.equal(total.body.data.discountAmount, 20);
        });

        await t.test('admin routes require a server session and logout invalidates it', async () => {
            const bll = require('../BLL/storeBLL');
            const controller = require('../Controllers/storeController');
            const originalAuth = bll.xacThucAdmin;
            const originalData = controller.layDuLieuAdmin;
            bll.xacThucAdmin = async (username, password) =>
                username === 'test-admin' && password === 'test-pass'
                    ? { user_id: 1, role: 'Admin', full_name: 'Test Admin' } : null;
            controller.layDuLieuAdmin = (req, res) => res.json({ success: true });
            const base = `http://127.0.0.1:${server.address().port}`;
            try {
                assert.equal((await fetch(`${base}/api/admin/data`)).status, 401);
                const login = async (password) => fetch(`${base}/api/admin/login`, {
                    method: 'POST', headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({ username: 'test-admin', password })
                });
                assert.equal((await login('wrong')).status, 401);
                const response = await login('test-pass');
                assert.equal(response.status, 200);
                const cookie = response.headers.get('set-cookie');
                assert.match(cookie, /HttpOnly/i);
                assert.match(cookie, /SameSite=Strict/i);
                assert.equal((await fetch(`${base}/api/admin/data`, { headers: { cookie } })).status, 200);
                assert.equal((await fetch(`${base}/api/admin/session`, { headers: { cookie } })).status, 200);
                assert.equal((await fetch(`${base}/api/admin/logout`, {
                    method: 'POST', headers: { cookie, origin: 'https://other.example' }
                })).status, 403);
                assert.equal((await fetch(`${base}/api/admin/logout`, { method: 'POST', headers: { cookie } })).status, 200);
                assert.equal((await fetch(`${base}/api/admin/data`, { headers: { cookie } })).status, 401);
            } finally {
                bll.xacThucAdmin = originalAuth;
                controller.layDuLieuAdmin = originalData;
            }
        });

        await t.test('profile updates never return the stored password', async () => {
            await reset();
            const cookie7 = await loginUser7();
            const dal = require('../DAL/storeDAL');
            const originalUpdate = dal.capNhatHoSoTaiKhoan;
            const originalLookup = dal.layTaiKhoanTheoMa;
            dal.capNhatHoSoTaiKhoan = async () => ({ changes: 1 });
            dal.layTaiKhoanTheoMa = async () => ({ user_id: 7, full_name: 'Test', password: 'stored-secret' });
            try {
                const res = await fetch(`http://127.0.0.1:${server.address().port}/api/app/profile/7`, {
                    method: 'PUT', headers: { 'content-type': 'application/json', cookie: cookie7 },
                    body: JSON.stringify({ full_name: 'Test', phone: '0123456789' })
                });
                const data = await res.json();
                assert.equal(res.status, 200);
                assert.equal(data.user.full_name, 'Test');
                assert.equal(Object.prototype.hasOwnProperty.call(data.user, 'password'), false);
            } finally {
                dal.capNhatHoSoTaiKhoan = originalUpdate;
                dal.layTaiKhoanTheoMa = originalLookup;
            }
        });
    } finally {
        if (server) await new Promise(resolve => server.close(resolve));
        await new Promise((resolve, reject) => db.close(err => err ? reject(err) : resolve()));
        fs.unlinkSync(file);
    }
});
