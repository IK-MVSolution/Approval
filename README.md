# NHK Aproval Project

## การติดตั้งและรันโปรเจค

### จุดเดียวสำหรับแก้ URL/PORT

- ใช้ไฟล์ root `.env` เป็นจุดหลักของ URL/PORT โดยเริ่มจาก `.env.example`
- ค่าที่ใช้งานบ่อย:
  - `GATEWAY_HTTP_PORT`, `GATEWAY_HTTPS_PORT`
  - `BACKEND_PUBLIC_PORT`, `FRONTEND_PUBLIC_PORT`, `FRONTEND_DEV_PORT`
  - `FRONTEND_BASE_URL`, `PUBLIC_API_URL`
  - `VITE_API_BASE_URL`, `VITE_BACKEND_PUBLIC_PORT`, `VITE_DEV_BACKEND_URL`
- หลังแก้ `.env` ให้ restart service ที่เกี่ยวข้อง (`podman compose up -d` หรือรัน dev ใหม่)

1. เปิด Terminal แล้ว cd ไปที่โฟลเดอร์โปรเจค:
```bash
cd c:\Users\marke\OneDrive\Desktop\NHK\NHK Aproval Project
```

2. ติดตั้ง dependencies:
```bash 
npm install
```

3. รันโปรเจค:
```bash
npm start
```

4. เปิดเบราว์เซอร์แล้วเข้า:
```
http://localhost:3000
```

## โครงสร้างโปรเจค

```
NHK Aproval Project/
├── frontend/
│   └── src/
│       ├── pages/
│       │   └── Dashboard.jsx     # หน้า Dashboard หลัก
│       ├── styles/
│       │   └── formhome.css      # ไฟล์ CSS 
│       └── assets/
│           └── login-illustration.png
└── README.md
```

## รันบน Ubuntu ด้วย Docker Compose + PostgreSQL

> เหมาะสำหรับเครื่อง Ubuntu/WSL ที่ลูกค้าต้องการ Backend ใช้ PostgreSQL เท่านั้น

1. **เตรียมไฟล์ environment**
   ```bash
   cp .env.example .env
   cp backend/.env.docker.example backend/.env.docker
   ```
   ปรับค่าตามสภาพแวดล้อม และอย่าลืมเก็บ SECRET_KEY/JWT/SMTP ให้ปลอดภัย

2. **สร้างและรันคอนเทนเนอร์**
   ```bash
   docker compose build
   docker compose up -d db redis          # เปิดฐานข้อมูลกับ Redis ก่อน
   docker compose run --rm backend flask db upgrade   # สร้าง schema บน PostgreSQL
   docker compose up -d                   # เปิด backend + worker + frontend
   ```
   - Backend: http://localhost:5000
   - Frontend (Nginx serve build): http://localhost:4173
   - Celery worker จะรันควบคู่เพื่อประมวลผลงาน queue (เช่น อีเมล)

3. **โฟลเดอร์ที่ผูกกับ host**
   - `backend/uploads` → `/app/uploads` (ไฟล์แนบ/ลายเซ็น)
   - `backend/doc_counter.json` → `/app/doc_counter.json` (running number)

4. **คำสั่งที่ใช้บ่อย**
   ```bash
   docker compose logs -f backend      # ดู log API
   docker compose logs -f worker       # ดู log Celery worker
   docker compose logs -f frontend     # ดู log Nginx
   docker compose stop                 # ปิดทุกบริการ
   docker compose down -v              # ปิดและลบ volume (รวม Postgres data)
   ```

## Dev (Flask + Vite) ใช้ Postgres ตลอด (ไม่ใช้ SQLite แล้ว)

1. เปิด Postgres/Redis ไว้ก่อน (ใช้ service เดิมจาก Docker Compose)
   ```bash
   # ค่า default map 5432 -> 5432 แล้ว; ถ้าชนกับ Postgres อื่นให้ตั้ง POSTGRES_PORT ไว้ก่อน
   docker compose up -d db redis
   ```
2. สร้าง `backend/.env` จาก `backend/.env.example` แล้วตั้ง `DATABASE_URL` ให้ตรงกับ PostgreSQL ที่ใช้งานอยู่ (ถ้าเปลี่ยน `POSTGRES_PORT` ให้แก้พอร์ตในค่านี้ให้ตรงกัน)
3. ครั้งแรกให้ migrate schema เข้าฐานข้อมูล
   ```bash
   cd backend
   flask db upgrade
   ```
4. รัน dev server ตามเดิม (`start_nhk_server.bat` หรือรัน `flask run` + `npm run dev`) ทุกอย่างจะชี้ Postgres เดียวกับของ Docker Compose

### Background queue (Celery)

- ระบบใช้งาน Redis + Celery สำหรับงานที่ใช้เวลานาน (อีเมล, export ฯลฯ) โดยตั้งค่าผ่าน environment
  ```env
  ENABLE_TASK_QUEUE=1
  CELERY_BROKER_URL=redis://localhost:6379/0
  CELERY_RESULT_BACKEND=redis://localhost:6379/0
  ```
- สำหรับการรันในเครื่องพัฒนา:
  ```bash
  # เปิด Redis (Docker หรือบริการอื่น)
  redis-server

  # รัน Celery worker
  cd backend
  ENABLE_TASK_QUEUE=1 CELERY_BROKER_URL=redis://localhost:6379/0 \
  CELERY_RESULT_BACKEND=redis://localhost:6379/0 \
  celery -A celery_app.celery_app worker --loglevel=info
  ```
- หากไม่เปิด queue ระบบจะ fallback ส่งงานแบบ synchronous เหมือนเดิม

