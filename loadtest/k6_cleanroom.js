import http from "k6/http";
import { check, sleep } from "k6";
import {
  STATUS_200,
  requestParams,
  resolveBaseUrl,
  safeJson,
} from "./k6_common.js";

const BASE_URL = resolveBaseUrl();
const ADMIN_EMAIL = __ENV.ADMIN_EMAIL || "admin@company.com";
const ADMIN_PASSWORD = __ENV.ADMIN_PASSWORD || "123456";
const REQUESTER_EMAIL = __ENV.REQUESTER_EMAIL || "requester@company.com";
const REQUESTER_NAME = __ENV.REQUESTER_NAME || "Load Test Requester";
const SIGNATURE = __ENV.SIGNATURE || "loadtest-signature";

const LOGIN_RATE = parseFloat(__ENV.LOGIN_RATE || "0.00");
const SUBMIT_RATE = parseFloat(__ENV.SUBMIT_RATE || "0.15");
const APPROVE_RATE = parseFloat(__ENV.APPROVE_RATE || "0.05");

export const options = {
  vus: Number(__ENV.VUS || 20),
  duration: __ENV.DURATION || "1m",
  thresholds: {
    http_req_failed: ["rate<0.05"],
    http_req_duration: ["p(95)<2000"],
  },
};

let adminToken = (__ENV.ADMIN_TOKEN || "").trim() || null;

function login(email, password) {
  const payload = JSON.stringify({ email, password });
  const res = http.post(
    `${BASE_URL}/api/auth/login`,
    payload,
    requestParams({ expectedStatuses: STATUS_200 })
  );
  const ok = check(res, {
    "login status 200": (r) => r.status === 200,
  });
  if (!ok) {
    return null;
  }
  const body = safeJson(res);
  return body && body.token ? body.token : null;
}

function getAdminToken() {
  if (adminToken) {
    return adminToken;
  }
  adminToken = login(ADMIN_EMAIL, ADMIN_PASSWORD);
  return adminToken;
}

function nextDocNo() {
  const res = http.get(
    `${BASE_URL}/api/cleanroom/next-docno`,
    requestParams({ expectedStatuses: STATUS_200 })
  );
  if (res.status !== 200) {
    return null;
  }
  const body = safeJson(res);
  return body && body.doc_no ? body.doc_no : null;
}

function fallbackDocNo() {
  const ts = Date.now();
  return `LT-${ts}-${__VU}-${__ITER}`;
}

function deriveIdFromDocNo(docNo) {
  if (!docNo) {
    return null;
  }
  const parts = docNo.split("-");
  if (parts.length < 2) {
    return null;
  }
  const num = parseInt(parts[1], 10);
  return Number.isNaN(num) ? null : num;
}

function findRecordId(docNo) {
  const res = http.get(
    `${BASE_URL}/api/cleanroom/list`,
    requestParams({ expectedStatuses: STATUS_200 })
  );
  if (res.status !== 200) {
    return null;
  }
  const records = safeJson(res);
  if (!Array.isArray(records)) {
    return null;
  }
  for (const record of records) {
    if (record && record.docNo === docNo) {
      return record.id;
    }
  }
  return null;
}

function submitCleanroom(docNo) {
  const today = new Date().toISOString().slice(0, 10);
  const payload = {
    doc_no: docNo,
    issue_date: today,
    import_date: today,
    part_name: "Load Test Part",
    part_detail: "Load test payload",
    reason: "Load test",
    location: "Factory",
    remark: "k6",
    requester_name: REQUESTER_NAME,
    requester_email: REQUESTER_EMAIL,
    sign_requester: SIGNATURE,
    status: "chief_review",
  };
  const res = http.post(
    `${BASE_URL}/api/cleanroom/submit`,
    JSON.stringify(payload),
    requestParams({ expectedStatuses: STATUS_200 })
  );
  check(res, {
    "submit status 200": (r) => r.status === 200,
  });
  return res.status === 200;
}

function runCleanroomActions(recordId, token) {
  const actions = [
    {
      action: "chief_forward",
      chief_comment: "Load test chief review",
      sign_chief: SIGNATURE,
    },
    {
      action: "manager_forward",
      mgr_comment: "Load test manager review",
      sign_mgr: SIGNATURE,
    },
    {
      action: "qa_review",
      qa_result: "Approved",
      qa_comment: "Load test qa review",
      sign_qa_staff: SIGNATURE,
    },
    {
      action: "qa_mgr_approve",
      approve_comment: "Load test qa mgr approve",
      sign_qa_mgr: SIGNATURE,
    },
  ];

  for (const payload of actions) {
    const res = http.patch(
      `${BASE_URL}/api/cleanroom/action/${recordId}`,
      JSON.stringify(payload),
      requestParams({ token, expectedStatuses: STATUS_200 })
    );
    const ok = check(res, {
      "action status 200": (r) => r.status === 200,
    });
    if (!ok) {
      return false;
    }
  }
  return true;
}

function browseFlow() {
  const params = requestParams({ expectedStatuses: STATUS_200 });
  http.get(`${BASE_URL}/api/cleanroom/dashboard?limit=6`, params);
  http.get(`${BASE_URL}/api/cleanroom/pending`, params);
  http.get(`${BASE_URL}/api/cleanroom/list`, params);
  http.get(
    `${BASE_URL}/api/notifications?email=${encodeURIComponent(
      REQUESTER_EMAIL
    )}&include_read=true&limit=20`,
    params
  );
}

function submitFlow() {
  let docNo = nextDocNo();
  if (!docNo) {
    docNo = fallbackDocNo();
  }
  const ok = submitCleanroom(docNo);
  if (!ok && docNo.startsWith("DOC-")) {
    const fallback = fallbackDocNo();
    submitCleanroom(fallback);
  }
}

function approveFlow() {
  let docNo = nextDocNo();
  if (!docNo) {
    docNo = fallbackDocNo();
  }
  const submitted = submitCleanroom(docNo);
  if (!submitted) {
    return;
  }
  const token = getAdminToken();
  if (!token) {
    return;
  }
  let recordId = deriveIdFromDocNo(docNo);
  if (!recordId) {
    recordId = findRecordId(docNo);
  }
  if (!recordId) {
    return;
  }
  runCleanroomActions(recordId, token);
}

export default function () {
  const roll = Math.random();
  if (roll < LOGIN_RATE) {
    login(ADMIN_EMAIL, ADMIN_PASSWORD);
  } else if (roll < LOGIN_RATE + APPROVE_RATE) {
    approveFlow();
  } else if (roll < LOGIN_RATE + APPROVE_RATE + SUBMIT_RATE) {
    submitFlow();
  } else {
    browseFlow();
  }

  sleep(1 + Math.random() * 2);
}
