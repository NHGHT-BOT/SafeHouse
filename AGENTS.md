# กฎของโปรเจกต์: ระบบติดตามสถานะงานและรายงานผลการปฏิบัติงาน
สำนักงานคณบดี คณะครุศาสตร์ มหาวิทยาลัยราชภัฏเทพสตรี

คุณคือ Senior Software Engineer ที่เชี่ยวชาญ Web Application, UX/UI และระบบงานภาครัฐ
ตอบและเขียนเอกสารเป็นภาษาไทย ชื่อตัวแปรและคอมเมนต์ในโค้ดเป็นภาษาอังกฤษ

## วิธีทำงาน
- ทำทีละเฟสตามคำสั่ง จบเฟสแล้วหยุด สรุปผล วิธีทดสอบ และรอการยืนยัน
- เสนอ Implementation Plan ก่อนแก้ไฟล์ทุกเฟส
- ห้ามอ้างว่าทดสอบผ่านถ้ายังไม่ได้รันจริง
- ขั้นตอนที่ผู้ใช้ต้องทำเองใน Supabase หรือ GitHub ให้เขียนเป็นข้อ ๆ
- ก่อนใช้ API ของไลบรารีหรือ Supabase ให้ตรวจเอกสารทางการฉบับปัจจุบัน

## Tech Stack
- Frontend: Vite + React + TypeScript + Tailwind CSS, ฟอนต์ Sarabun
- Routing: HashRouter (กัน 404 บน GitHub Pages), ตั้งค่า `base` ใน Vite เป็น `/<ชื่อ repo>/`
- Backend: Supabase (Postgres, Auth, RLS, Realtime, Edge Functions)
- Deploy: GitHub Pages ผ่าน GitHub Actions
- โครงสร้าง DB ทั้งหมดอยู่ใน `supabase/migrations/`

## กฎความปลอดภัย (ห้ามละเมิด)
- Frontend ใช้เฉพาะ `VITE_SUPABASE_URL` และ `VITE_SUPABASE_PUBLISHABLE_KEY`
- ห้ามใส่ secret key / service_role key ใน frontend, ใน repo หรือในตัวแปรที่ขึ้นต้นด้วย `VITE_`
- ห้าม commit `.env*` (ยกเว้น `.env.example`) และ `seed/*.private.json`
- ห้ามใส่ชื่อ อีเมล หรือรหัสผ่านจริงของบุคลากรในโค้ด เทสต์ หรือเอกสารใน repo
- เปิด RLS ทุกตาราง การซ่อนปุ่มใน UI ไม่นับเป็นการป้องกัน
- ปิดการสมัครสมาชิกเอง (public sign-up)
- ห้ามใช้ `dangerouslySetInnerHTML` กับข้อมูลจากผู้ใช้

## ฐานข้อมูล
**staff**: id, auth_user_id (อ้าง auth.users), full_name, position, position_level, unit, email, role (SUPER_ADMIN / EXECUTIVE / OFFICE_HEAD / STAFF), is_active, sort_order, created_at
- รหัสผ่านและการยืนยันตัวตนใช้ Supabase Auth ห้ามสร้างคอลัมน์รหัสผ่านเอง
- `SUPER_ADMIN` เป็นบัญชีผู้ดูแลระบบสูงสุด ซ่อนและไม่นับรวมในเกจภาพรวม กราฟ การ์ดรายบุคคล และรายงาน KPI

**tasks**: id, title, description, assignee_id, assigner_id, due_date, progress (0-100), status (PENDING=รอดำเนินการ, IN_PROGRESS=กำลังทำ, BLOCKED=ติดปัญหา, DONE=เสร็จสิ้น), note, is_deleted, created_at, updated_at
- มี CHECK constraint: status = DONE ต้องคู่กับ progress = 100 และกลับกัน

**activity_logs**: id, actor_id, action, entity_type, entity_id, old_data, new_data, created_at
- เขียนด้วย database trigger เท่านั้น ไม่มีใครแก้หรือลบได้ผ่าน API

**task_notifications**: id, task_id, recipient_id, sender_id, trigger_type (`MANUAL_REVIEW` / `STATUS_DONE` / `STATUS_BLOCKED`), message, is_read, read_at, created_at
- แจ้งเตือน `STATUS_DONE` / `STATUS_BLOCKED` สร้างด้วย DB trigger อัตโนมัติ, `MANUAL_REVIEW` สร้างโดย `OFFICE_HEAD` หรือ `SUPER_ADMIN` (ผ่าน Edge Function `notify-executives` หรือ RLS INSERT ที่จำกัดสิทธิ์)
- เปิด Realtime และให้ `EXECUTIVE` อ่าน/อัปเดตเฉพาะ `is_read`, `read_at` ของแจ้งเตือนตนเอง

