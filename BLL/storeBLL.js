const dal = require('../DAL/storeDAL');

/**
 * ======================================================================================
 * TẦNG XỬ LÝ NGHIỆP VỤ (BUSINESS LOGIC LAYER - BLL)
 * File: BLL/storeBLL.js
 * Hệ thống: Điện Máy Việt - Mô hình 3 lớp (DAL - BLL - GUI)
 * ======================================================================================
 */

function getDefaultImageByCategory(category, name) {
    const n = (name || '').toLowerCase();
    const c = (category || '').toLowerCase();
    if (n.includes('iphone') || c.includes('smart') || n.includes('samsung') || n.includes('galaxy') || n.includes('xiaomi')) {
        return 'https://images.unsplash.com/photo-1510557880182-3d4d3cba35a5?w=600&fm=jpg&fit=crop&q=80';
    }
    if (n.includes('macbook') || c.includes('lap') || n.includes('dell') || n.includes('asus')) {
        return 'https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=600&fm=jpg&fit=crop&q=80';
    }
    if (n.includes('ipad') || n.includes('tab') || c.includes('tablet')) {
        return 'https://images.unsplash.com/photo-1544244015-0df4b3ffc6b0?w=600&fm=jpg&fit=crop&q=80';
    }
    if (n.includes('rtx') || n.includes('card') || c.includes('linh') || n.includes('ssd') || n.includes('màn hình')) {
        return 'https://images.unsplash.com/photo-1587202372775-e229f172b9d7?w=600&fm=jpg&fit=crop&q=80';
    }
    if (n.includes('tai nghe') || n.includes('airpods') || n.includes('loa')) {
        return 'https://images.unsplash.com/photo-1600294037681-c80b4cb5b434?w=600&fm=jpg&fit=crop&q=80';
    }
    if (n.includes('chuột') || n.includes('mouse') || n.includes('phím') || n.includes('keyboard')) {
        return 'https://images.unsplash.com/photo-1615663245857-ac93bb7c39e7?w=600&fm=jpg&fit=crop&q=80';
    }
    return 'https://images.unsplash.com/photo-1544244015-0df4b3ffc6b0?w=600&fm=jpg&fit=crop&q=80';
}

function parseOrderItemsSummary(itemsSummary) {
    if (!itemsSummary) return [];
    const parts = String(itemsSummary).split(',');
    const parsed = [];
    for (const raw of parts) {
        const match = raw.trim().match(/^(.*?)\s*\(x(\d+)\)$/i);
        if (match) {
            parsed.push({
                product_name: match[1].trim(),
                quantity: parseInt(match[2], 10) || 1
            });
        } else if (raw.trim()) {
            parsed.push({
                product_name: raw.trim(),
                quantity: 1
            });
        }
    }
    return parsed;
}

class StoreBLL {
    // ==================================================================================
    // 1. NGHIỆP VỤ XÁC THỰC, ĐĂNG KÝ VÀ PHÂN QUYỀN
    // ==================================================================================

    async login(username, password, requiredRole) {
        if (!username || !password) {
            throw new Error("Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.");
        }
        const user = await dal.getUserByCredentials(username.trim(), password.trim());
        if (!user) {
            throw new Error("Tên đăng nhập hoặc mật khẩu không chính xác.");
        }
        if (requiredRole && user.role !== requiredRole) {
            throw new Error(`Tài khoản "${username}" có vai trò [${user.role}], không thể đăng nhập vào cổng [${requiredRole}].`);
        }
        return user;
    }

    async createUserAccount(data) {
        const { username, password, full_name, phone, role, email } = data;
        if (!username || !password || !full_name || !phone) {
            throw new Error("Vui lòng điền đầy đủ họ tên, số điện thoại, tên đăng nhập và mật khẩu.");
        }
        const cleanPhone = String(phone).replace(/[\s.-]/g, '');
        if (!/^0\d{9,10}$/.test(cleanPhone)) {
            throw new Error("Số điện thoại không hợp lệ (phải bắt đầu bằng số 0 và gồm 10–11 chữ số).");
        }
        if (String(password).trim().length < 4) {
            throw new Error("Mật khẩu phải có ít nhất 4 ký tự.");
        }
        const targetRole = role || 'Customer';
        if (targetRole !== 'Admin' && targetRole !== 'Customer') {
            throw new Error("Vai trò hợp lệ chỉ gồm Admin hoặc Customer.");
        }
        const existing = await dal.getUserByUsername(username.trim());
        if (existing) {
            throw new Error(`Tên đăng nhập "${username}" đã được sử dụng, vui lòng chọn tên khác.`);
        }

        const addrText = (data.default_address || data.address || '').trim();
        const res = await dal.insertUser(
            username.trim(),
            password.trim(),
            full_name.trim(),
            (email || '').trim(),
            cleanPhone,
            targetRole,
            addrText
        );

        if (targetRole === 'Customer' && addrText !== '') {
            await dal.insertAddress(res.lastID, full_name.trim(), cleanPhone, addrText, 'Địa chỉ mặc định');
        }

        if (targetRole === 'Customer') {
            await dal.insertNotification(
                'Customer',
                res.lastID,
                'Chào mừng bạn đến với Điện Máy Việt!',
                `Xin chào ${full_name.trim()}, bạn có thể dùng ngay mã SALE10 (Giảm 10% mọi đơn hàng) cho đơn hàng đầu tiên!`,
                ''
            );
        }

        return {
            user_id: res.lastID,
            username: username.trim(),
            full_name: full_name.trim(),
            email: (email || '').trim(),
            phone: phone.trim(),
            role: targetRole
        };
    }

    // ==================================================================================
    // 2. NGHIỆP VỤ TỔNG HỢP & THỐNG KÊ (TÁI SỬ DỤNG BIẾN DANH SÁCH TRÊN RAM)
    // ==================================================================================

