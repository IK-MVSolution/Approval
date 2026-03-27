import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { MEASUREMENT_REQUESTS, MEASUREMENT_STATUS_META, MEASUREMENT_SUMMARY, thStyle, tdStyle } from "../dashboardConstants";
import http from "../../../api/http";

// ตามภาพที่ลูกค้าส่งมา 100%
const STATUS_OPTIONS = [
  { value: "all", label: "ทั้งหมด" },
  { value: "pending", label: "Pending" },
  { value: "receive", label: "Receive" },
  { value: "return", label: "Return" },
  { value: "closed", label: "Closed" },
];

const JUDGMENT_OPTIONS = [
  { value: "", label: "ทั้งหมด" },
  { value: "ป้ายแดง", label: "ป้ายแดง" },
  { value: "ป้ายเหลือง", label: "ป้ายเหลือง" },
  { value: "ป้ายเขียว", label: "ป้ายเขียว" },
];

const judgmentBg = (value) => {
  if (!value) return undefined;
  const v = String(value).trim();
  if (v === "ป้ายเขียว") return "rgba(34, 197, 94, 0.2)";
  if (v === "ป้ายเหลือง") return "rgba(234, 179, 8, 0.2)";
  if (v === "ป้ายแดง") return "rgba(239, 68, 68, 0.2)";
  return undefined;
};

const formatDateShort = (value) => {
  if (!value) return "-";
  try {
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return value;
    return d.toLocaleDateString("en-GB", { day: "numeric", month: "numeric", year: "2-digit" });
  } catch {
    return value;
  }
};

