# ระบบติดตามสถานะงานและรายงานผลการปฏิบัติงาน
สำนักงานคณบดี คณะครุศาสตร์ มหาวิทยาลัยราชภัฏเทพสตรี

เว็บแอปพลิเคชันสำหรับติดตามความคืบหน้าของงาน มอบหมายงาน บริหารจัดการบุคลากร และออกรายงานผลการปฏิบัติงาน (Print A4 / PDF และ CSV) แบบ Real-time โดยบังคับใช้สิทธิ์ที่ระดับฐานข้อมูลด้วย Row Level Security (RLS)

- **คู่มือวิธีการใช้งานสำหรับบุคลากร:** [docs/USER_GUIDE.md](docs/USER_GUIDE.md)
- **URL ระบบ (หลังเปิด GitHub Pages):** `https://nhght-bot.github.io/SafeHouse/`

---

## 1. สถาปัตยกรรมและเทคโนโลยี

| ส่วนประกอบ | เทคโนโลยี |
|---|---|
| Frontend | Vite + React 19 + TypeScript + Tailwind CSS v4 (ฟอนต์ Sarabun) |
| Routing | `HashRouter` (ป้องกัน 404 บน GitHub Pages, `base: '/SafeHouse/'`) |
| Backend | Supabase (PostgreSQL, Auth, RLS, Realtime, Edge Functions) |
| CI/CD & Hosting | GitHub Actions + GitHub Pages |

### ตารางสิทธิ์การใช้งาน (บังคับที่ฐานข้อมูล RLS)

| การกระทำ | `SUPER_ADMIN` (ผู้ดูแลระบบสูงสุด) | `EXECUTIVE` (ผู้บริหาร) | `OFFICE_HEAD` (หัวหน้าสำนักงานฯ) | `STAFF` (บุคลากร) |
|---|---|---|---|---|
| ดูรายการงาน | ทั้งหมด | ทั้งหมด | ทั้งหมด | เฉพาะของตน |
| ดูข้อมูลบุคลากร | ทั้งหมด | ทั้งหมด | ทั้งหมด | เฉพาะของตน |
| เพิ่ม/แก้ไข/ลบงาน | ได้ทุกคน | ได้ทุกคน | เฉพาะ `OFFICE_HEAD` และ `STAFF` (ห้าม `EXECUTIVE`/`SUPER_ADMIN`) | ไม่ได้ |
| แก้ไข progress / status / note | ได้ทุกงาน | ได้ทุกงาน | เฉพาะ `OFFICE_HEAD` และ `STAFF` | เฉพาะงานของตน (ผ่าน RPC `update_my_task`) |
| แจ้งเตือนตรวจสอบงาน | กดส่งแจ้งผู้บริหารตรวจ | รับและกดรับทราบ (In-App + อีเมล/LINE) | กดส่งแจ้งผู้บริหารตรวจ | แจ้งอัตโนมัติเมื่อเปลี่ยนเป็น `DONE` / `BLOCKED` |
| จัดการบัญชีบุคลากร | ได้ทุกบทบาท (ผ่าน Edge Function) | ไม่ได้ | ได้ (ห้าม `SUPER_ADMIN`) | ไม่ได้ |
| ดูประวัติการใช้งาน (`activity_logs`) | ได้ | ไม่ได้ | ได้ | ไม่ได้ |
| ส่งออกรายงาน (A4 / CSV) | ภาพรวม / รายบุคคล | ภาพรวม / รายบุคคล | ภาพรวม / รายบุคคล | เฉพาะของตน |

> **หมายเหตุ:** บัญชี `SUPER_ADMIN` จะถูกซ่อนและ **ไม่นับรวม** ในเกจภาพรวม กราฟเปรียบเทียบ การ์ดรายบุคคล และรายงาน KPI ของสำนักงาน (เพิ่มบัญชีผ่าน `STAFF_JSON` ด้วย `"role": "SUPER_ADMIN"` ดูตัวอย่างใน `seed/staff.example.json`)