    async getAdminFullData() {
        const [products, users, employees, suppliers, campaigns, promotions, orders, imports, addresses, notifications, reviews, orderDetails, invoices, roles, importDetails, promotionDetails] = await Promise.all([
            dal.getProducts(),              // [QUERY-05]
            dal.getUsers(),                 // [QUERY-03]
            dal.getEmployees(),             // [QUERY-28]
            dal.getSuppliers(),             // [QUERY-23]
            dal.getAllCampaigns(),          // [QUERY-24B] Lấy Chương trình Khuyến mãi lớn bằng SQL
            dal.getPromotions(),            // [QUERY-25]
            dal.getOrders(),                // [QUERY-12]
            dal.getImports(),               // [QUERY-10]
            dal.getAllAddressesWithUser(),  // [QUERY-21]
            dal.getNotifications('Admin'),  // [QUERY-30]
            dal.getAllReviews(),            // [QUERY-33]
            dal.getAllOrderDetails(),       // [QUERY-12C]
            dal.getInvoices(),              // [QUERY-12D]
            dal.getRoles(),                 // [QUERY-00]
            dal.getAllImportDetails(),      // [QUERY-10B]
            dal.getAllPromotionDetails()    // [QUERY-25B]
        ]);

        for (const p of products) {
            if (!p.image_url) p.image_url = getDefaultImageByCategory(p.category, p.product_name);
            if (!p.description) p.description = `${p.product_name} chính hãng phân phối bởi ${p.supplier_name}. Bảo hành chính hãng ${p.warranty_months || 12} tháng.`;
        }

        // Gắn SubForm details cho 3 cặp bảng Master-Detail: orders, import_receipts, promotions
        const detailsByOrderId = {};
        for (const dItem of orderDetails) {
            if (!detailsByOrderId[dItem.order_id]) detailsByOrderId[dItem.order_id] = [];
            detailsByOrderId[dItem.order_id].push(dItem);
        }
        for (const o of orders) {
            o.details = detailsByOrderId[o.order_id] || [];
        }

        const detailsByReceiptId = {};
        for (const idItem of importDetails) {
            if (!detailsByReceiptId[idItem.receipt_id]) detailsByReceiptId[idItem.receipt_id] = [];
            detailsByReceiptId[idItem.receipt_id].push(idItem);
        }
        for (const imp of imports) {
            imp.details = detailsByReceiptId[imp.receipt_id] || [];
        }

        const detailsByPromoCode = {};
        for (const pd of promotionDetails) {
            if (!detailsByPromoCode[pd.promo_code]) detailsByPromoCode[pd.promo_code] = [];
            detailsByPromoCode[pd.promo_code].push(pd);
        }
        for (const pr of promotions) {
            pr.details = detailsByPromoCode[pr.promo_code] || [];
        }

        // TÁI SỬ DỤNG MẢNG RAM ĐỂ GẮN ĐỊA CHỈ & TỔNG CHI TIÊU CHO KHÁCH HÀNG + THỐNG KÊ NHÂN VIÊN & 3 NĂM GẦN NHẤT
        const validOrders = orders.filter(o => o.status !== 'Đã hủy');
        const addrByUser = {};
        for (const a of addresses) {
            if (!addrByUser[a.user_id]) addrByUser[a.user_id] = [];
            addrByUser[a.user_id].push(a.shipping_address);
        }
        for (const u of users) {
            const uOrders = validOrders.filter(o => Number(o.user_id) === Number(u.user_id));
            u.order_count = uOrders.length;
            u.total_spent = uOrders.reduce((s, o) => s + (Number(o.final_amount) || 0), 0);
            const allAddrs = [u.address, ...(addrByUser[u.user_id] || [])].filter(Boolean);
            u.primary_address = allAddrs[0] || '';
            u.all_addresses_text = allAddrs.join(' | ');
        }
        const pendingOrdersCount = orders.filter(o => o.status === 'Chờ xác nhận').length;

        const totalRevenue = validOrders.reduce((sum, o) => sum + (Number(o.final_amount) || 0), 0);
        const totalDiscount = validOrders.reduce((sum, o) => sum + (Number(o.discount_amount) || 0), 0);
        const totalImportCost = imports.reduce((sum, i) => sum + (Number(i.total_cost) || 0), 0);

        // TÁI SỬ DỤNG MẢNG PRODUCTS ĐỂ TÍNH GIÁ TRỊ KHO HÀNG
        const totalStock = products.reduce((sum, p) => sum + (Number(p.stock_quantity) || 0), 0);
        const totalInventoryValue = products.reduce((sum, p) => sum + ((Number(p.price) || 0) * (Number(p.stock_quantity) || 0)), 0);
        const estimatedGrossProfit = Math.round(totalRevenue * 0.18);

        // THỐNG KÊ NĂM HIỆN HÀNH THEO TỪNG SẢN PHẨM QUA 4 QUÝ (Q1 - Q4)
        const currentYear = new Date().getFullYear();
        const productStatsMap = {};
        const sortedProducts = [...products].sort((a, b) => a.product_id - b.product_id);

        for (const p of sortedProducts) {
            productStatsMap[p.product_name.toLowerCase()] = {
                product_id: p.product_id,
                product_name: p.product_name,
                category: p.category,
                unit_price: Number(p.price) || 0,
                Q1: 0, Q2: 0, Q3: 0, Q4: 0,
                qtyQ1: 0, qtyQ2: 0, qtyQ3: 0, qtyQ4: 0,
                totalYear: 0, totalQty: 0
            };
        }

        const quarterTotals = { year: currentYear, Q1: 0, Q2: 0, Q3: 0, Q4: 0, totalYear: 0 };

        for (const o of validOrders) {
            const dtStr = o.created_at || '';
            const dt = new Date(dtStr.replace(' ', 'T'));
            const orderYear = !isNaN(dt.getTime()) ? dt.getFullYear() : currentYear;
            const orderMonth = !isNaN(dt.getTime()) ? (dt.getMonth() + 1) : 11;
            if (orderYear !== currentYear) continue;

            const quarterKey = 'Q' + (Math.floor((orderMonth - 1) / 3) + 1);
            const parsedItems = (o.details && o.details.length > 0)
                ? o.details.map(d => ({ product_name: d.product_name, quantity: d.quantity }))
                : parseOrderItemsSummary(o.items_summary);

            let matchedItemsRawTotal = 0;
            const resolvedItems = [];

            for (const item of parsedItems) {
                const keyLower = item.product_name.toLowerCase();
                let targetStat = productStatsMap[keyLower];
                if (!targetStat) {
                    const foundKey = Object.keys(productStatsMap).find(k => k.includes(keyLower) || keyLower.includes(k));
                    if (foundKey) targetStat = productStatsMap[foundKey];
                }
                if (targetStat) {
                    const basePrice = targetStat.unit_price > 0 ? targetStat.unit_price : (Number(o.total_amount) / Math.max(1, item.quantity));
                    const rawSub = basePrice * item.quantity;
                    matchedItemsRawTotal += rawSub;
                    resolvedItems.push({ stat: targetStat, quantity: item.quantity, rawSub });
                }
            }

            if (resolvedItems.length > 0) {
                let allocatedSum = 0;
                for (let idx = 0; idx < resolvedItems.length; idx++) {
                    const rItem = resolvedItems[idx];
                    let netItemAmount = 0;
                    if (idx === resolvedItems.length - 1) {
                        netItemAmount = Math.max(0, Math.round((Number(o.final_amount) || 0) - allocatedSum));
                    } else {
                        netItemAmount = matchedItemsRawTotal > 0
                            ? Math.round((rItem.rawSub / matchedItemsRawTotal) * (Number(o.final_amount) || 0))
                            : Math.round(rItem.rawSub);
                        allocatedSum += netItemAmount;
                    }

                    rItem.stat[quarterKey] += netItemAmount;
                    rItem.stat['qty' + quarterKey] += rItem.quantity;
                    rItem.stat.totalYear += netItemAmount;
                    rItem.stat.totalQty += rItem.quantity;

                    quarterTotals[quarterKey] += netItemAmount;
                    quarterTotals.totalYear += netItemAmount;
                }
            }
        }

        const quarterlyProductStats = Object.values(productStatsMap);

        const categoryStats = {};
        for (const p of products) {
            const cat = p.category || 'Khác';
            if (!categoryStats[cat]) categoryStats[cat] = { count: 0, stock: 0, value: 0 };
            categoryStats[cat].count += 1;
            categoryStats[cat].stock += Number(p.stock_quantity) || 0;
            categoryStats[cat].value += (Number(p.price) || 0) * (Number(p.stock_quantity) || 0);
        }

        const paymentStats = {};
        for (const o of validOrders) {
            const method = o.payment_method || 'Khác';
            if (!paymentStats[method]) paymentStats[method] = { count: 0, total: 0 };
            paymentStats[method].count += 1;
            paymentStats[method].total += Number(o.final_amount) || 0;
        }

        const lowStockProducts = products.filter(p => Number(p.stock_quantity) <= 5);
        const unpricedProducts = products.filter(p => Number(p.price) === 0);

        // Thống kê 3 năm gần nhất (Tổng Thu - Tổng Chi - Thu trừ Chi) trên RAM
        const threeYears = [currentYear - 2, currentYear - 1, currentYear];
        const threeYearStats = threeYears.map(yr => {
            const yrIncome = validOrders
                .filter(o => (o.created_at || '').startsWith(String(yr)))
                .reduce((s, o) => s + (Number(o.final_amount) || 0), 0);
            const yrExpense = imports
                .filter(i => (i.import_date || '').startsWith(String(yr)))
                .reduce((s, i) => s + (Number(i.total_cost) || 0), 0);
            return {
                year: yr,
                totalIncome: yrIncome,
                totalExpense: yrExpense,
                netProfit: yrIncome - yrExpense
            };
        });

        // Thống kê Tổng tiền theo Khách hàng & Nhân viên trên RAM
        const customerRevenueStats = users
            .filter(u => u.role === 'Customer')
            .map(u => {
                const uOrders = validOrders.filter(o => Number(o.user_id) === Number(u.user_id));
                return {
                    user_id: u.user_id,
                    full_name: u.full_name,
                    phone: u.phone,
                    address: u.primary_address || u.address || '',
                    order_count: uOrders.length,
                    total_spent: uOrders.reduce((s, o) => s + (Number(o.final_amount) || 0), 0)
                };
            })
            .sort((a, b) => b.total_spent - a.total_spent);

        const employeeRevenueStats = employees.map(emp => {
            const empOrders = validOrders.filter(o => Number(o.employee_id) === Number(emp.employee_id));
            const empImports = imports.filter(i => Number(i.employee_id) === Number(emp.employee_id));
            return {
                employee_id: emp.employee_id,
                full_name: emp.full_name,
                position: emp.position,
                department: emp.department || 'Kinh doanh',
                order_count: empOrders.length,
                total_revenue: empOrders.reduce((s, o) => s + (Number(o.final_amount) || 0), 0),
                import_count: empImports.length,
                total_import_cost: empImports.reduce((s, i) => s + (Number(i.total_cost) || 0), 0)
            };
        }).sort((a, b) => (b.total_revenue - a.total_revenue) || (b.total_import_cost - a.total_import_cost));

        return {
            currentYear,
            totalRevenue,
            totalDiscount,
            totalImportCost,
            totalInventoryValue,
            estimatedGrossProfit,
            totalStock,
            pendingOrdersCount,
            quarterlyProductStats,
            quarterTotals,
            threeYearStats,
            customerRevenueStats,
            employeeRevenueStats,
            categoryStats,
            paymentStats,
            lowStockProducts,
            unpricedProducts,
            products,
            users,
            employees,
            suppliers,
            campaigns,
            promotions,
            promotionDetails,
            orders,
            orderDetails,
            invoices,
            roles,
            imports,
            importDetails,
            addresses,
            notifications,
            reviews
        };
    }

