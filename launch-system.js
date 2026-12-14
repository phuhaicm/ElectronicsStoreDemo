const { spawn, exec, execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const http = require('http');

/**
 * ==============================================================================
 * TRÌNH KHỞI CHẠY ĐỒNG THỜI HỆ THỐNG (WEB ADMIN + NATIVE WPF CUSTOMER APP)
 * File: launch-system.js
 * Hỗ trợ chạy toàn bộ đồ án trong Antigravity bằng 1 lệnh duy nhất:
 *   npm run dev   (hoặc: node launch-system.js)
 * ==============================================================================
 */

const mode = process.argv[2] || 'all';
const exePath = path.join(__dirname, 'CustomerDesktopApp', 'bin', 'Release', 'DienMayVietApp.exe');

function checkServerRunning() {
    return new Promise((resolve) => {
        const req = http.get('http://localhost:3000/api/app/data/2', (res) => {
            resolve(res.statusCode === 200);
        });
        req.on('error', () => resolve(false));
        req.setTimeout(1000, () => {
            req.destroy();
            resolve(false);
        });
    });
}

async function main() {
    const isRunning = await checkServerRunning();
    if (!isRunning) {
        console.log('🚀 Đang khởi động Backend Server 3 Lớp (DAL - BLL - API) tại cổng 3000...');
        await new Promise((resolve, reject) => {
            const server = require('./server.js').listen(3000, () => {
                console.log('========================================================================');
                console.log('🛒 WEB MUA HÀNG KHÁCH HÀNG:           http://localhost:3000/');
                console.log('🖥️  WEB ADMIN QUẢN TRỊ:                http://localhost:3000/admin.html');
                console.log('📱 WEB MOBILE APP KHÁCH HÀNG:         http://localhost:3000/app.html');
                console.log('💻 NATIVE APP WINDOWS (.EXE):         CustomerDesktopApp/bin/Release/DienMayVietApp.exe');
                console.log('========================================================================');
                resolve();
            });
            server.once('error', reject);
        });
    } else {
        console.log('✓ Backend Server đã đang chạy tại http://localhost:3000');
    }

    if (mode === 'all' || mode === 'desktop') {
        try {
            const xamlTime = fs.statSync(path.join(__dirname, 'CustomerDesktopApp', 'MainWindow.xaml')).mtimeMs;
            const csTime = fs.statSync(path.join(__dirname, 'CustomerDesktopApp', 'MainWindow.xaml.cs')).mtimeMs;
            const exeTime = fs.existsSync(exePath) ? fs.statSync(exePath).mtimeMs : 0;
            if (Math.max(xamlTime, csTime) > exeTime) {
                console.log('🔨 Phát hiện giao diện App Desktop mới cập nhật — Đang tự động build lại DienMayVietApp.exe...');
                execSync('dotnet build CustomerDesktopApp/DienMayVietApp.csproj -c Release -o CustomerDesktopApp/bin/Release', { cwd: __dirname, stdio: 'inherit' });
            }
        } catch (e) {
            console.warn('⚠️ Không thể tự động ghi đè DienMayVietApp.exe (hãy đóng cửa sổ App cũ đang mở rồi chạy lại):', e.message);
        }
        console.log('📱 Đang mở Ứng Dụng Khách Hàng Native WPF (DienMayVietApp.exe)...');
        spawn(exePath, [], { detached: true, stdio: 'ignore' }).unref();
    }

    if (mode === 'mobile') {
        console.log('📲 Đang mở Ứng Dụng Khách Hàng (Chế độ Mobile Window)...');
        exec('start msedge --app=http://localhost:3000/app.html --window-size=450,840');
    }

    if (mode === 'all') {
        console.log('🛒 Đang mở Web Khách Hàng (http://localhost:3000/)...');
        exec('start http://localhost:3000/');
        console.log('🖥️  Đang mở Trang Quản Trị Web Admin (http://localhost:3000/admin.html)...');
        exec('start http://localhost:3000/admin.html');
    }
}

main().catch(err => {
    console.error('Không thể khởi động hệ thống:', err.message);
    process.exitCode = 1;
});
