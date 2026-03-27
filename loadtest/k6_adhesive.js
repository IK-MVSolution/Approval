import http from "k6/http";
import { check, sleep } from "k6";
import {
  STATUS_200,
  STATUS_200_OR_400,
  STATUS_201,
  STATUS_201_OR_400,
  requestParams,
  resolveBaseUrl,
  safeJson,
} from "./k6_common.js";

const BASE_URL = resolveBaseUrl();
const OPERATOR_NAME = __ENV.OPERATOR_NAME || "K6 Operator";
const ADMIN_EMAIL = __ENV.ADMIN_EMAIL || "admin@company.com";
const ADMIN_PASSWORD = __ENV.ADMIN_PASSWORD || "123456";

const LOGIN_RATE = parseFloat(__ENV.LOGIN_RATE || "0.00");
const DEPOSIT_RATE = parseFloat(__ENV.DEPOSIT_RATE || "0.10");
const WITHDRAW_RATE = parseFloat(__ENV.WITHDRAW_RATE || "0.15");
const USE_RATE = parseFloat(__ENV.USE_RATE || "0.10");
const DISPOSE_RATE = parseFloat(__ENV.DISPOSE_RATE || "0.05");

export const options = {
  vus: Number(__ENV.VUS || 30),
  duration: __ENV.DURATION || "2m",
  thresholds: {
    http_req_failed: ["rate<0.05"],
    http_req_duration: ["p(95)<3000"],
    "http_req_failed{name:adhesive_dashboard}": ["rate<0.05"],
    "http_req_failed{name:adhesive_master_options}": ["rate<0.05"],
    "http_req_failed{name:adhesive_stock}": ["rate<0.05"],
    "http_req_failed{name:adhesive_records_list}": ["rate<0.05"],
    "http_req_failed{name:adhesive_records_summary}": ["rate<0.05"],
    "http_req_failed{name:adhesive_expiring_soon}": ["rate<0.05"],
  },
};

function namedParams(name, expectedStatuses) {
  return requestParams({
    tags: { name },
    expectedStatuses,
  });
}

function getAndCheck(url, name, label) {
  const res = http.get(url, namedParams(name, STATUS_200));
  check(res, { [`${label} 200`]: (r) => r.status === 200 });
  return res;
}

function login(email, password) {
  const res = http.post(
    `${BASE_URL}/api/auth/login`,
    JSON.stringify({ email, password }),
    namedParams("adhesive_login", STATUS_200)
  );
  const ok = check(res, { "login 200": (r) => r.status === 200 });
  if (!ok) return null;
  const body = safeJson(res);
  return body && body.token ? body.token : null;
}

// ─── Browse (read-heavy, ทำบ่อยที่สุด) ─────────────────────────

function browseDashboard() {
  getAndCheck(
    `${BASE_URL}/api/adhesive/dashboard?limit=50`,
    "adhesive_dashboard",
    "dashboard"
  );
  getAndCheck(
    `${BASE_URL}/api/adhesive/master-options`,
    "adhesive_master_options",
    "master options"
  );
  getAndCheck(`${BASE_URL}/api/adhesive/stock`, "adhesive_stock", "stock");
  getAndCheck(
    `${BASE_URL}/api/adhesive/records?limit=50`,
    "adhesive_records_list",
    "records list"
  );
  getAndCheck(
    `${BASE_URL}/api/adhesive/records/summary`,
    "adhesive_records_summary",
    "records summary"
  );
  getAndCheck(
    `${BASE_URL}/api/adhesive/records/expiring-soon?hours=24&limit=10`,
    "adhesive_expiring_soon",
    "expiring soon"
  );
}

// ─── Deposit (ฝากเข้าตู้แช่) ────────────────────────────────────

function depositFlow() {
  const now = new Date();
  const expire = new Date(now.getTime() + 48 * 3600 * 1000);
  const payload = {
    freezerNo: Math.floor(Math.random() * 5) + 1,
    adhesiveType: ["TypeA", "TypeB", "TypeC"][Math.floor(Math.random() * 3)],
    batchNo: `BATCH-K6-${__VU}-${__ITER}`,
    adhesiveCc: "100cc",
    qty: Math.floor(Math.random() * 10) + 1,
    receivedDatetime: now.toISOString().slice(0, 19),
    expireDatetime: expire.toISOString().slice(0, 19),
    operatorName: OPERATOR_NAME,
    remark: "k6 load test deposit",
  };

  const res = http.post(
    `${BASE_URL}/api/adhesive/deposits`,
    JSON.stringify(payload),
    namedParams("adhesive_deposit", STATUS_201)
  );
  check(res, {
    "deposit 201": (r) => r.status === 201,
    "deposit has recordId": (r) => {
      const body = safeJson(r);
      return !!(body && body.recordId);
    },
  });
}