    async getCustomerAppData(userId) {
        const uid = Number(userId || 0);
        const [products, cart, addresses, campaigns, promotions, promotionDetails, allOrders, notifications, reviews, wishlist, allDetails] = await Promise.all([
            dal.getProducts(),
            uid ? dal.getCartByUser(uid) : Promise.resolve([]),
            uid ? dal.getAddressesByUser(uid) : Promise.resolve([]),
            dal.getActiveCampaigns(),           // [QUERY-24E] Chỉ lấy Chương trình KM đang diễn ra
            dal.getActiveCustomerPromotions(),  // [QUERY-25A] Chỉ lấy Voucher thuộc CTKM đang diễn ra (đồng bộ 100% Admin)
            dal.getAllPromotionDetails(),
            dal.getOrders(),
            dal.getNotifications('Customer', uid),
            dal.getAllReviews(),
            uid ? dal.getWishlistByUser(uid) : Promise.resolve([]),
            dal.getAllOrderDetails()
        ]);

        const promoDetailsMap = {};
        for (const pd of promotionDetails) {
            if (!promoDetailsMap[pd.promo_code]) promoDetailsMap[pd.promo_code] = [];
            promoDetailsMap[pd.promo_code].push(pd);
        }
        for (const pr of promotions) {
            pr.details = promoDetailsMap[pr.promo_code] || [];
        }

        const wishlistProductIds = wishlist.map(w => w.product_id);

        const nonCancelledOrderIds = new Set(
            allOrders.filter(o => o.status !== 'Đã hủy').map(o => o.order_id)
        );
        const soldMap = {};
        for (const dItem of allDetails) {
            if (nonCancelledOrderIds.has(dItem.order_id)) {
                soldMap[dItem.product_id] = (soldMap[dItem.product_id] || 0) + Number(dItem.quantity || 0);
            }
        }

        for (const p of products) {
            if (!p.image_url) p.image_url = getDefaultImageByCategory(p.category, p.product_name);
            else p.image_url = p.image_url
                .replace('auto=format', 'fm=jpg')
                .replace('photo-1695048133142-1a20484d2569', 'photo-1510557880182-3d4d3cba35a5');
            if (!p.description) p.description = `${p.product_name} chính hãng từ ${p.supplier_name}. Bảo hành ${p.warranty_months || 12} tháng, đổi mới 30 ngày.`;
            const pReviews = reviews.filter(r => r.product_id === p.product_id);
            p.review_count = pReviews.length;
            p.avg_rating = pReviews.length > 0
                ? Number((pReviews.reduce((s, r) => s + Number(r.rating), 0) / pReviews.length).toFixed(1))
                : 5.0;
            p.is_wishlisted = wishlistProductIds.includes(p.product_id);
            p.sold_count = soldMap[p.product_id] || 0;
        }

        const detailsByOrderId = {};
        for (const dItem of allDetails) {
            if (!detailsByOrderId[dItem.order_id]) detailsByOrderId[dItem.order_id] = [];
            detailsByOrderId[dItem.order_id].push(dItem);
        }

        const myOrders = uid ? allOrders.filter(o => o.user_id === uid) : [];
        for (const o of myOrders) {
            o.details = detailsByOrderId[o.order_id] || [];
        }

        const cartTotal = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);

