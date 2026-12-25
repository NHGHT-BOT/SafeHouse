# ชุดคำสั่งสำหรับ Antigravity (สั่งทีละเฟส)

## ก่อนเริ่ม (Remote Agents บนมือถือ)
1. สร้าง GitHub repo ใหม่สำหรับระบบนี้ และโปรเจกต์ Supabase
2. อัปโหลด `AGENTS.md` ขึ้นโฟลเดอร์บนสุดของ repo (Add file > Upload files) ห้ามอัปโหลด `staff.private.json`
3. ที่ antigravity.google.com เลือก Remote > GitHub Repositories แล้วเลือก repo ใหม่
4. ตั้งสิทธิ์เป็น Request Review
5. ใน GitHub: Settings > Secrets and variables > Actions เพิ่ม
   - `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`
   - `STAFF_JSON` = เนื้อหาของ `staff.private.json` โดยแก้บัญชีผู้บริหาร และเพิ่ม `"temp_password"` (ไม่ซ้ำกัน) ให้ทุกคน
6. ห้ามพิมพ์ secret หรือข้อมูลบุคลากรจริงในแชต

## เฟส 0: วางแผน
```
อ่าน AGENTS.md แล้วเสนอ System Architecture, ER Diagram, ตาราง RLS policy ของทุกตาราง,
โครงสร้างโฟลเดอร์ และแผนพัฒนา ระบุข้อกำหนดที่ขัดกันหรือยังไม่ชัด
ยังไม่ต้องเขียนโค้ด รอฉันยืนยันก่อน
```

## เฟส 1: ฐานข้อมูลและสิทธิ์
```
ทำ .gitignore เป็นอย่างแรก จากนั้นสร้าง migration ของตาราง constraint trigger
RLS policy และ RPC ตาม AGENTS.md
สร้างสคริปต์ seed ที่อ่านข้อมูลจากตัวแปร STAFF_JSON (ใช้ temp_password ในข้อมูล) สร้างบัญชีใน
Supabase Auth และข้อมูลงานจำลองครอบคลุมทุกสถานะ รันซ้ำได้โดยข้อมูลไม่ซ้ำ
สร้าง GitHub Actions แบบกดรันเอง (workflow_dispatch) สำหรับ migration, deploy Edge Functions และ seed
โดยอ่านค่าจาก GitHub Secrets ห้ามพิมพ์ข้อมูลบุคลากร รหัสผ่าน หรือคีย์ลง log
ทดสอบใน sandbox ด้วยข้อมูลสมมติ แล้ว commit และ push ขึ้น branch ใหม่พร้อมเปิด pull request
สร้าง seed/staff.example.json ด้วยข้อมูลสมมติ
เขียนเทสต์สิทธิ์ของทั้ง 3 บทบาท รวมกรณีที่ต้องถูกปฏิเสธ และผู้ใช้ที่ไม่ได้ล็อกอิน
```

## เฟส 2: เข้าสู่ระบบและจัดการบุคลากร
```
ทำหน้า Login, บังคับเปลี่ยนรหัสผ่านครั้งแรก, ออกจากระบบ
ทำ Edge Function สำหรับเพิ่มบัญชี รีเซ็ตรหัส และระงับบัญชี
ทำหน้าจัดการบุคลากรพร้อม Confirm Modal และ soft delete
การบังคับเปลี่ยนรหัสต้องตรวจฝั่งฐานข้อมูลด้วย ไม่ใช่แค่หน้าเว็บ
```

## เฟส 3: Dashboard และงาน
```
ทำเกจภาพรวม การ์ดสรุป แถบเปรียบเทียบ การ์ดรายบุคคล หน้าเพิ่ม/แก้/ลบงาน
หน้าอัปเดตงานของ STAFF และ Realtime ให้กรอกข้อมูลน้อยขั้นตอนที่สุด
ทดสอบบนหน้าจอมือถือ แท็บเล็ต และคอมพิวเตอร์ พร้อมแนบภาพหน้าจอ
```

## เฟส 4: รายงาน
```
ทำ Export แบบ Print A4 และ CSV ตาม AGENTS.md
ทดสอบด้วยข้อความภาษาไทยยาว ๆ และงานจำนวนมากจนเกิน 2 หน้า
```

## เฟส 5: Deploy
```
สร้าง GitHub Actions สำหรับ build และ deploy ขึ้น GitHub Pages
โดยรับ Supabase URL และ publishable key จาก repository variables
ตรวจว่าไม่มี secret หรือข้อมูลบุคลากรจริงในไฟล์ ใน git history และในโฟลเดอร์ dist
เขียน README ภาษาไทย: ติดตั้ง, deploy, สำรองและกู้คืนข้อมูล, ส่งต่อผู้ดูแล
รันเทสต์สิทธิ์ซ้ำกับโปรเจกต์จริงก่อนสรุปผล
```