> หากต้องการกลับไปรัน dev server แบบเดิม (Flask + Vite) ยังสามารถใช้ `start_nhk_server.bat` ได้เหมือนเดิม

## Single Sign-On (Azure AD / Microsoft Entra ID)

ระบบรองรับ SSO โดยใช้ Azure AD ID Token แล้วให้ backend ออก JWT ภายในเหมือนการล็อกอินแบบเดิม ดังนั้น flow และ role เดิมยังทำงานได้ครบ

### Backend Config (`backend/.env.example` -> `backend/.env`, `docker-compose.yml`, ฯลฯ)

| Variable | อธิบาย |
| --- | --- |
| `AZURE_AD_TENANT_ID` | Directory (tenant) ID ของ Microsoft Entra ID |
| `AZURE_AD_CLIENT_ID` | Application (client) ID ของ app registration |
| `AZURE_AD_ALLOWED_DOMAINS` | (เลือกใส่) คอมมาแยกรายการ domain ที่อนุญาต เช่น `nhk.co.th,nhk-int.com` |
| `AZURE_AD_AUTO_PROVISION` | `1/true` เพื่ออนุญาต auto-create user ถ้าไม่พบ email ใน DB |
| `AZURE_AD_DEFAULT_ROLE` | role เริ่มต้นเมื่อ auto-provision (เช่น `user`) |

> Local admin / service account ยังสามารถใช้ `/api/auth/login` แบบกรอกอีเมล/รหัสผ่านได้เหมือนเดิม เพราะ `password_hash` ถูกเก็บไว้ (และสามารถเป็น `NULL` สำหรับบัญชี SSO)

### Frontend Config (`frontend/.env.example` -> `frontend/.env`, build args)

| Variable | ตัวอย่าง |
| --- | --- |
| `VITE_AAD_TENANT_ID` | `xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx` |
| `VITE_AAD_CLIENT_ID` | `yyyyyyyy-yyyy-yyyy-yyyy-yyyyyyyyyyyy` |
| `VITE_AAD_REDIRECT_URI` | `https://portal.example.com/auth/callback` (ถ้าไม่ใส่ จะใช้ `<origin>/auth/callback`) |
| `VITE_AAD_SCOPES` | `openid profile email` (คั่น comma ถ้ามีหลาย scope) |
| `VITE_AAD_AUTHORITY` | ใส่เองถ้าใช้ B2C/custom authority, ไม่งั้นระบบจะประกอบจาก tenant |

Frontend จะ bootstrap `@azure/msal-browser` ถ้าค่าเหล่านี้ครบ และกดปุ่ม “Sign in with Microsoft” ได้ทันที

### API Flow

1. Frontend รับ `id_token` จาก Microsoft
2. เรียก `POST /api/auth/sso/exchange` พร้อม `{ "id_token": "<token>" }`
3. Backend ตรวจลายเซ็นผ่าน JWKS ของ Azure AD แล้วออก JWT HS256 (payload เดิม `sub/user_id/role`)
4. JWT นี้ยังใช้กับทุก endpoint / module ผ่าน header `Authorization: Bearer <token>`

## Observability & Monitoring

- Flask logger จะเขียนทั้ง stdout และไฟล์ `backend/logs/app.log` พร้อม `module_tag` จาก flow เช่น `cleanroom`, `material`. สามารถปรับระดับ log ผ่านตัวแปร `LOG_LEVEL`.
- ทุก flow หลักมี health endpoint (`/api/<module>/health`) ที่อัปเดต Prometheus gauge (`<module>_health_status` และ `<module>_queue_backlog`) เพื่อให้ Grafana/Alertmanager เชื่อมต่อได้ทันที
- ระบบเปิด `/metrics` (Prometheus exposition) ที่ backend โดยดึง counter/latency ต่อโมดูล เช่น `cleanroom_requests_total`, `material_request_latency_seconds`, `nozzle_errors_total`
- metric เหล่านี้ถูกผูกกับ retry/health UI แล้ว สามารถนำไปตั้ง alert ได้ทันที เช่นค่า `*_health_status = 0` หรือ `*_queue_backlog` สูงผิดปกติ
- ไฟล์ alert rules ตัวอย่างอยู่ที่ `deploy/monitoring/alert_rules.yml` (Prometheus) และมีคำอธิบายใน `docs/infra/phase3.md`

## Gateway / Modular Deploy

- มี Traefik gateway ให้ใช้งาน (บริการ `gateway` ใน `docker-compose.yml`) เปิดพอร์ต `8080` เพื่อนำ `/api/*` ไปยัง backend
- ค่า default ใช้ config `deploy/gateway/traefik.monolith.yml` (route ไป service `backend` เดียว). หากต้องการแยก container ต่อโมดูลให้เปลี่ยนเป็น `deploy/gateway/traefik.modular.yml`
- ใช้ profile `modular` เพื่อสปินบริการแยก (`backend-cleanroom`, `backend-material`, …):
  ```bash
  docker compose --profile modular up -d gateway backend-cleanroom backend-material ...
  ```
- รายละเอียด Flow/Alert/Gateway ดูเพิ่มที่ `docs/infra/phase3.md`

## VM HTTPS Test (Podman)

- สำหรับทดสอบบน Windows VM/Ubuntu VM โดยแยกจาก dev compose ปกติ ให้ใช้ไฟล์ `docker-compose.vm.yml`
- ขั้นตอนแบบย่อ:
  ```bash
  ./deploy/gateway/generate_self_signed_cert.sh localhost
  podman compose -f docker-compose.vm.yml up -d --build
  ```
- เปิดใช้งานที่ `https://localhost:8443`
- รายละเอียดทั้งหมดอยู่ที่ `docs/AD_VM_TEST_SETUP.md`
