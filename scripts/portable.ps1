# Run from the project root after `npx tauri build`. Collects the app and the official engines into .\portable
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force portable, portable\hiddify, engines | Out-Null
Invoke-WebRequest https://github.com/XTLS/Xray-core/releases/latest/download/Xray-windows-64.zip -OutFile engines\xray.zip
Expand-Archive engines\xray.zip engines\xray -Force
Invoke-WebRequest https://github.com/hiddify/hiddify-core/releases/latest/download/hiddify-lib-windows-amd64.tar.gz -OutFile engines\hiddify.tar.gz
tar -xzf engines\hiddify.tar.gz -C portable\hiddify
Copy-Item src-tauri\target\release\netscope.exe, engines\xray\xray.exe portable -Force
Copy-Item src-tauri\target\release\bundle\nsis\*.exe portable -Force