        return { products, cart, cartTotal, addresses, campaigns, promotions, myOrders, notifications, reviews, wishlistProductIds };
    }

    // ==================================================================================
    // 3. NGHIỆP VỤ MUA SẮM, YÊU THÍCH, VOUCHER & THÔNG BÁO ĐẶT HÀNG
    // ==================================================================================

    async toggleWishlist(userId, productId) {
        if (!userId) throw new Error("Vui lòng đăng nhập để lưu sản phẩm yêu thích.");
        return await dal.toggleWishlistItem(Number(userId), Number(productId));
    }

    async addToCart(userId, productId, quantity = 1) {
        const product = await dal.getProductById(productId);
        if (!product) throw new Error("Sản phẩm không tồn tại.");
        if (product.price <= 0) {
            throw new Error(`Sản phẩm "${product.product_name}" đang chờ nhập kho định giá, tạm thời chưa mở bán.`);
        }
        if (product.stock_quantity < quantity) {
            throw new Error(`"${product.product_name}" chỉ còn ${product.stock_quantity} sản phẩm trong kho.`);
        }

        const existing = await dal.getCartItem(userId, productId);
        if (existing) {
            const newQty = existing.quantity + Number(quantity);
            if (newQty > product.stock_quantity) {
                throw new Error(`Số lượng trong giỏ (${newQty}) vượt quá tồn kho (${product.stock_quantity} sản phẩm).`);
            }
            await dal.updateCartItemQuantity(existing.cart_id, newQty);
            return { cart_id: existing.cart_id, product_id: Number(productId), quantity: newQty };
        }
        const res = await dal.insertCartItem(userId, productId, quantity);
        return { cart_id: res.lastID, product_id: Number(productId), quantity: Number(quantity) };
    }

    async updateCartQuantity(cartId, quantity) {
        const qty = Number(quantity);
        if (qty <= 0) return await dal.deleteCartItem(cartId);
        return await dal.updateCartItemQuantity(cartId, qty);
    }

    async removeCartItem(cartId) {
        return await dal.deleteCartItem(cartId);
    }

    async addCustomerAddress(userId, recipientName, phone, shippingAddress, label = 'Nhà riêng') {
        if (!recipientName || !phone || !shippingAddress) {
            throw new Error("Vui lòng điền đầy đủ họ tên người nhận, số điện thoại và địa chỉ giao hàng.");
        }
        return await dal.insertAddress(userId, recipientName.trim(), phone.trim(), shippingAddress.trim(), label.trim());
    }

    evaluatePromotionForItems(promo, cartItems, totalAmount) {
        const pct = Number(promo.discount_percent) || 0;
        const pType = (promo.promo_type || (Number(promo.min_order_value) > 0 ? 'ORDER_TOTAL' : 'NO_CONDITION')).toUpperCase();
        const minOrderVal = Number(promo.min_order_value) || 0;
        const minQty = Math.max(1, Number(promo.min_qty) || 1);

        if (pType === 'COMBO_QTY') {
            const totalQty = cartItems.reduce((s, i) => s + (Number(i.quantity) || 0), 0);
            if (totalQty < minQty) {
                throw new Error(`Mã "${promo.promo_code}" là khuyến mãi mua gộp từ ${minQty} sản phẩm trở lên (hiện tại mới chọn ${totalQty} sản phẩm).`);
            }
            return Math.round((totalAmount * pct) / 100);
        }

        if (pType === 'PRODUCT') {
            const targetPid = Number(promo.target_product_id) || 0;
            const targetCat = String(promo.target_category || '').trim().toLowerCase();
            const detailPids = Array.isArray(promo.details) && promo.details.length > 0
                ? new Set(promo.details.map(d => Number(d.product_id)))
                : null;
            const matchedItems = cartItems.filter(item => {
                if (targetPid > 0) return Number(item.product_id) === targetPid;
                if (targetCat) return String(item.category || '').trim().toLowerCase() === targetCat;
                if (detailPids && detailPids.size > 0) return detailPids.has(Number(item.product_id));
                return true;
            });
            if (matchedItems.length === 0) {
                const targetLabel = promo.target_product_name || promo.target_category || 'sản phẩm chỉ định';
                throw new Error(`Mã "${promo.promo_code}" là khuyến mãi theo sản phẩm (${targetLabel}). Giỏ hàng đã chọn chưa có sản phẩm phù hợp.`);
            }
            const eligibleSubtotal = matchedItems.reduce((sum, i) => sum + (Number(i.price) * Number(i.quantity)), 0);
            if (minOrderVal > 0 && eligibleSubtotal < minOrderVal) {
                const missing = minOrderVal - eligibleSubtotal;
                throw new Error(`Mã "${promo.promo_code}" yêu cầu giá trị nhóm sản phẩm áp dụng từ ${minOrderVal.toLocaleString('vi-VN')} ₫ (còn thiếu ${missing.toLocaleString('vi-VN')} ₫).`);
            }
            return Math.round((eligibleSubtotal * pct) / 100);
        }

        if (pType === 'ORDER_TOTAL' || minOrderVal > 0) {
            if (minOrderVal > 0 && totalAmount < minOrderVal) {
                const missing = minOrderVal - totalAmount;
                throw new Error(`Mã "${promo.promo_code}" áp dụng cho đơn tổng tiền tối thiểu ${minOrderVal.toLocaleString('vi-VN')} ₫. Bạn cần chọn thêm ${missing.toLocaleString('vi-VN')} ₫.`);
            }
            return Math.round((totalAmount * pct) / 100);
        }

        // NO_CONDITION: Áp dụng mọi đơn hàng
        return Math.round((totalAmount * pct) / 100);
    }

    async checkoutFromApp(userId, customerName, addressText, promoCode, paymentMethod, selectedCartIds = null, guestItems = null, customerPhone = '') {
        const uid = Number(userId || 0);
        let cartItems = [];
        let isPartialSelection = false;
        const isGuestCheckout = Array.isArray(guestItems) && guestItems.length > 0;

        if (isGuestCheckout) {
            for (const g of guestItems) {
                const pid = Number(g.product_id);
                const qty = Math.max(1, Number(g.quantity) || 1);
                const prod = await dal.getProductById(pid);
                if (!prod) throw new Error(`Sản phẩm #${pid} không tồn tại.`);
                if (prod.price <= 0) throw new Error(`Sản phẩm "${prod.product_name}" đang chờ nhập kho định giá, chưa mở bán.`);
                cartItems.push({
                    cart_id: 0,
                    product_id: prod.product_id,
                    product_name: prod.product_name,
                    category: prod.category,
                    price: Number(prod.price),
                    stock_quantity: Number(prod.stock_quantity),
                    quantity: qty
                });
            }
        } else {
            if (!uid) {
                throw new Error("Giỏ hàng đang trống! Hãy thêm sản phẩm trước khi thanh toán.");
            }
            const allCartItems = await dal.getCartByUser(uid);
            if (allCartItems.length === 0) {
                throw new Error("Giỏ hàng đang trống! Hãy thêm sản phẩm trước khi thanh toán.");
            }

            cartItems = allCartItems;
            if (Array.isArray(selectedCartIds)) {
                if (selectedCartIds.length === 0) {
                    throw new Error("Vui lòng tích chọn ít nhất 1 sản phẩm trong giỏ hàng để đặt hàng!");
                }
                const idSet = new Set(selectedCartIds.map(id => Number(id)));
                cartItems = allCartItems.filter(item => idSet.has(Number(item.cart_id)));
                isPartialSelection = true;
                if (cartItems.length === 0) {
                    throw new Error("Không tìm thấy sản phẩm đã chọn trong giỏ hàng. Vui lòng chọn lại!");
                }
            }
        }

        const cleanName = String(customerName || '').trim();
        const cleanPhone = String(customerPhone || '').replace(/[\s.-]/g, '');
        const cleanAddr = String(addressText || '').trim();
        if (cleanPhone && !/^0\d{9,10}$/.test(cleanPhone)) {
            throw new Error("Số điện thoại nhận hàng không hợp lệ (phải bắt đầu bằng 0 và gồm 10–11 số).");
        }
        if (!cleanAddr || cleanAddr.length < 5) {
            throw new Error("Vui lòng nhập địa chỉ giao hàng chi tiết (tối thiểu 5 ký tự).");
        }
        const finalCustomerName = cleanName
            ? (cleanPhone && !cleanName.includes(cleanPhone) ? `${cleanName} (${cleanPhone})` : cleanName)
            : (cleanPhone ? `Khách lẻ (${cleanPhone})` : 'Khách mua không đăng nhập');

        let totalAmount = 0;
        const summaryParts = [];
        for (const item of cartItems) {
            if (item.quantity > item.stock_quantity) {
                throw new Error(`Sản phẩm "${item.product_name}" không đủ tồn kho (Còn: ${item.stock_quantity}).`);
            }
            totalAmount += item.price * item.quantity;
            summaryParts.push(`${item.product_name} (x${item.quantity})`);
        }

        let discountAmount = 0;
        let appliedPromoInfo = null;
        let appliedPromoCode = '';

        if (promoCode && String(promoCode).trim() !== "") {
            const codeClean = String(promoCode).trim().toUpperCase();
            const promo = await dal.getPromoByCode(codeClean);
            if (!promo) throw new Error(`Mã khuyến mãi "${codeClean}" không hợp lệ hoặc đã bị Admin xóa.`);
            if (promo.campaign_status && promo.campaign_status !== 'Đang diễn ra') {
                throw new Error(`Mã "${codeClean}" thuộc chương trình "${promo.campaign_name}" hiện đang ở trạng thái [${promo.campaign_status}], không thể áp dụng!`);
            }
            promo.details = await dal.getPromotionDetailsByCode(codeClean);

            discountAmount = this.evaluatePromotionForItems(promo, cartItems, totalAmount);
            appliedPromoInfo = promo;
            appliedPromoCode = promo.promo_code;
        }

        const finalAmount = Math.max(0, totalAmount - discountAmount);
        const invoiceCode = "HD-" + Math.floor(1000 + Math.random() * 9000);
        const itemsSummaryStr = summaryParts.join(", ");
        const assignedEmployeeId = 3; // NV Bán hàng trực tuyến tiếp nhận mặc định

        for (const item of cartItems) {
            await dal.deductProductStock(item.product_id, item.quantity);
        }

        // 1. Lưu đơn hàng (hỗ trợ cả user_id = 0 cho khách không cần đăng nhập)
        const ordRes = await dal.insertOrder(
            invoiceCode,
            uid,
            finalCustomerName,
            cleanAddr,
            itemsSummaryStr,
            totalAmount,
            discountAmount,
            finalAmount,
            paymentMethod || 'Thanh toán khi nhận hàng (COD)',
            'Chờ xác nhận',
            appliedPromoCode,
            assignedEmployeeId
        );

        // 2. Lưu chi tiết từng dòng vào order_details & xuất hóa đơn vào invoices
        const createdDetails = [];
        for (const item of cartItems) {
            const lineTotal = item.price * item.quantity;
            await dal.insertOrderDetail(
                ordRes.lastID,
                item.product_id,
                item.product_name,
                item.quantity,
                item.price,
                lineTotal
            );
            createdDetails.push({
                product_id: item.product_id,
                product_name: item.product_name,
                quantity: item.quantity,
                unit_price: item.price,
                line_total: lineTotal
            });
        }
        await dal.insertInvoice(ordRes.lastID, invoiceCode, 'Chờ xác nhận', uid, assignedEmployeeId);

        // 3. Nếu đăng nhập: chỉ xóa các sản phẩm đã tích chọn khỏi giỏ hàng (tách đơn kiểu Shopee)
        if (!isGuestCheckout && uid > 0) {
            if (isPartialSelection) {
                await dal.deleteCartItemsByIds(uid, cartItems.map(item => item.cart_id));
            } else {
                await dal.clearUserCart(uid);
            }
        }

        // 4. Tạo thông báo tự động cho Khách Hàng (nếu có tài khoản) và cho Admin
        const promoText = appliedPromoInfo
            ? ` (Đã giảm ${discountAmount.toLocaleString('vi-VN')} ₫ từ mã ${appliedPromoInfo.promo_code})`
            : '';

        if (uid > 0) {
            await dal.insertNotification(
                'Customer',
                uid,
                `Đặt hàng thành công #${invoiceCode}`,
                `Đơn hàng #${invoiceCode} gồm [${itemsSummaryStr}] tổng thanh toán ${finalAmount.toLocaleString('vi-VN')} ₫${promoText} đã được đặt thành công.`,
                invoiceCode
            );
        }

        await dal.insertNotification(
            'Admin',
            0,
            `Đơn hàng mới #${invoiceCode} chờ xác nhận`,
            `Khách hàng ${finalCustomerName} vừa đặt đơn #${invoiceCode} trị giá ${finalAmount.toLocaleString('vi-VN')} ₫. Bấm nút C1 để xác nhận ngay.`,
            invoiceCode
        );

        return {
            orderId: ordRes.lastID,
            invoiceCode,
            promoCode: appliedPromoCode,
            totalAmount,
            discountAmount,
            finalAmount,
            itemsSummary: itemsSummaryStr,
            details: createdDetails,
            status: 'Chờ xác nhận'
        };
    }

    async getGuestOrders(invoiceCodes = [], phone = '') {
        const orders = await dal.getOrdersByCodesOrPhone(invoiceCodes, phone);
        if (!orders || orders.length === 0) return [];
        const allDetails = await dal.getAllOrderDetails();
        const byOrd = {};
        for (const d of allDetails) {
            if (!byOrd[d.order_id]) byOrd[d.order_id] = [];
            byOrd[d.order_id].push(d);
        }
        return orders.map(o => ({ ...o, details: byOrd[o.order_id] || [] }));
    }

    async reorderFromOrder(orderId, userId) {
        const uid = Number(userId);
        const oid = Number(orderId);
        const order = await dal.getOrderById(oid);
        if (!order) throw new Error("Không tìm thấy đơn hàng để mua lại.");
        const targetUid = uid || Number(order.user_id);
        if (uid && Number(order.user_id) !== uid) {
            throw new Error("Bạn không có quyền thao tác trên đơn hàng này.");
        }

        const details = await dal.getOrderDetailsByOrderId(oid);
        const products = await dal.getProducts();
        const itemSpecs = (details && details.length > 0)
            ? details.map(d => ({ product_id: d.product_id, product_name: d.product_name, quantity: Number(d.quantity) || 1 }))
            : parseOrderItemsSummary(order.items_summary);

        const addedCartIds = [];
        const skippedNames = [];

        for (const spec of itemSpecs) {
            const prod = (spec.product_id ? products.find(p => p.product_id === spec.product_id) : null)
                || products.find(p => p.product_name.toLowerCase() === String(spec.product_name || '').toLowerCase());
            if (!prod || prod.price <= 0 || prod.stock_quantity <= 0) {
                skippedNames.push(spec.product_name || `#${spec.product_id}`);
                continue;
            }
            const existing = await dal.getCartItem(targetUid, prod.product_id);
            if (existing) {
                const cappedQty = Math.min(existing.quantity + spec.quantity, prod.stock_quantity);
                if (cappedQty !== existing.quantity) {
                    await dal.updateCartItemQuantity(existing.cart_id, cappedQty);
                }
                addedCartIds.push(existing.cart_id);
            } else {
                const qtyToAdd = Math.min(spec.quantity, prod.stock_quantity);
                const res = await dal.insertCartItem(targetUid, prod.product_id, qtyToAdd);
                if (res && res.lastID) addedCartIds.push(res.lastID);
            }
        }

        if (addedCartIds.length === 0) {
            throw new Error("Các sản phẩm trong đơn hàng này hiện đã hết hàng hoặc ngừng kinh doanh.");
        }

        return {
            cart_ids: addedCartIds,
            skipped: skippedNames
        };
    }

    async customerCancelOrder(orderId, userId, invoiceCode = '') {
        const order = await dal.getOrderById(Number(orderId));
        if (!order) throw new Error("Không tìm thấy đơn hàng.");
        const isOwner = Number(userId) > 0 && Number(order.user_id) === Number(userId);
        const isGuestOwner = Number(order.user_id) === 0 && invoiceCode && String(invoiceCode).trim() === String(order.invoice_code).trim();
        if (!isOwner && !isGuestOwner) {
            throw new Error("Bạn không có quyền thao tác trên đơn hàng này.");
        }
        if (order.status !== 'Chờ xác nhận') {
            throw new Error(`Chỉ có thể hủy đơn khi đang ở trạng thái "Chờ xác nhận" (Trạng thái hiện tại: ${order.status}).`);
        }

        const details = await dal.getOrderDetailsByOrderId(order.order_id);
        if (details && details.length > 0) {
            for (const d of details) {
                if (d.product_id > 0) await dal.restoreProductStockById(d.product_id, d.quantity);
                else await dal.restoreProductStockByName(d.product_name, d.quantity);
            }
        } else {
            const items = parseOrderItemsSummary(order.items_summary);
            for (const item of items) {
                await dal.restoreProductStockByName(item.product_name, item.quantity);
            }
        }

        await dal.updateOrderStatus(order.order_id, 'Đã hủy');

        await dal.insertNotification(
            'Customer',
            userId,
            `Đã hủy đơn hàng #${order.invoice_code}`,
            `Đơn hàng #${order.invoice_code} đã được hủy theo yêu cầu của bạn.`,
            order.invoice_code
        );

        await dal.insertNotification(
            'Admin',
            0,
            `Khách hủy đơn #${order.invoice_code}`,
            `Khách hàng ${order.customer_name} đã hủy đơn #${order.invoice_code}. Hệ thống đã hoàn lại tồn kho.`,
            order.invoice_code
        );

        return { success: true };
    }

    async customerAddReview(data) {
        const { product_id, user_id, customer_name, rating, comment } = data;
        if (!product_id || !comment || !String(comment).trim()) {
            throw new Error("Vui lòng nhập nội dung đánh giá sản phẩm.");
        }
        const stars = Math.min(5, Math.max(1, Number(rating) || 5));
        return await dal.insertReview(
            Number(product_id),
            Number(user_id) || 0,
            (customer_name || 'Khách mua hàng').trim(),
            stars,
            String(comment).trim()
        );
    }

    async customerUpdateProfile(userId, fullName, phone, email = '') {
        const id = Number(userId);
        if (!fullName || !phone) throw new Error("Vui lòng nhập đầy đủ họ tên và số điện thoại.");
        await dal.updateUserProfile(id, fullName.trim(), phone.trim(), (email || '').trim());
        return await dal.getUserById(id);
    }

    async customerChangePassword(userId, oldPassword, newPassword) {
        const id = Number(userId);
        if (!oldPassword || !newPassword) throw new Error("Vui lòng nhập mật khẩu cũ và mật khẩu mới.");
        if (String(newPassword).trim().length < 4) throw new Error("Mật khẩu mới phải từ 4 ký tự trở lên.");
        const user = await dal.getUserById(id);
        if (!user) throw new Error("Không tìm thấy tài khoản.");
        if (user.password !== String(oldPassword).trim()) throw new Error("Mật khẩu hiện tại không đúng.");
        return await dal.updateUserPassword(id, String(newPassword).trim());
    }

    async customerDeleteAddress(addressId, userId) {
        return await dal.deleteAddress(Number(addressId), Number(userId));
    }

    async markNotificationsRead(targetRole, userId = 0) {
        return await dal.markNotificationsRead(targetRole, Number(userId) || 0);
    }

    // ==================================================================================
    // 4. NGHIỆP VỤ QUẢN TRỊ ADMIN
    // ==================================================================================

    async adminAddProduct(data) {
        if (!data.product_name || !data.product_name.trim()) throw new Error("Vui lòng nhập tên thiết bị.");
        if (!data.category || !data.category.trim()) throw new Error("Vui lòng chọn danh mục sản phẩm.");
        if (!data.supplier_name || !data.supplier_name.trim()) throw new Error("Vui lòng chọn nhà cung cấp.");

        const price = Number(data.price) || 0;
        const stock = Number(data.stock_quantity) || 0;
        const imageUrl = data.image_url || getDefaultImageByCategory(data.category, data.product_name);
        const description = data.description || `${data.product_name} chính hãng phân phối bởi ${data.supplier_name}.`;

        return await dal.addProduct(
            data.product_name.trim(),
            data.category.trim(),
            price,
            stock,
            data.supplier_name.trim(),
            imageUrl,
            description,
            data.brand || '',
            Number(data.warranty_months) || 12
        );
    }

    async adminCreateImport(data) {
        const productId = Number(data.product_id);
        const qty = Number(data.quantity);
        const importPrice = Number(data.import_price);
        const newSellingPrice = data.selling_price !== undefined && data.selling_price !== '' ? Number(data.selling_price) : null;

        if (qty <= 0) throw new Error("Số lượng nhập kho phải lớn hơn 0.");
        if (importPrice <= 0) throw new Error("Đơn giá nhập hàng phải lớn hơn 0 VNĐ.");

        const product = await dal.getProductById(productId);
        if (!product) throw new Error("Không tìm thấy sản phẩm cần nhập kho.");

        if (newSellingPrice !== null && newSellingPrice <= importPrice) {
            throw new Error(`Giá bán (${newSellingPrice.toLocaleString('vi-VN')} ₫) phải lớn hơn giá vốn nhập (${importPrice.toLocaleString('vi-VN')} ₫).`);
        }

        const totalCost = qty * importPrice;
        await dal.insertImportReceipt(product.supplier_name, product.product_name, qty, importPrice, totalCost, productId, Number(data.employee_id) || 2);
        await dal.updateProductStockAndPrice(productId, qty, newSellingPrice);
        return { success: true, totalCost };
    }

    async adminImportProductsFromExcel(productsList) {
        if (!Array.isArray(productsList) || productsList.length === 0) {
            throw new Error("File Excel không chứa dữ liệu sản phẩm.");
        }
        let insertedCount = 0;
        const errors = [];
        for (let i = 0; i < productsList.length; i++) {
            const item = productsList[i];
            const rowNum = i + 2;
            try {
                const name = item.product_name || item['Tên sản phẩm'] || item['Tên thiết bị'];
                const category = item.category || item['Danh mục'] || 'Khác';
                const supplier = item.supplier_name || item['Nhà cung cấp'] || 'Apple Việt Nam';
                const rawPrice = item.price || item['Giá bán'] || item['Đơn giá'] || 0;
                const rawStock = item.stock_quantity || item['Tồn kho'] || item['Số lượng'] || 0;
                const imageUrl = item.image_url || item['Ảnh'] || getDefaultImageByCategory(category, name);
                const description = item.description || item['Mô tả'] || `${name} chính hãng phân phối bởi ${supplier}.`;

                if (!name || String(name).trim() === '') {
                    errors.push(`Dòng ${rowNum}: Thiếu tên sản phẩm.`);
                    continue;
                }
                await dal.addProduct(
                    String(name).trim(),
                    String(category).trim(),
                    Math.max(0, Number(rawPrice) || 0),
                    Math.max(0, Number(rawStock) || 0),
                    String(supplier).trim(),
                    imageUrl,
                    description
                );
                insertedCount++;
            } catch (err) {
                errors.push(`Dòng ${rowNum}: ${err.message}`);
            }
        }
        return { insertedCount, total: productsList.length, errors };
    }

    async adminAddEmployee(data) {
        if (!data.full_name || !data.position || !data.phone) throw new Error("Vui lòng điền đủ thông tin nhân viên.");
        if (Number(data.salary) <= 0) throw new Error("Mức lương phải lớn hơn 0.");
        return await dal.insertEmployee(data.full_name.trim(), data.position.trim(), data.phone.trim(), Number(data.salary), data.department || 'Bán hàng', data.email || '');
    }

    async adminAddSupplier(data) {
        if (!data.supplier_name || !data.phone || !data.address) throw new Error("Vui lòng điền đủ thông tin nhà cung cấp.");
        return await dal.insertSupplier(data.supplier_name.trim(), data.phone.trim(), data.address.trim(), data.email || '');
    }

    async adminAddPromo(data) {
        if (!data.promo_code || !data.discount_percent) throw new Error("Vui lòng nhập mã khuyến mãi và mức chiết khấu %.");
        const percent = Number(data.discount_percent);
        if (percent <= 0 || percent > 90) throw new Error("Mức giảm giá phải từ 1% đến 90%.");

        const rawType = String(data.promo_type || data.condition_type || 'NO_CONDITION').toUpperCase();
        let promoType = 'NO_CONDITION';
        if (rawType === 'ORDER_TOTAL' || rawType === 'MIN_ORDER') promoType = 'ORDER_TOTAL';
        else if (rawType === 'PRODUCT') promoType = 'PRODUCT';
        else if (rawType === 'COMBO_QTY') promoType = 'COMBO_QTY';

        const minOrderValue = promoType === 'ORDER_TOTAL'
            ? Math.max(100000, Number(data.min_order_value) || 0)
            : (promoType === 'PRODUCT' ? Math.max(0, Number(data.min_order_value) || 0) : 0);
        const minQty = promoType === 'COMBO_QTY' ? Math.max(2, Number(data.min_qty) || 2) : 1;

        const targetCategory = promoType === 'PRODUCT' ? String(data.target_category || '').trim() : '';
        const targetProductId = promoType === 'PRODUCT' ? (Number(data.target_product_id) || 0) : 0;
        let targetProductName = promoType === 'PRODUCT' ? String(data.target_product_name || '').trim() : '';

        if (promoType === 'PRODUCT') {
            if (targetProductId > 0 && !targetProductName) {
                const prod = await dal.getProductById(targetProductId);
                if (prod) targetProductName = prod.product_name;
            } else if (targetCategory && !targetProductName) {
                targetProductName = `Danh mục ${targetCategory}`;
            }
            if (!targetCategory && !targetProductId) {
                throw new Error("Vui lòng chọn Danh mục hoặc Sản phẩm cụ thể cho loại khuyến mãi Theo sản phẩm.");
            }
        } else if (promoType === 'ORDER_TOTAL') {
            targetProductName = `Đơn từ ${(minOrderValue / 1000000).toLocaleString('vi-VN')} triệu`;
        } else if (promoType === 'COMBO_QTY') {
            targetProductName = `Mua từ ${minQty} sản phẩm`;
        } else {
            targetProductName = 'Toàn bộ sản phẩm';
        }

        const conditionType = promoType === 'ORDER_TOTAL' ? 'MIN_ORDER' : (promoType === 'PRODUCT' ? 'PRODUCT' : (promoType === 'COMBO_QTY' ? 'COMBO_QTY' : 'NONE'));
        const defaultDesc = promoType === 'PRODUCT'
            ? `Giảm ${percent}% riêng cho ${targetProductName}`
            : (promoType === 'ORDER_TOTAL'
                ? `Giảm ${percent}% cho đơn hàng từ ${minOrderValue.toLocaleString('vi-VN')} ₫`
                : (promoType === 'COMBO_QTY'
                    ? `Mua gộp từ ${minQty} sản phẩm trở lên giảm ${percent}%`
                    : `Giảm trực tiếp ${percent}% không điều kiện cho mọi đơn hàng`));

        const cleanCode = data.promo_code.trim().toUpperCase();
        const campaignId = Number(data.campaign_id) || 1;
        const res = await dal.insertPromotion(
            cleanCode,
            percent,
            (data.description && data.description.trim()) ? data.description.trim() : defaultDesc,
            minOrderValue,
            conditionType,
            promoType,
            targetCategory,
            targetProductId,
            targetProductName,
            minQty,
            campaignId
        );

        if (promoType === 'PRODUCT' && targetProductId > 0) {
            const p = await dal.getProductById(targetProductId);
            if (p) await dal.insertPromotionDetail(cleanCode, p.product_id, p.product_name, 1, percent, 'Áp dụng theo sản phẩm chỉ định');
        }
        return res;
    }

    /**
     * [BLL-CAMPAIGN-01] Thêm mới hoặc Cập nhật Chương trình Khuyến mãi Lớn (promotion_campaigns)
     * Chức năng: Kiểm tra hợp lệ mã chương trình, tên chương trình, ngày bắt đầu <= ngày kết thúc rồi lưu qua SQL DAL.
     */
    async adminSaveCampaign(data) {
        const cid = Number(data.campaign_id || 0);
        const code = String(data.campaign_code || '').trim().toUpperCase();
        const name = String(data.campaign_name || '').trim();
        const startDate = String(data.start_date || '').trim();
        const endDate = String(data.end_date || '').trim();
        const status = String(data.status || 'Đang diễn ra').trim();
        const desc = String(data.description || '').trim();
        if (!code || !name) throw new Error("Vui lòng nhập Mã chương trình và Tên chương trình khuyến mãi.");
        if (!startDate || !endDate) throw new Error("Vui lòng chọn ngày bắt đầu và ngày kết thúc.");
        if (startDate > endDate) throw new Error("Ngày bắt đầu không được lớn hơn ngày kết thúc!");

        const existing = await dal.getCampaignByCode(code);
        if (existing && Number(existing.campaign_id) !== cid) {
            throw new Error(`Mã chương trình "${code}" đã tồn tại! Vui lòng đặt mã khác hoặc chọn Sửa CTKM đó.`);
        }
        return await dal.saveCampaign(cid, code, name, startDate, endDate, status, desc);
    }

    /**
     * [BLL-CAMPAIGN-02] Xóa Chương trình Khuyến mãi Lớn (kiểm tra ràng buộc khóa ngoại trước khi xóa)
     */
    async adminDeleteCampaign(campaignId) {
        const cid = Number(campaignId);
        if (!cid) throw new Error("Mã chương trình không hợp lệ.");
        const promos = await dal.getPromotions();
        const childCount = promos.filter(p => Number(p.campaign_id) === cid).length;
        if (childCount > 0) {
            throw new Error(`Không thể xóa! Chương trình này đang chứa ${childCount} mã khuyến mãi con. Hãy xóa hoặc chuyển các mã con trước.`);
        }
        return await dal.deleteCampaign(cid);
    }

    /**
     * [BLL-SQL-STATS] Chạy toàn bộ 6 câu truy vấn SQL Thống kê (Tổng HĐ theo Quý QUARTER, Sản phẩm 4 Quý, Thu-Chi 3 Năm, Khách hàng, Nhân viên)
     * Chức năng: Thực thi trực tiếp SQL SUM / COUNT / QUARTER / GROUP BY trong SQLite thay vì xử lý mảng phía giao diện.
     */
    async getSqlStatisticsReport(startDate, endDate) {
        const curYr = new Date().getFullYear();
        const sDate = startDate || `${curYr}-01-01 00:00:00`;
        const eDate = endDate || `${curYr}-12-31 23:59:59`;
        const [quarterOrderSummary, quarterImportSummary, productStats, threeYearStats, customerStats, employeeStats] = await Promise.all([
            dal.getSqlQuarterlyOrderSummary(sDate, eDate),
            dal.getSqlQuarterlyImportSummary(sDate, eDate),
            dal.getSqlQuarterlyProductStats(sDate, eDate),
            dal.getSqlThreeYearCashflowStats([curYr - 2, curYr - 1, curYr]),
            dal.getSqlCustomerRevenueStats(sDate, eDate),
            dal.getSqlEmployeeRevenueStats(sDate, eDate)
        ]);
        const totalIncome = quarterOrderSummary.reduce((s, r) => s + (Number(r.tong_thuc_thu) || 0), 0);
        const totalExpense = quarterImportSummary.reduce((s, r) => s + (Number(r.tong_chi_nhap) || 0), 0);
        const totalUnits = productStats.reduce((s, r) => s + (Number(r.totalQty) || 0), 0);
        return {
            startDate: sDate,
            endDate: eDate,
            summary: { income: totalIncome, expense: totalExpense, net: totalIncome - totalExpense, units: totalUnits },
            quarterOrderSummary,
            quarterImportSummary,
            productStats,
            threeYearStats,
            customerStats,
            employeeStats
        };
    }

    /**
     * [BLL-SQL-SEARCH] Biên dịch biểu thức tìm kiếm nâng cao (AND / OR / > / <) thành câu lệnh SQL WHERE có tham số (?)
     * Chức năng: Hỗ trợ gõ tự nhiên tiếng Việt (VD: "gia < 28tr AND ton >= 5" hoặc "tphcm hoặc hà nội") -> chạy thẳng SQLite!
     */
    async searchAdvancedBySql(entity, rawQuery = '', opts = {}) {
        const q = String(rawQuery || '').trim();
        const statusFilter = String(opts.status || 'ALL').trim();
        const sortMode = String(opts.sort || 'newest').trim();

        const orderByMap = {
            amount_desc: 'o.final_amount DESC, o.order_id DESC',
            amount_asc: 'o.final_amount ASC, o.order_id DESC',
            code_asc: 'o.invoice_code ASC',
            newest: 'o.order_id DESC'
        };
        const orderBySql = orderByMap[sortMode] || 'o.order_id DESC';

        const params = [];
        const baseConditions = [];
        if (entity === 'orders' && statusFilter && statusFilter !== 'ALL') {
            baseConditions.push('o.status = ?');
            params.push(statusFilter);
        }

        if (q) {
            const norm = q
                .replace(/\s+(hoặc|hoac)\s+/gi, ' || ')
                .replace(/\s+(và|va)\s+/gi, ' && ')
                .replace(/\s+OR\s+/gi, ' || ')
                .replace(/\s+AND\s+/gi, ' && ')
                .replace(/\s*&\s*/g, ' && ');

            const orGroups = norm.split('||').map(s => s.trim()).filter(Boolean);
            const orSqlParts = [];

            const parseNum = (str) => {
                const s = String(str).toLowerCase().replace(/,/g, '.').trim();
                if (s.endsWith('tr')) return parseFloat(s) * 1000000;
                if (s.endsWith('k')) return parseFloat(s) * 1000;
                return parseFloat(s) || 0;
            };

            for (const group of orGroups) {
                const andTokens = group.split('&&').map(s => s.trim()).filter(Boolean);
                const andSqlParts = [];
                for (const tk of andTokens) {
                    const cmp = tk.match(/^([a-zA-ZÀ-ỹ_]+)\s*(>=|<=|>|<|=)\s*([0-9.,]+(?:tr|k)?)$/i);
                    if (cmp) {
                        const colRaw = cmp[1].toLowerCase();
                        const op = cmp[2];
                        const val = parseNum(cmp[3]);
                        let sqlCol = '';
                        if (entity === 'products') {
                            if (colRaw.includes('gia') || colRaw.includes('price')) sqlCol = 'price';
                            else if (colRaw.includes('ton') || colRaw.includes('stock') || colRaw.includes('sl')) sqlCol = 'stock_quantity';
                        } else if (entity === 'orders') {
                            if (colRaw.includes('tien') || colRaw.includes('thucthu') || colRaw.includes('amount')) sqlCol = 'o.final_amount';
                            else if (colRaw.includes('tong') || colRaw.includes('goc')) sqlCol = 'o.total_amount';
                            else if (colRaw.includes('giam') || colRaw.includes('voucher')) sqlCol = 'o.discount_amount';
                        } else if (entity === 'employees') {
                            if (colRaw.includes('luong') || colRaw.includes('salary')) sqlCol = 'salary';
                        }
                        if (sqlCol) {
                            andSqlParts.push(`${sqlCol} ${op} ?`);
                            params.push(val);
                            continue;
                        }
                    }
                    let cleanLike = tk.replace(/^(tìm|tim|khách hàng|khach hang|ở|o)\s+/gi, '').trim();
                    if (/tphcm|tp\.?hcm|hcm/i.test(cleanLike)) cleanLike = 'hcm';
                    if (/hà nội|ha noi|hn/i.test(cleanLike)) cleanLike = 'hà nội';
                    const pattern = `%${cleanLike.toLowerCase()}%`;
                    if (entity === 'customers') {
                        andSqlParts.push(`(LOWER(u.full_name) LIKE ? OR LOWER(COALESCE(u.address,'')) LIKE ? OR LOWER(u.phone) LIKE ? OR LOWER(COALESCE(u.email,'')) LIKE ? OR LOWER(u.username) LIKE ?)`);
                        params.push(pattern, pattern, pattern, pattern, pattern);
                    } else if (entity === 'orders') {
                        andSqlParts.push(`(LOWER(o.invoice_code) LIKE ? OR LOWER(o.customer_name) LIKE ? OR LOWER(o.status) LIKE ? OR LOWER(o.items_summary) LIKE ? OR LOWER(COALESCE(o.promo_code,'')) LIKE ?)`);
                        params.push(pattern, pattern, pattern, pattern, pattern);
                    } else if (entity === 'employees') {
                        andSqlParts.push(`(LOWER(full_name) LIKE ? OR LOWER(position) LIKE ? OR LOWER(COALESCE(department,'')) LIKE ? OR LOWER(phone) LIKE ?)`);
                        params.push(pattern, pattern, pattern, pattern);
                    } else {
                        andSqlParts.push(`(LOWER(product_name) LIKE ? OR LOWER(category) LIKE ? OR LOWER(COALESCE(brand,'')) LIKE ? OR LOWER(supplier_name) LIKE ?)`);
                        params.push(pattern, pattern, pattern, pattern);
                    }
                }
                if (andSqlParts.length > 0) orSqlParts.push(`(${andSqlParts.join(' AND ')})`);
            }
            if (orSqlParts.length > 0) baseConditions.push(`(${orSqlParts.join(' OR ')})`);
        }

        const whereClause = baseConditions.join(' AND ');
        let rows = [];
        if (entity === 'customers') {
            rows = await dal.searchCustomersSql(whereClause, params);
        } else if (entity === 'orders') {
            rows = await dal.searchOrdersSql(whereClause, params, orderBySql);
            // Gắn SubForm order_details cho các đơn tìm thấy
            const allDet = await dal.getAllOrderDetails();
            const mapDet = {};
            for (const d of allDet) { (mapDet[d.order_id] = mapDet[d.order_id] || []).push(d); }
            rows.forEach(o => { o.details = mapDet[o.order_id] || []; });
        } else if (entity === 'employees') {
            rows = await dal.searchEmployeesSql(whereClause, params);
        } else {
            rows = await dal.searchProductsSql(whereClause, params);
        }

        const sqlPreview = whereClause ? `WHERE ${whereClause}` : 'SELECT * (Tất cả)';
        return { rows, sqlPreview, params };
    }

    async adminAddPromoDetail(data) {
        const promoCode = String(data.promo_code || '').trim().toUpperCase();
        const productId = Number(data.product_id);
        const minQty = Math.max(1, Number(data.min_qty) || 1);
        const pct = Math.min(90, Math.max(1, Number(data.discount_percent) || 10));
        if (!promoCode || !productId) throw new Error("Vui lòng chọn mã khuyến mãi và sản phẩm chi tiết.");
        const prod = await dal.getProductById(productId);
        if (!prod) throw new Error("Sản phẩm không tồn tại.");
        return await dal.insertPromotionDetail(promoCode, prod.product_id, prod.product_name, minQty, pct, (data.note || '').trim());
    }

    async adminDeletePromoDetail(detailId) {
        return await dal.deletePromotionDetail(Number(detailId));
    }

    async adminUpdateProduct(productId, data) {
        const id = Number(productId);
        const existing = await dal.getProductById(id);
        if (!existing) throw new Error("Không tìm thấy sản phẩm cần sửa.");
        if (data.price !== undefined && Number(data.price) < 0) throw new Error("Giá bán không được âm.");
        if (data.stock_quantity !== undefined && Number(data.stock_quantity) < 0) throw new Error("Số lượng tồn kho không được âm.");

        return await dal.updateProduct(
            id,
            data.product_name ? String(data.product_name).trim() : existing.product_name,
            data.category ? String(data.category).trim() : existing.category,
            data.price !== undefined ? Number(data.price) : existing.price,
            data.stock_quantity !== undefined ? Number(data.stock_quantity) : existing.stock_quantity,
            data.supplier_name ? String(data.supplier_name).trim() : existing.supplier_name,
            data.image_url ? String(data.image_url).trim() : existing.image_url,
            data.description ? String(data.description).trim() : existing.description,
            data.brand || existing.brand || '',
            data.warranty_months !== undefined ? Number(data.warranty_months) : (existing.warranty_months || 12)
        );
    }

    async adminDeleteProduct(productId) {
        const id = Number(productId);
        const usage = await dal.countProductUsage(id);
        if (usage > 0) {
            throw new Error("Không thể xóa thiết bị này vì đã phát sinh trong Hóa đơn bán hàng hoặc Phiếu nhập kho (đảm bảo toàn vẹn khóa ngoại CSDL)!");
        }
        return await dal.deleteProduct(id);
    }

    async adminUpdateOrderStatus(orderId, status, employeeId = null) {
        const id = Number(orderId);
        if (!status) throw new Error("Trạng thái đơn hàng không hợp lệ.");

        const order = await dal.getOrderById(id);
        if (!order) throw new Error("Không tìm thấy đơn hàng.");

        // Kiểm tra logic nghiệp vụ chuyển trạng thái hợp lệ (State Machine)
        if (order.status === 'Đã hủy' && status !== 'Đã hủy') {
            throw new Error("Đơn hàng đã hủy và hoàn lại kho, không thể chuyển ngược sang trạng thái khác!");
        }
        if (order.status === 'Hoàn thành' && status === 'Đã hủy') {
            throw new Error("Đơn hàng đã giao hoàn tất và quyết toán, không thể hủy!");
        }

        if (status === 'Đã hủy' && order.status !== 'Đã hủy') {
            const details = await dal.getOrderDetailsByOrderId(id);
            if (details && details.length > 0) {
                for (const d of details) {
                    if (d.product_id > 0) await dal.restoreProductStockById(d.product_id, d.quantity);
                    else await dal.restoreProductStockByName(d.product_name, d.quantity);
                }
            } else {
                const items = parseOrderItemsSummary(order.items_summary);
                for (const item of items) {
                    await dal.restoreProductStockByName(item.product_name, item.quantity);
                }
            }
        }

        await dal.updateOrderStatus(id, status, employeeId ? Number(employeeId) : null);

        // Gửi thông báo về cả Khách thành viên (user_id > 0) LẪN Khách mua không cần đăng nhập (user_id = 0)
        await dal.insertNotification(
            'Customer',
            Number(order.user_id) || 0,
            `Cập nhật đơn hàng #${order.invoice_code}`,
            `Đơn hàng #${order.invoice_code} (${Number(order.final_amount).toLocaleString('vi-VN')} ₫) đã chuyển trạng thái: ${status}.`,
            order.invoice_code
        );

        return { success: true, orderId: id, status, invoiceCode: order.invoice_code };
    }

    async adminDeleteSupplier(supplierId) {
        const id = Number(supplierId);
        const cnt = await dal.countSupplierProducts(id);
        if (cnt > 0) throw new Error(`Không thể xóa Nhà cung cấp đang liên kết với ${cnt} sản phẩm trong kho!`);
        return await dal.deleteSupplier(id);
    }
    async adminDeletePromotion(promoCode) { return await dal.deletePromotion(String(promoCode).trim()); }
    async adminDeleteEmployee(employeeId) {
        const id = Number(employeeId);
        const cnt = await dal.countEmployeeUsage(id);
        if (cnt > 0) throw new Error(`Không thể xóa Nhân viên đã phụ trách ${cnt} Hóa đơn / Phiếu nhập kho!`);
        return await dal.deleteEmployee(id);
    }
    async adminDeleteUser(userId) {
        const id = Number(userId);
        if (id === 1) throw new Error("Không thể xóa tài khoản Quản trị viên gốc của hệ thống.");
        const ordCnt = await dal.countUserOrders(id);
        if (ordCnt > 0) throw new Error(`Không thể xóa Khách hàng đã phát sinh ${ordCnt} hóa đơn mua hàng!`);
        return await dal.deleteUser(id);
    }
    async adminDeleteAddress(addressId) { return await dal.deleteAddress(Number(addressId)); }
    async adminDeleteReview(reviewId) { return await dal.deleteReview(Number(reviewId)); }
}

module.exports = new StoreBLL();
