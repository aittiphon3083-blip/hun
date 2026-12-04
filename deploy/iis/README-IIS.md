# คู่มือติดตั้ง SetPulse Stock Alert บน IIS (Windows Server)

รองรับทั้งการเปิดเป็นเว็บหลัก และ **การนำไปฝากไว้ในเว็บที่มีอยู่แล้ว** เช่น `C:\inetpub\wwwroot\PHWfund\setpulse` เพื่อเข้าผ่าน `https://phwfund.com/setpulse`

---

## แบบที่ A: ฝากไว้ในเว็บเดิม `C:\inetpub\wwwroot\PHWfund` -> `phwfund.com/setpulse`

### 1. สิ่งที่ต้องติดตั้งบน Windows Server (ทำครั้งเดียว)
1. **Node.js 22 LTS** (ใช้รัน `node server.ts`)
2. **IIS URL Rewrite**
3. **IIS Application Request Routing (ARR)** แล้วเปิด Proxy:
   - เปิด **IIS Manager** → คลิกชื่อเครื่อง Server ด้านซ้าย
   - ดับเบิลคลิก **Application Request Routing Cache** → คลิก **Server Proxy Settings...** ด้านขวา
   - ติ๊กถูก **Enable proxy** → กด **Apply**
4. **NSSM** (สำหรับสั่ง Node.js ให้รันเบื้องหลังตลอด 24 ชม.)

### 2. แยกโฟลเดอร์โปรแกรม Node.js ออกจาก `wwwroot` (แนะนำและปลอดภัยที่สุด)
- วางโค้ดโปรเจกต์ทั้งหมดไว้ที่ `C:\apps\setpulse-alert` (ไม่ต้องวาง source code ลงใน `wwwroot` โดยตรง)
- สร้างไฟล์ `C:\apps\setpulse-alert\.env`:
  ```env
  PORT=3000
  NODE_ENV=production
  ALLOW_LOCAL_SQLSERVER=true
  BASE_PATH=/setpulse
  VITE_BASE_PATH=/setpulse/

  # ตั้งค่า SQL Server บน Server ของคุณ
  MSSQL_HOST=localhost
  MSSQL_PORT=1433
  MSSQL_DATABASE=SetPulseDB
  MSSQL_USER=sa
  MSSQL_PASSWORD=รหัสผ่านของคุณ
  MSSQL_ENCRYPT=true
  MSSQL_TRUST_CERT=true
  ```
- เปิด CMD (Admin) ใน `C:\apps\setpulse-alert` แล้วสั่ง Build สำหรับ `/setpulse/`:
  ```bat
  npm install
  set VITE_BASE_PATH=/setpulse/
  npx vite build
  ```
  *(หรือดับเบิลคลิกไฟล์ `deploy\iis\setpulse-subfolder\start-setpulse-subpath.bat` เพื่อทดสอบได้เลย)*

### 3. ตั้ง Node.js เป็น Windows Service ด้วย NSSM (รัน 24 ชม.)
```bat
nssm install SetPulseAlert "C:\Program Files\nodejs\node.exe"
```
- **Arguments:** `server.ts`
- **Startup directory:** `C:\apps\setpulse-alert`
- **Environment variables:**
  ```text
  NODE_ENV=production
  PORT=3000
  ALLOW_LOCAL_SQLSERVER=true
  BASE_PATH=/setpulse
  ```
จากนั้นรัน:
```bat
nssm start SetPulseAlert
```

### 4. สร้างโฟลเดอร์ `setpulse` ใน `C:\inetpub\wwwroot\PHWfund`
1. สร้างโฟลเดอร์ `C:\inetpub\wwwroot\PHWfund\setpulse`
2. นำไฟล์ **`deploy\iis\setpulse-subfolder\web.config`** มาวางไว้เป็น `C:\inetpub\wwwroot\PHWfund\setpulse\web.config` เพียงไฟล์เดียว!
   *(ไฟล์นี้มี `<clear />` เพื่อไม่ให้ rule ของเว็บ `PHWfund` เดิมมาทับเส้นทาง `/setpulse`, และส่งต่อคำขอทั้งหมดไปยัง `http://127.0.0.1:3000`)*
3. ใน **IIS Manager** แนะนำให้คลิกขวาที่โฟลเดอร์ `setpulse` ใต้เว็บ `PHWfund` → เลือก **Convert to Application** (ไม่จำเป็นต้องรัน .NET — ใช้ Application Pool แบบ *No Managed Code* ได้เลย) เพื่อให้ IIS แยกการตั้งค่าโฟลเดอร์ `setpulse` ออกจาก `PHWfund` ได้สะอาดยิ่งขึ้น
4. เปิดเบราว์เซอร์ทดสอบเข้าที่: **`https://phwfund.com/setpulse/`** (และทดสอบติดตั้งเป็นแอปบน Chrome Android หรือตั้งปลุก Telegram ได้เลยครับ!)

---

## แบบที่ B: เปิดเป็น Site แยกบน IIS
ใช้ไฟล์ `deploy\iis\web.config` และ `deploy\iis\start-production.bat` โดยไม่ต้องตั้งค่า `VITE_BASE_PATH` (ใช้ค่าเริ่มต้น `/`)