> **มาตรการความปลอดภัยสำคัญ:**
> - ปิดการสมัครสมาชิกเอง (Public Sign-up)
> - บังคับเปลี่ยนรหัสผ่านครั้งแรกที่ระดับฐานข้อมูล (`must_change_password = true` บล็อกการเข้าถึงข้อมูลจนกว่าจะเปลี่ยนผ่าน Edge Function `change-password`)
> - Frontend ใช้เฉพาะ `VITE_SUPABASE_URL` และ `VITE_SUPABASE_PUBLISHABLE_KEY` ห้ามใส่ `secret`/`service_role` key ในฝั่งหน้าบ้านหรือ repository

---

## 2. การติดตั้งและรันในเครื่องพัฒนา (Local Development)

### สิ่งที่ต้องมี
- Node.js 22 ขึ้นไป
- Docker (สำหรับรันเทสต์สิทธิ์ RLS ใน sandbox Postgres 16)

### ขั้นตอน
```bash
# 1. ติดตั้งแพ็กเกจ
npm install

# 2. คัดลอกไฟล์ตัวอย่าง environment (ห้าม commit .env.local)
cp .env.example .env.local
```
แก้ไข `.env.local` โดยใส่เฉพาะค่าฝั่ง Frontend:
```env
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

```bash
# 3. รันเซิร์ฟเวอร์พัฒนา
npm run dev

# 4. ตรวจสอบ Type, Build และรันชุดทดสอบ
npm run typecheck
npm run test:metrics
npm run test:reports
npm run build
```

การทดสอบสิทธิ์ RLS ใน Postgres sandbox (ต้องเปิด Docker):
```bash
docker run -d --name safehouse-pg-test -e POSTGRES_PASSWORD=postgres postgres:16-alpine
npm run test:rls
docker rm -f safehouse-pg-test
```

> ในโหมด `npm run dev` สามารถเปิดดูตัวอย่าง UI ด้วยข้อมูลสมมติได้ที่ `#/preview/dashboard`, `#/preview/my-tasks` และ `#/preview/reports` (โค้ดตัวอย่างเหล่านี้จะถูกตัดออกจาก production build อัตโนมัติ)

---

## 3. การ Deploy ระบบจริง (Supabase + GitHub Pages)

### 3.1 ตั้งค่าใน Supabase
1. สร้างโปรเจกต์ Supabase
2. ไปที่ **Authentication > Providers / Settings** และตรวจสอบว่า **ปิดการสมัครสมาชิกเอง (`Allow new users to sign up = OFF`)**
3. คัดลอก **Project URL**, **Publishable key (`sb_publishable_...`)** และ **Secret key (`sb_secret_...`)** จาก **Project Settings > API Keys**
4. สร้าง **Personal Access Token (`sbp_...`)** ที่ `supabase.com/dashboard/account/tokens` (ให้สิทธิ์ Database Read/Write, Edge Functions Read/Write และ Projects Read)

### 3.2 ตั้งค่า GitHub Secrets และ Variables
ไปที่ repository > **Settings > Secrets and variables > Actions**

**แท็บ Secrets (ใช้เฉพาะใน GitHub Actions — ห้ามเผยแพร่):**
- `SUPABASE_URL`: `https://<project-ref>.supabase.co`
- `SUPABASE_SECRET_KEY`: คีย์ลับ `sb_secret_...`
- `SUPABASE_ACCESS_TOKEN`: Personal Access Token `sbp_...`
- `SUPABASE_DB_PASSWORD`: รหัสผ่านฐานข้อมูล PostgreSQL ของโปรเจกต์
- `STAFF_JSON`: ข้อมูลบุคลากรในรูปแบบ JSON Array (ดูตัวอย่างใน `seed/staff.example.json` ต้องมี `temp_password` ไม่ซ้ำกันทุกคน — ห้าม commit ไฟล์จริงขึ้น repo)

**แท็บ Variables (ค่าฝั่ง Frontend ที่เปิดเผยได้):**
- `VITE_SUPABASE_URL`: `https://<project-ref>.supabase.co`
- `VITE_SUPABASE_PUBLISHABLE_KEY`: คีย์ `sb_publishable_...`

### 3.3 เปิดใช้งาน GitHub Pages
1. ไปที่ **Settings > Pages**
2. หัวข้อ **Build and deployment > Source** เลือก **GitHub Actions**

