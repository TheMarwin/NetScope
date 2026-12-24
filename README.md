# NetScope
ابزار تشخیص شبکه، پایش اختلال و آزمایش VPN برای ویندوز ۱۰ و ۱۱ (x64). Tauri 2 + Rust + React.

## ساخت روی سیستم خودت (PowerShell)
پیش‌نیاز: Node 22، Rust (MSVC)، Visual Studio Build Tools.
```powershell
npm ci
npx tauri build
powershell -ExecutionPolicy Bypass -File scripts\portable.ps1
explorer portable
```
اجرای توسعه: `npm run tauri dev` — تست‌ها: `npm test` و `cargo test --manifest-path src-tauri/Cargo.toml`

## ساخت در گیت‌هاب
هر `git push` ورک‌فلو را اجرا می‌کند؛ خروجی `NetScope-windows` در تب Actions.

## هسته‌ها
`xray.exe` کنار برنامه و هسته‌ی رسمی Hiddify (GPL-3.0) در پوشه‌ی `hiddify`. هر دو به صورت پردازش جدا اجرا می‌شوند.

## وضعیت قابلیت‌ها
`docs/ARCHITECTURE.md`