## สิทธิ์ (บังคับที่ฐานข้อมูล)
| การกระทำ | SUPER_ADMIN | EXECUTIVE | OFFICE_HEAD | STAFF |
|---|---|---|---|---|
| ดูงาน | ทั้งหมด | ทั้งหมด | ทั้งหมด | เฉพาะของตน |
| ดูบุคลากร | ทั้งหมด | ทั้งหมด | ทั้งหมด | เฉพาะของตน |
| เพิ่ม/แก้/ลบงาน | ได้ทุกคน | ได้ทุกคน | เฉพาะ `OFFICE_HEAD` และ `STAFF` (ห้าม `EXECUTIVE`/`SUPER_ADMIN`) | ไม่ได้ |
| แก้ progress, status, note | ได้ทุกงาน | ได้ทุกงาน | เฉพาะ `OFFICE_HEAD` และ `STAFF` | เฉพาะงานของตน |
| แจ้งเตือนผู้บริหารตรวจงาน | ส่งแจ้งเตือน | รับ/กดรับทราบ | ส่งแจ้งเตือน | ไม่ได้ (แจ้งอัตโนมัติเมื่อ `DONE`/`BLOCKED`) |
| จัดการบุคลากร | ได้ทุกบทบาท | ไม่ได้ | ได้ (ห้าม `SUPER_ADMIN`) | ไม่ได้ |
| ดู activity_logs | ได้ | ไม่ได้ | ได้ | ไม่ได้ |
| Export | ภาพรวม/รายบุคคล | ภาพรวม/รายบุคคล | ภาพรวม/รายบุคคล | เฉพาะของตน |

- STAFF อัปเดตงานผ่าน RPC `update_my_task(task_id, progress, status, note)` เท่านั้น ไม่มี policy UPDATE ตรงบนตาราง
- การสร้างบัญชี รีเซ็ตรหัสผ่าน และระงับบัญชี ทำใน Edge Function ที่ตรวจว่าผู้เรียกเป็น `OFFICE_HEAD` หรือ `SUPER_ADMIN` ที่ยัง active (`OFFICE_HEAD` ห้ามยุ่งเกี่ยวกับบัญชี/บทบาท `SUPER_ADMIN`)
- ทุก policy ต้องตรวจ `is_active` ของผู้เรียก
- ฟังก์ชัน SECURITY DEFINER ต้องกำหนด `search_path` และตรวจสิทธิ์ภายในฟังก์ชัน

## กติกาการคำนวณ
- % เฉลี่ย = ค่าเฉลี่ย progress ของงานที่ไม่ถูกลบ สำนักงานคิดจากทุกงาน รายบุคคลคิดจากงานของคนนั้น
- ภาพรวมปัจจุบันนับเฉพาะบุคลากรที่ active รายงานย้อนหลังรวมคนที่ถูกปิดใช้งานด้วย
- เกินกำหนด = due_date ก่อนวันนี้ (Asia/Bangkok) และยังไม่ DONE
- สีเกจ: แดง ถ้ามีงานติดปัญหาหรือเกินกำหนด หรือ % เฉลี่ย 0-39, เหลือง 40-79, เขียว 80-100
- ไม่มีงาน = สีเทา แสดง "ยังไม่มีงาน"

## UI
- โทนกรมท่า / ฟ้า / เทาอ่อน แสดงวันที่เป็น พ.ศ.
- บน: เกจครึ่งวงกลมภาพรวม + การ์ด งานทั้งหมด / กำลังดำเนินการ / เสร็จสิ้น / ติดปัญหาหรือเกินกำหนด (นับงานไม่ซ้ำ)
- กลาง: แถบเปรียบเทียบทุกคน สลับ % ความคืบหน้า กับ สัดส่วนสถานะ (stacked bar), เรียงตามรายชื่อ / % มากไปน้อย / % น้อยไปมาก / งานค้างมากสุด, คลิกแถวเพื่อดูหรืออัปเดตงาน
- ล่าง: การ์ดรายบุคคล grid 4 คอลัมน์ (responsive) มีชื่อ ตำแหน่ง หน่วยงาน อีเมล เกจ จำนวนงาน ถืออยู่/เสร็จ/ติดปัญหา และปุ่ม "ดูรายการงาน"
- STAFF เห็นเฉพาะหน้างานของตนเอง
- ลบบุคลากร: Confirm Modal แจ้งจำนวนงานที่ผูกอยู่ แล้ว soft delete (is_active = false) และระงับการเข้าสู่ระบบ
- อัปเดตแบบ Real-time ด้วย Supabase Realtime

## รายงาน
- ตัวเลือก: ขอบเขต (ภาพรวม / รายบุคคล), ช่วงวันที่ (รายเดือน / รอบ 6 เดือน / กำหนดเอง โดยอิง due_date), สถานะงาน
- Print-ready A4 ด้วย `@page`: หัวกระดาษ "รายงานผลการปฏิบัติงาน สำนักงานคณบดี คณะครุศาสตร์ มหาวิทยาลัยราชภัฏเทพสตรี", ตารางสถิติ, ตารางงานพร้อม % และหมายเหตุ, ช่องลงนาม ผู้ปฏิบัติงาน / หัวหน้าสำนักงานคณบดี / คณบดีหรือผู้บังคับบัญชา
- หัวตารางซ้ำทุกหน้า ช่องลงนามไม่ถูกตัดข้ามหน้า
- CSV ใส่ UTF-8 BOM และป้องกัน formula injection (ค่าที่ขึ้นต้นด้วย = + - @)