### 3.4 รัน Workflows
1. **สร้างโครงสร้างฐานข้อมูล, Deploy Edge Functions และ Seed ข้อมูลเริ่มต้น:**
   - แท็บ **Actions > Supabase Operations (Migrate, Functions, Seed) > Run workflow** (branch `main`)
   - เลือก `run_migrations: true`, `deploy_functions: true`, `run_seed: true` (เฉพาะครั้งแรกหรือเมื่อเพิ่มบุคลากรผ่าน `STAFF_JSON`)
2. **Build และ Deploy เว็บไซต์:**
   - ระบบจะรัน **Deploy to GitHub Pages** อัตโนมัติทุกครั้งที่ merge/push เข้า `main` (หรือกด `Run workflow` เองได้)
3. **ทดสอบสิทธิ์บนโปรเจกต์ Supabase จริง:**
   - แท็บ **Actions > Verify Live RLS Permissions > Run workflow** (branch `main`)
   - สคริปต์จะสร้างบัญชีทดสอบชั่วคราว 3 บทบาท ทดสอบการอนุญาต/ปฏิเสธทั้งหมด และลบทิ้งอัตโนมัติหลังจบทดสอบ

### 3.5 การตั้งค่าแจ้งเตือนภายนอก (ทางเลือก — อีเมลและ LINE)
ระบบแจ้งเตือนกระดิ่งภายในเว็บ (Real-time) ทำงานได้ทันทีโดยไม่ต้องตั้งค่าเพิ่มเติม หากต้องการให้ส่ง **อีเมล** และ/หรือ **LINE** เพิ่มเติม ให้ไปที่ **Supabase Dashboard > Edge Functions > Secrets** แล้วเพิ่มค่าต่อไปนี้ (หากไม่ตั้งค่า ระบบในเว็บจะยังคงทำงานได้ตามปกติ):

- **อีเมลผ่าน Resend API:**
  - `RESEND_API_KEY`: API Key จาก Resend
  - `NOTIFY_FROM_EMAIL`: อีเมลผู้ส่งที่ยืนยันโดเมนแล้ว เช่น `SafeHouse <noreply@example.org>`
  - `APP_URL`: URL หน้าเว็บ เช่น `https://nhght-bot.github.io/SafeHouse` *(ใช้สร้างลิงก์เปิดดูงาน)*
- **LINE ผ่าน LINE Messaging API (Push Message):** *(LINE Notify ปิดให้บริการแล้ว)*
  - `LINE_CHANNEL_ACCESS_TOKEN`: Channel Access Token (long-lived) ของ Messaging API Channel
  - `LINE_EXECUTIVE_TO`: LINE User ID หรือ Group ID ผู้รับ *(คั่นด้วยเครื่องหมายจุลภาค `,` หากมีหลายคน)*

---

## 4. การสำรองและกู้คืนข้อมูล (Backup & Restore)

### 4.1 การสำรองข้อมูล
- **ผ่าน Supabase Dashboard:** ไปที่ **Database > Backups** เพื่อดูการสำรองอัตโนมัติ (ตามแพ็กเกจ) หรือดาวน์โหลดไฟล์สำรอง
- **ผ่าน Supabase CLI (เครื่องผู้ดูแลระบบที่ปลอดภัย):**
  ```bash
  supabase login
  supabase link --project-ref <project-ref>
  supabase db dump -f backup-schema.sql --remote
  supabase db dump --data-only -f backup-data.sql --remote
  ```
  > **คำเตือน:** ไฟล์สำรองข้อมูลมีข้อมูลส่วนบุคคลของบุคลากร ห้ามอัปโหลดขึ้น GitHub หรือพื้นที่สาธารณะ ให้จัดเก็บแบบเข้ารหัสในพื้นที่ปลอดภัยของหน่วยงานเท่านั้น

