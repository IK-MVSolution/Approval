import http from "k6/http";
import { check, sleep } from "k6";
import {
  STATUS_200,
  STATUS_201,
  requestParams,
  resolveBaseUrl,
  safeJson,
} from "./k6_common.js";

const BASE_URL = resolveBaseUrl();
const ADMIN_EMAIL = __ENV.ADMIN_EMAIL || "admin@company.com";
const ADMIN_PASSWORD = __ENV.ADMIN_PASSWORD || "123456";
const REQUESTER_EMAIL = __ENV.REQUESTER_EMAIL || "requester@company.com";
const REQUESTER_NAME = __ENV.REQUESTER_NAME || "Load Test Requester";
const REQUESTER_DEPT = __ENV.REQUESTER_DEPT || "QA";
const CUSTOMER_NAME = __ENV.CUSTOMER_NAME || "Demo Customer";
const MODEL_NAME = __ENV.MODEL_NAME || "NHK-Model";
const PART_NO = __ENV.PART_NO || "PART-001";
const SITE_NAME = __ENV.SITE_NAME || "Main Plant";

const LOGIN_RATE = parseFloat(__ENV.LOGIN_RATE || "0.00");
const SUBMIT_RATE = parseFloat(__ENV.SUBMIT_RATE || "0.2");
const APPROVE_RATE = parseFloat(__ENV.APPROVE_RATE || "0.1");
const APPROVAL_STEPS = Number(__ENV.APPROVAL_STEPS || 2);
const DOCNO_MODE = (__ENV.ICR_DOCNO_MODE || "sequential").toLowerCase();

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
    `${BASE_URL}/api/internal-change/next-docno`,
    requestParams({ expectedStatuses: STATUS_200 })
  );
  if (res.status !== 200) {
    return null;
  }
  const body = safeJson(res);
  return body && body.doc_no ? body.doc_no : null;
}

function randomDocNo() {
  const ts = Date.now();
  return `ICR-${ts}-${__VU}-${__ITER}`;
}

function createInternalChange(docNo) {
  const today = new Date().toISOString().slice(0, 10);
  const payload = {
    docNo: docNo,
    requesterName: REQUESTER_NAME,
    requesterEmail: REQUESTER_EMAIL,
    requesterDepartment: REQUESTER_DEPT,
    issueDate: today,
    modelName: MODEL_NAME,
    customerName: CUSTOMER_NAME,
    partNo: PART_NO,
    controlItems: [],
    implementedProcesses: [],
    detailOfChange: "Load test internal change detail",
    reasonOfChange: "Load test",
    applyToOtherSites: "no_need",
    jnhkApproval: "no_need",
    askForApprovedBeforeChange: false,
    implementBeforeApproved: false,
    status: "draft",
    currentStep: "draft",
    monitorRequired: false,
    siteName: SITE_NAME,
    impactedUnits: [],
    routePlan: {},
    controlRank: "c",
    customerApprovalRequired: false,
  };

  const res = http.post(
    `${BASE_URL}/api/internal-change`,
    JSON.stringify(payload),
    requestParams({ expectedStatuses: STATUS_201 })
  );
  const ok = check(res, {
    "icr create 201": (r) => r.status === 201,
  });
  if (!ok) {
    return null;
  }
  const body = safeJson(res);
  return body && body.item ? body.item : null;
}

function submitInternalChange(requestId) {
  const res = http.post(
    `${BASE_URL}/api/internal-change/${requestId}/submit`,
    null,
    requestParams({ expectedStatuses: STATUS_200 })
  );
  const ok = check(res, {
    "icr submit 200": (r) => r.status === 200,
  });
  return ok;
}

function getInternalChange(requestId) {
  const res = http.get(
    `${BASE_URL}/api/internal-change/${requestId}`,
    requestParams({ expectedStatuses: STATUS_200 })
  );
  if (res.status !== 200) {
    return null;
  }
  return safeJson(res);
}

function approveNextStep(record) {
  if (!record || !Array.isArray(record.approvals)) {
    return false;
  }
  const pending = record.approvals.find((item) => item.status === "pending");
  if (!pending) {
    return false;
  }
  const payload = {
    decision: "approve",
    comment: "Load test approval",
    actorEmail: ADMIN_EMAIL,
    actorRole: pending.assigneeRole || "qa",
  };
  const token = getAdminToken();
  if (!token) {
    return false;
  }
  const res = http.post(
    `${BASE_URL}/api/internal-change/approvals/${pending.id}/decision`,
    JSON.stringify(payload),
    requestParams({ token, expectedStatuses: STATUS_200 })
  );
  return check(res, {
    "icr approval 200": (r) => r.status === 200,
  });
}

function browseFlow() {
  const params = requestParams({ expectedStatuses: STATUS_200 });
  http.get(`${BASE_URL}/api/internal-change/dashboard?limit=6`, params);
  http.get(`${BASE_URL}/api/internal-change/health`, params);
  http.get(`${BASE_URL}/api/internal-change?include_hidden=false`, params);
  http.get(`${BASE_URL}/api/internal-change/summary`, params);
}

function submitFlow() {
  let docNo = null;
  if (DOCNO_MODE === "sequential") {
    docNo = nextDocNo();
  }
  if (!docNo) {
    docNo = randomDocNo();
  }
  const created = createInternalChange(docNo);
  if (!created || !created.id) {
    return;
  }
  submitInternalChange(created.id);
}

function approveFlow() {
  let docNo = null;
  if (DOCNO_MODE === "sequential") {
    docNo = nextDocNo();
  }
  if (!docNo) {
    docNo = randomDocNo();
  }
  const created = createInternalChange(docNo);
  if (!created || !created.id) {
    return;
  }
  if (!submitInternalChange(created.id)) {
    return;
  }
  let record = getInternalChange(created.id);
  for (let i = 0; i < APPROVAL_STEPS; i += 1) {
    const ok = approveNextStep(record);
    if (!ok) {
      break;
    }
    record = getInternalChange(created.id);
  }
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
