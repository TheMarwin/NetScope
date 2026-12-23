# Network Radar
ابزار مانیتورینگ فیلترینگ و اختلال برای ویندوز (Tauri 2 + Rust + React).

## گرفتن فایل exe (بدون نصب ابزار روی سیستم)
1. در گیت‌هاب یک ریپوی **Private** بساز.
2. داخل همین پوشه:
   ```
   git init && git add . && git commit -m "v0.1"
   git branch -M main
   git remote add origin https://github.com/USER/network-radar.git
   git push -u origin main
   ```
3. تب **Actions** را باز کن، صبر کن build سبز شود و از پایین صفحه `NetworkRadar-windows` را دانلود کن.
   داخلش برنامه‌ی پرتابل، `xray.exe` و فایل نصب هست.

## اجرای محلی
Node 22، Rust (MSVC) و Visual Studio Build Tools لازم است:
`npm install` سپس `npm run tauri dev`. فایل `xray.exe` را از تنظیمات معرفی کن.

## پیش‌نیاز ویندوز
WebView2 و OpenSSH Client (هر دو معمولاً از قبل نصب‌اند).

## نکته‌ها
- برای تست دقیق کانفیگ، VPN سیستم (مخصوصاً TUN) خاموش باشد.
- تست SSH لاگین نمی‌کند و چیزی در known_hosts ذخیره نمی‌کند.
- کانفیگ و لینک‌ها به صورت رمزنشده در دیتابیس محلی (`%APPDATA%\com.marwinvpn.networkradar`) می‌مانند.

## نسخه‌ی بعد
تست گروهی vless/vmess، تشخیص CDN یا مستقیم، تغییر گروهی نام، و خروجی رمزشده‌ی سازگار با Hiddify.