const MeasurementSection = ({ isActive, userRole }) => {
  const [statusFilter, setStatusFilter] = useState("all");
  const [lineNoFilter, setLineNoFilter] = useState("");
  const [measurementParamFilter, setMeasurementParamFilter] = useState("");
  const [judgmentFilter, setJudgmentFilter] = useState("");
  const [summary, setSummary] = useState(MEASUREMENT_SUMMARY);
  const [requests, setRequests] = useState(MEASUREMENT_REQUESTS);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!userRole) return;
    const normalized = (userRole || "").toLowerCase().trim().replace(/\s+/g, "_");
    if (["qa_manager", "qa_mgr", "requester"].includes(normalized)) setStatusFilter("all");
    else if (["qa", "qa_staff", "qa_head", "tp_line", "store"].includes(normalized)) setStatusFilter("pending");
    else setStatusFilter("all");
  }, [userRole]);

  const loadData = () => {
    setLoading(true);
    setError("");
    http
      .get("/measurement/dashboard?limit=300")
      .then((data) => {
        setSummary({
          total: Number(data?.summary?.total) || 0,
          pending: Number(data?.summary?.pending) || Number(data?.summary?.submitted) || 0,
          receive: Number(data?.summary?.receive) || Number(data?.summary?.qa_in_progress) || 0,
          return: Number(data?.summary?.return) || Number(data?.summary?.qa_completed) || 0,
          closed: Number(data?.summary?.closed) || 0,
        });
        setRequests(Array.isArray(data?.requests) ? data.requests : MEASUREMENT_REQUESTS);
      })
      .catch((err) => {
        console.warn("Measurement dashboard", err);
        setError("ไม่สามารถโหลดข้อมูล Measurement ได้");
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, []);

  const filteredRequests = useMemo(() => {
    const line = (lineNoFilter || "").trim().toLowerCase();
    const param = (measurementParamFilter || "").trim().toLowerCase();
    const judgment = (judgmentFilter || "").trim();
    return requests.filter((request) => {
      if (statusFilter !== "all" && request.status !== statusFilter) return false;
      if (line && !String(request.lineNo || request.line || "").toLowerCase().includes(line)) return false;
      const paramStr = Array.isArray(request.measurementParameters)
        ? (request.measurementParameters || []).join(" ")
        : String(request.measurementParameters || "");
      if (param && !paramStr.toLowerCase().includes(param)) return false;
      if (judgment && (request.judgmentData || "").trim() !== judgment) return false;
      return true;
    });
  }, [requests, statusFilter, lineNoFilter, measurementParamFilter, judgmentFilter]);

  if (!isActive) return null;

  const boxStyle = {
    minWidth: "120px",
    background: "#fff",
    border: "1px solid #E5E7EB",
    borderRadius: "10px",
    padding: "16px 20px",
    boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
  };
  const filterRowStyle = {
    display: "flex",
    flexWrap: "wrap",
    gap: "12px",
    alignItems: "flex-end",
  };
  const fieldStyle = { display: "flex", flexDirection: "column", gap: "4px" };
  const inputStyle = {
    padding: "8px 12px",
    border: "1px solid #d1d5db",
    borderRadius: "6px",
    fontSize: "14px",
    minWidth: "100px",
  };
  const labelStyle = { fontSize: "12px", color: "#64748b", fontWeight: 500 };
  const cardStyle = {
    background: "#fff",
    border: "1px solid #E5E7EB",
    borderRadius: "10px",
    padding: "20px",
    marginBottom: "20px",
    boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
  };

  return (
    <>
      {error && (
        <div style={{ marginBottom: 16, padding: 12, borderLeft: "4px solid #c62828", background: "#fef2f2", color: "#c62828" }}>
          <strong>เกิดข้อผิดพลาด:</strong> {error}
        </div>
      )}

      {/* ตามภาพลูกค้า: ข้อความ + สถานะ 3 กล่อง เท่านั้น */}
      <p style={{ marginBottom: 12, fontSize: 13, color: "#64748b" }}>
        Status ของเอกสารทั้งหมด (ไม่รวม Closed)
      </p>
      <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginBottom: 24 }}>
        <div style={boxStyle}>
          <div style={{ fontSize: 12, color: "#64748b", marginBottom: 4 }}>Pending</div>
          <div style={{ fontSize: 28, fontWeight: 700, color: "#b45309" }}>{summary.pending}</div>
        </div>
        <div style={boxStyle}>
          <div style={{ fontSize: 12, color: "#64748b", marginBottom: 4 }}>Receive</div>
          <div style={{ fontSize: 28, fontWeight: 700, color: "#1d4ed8" }}>{summary.receive}</div>
        </div>
        <div style={boxStyle}>
          <div style={{ fontSize: 12, color: "#64748b", marginBottom: 4 }}>Return</div>
          <div style={{ fontSize: 28, fontWeight: 700, color: "#7c3aed" }}>{summary.return}</div>
        </div>
      </div>

      {/* ตามภาพลูกค้า: Status, Line no., Measurement parameter, Judgement DATA + ปุ่ม Search (ไม่มีช่อง Search แยก) */}
      <div style={cardStyle}>
        <div style={filterRowStyle}>
          <div style={fieldStyle}>
            <label style={labelStyle}>Status</label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              style={{ ...inputStyle, minWidth: 120 }}
            >
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </div>
          <div style={fieldStyle}>
            <label style={labelStyle}>Line no.</label>
            <input
              type="text"
              value={lineNoFilter}
              onChange={(e) => setLineNoFilter(e.target.value)}
              style={inputStyle}
            />
          </div>
          <div style={fieldStyle}>
            <label style={labelStyle}>Measurement parameter</label>
            <input
              type="text"
              value={measurementParamFilter}
              onChange={(e) => setMeasurementParamFilter(e.target.value)}
              style={{ ...inputStyle, minWidth: 160 }}
            />
          </div>
          <div style={fieldStyle}>
            <label style={labelStyle}>Judgement DATA</label>
            <select
              value={judgmentFilter}
              onChange={(e) => setJudgmentFilter(e.target.value)}
              style={{ ...inputStyle, minWidth: 120 }}
            >
              {JUDGMENT_OPTIONS.map((opt) => (
                <option key={opt.value || "all"} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            style={{
              padding: "8px 20px",
              background: "#2563eb",
              color: "#fff",
              border: "none",
              borderRadius: "6px",
              fontSize: 14,
              fontWeight: 600,
              cursor: loading ? "not-allowed" : "pointer",
              opacity: loading ? 0.7 : 1,
            }}
          >
            Search
          </button>
        </div>
        <p style={{ marginTop: 12, fontSize: 12, color: "#64748b" }}>
          กดดูรายละเอียดอื่นๆ ของเอกสารได้ที่ปุ่ม Detail
        </p>
      </div>

      {/* ตารางตามภาพลูกค้า */}
      <div style={cardStyle}>
        <h2 style={{ margin: "0 0 16px", fontSize: 18, fontWeight: 600, color: "#1e293b", textAlign: "center" }}>
          Measurement Requests
        </h2>
        <div style={{ overflowX: "auto" }}>
          <table className="dashboard-table" style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr>
                <th style={thStyle}>Document no.</th>
                <th style={thStyle}>Line no.</th>
                <th style={thStyle}>Lot no.</th>
                <th style={thStyle}>Process</th>
                <th style={thStyle}>Measurement parameter</th>
                <th style={thStyle}>Requested date</th>
                <th style={thStyle}>Judgement DATA</th>
                <th style={thStyle}>Last Status</th>
                <th style={thStyle}>Last Update</th>
                <th style={thStyle}>Detail</th>
              </tr>
            </thead>
            <tbody>
              {filteredRequests.length === 0 ? (
                <tr>
                  <td style={tdStyle} colSpan={10} align="center">
                    {loading ? "กำลังโหลด..." : "ไม่มีข้อมูล"}
                  </td>
                </tr>
              ) : (
                filteredRequests.map((request) => (
                  <tr key={request.id}>
                    <td style={tdStyle}>{request.docNo || request.requestNo || "-"}</td>
                    <td style={tdStyle}>{request.lineNo || request.line || "-"}</td>
                    <td style={tdStyle}>{request.lotNumber || "-"}</td>
                    <td style={tdStyle}>{request.process || "-"}</td>
                    <td style={tdStyle}>
                      {Array.isArray(request.measurementParameters)
                        ? (request.measurementParameters || []).join(", ") || "-"
                        : String(request.measurementParameters ?? "-")}
                    </td>
                    <td style={tdStyle}>{formatDateShort(request.createdAt)}</td>
                    <td style={{ ...tdStyle, backgroundColor: judgmentBg(request.judgmentData) }}>
                      {request.judgmentData || "-"}
                    </td>
                    <td style={tdStyle}>
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          padding: "4px 10px",
                          borderRadius: "999px",
                          fontSize: 12,
                          fontWeight: 600,
                          color: MEASUREMENT_STATUS_META[request.status]?.fg || "#475569",
                          background: MEASUREMENT_STATUS_META[request.status]?.bg || "rgba(148,163,184,0.16)",
                        }}
                      >
                        {MEASUREMENT_STATUS_META[request.status]?.label || request.status}
                      </span>
                    </td>
                    <td style={tdStyle}>{formatDateShort(request.updatedAt || request.createdAt)}</td>
                    <td style={tdStyle}>
                      <Link
                        to={`/forms/measurement-request/form?docNo=${encodeURIComponent(request.docNo || request.requestNo || "")}`}
                        style={{
                          display: "inline-block",
                          padding: "4px 10px",
                          fontSize: 12,
                          border: "1px solid #111",
                          borderRadius: 4,
                          background: "#fff",
                          color: "#111",
                          textDecoration: "none",
                        }}
                      >
                        Detail
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
};

export default MeasurementSection;
