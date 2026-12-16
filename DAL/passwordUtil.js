const crypto = require('crypto');

/**
 * Tiện ích băm & kiểm tra mật khẩu an toàn bằng crypto.scryptSync + salt ngẫu nhiên.
 * Định dạng lưu trữ trong SQLite: scrypt$<salt_hex>$<hash_hex>
 */
function isHashedPassword(stored) {
    return typeof stored === 'string' && stored.startsWith('scrypt$') && stored.split('$').length === 3;
}

function hashPassword(plain) {
    const raw = String(plain || '');
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(raw, salt, 32).toString('hex');
    return `scrypt$${salt}$${derived}`;
}

function verifyPassword(plain, stored) {
    if (typeof stored !== 'string' || !stored) return false;
    const raw = String(plain || '');
    if (isHashedPassword(stored)) {
        const parts = stored.split('$');
        const salt = parts[1];
        const expectedHex = parts[2];
        try {
            const actualBuf = crypto.scryptSync(raw, salt, 32);
            const expectedBuf = Buffer.from(expectedHex, 'hex');
            if (actualBuf.length !== expectedBuf.length) return false;
            return crypto.timingSafeEqual(actualBuf, expectedBuf);
        } catch {
            return false;
        }
    }
    // Hỗ trợ kiểm tra an toàn với dữ liệu mật khẩu cũ chưa băm (sẽ tự nâng cấp lên scrypt khi đăng nhập)
    const a = crypto.createHash('sha256').update(raw).digest();
    const b = crypto.createHash('sha256').update(stored).digest();
    return crypto.timingSafeEqual(a, b);
}

module.exports = { isHashedPassword, hashPassword, verifyPassword };