### 4.2 การกู้คืนข้อมูล
1. หากกู้คืนทั้งฐานข้อมูลบน Supabase แนะนำให้ใช้ฟีเจอร์ **Restore** ใน **Database > Backups** ของ Supabase Dashboard
2. หากกู้คืนจากไฟล์ `.sql` ไปยังโปรเจกต์ใหม่:
   - รัน migrations ทั้งหมดใน `supabase/migrations/` ก่อน (`supabase db push --yes --remote`)
   - นำเข้าข้อมูลด้วย `psql "$DB_URL" -f backup-data.sql` โดยตรวจสอบลำดับตาราง (`staff` → `tasks` → `activity_logs` → `task_notifications`)
   - ตรวจสอบความถูกต้องของบัญชีใน `auth.users` และ `staff.auth_user_id`

---

## 5. คู่มือส่งต่อผู้ดูแลระบบ (Handover Checklist)

เมื่อส่งต่อหน้าที่ผู้ดูแลระบบให้บุคลากรท่านใหม่ กรุณาดำเนินการตามรายการนี้ครบทุกข้อ:

- [ ] เพิ่มผู้ดูแลคนใหม่เป็น Collaborator / Owner ใน GitHub repository และสมาชิกองค์กรใน Supabase
- [ ] **หมุนเวียน (Rotate) ค่าความลับทั้งหมด** หลังจากผู้ดูแลเดิมออกจากระบบ:
  - [ ] สร้าง **Supabase Access Token (`sbp_...`)** ใหม่ แล้วลบอันเดิม → อัปเดต `SUPABASE_ACCESS_TOKEN` ใน GitHub Secrets
  - [ ] สร้าง **Secret key (`sb_secret_...`)** ใหม่ → อัปเดต `SUPABASE_SECRET_KEY` ใน GitHub Secrets → ปิดใช้งานคีย์เก่า
  - [ ] รีเซ็ต **Database Password** → อัปเดต `SUPABASE_DB_PASSWORD` ใน GitHub Secrets
- [ ] ตรวจสอบ **Supabase > Advisors > Security Advisor** ว่าไม่มีข้อผิดพลาดระดับ `ERROR`
- [ ] ตรวจสอบ **Authentication > Settings** ว่า **Public Sign-up ยังปิดอยู่**
- [ ] รัน Workflow **Verify Live RLS Permissions** และยืนยันว่าผ่านทุกข้อ
- [ ] ส่งมอบบัญชี `OFFICE_HEAD` ที่ใช้งานจริงอย่างปลอดภัย (เปลี่ยนรหัสผ่านทันทีหลังรับมอบ)
- [ ] ส่งมอบเอกสารคู่มือการใช้งาน [docs/USER_GUIDE.md](docs/USER_GUIDE.md) และแหล่งเก็บไฟล์สำรองข้อมูลของหน่วยงาน

---

## โครงสร้างโฟลเดอร์หลัก

```text
SafeHouse/
├── .github/workflows/
│   ├── deploy-pages.yml         # Build, security scan และ Deploy GitHub Pages
│   ├── supabase-ops.yml         # รัน migration, deploy Edge Functions และ seed
│   └── verify-live-rls.yml      # ทดสอบสิทธิ์ RLS กับโปรเจกต์ Supabase จริง
├── docs/
│   └── USER_GUIDE.md            # คู่มือวิธีการใช้งานภาษาไทยสำหรับทุกบทบาท
├── seed/
│   └── staff.example.json       # ตัวอย่างโครงสร้างข้อมูลบุคลากร (ข้อมูลสมมติ)
├── supabase/
│   ├── migrations/              # SQL schema, constraints, triggers, RLS, grants, Realtime
│   ├── functions/
│   │   ├── change-password/     # Edge Function เปลี่ยนรหัสผ่านและปลดล็อกครั้งแรก
│   │   ├── notify-executives/   # Edge Function แจ้งเตือนผู้บริหาร (In-App + อีเมล/LINE)
│   │   └── staff-admin/         # Edge Function จัดการบัญชีบุคลากร (เฉพาะ OFFICE_HEAD)
│   └── seed/seed.mjs            # สคริปต์ seed แบบ idempotent (ไม่ log PII/secret)
├── src/                         # โค้ด Frontend (React + TypeScript + Tailwind)
└── tests/                       # Unit tests, sandbox RLS test และ live RLS verifier
```
