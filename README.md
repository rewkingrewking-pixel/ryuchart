# Trade Planner สำหรับบัญชี cTrader ของคุณ

ชุดเว็บนี้มีกราฟและ Worker สำหรับอ่านข้อมูลราคา cTrader Open API รองรับบัญชี Demo และ Live พร้อมไอคอน **สลับบัญชี cTrader** บนแถบกราฟ แต่ละคนสามารถติดตั้งเว็บบน Cloudflare ของตัวเองและเชื่อมแอป cTrader ของตัวเองได้ ผู้ที่รู้รหัสเข้าเว็บเดียวกันจะใช้รายการบัญชีชุดเดียวกัน

## ติดตั้งบน Cloudflare Workers

ต้องมี Node.js 22.13 ขึ้นไป, npm และบัญชี Cloudflare ที่เปิดใช้งาน Workers และ D1 ใช้คำสั่งจากโฟลเดอร์หลักของซอร์ส

1. คัดลอกไฟล์ตั้งค่า เข้าสู่ระบบ Cloudflare แล้วสร้างฐานข้อมูล

   ```sh
   cp wrangler.example.jsonc wrangler.jsonc
   npx wrangler@4 login
   npx wrangler@4 d1 create trade-planner
   ```

2. นำ database_id ที่ได้ไปใส่แทน REPLACE_WITH_YOUR_D1_DATABASE_ID ใน wrangler.jsonc ใช้ชื่อ Worker ที่ต้องการในช่อง name จากนั้นติดตั้งตารางและเผยแพร่ Worker

   ```sh
   npx wrangler@4 d1 migrations apply trade-planner --remote
   npx wrangler@4 deploy
   ```

3. ตั้งค่า secrets สองค่าบน Worker โดยรันคำสั่งต่อไปนี้ทีละบรรทัด สำหรับ PEPPERSTONE_STORAGE_KEY ให้สร้างเลขฐานสิบหก 64 ตัวด้วย `openssl rand -hex 32` แล้วเก็บสำเนาไว้อย่างปลอดภัย คีย์นี้ใช้ถอดรหัสบัญชีที่บันทึกไว้ สำหรับ CHART_PASSWORD ให้สร้างรหัสผ่านสุ่มอีกค่าด้วยคำสั่งเดียวกัน ระบบจะเปิดให้เข้าเว็บเมื่อกำหนดครบ

   ```sh
   npx wrangler@4 secret put PEPPERSTONE_STORAGE_KEY
   npx wrangler@4 secret put CHART_PASSWORD
   ```

4. เปิด URL HTTPS ที่ได้จาก wrangler deploy และเข้าสู่ระบบด้วยชื่อ **chart** และ CHART_PASSWORD สำเนาที่ติดตั้งแยกกันควรใช้ฐานข้อมูล คีย์เข้ารหัส และรหัสผ่านของตัวเอง

## เชื่อมบัญชีและสลับบัญชี

1. คลิกไอคอน **สลับบัญชี cTrader** ข้างชื่อสินทรัพย์ คัดลอก **Redirect URI** ของเว็บนี้
2. ลงทะเบียนแอปกับ cTrader รอการอนุมัติ และเพิ่ม Redirect URI ให้ตรงกับค่าที่คัดลอก รวมถึง https และเส้นทาง /api/pepperstone/callback [จัดการแอป cTrader](https://openapi.ctrader.com/apps)
3. ใส่ **Client ID** และ **Client Secret** ในหน้าบัญชีของเว็บ เลือก Demo หรือ Live แล้วกด **เชื่อมต่อผ่าน cTrader** อนุญาตเฉพาะสิทธิ์อ่าน หากอนุญาตหลายบัญชีในประเภทเดียวกัน ให้เลือกบัญชีจากรายการ บัญชีที่เชื่อมสำเร็จจะเป็นบัญชีที่กราฟใช้ทันที
4. ทำซ้ำเพื่อเพิ่มบัญชีอื่น ครั้งต่อไปกด **ใช้บัญชีนี้** ข้างบัญชีที่บันทึกไว้ เว็บเก็บข้อมูลรับรองและโทเคนแบบเข้ารหัสใน D1 หากสิทธิ์หมดอายุหรือถูกเพิกถอน ให้เชื่อมผ่าน cTrader อีกครั้ง
5. **นำบัญชีออก** จะลบการเชื่อมต่อที่บันทึกไว้ในเว็บ หากต้องการเพิกถอนสิทธิ์ของแอปกับผู้ให้บริการ ให้จัดการสิทธิ์ใน cTrader ID ด้วย

เมื่อเชื่อมต่อ cTrader กราฟและ Symbol Search จะใช้สินทรัพย์ของบัญชีที่กำลังใช้งาน เว็บโหลดรายชื่อเมื่อเปิดกราฟ แยกรายการโปรดตามบัญชี และเปิดราคาสดเฉพาะสินทรัพย์ที่ดู

## ตรวจซอร์ส

```sh
node scripts/build-site.mjs
node --test tests/*.test.mjs
```

กราฟใช้ TradingView Lightweight Charts™ v5.0.9 ตาม Apache License 2.0 โดยมีเครดิตบนกราฟและสำเนาสัญญาอนุญาตใน self-host/licenses