// ─── Withdraw (เบิกออก) ─────────────────────────────────────────

function withdrawFlow() {
  const stockRes = http.get(
    `${BASE_URL}/api/adhesive/stock`,
    namedParams("adhesive_stock", STATUS_200)
  );
  if (stockRes.status !== 200) return;

  const stocks = safeJson(stockRes);
  if (!Array.isArray(stocks) || stocks.length === 0) return;

  const available = stocks.filter((s) => (s.qtyAvailable || 0) > 0);
  if (available.length === 0) return;

  const stock = available[Math.floor(Math.random() * available.length)];

  const payload = {
    stockId: stock.id,
    freezerNo: stock.freezerNo,
    adhesiveType: stock.adhesiveType,
    batchNo: stock.batchNo,
    adhesiveCc: stock.adhesiveCc,
    withdrawQty: 1,
    lineNo: `LINE-${Math.floor(Math.random() * 10) + 1}`,
    operatorName: OPERATOR_NAME,
    reason: "k6 load test withdraw",
    issueDatetime: new Date().toISOString().slice(0, 19),
  };

  const res = http.post(
    `${BASE_URL}/api/adhesive/records`,
    JSON.stringify(payload),
    namedParams("adhesive_withdraw_record", STATUS_201_OR_400)
  );
  check(res, {
    "withdraw 201 or 400(no stock)": (r) =>
      r.status === 201 || r.status === 400,
  });

  if (res.status === 201) {
    const record = safeJson(res);
    return (record && record.id) || null;
  }
  return null;
}

// ─── Use (กดใช้งาน) ─────────────────────────────────────────────

function useFlow() {
  const listRes = http.get(
    `${BASE_URL}/api/adhesive/records?status=ready&limit=20`,
    namedParams("adhesive_ready_records", STATUS_200)
  );
  if (listRes.status !== 200) return;

  const records = safeJson(listRes);
  if (!Array.isArray(records) || records.length === 0) return;

  const record = records[Math.floor(Math.random() * records.length)];

  const res = http.patch(
    `${BASE_URL}/api/adhesive/records/${record.id}/using`,
    JSON.stringify({
      useDatetime: new Date().toISOString().slice(0, 19),
      nozzles: [{ slot: 1, lot: "K6-LOT", nozzle: "NZ-001" }],
    }),
    namedParams("adhesive_use_record", STATUS_200_OR_400)
  );
  check(res, {
    "use 200 or 400": (r) => r.status === 200 || r.status === 400,
  });
}

// ─── Dispose (ทิ้ง) ─────────────────────────────────────────────

function disposeFlow() {
  const listRes = http.get(
    `${BASE_URL}/api/adhesive/records?status=using&limit=20`,
    namedParams("adhesive_using_records", STATUS_200)
  );
  if (listRes.status !== 200) return;

  const records = safeJson(listRes);
  if (!Array.isArray(records) || records.length === 0) return;

  const record = records[Math.floor(Math.random() * records.length)];

  const res = http.patch(
    `${BASE_URL}/api/adhesive/records/${record.id}/dispose`,
    JSON.stringify({
      disposeDatetime: new Date().toISOString().slice(0, 19),
    }),
    namedParams("adhesive_dispose_record", STATUS_200_OR_400)
  );
  check(res, {
    "dispose 200 or 400": (r) => r.status === 200 || r.status === 400,
  });
}

// ─── Main ───────────────────────────────────────────────────────

export default function () {
  const roll = Math.random();
  let cumulative = 0;

  cumulative += LOGIN_RATE;
  if (roll < cumulative) {
    login(ADMIN_EMAIL, ADMIN_PASSWORD);
    sleep(1 + Math.random());
    return;
  }

  cumulative += DEPOSIT_RATE;
  if (roll < cumulative) {
    depositFlow();
    sleep(1 + Math.random() * 2);
    return;
  }

  cumulative += WITHDRAW_RATE;
  if (roll < cumulative) {
    withdrawFlow();
    sleep(1 + Math.random() * 2);
    return;
  }

  cumulative += USE_RATE;
  if (roll < cumulative) {
    useFlow();
    sleep(1 + Math.random() * 2);
    return;
  }

  cumulative += DISPOSE_RATE;
  if (roll < cumulative) {
    disposeFlow();
    sleep(1 + Math.random() * 2);
    return;
  }

  // Default: browse dashboard (ทำบ่อยที่สุด ~55%)
  browseDashboard();
  sleep(2 + Math.random() * 3);
}
