import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import http from "../../../api/http";
import { getAuthItem } from "../../../utils/authStorage";

const DASHBOARD_LIMIT = 200;
const CUSTOMER_OPTIONS = ["Seagate", "WDC"];
const FILTER_STATUS_OPTIONS = [
  { value: "pending", label: "Pending" },
  { value: "sectionApproved", label: "Section approved" },
  { value: "acknowledging", label: "Acknowledging" },
  { value: "qaReviewed", label: "QA Reviewed" },
  { value: "qaApproved", label: "QA Approved" },
  { value: "qaRejected", label: "QA Rejected" },
];

const STATUS_CARDS = [
  { key: "pendingCount", label: "Pending", color: "#f59e0b", bucket: "pending" },
  { key: "sectionApprovedCount", label: "Section approved", color: "#2563eb", bucket: "sectionApproved" },
  { key: "acknowledgingCount", label: "Acknowledging", color: "#0891b2", bucket: "acknowledging" },
  { key: "qaReviewedCount", label: "QA Reviewed", color: "#7c3aed", bucket: "qaReviewed" },
  { key: "qaApprovedCount", label: "QA Approved", color: "#16a34a", bucket: "qaApproved" },
  { key: "qaRejectedCount", label: "QA Rejected", color: "#dc2626", bucket: "qaRejected" },
];

const toDisplayDate = (value) => {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
  });
};

const normalizeBucket = (row) => {
  const status = String(row?.status || "").trim().toLowerCase();
  const step = String(row?.currentStep || row?.current_step || "").trim().toLowerCase();
  if (status === "qa_approved" || status === "completed") return "qaApproved";
  if (status === "qa_rejected" || status.includes("reject")) return "qaRejected";
  if (status === "section_approved" || step === "related_ack_review") return "sectionApproved";
  if (status === "acknowledging") return "acknowledging";
  if (status === "qa_reviewed" || step === "qa_chief_review" || step === "qa_mgr_review") {
    return "qaReviewed";
  }
  return "pending";
};

const bucketToLabel = (bucket) => {
  const found = FILTER_STATUS_OPTIONS.find((item) => item.value === bucket);
  return found ? found.label : "Pending";
};

const CleanroomSection = ({ isActive }) => {
  const [summary, setSummary] = useState({
    pendingCount: 0,
    sectionApprovedCount: 0,
    acknowledgingCount: 0,
    qaReviewedCount: 0,
    qaApprovedCount: 0,
    qaRejectedCount: 0,
  });
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [role, setRole] = useState("");
  const [userEmail, setUserEmail] = useState("");
  const [filters, setFilters] = useState({
    status: "",
    customer: "",
    docNo: "",
    partName: "",
    requesterName: "",
  });
  const [appliedFilters, setAppliedFilters] = useState({
    status: "",
    customer: "",
    docNo: "",
    partName: "",
    requesterName: "",
  });
  const navigate = useNavigate();

  useEffect(() => {
    let isMounted = true;
    const controller = new AbortController();

    const loadDashboard = async () => {
      setLoading(true);
      setError("");

      try {
        const data = await http.get(`/import-part/dashboard?limit=${DASHBOARD_LIMIT}`, {
          signal: controller.signal,
        });

        if (!isMounted || !data) return;

        setSummary({
          pendingCount: Number(data?.summary?.pendingCount) || 0,
          sectionApprovedCount: Number(data?.summary?.sectionApprovedCount) || 0,
          acknowledgingCount: Number(data?.summary?.acknowledgingCount) || 0,
          qaReviewedCount: Number(data?.summary?.qaReviewedCount) || 0,
          qaApprovedCount: Number(data?.summary?.qaApprovedCount) || 0,
          qaRejectedCount: Number(data?.summary?.qaRejectedCount) || 0,
        });

        const normalizedRecords = Array.isArray(data.records)
          ? data.records.map((record) => ({
              id: record.id,
              docNo: record.docNo || "-",
              customer: record.customer || "-",
              partName: record.partName || "-",
              partDetail: record.partDetail || "-",
              partPhoto: record.partPhoto || "",
              itemCount: Number(record.itemCount) || 0,
              location: record.location || "-",
              requesterName: record.requesterName || "-",
              requesterEmail: record.requesterEmail || "",
              requesterSection: record.requesterSection || "-",
              importDate: record.importDate || "",
              evaluationResult: record.evaluationResult || record.qaResult || "-",
              approvedDate: record.approvedDate || "",
              status: record.status || "",
              currentStep: record.currentStep || record.current_step || "",
            }))
          : [];
        setRecords(normalizedRecords);
      } catch (fetchError) {
        if (controller.signal.aborted) return;
        const msg = fetchError?.response?.data?.message || fetchError?.message || "Connection failed";
        setError(`ไม่สามารถโหลดข้อมูลได้ (${msg})`);
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    loadDashboard();

    return () => {
      isMounted = false;
      controller.abort();
    };
  }, []);

  useEffect(() => {
    try {
      const rawRole = getAuthItem("role") || "";
      const normalizedRole = rawRole.toLowerCase().trim().replace(/\s+/g, "_");
      setRole(normalizedRole);
      const email = getAuthItem("email") || "";
      setUserEmail(email.toLowerCase());
    } catch {
      setRole("");
      setUserEmail("");
    }
  }, []);

  const filteredRecords = useMemo(() => {
    const normalizedRole = role;
    let base = records;

    if (normalizedRole === "requester" && userEmail) {
      base = base.filter((row) => (row.requesterEmail || "").toLowerCase() === userEmail);
    }

    return base.filter((row) => {
      if (appliedFilters.status && normalizeBucket(row) !== appliedFilters.status) {
        return false;
      }
      if (appliedFilters.customer && String(row.customer || "").toLowerCase() !== appliedFilters.customer.toLowerCase()) {
        return false;
      }
      if (appliedFilters.docNo && !String(row.docNo || "").toLowerCase().includes(appliedFilters.docNo.toLowerCase())) {
        return false;
      }
      if (appliedFilters.partName && !String(row.partName || "").toLowerCase().includes(appliedFilters.partName.toLowerCase())) {
        return false;
      }
      if (
        appliedFilters.requesterName &&
        !String(row.requesterName || "").toLowerCase().includes(appliedFilters.requesterName.toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [records, role, userEmail, appliedFilters]);

  if (!isActive) {
    return null;
  }

  return (
    <>
      {error && (
        <div className="dashboard-panel" style={{ borderLeft: "4px solid #c62828", color: "#c62828" }}>
          <strong>เกิดข้อผิดพลาด:</strong> {error}
        </div>
      )}

      <div id="cleanroom-dashboard" className="dashboard-panel cleanroom-dashboard-panel">
        <h2 style={{ textAlign: "left", marginBottom: "18px" }}>Dashboard</h2>

        <div className="cleanroom-status-grid">
          {STATUS_CARDS.map((card) => (
            <button
              key={card.key}
              type="button"
              className="cleanroom-status-card"
              onClick={() => {
                setFilters((prev) => ({ ...prev, status: card.bucket }));
                setAppliedFilters((prev) => ({ ...prev, status: card.bucket }));
              }}
            >
              <div className="cleanroom-status-title">{card.label}</div>
              <div className="cleanroom-status-value" style={{ color: card.color }}>
                {summary[card.key] || 0}
              </div>
            </button>
          ))}
        </div>

        <div className="cleanroom-filter-row">
          <div className="form-field">
            <label>Status</label>
            <select
              value={filters.status}
              onChange={(event) => setFilters((prev) => ({ ...prev, status: event.target.value }))}
            >
              <option value="">All</option>
              {FILTER_STATUS_OPTIONS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>

          <div className="form-field">
            <label>Customer</label>
            <select
              value={filters.customer}
              onChange={(event) => setFilters((prev) => ({ ...prev, customer: event.target.value }))}
            >
              <option value="">All</option>
              {CUSTOMER_OPTIONS.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>

          <div className="form-field">
            <label>Document no.</label>
            <input
              type="text"
              value={filters.docNo}
              onChange={(event) => setFilters((prev) => ({ ...prev, docNo: event.target.value }))}
              placeholder="e.g. IP-202602-001"
            />
          </div>

          <div className="form-field">
            <label>Part name</label>
            <input
              type="text"
              value={filters.partName}
              onChange={(event) => setFilters((prev) => ({ ...prev, partName: event.target.value }))}
              placeholder="Part name"
            />
          </div>

          <div className="form-field">
            <label>Requester name</label>
            <input
              type="text"
              value={filters.requesterName}
              onChange={(event) => setFilters((prev) => ({ ...prev, requesterName: event.target.value }))}
              placeholder="Requester"
            />
          </div>

          <div className="cleanroom-search-actions">
            <button
              type="button"
              className="dashboard-btn"
              onClick={() => setAppliedFilters({ ...filters })}
            >
              Search
            </button>
            <button
              type="button"
              className="dashboard-btn secondary"
              onClick={() => {
                const cleared = { status: "", customer: "", docNo: "", partName: "", requesterName: "" };
                setFilters(cleared);
                setAppliedFilters(cleared);
              }}
            >
              Clear
            </button>
          </div>
        </div>

        <div className="table-wrapper">
          <table className="dashboard-table cleanroom-dashboard-table">
            <thead>
              <tr>
                <th>Document no.</th>
                <th>Customer</th>
                <th>Part name</th>
                <th>Part Detail</th>
                <th>Part photo</th>
                <th>Location detail</th>
                <th>Requester</th>
                <th>Req. Section</th>
                <th>Import date</th>
                <th>Evaluation result</th>
                <th>Approved Date</th>
                <th>Detail</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={12} align="center" style={{ padding: "18px" }}>
                    กำลังโหลดข้อมูล...
                  </td>
                </tr>
              ) : filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={12} align="center" style={{ padding: "18px" }}>
                    No data available
                  </td>
                </tr>
              ) : (
                filteredRecords.map((row) => (
                  <tr key={row.id}>
                    <td>{row.docNo}</td>
                    <td>{row.customer || "-"}</td>
                    <td>{row.partName || "-"}</td>
                    <td>{row.itemCount > 1 ? "-" : row.partDetail || "-"}</td>
                    <td>
                      {row.partPhoto ? (
                        <img
                          src={row.partPhoto}
                          alt={row.partName || "Part photo"}
                          style={{ width: "38px", height: "38px", objectFit: "cover", borderRadius: "6px" }}
                        />
                      ) : (
                        "-"
                      )}
                    </td>
                    <td>{row.location || "-"}</td>
                    <td>{row.requesterName || "-"}</td>
                    <td>{row.requesterSection || "-"}</td>
                    <td>{toDisplayDate(row.importDate)}</td>
                    <td>{row.evaluationResult || "-"}</td>
                    <td>{toDisplayDate(row.approvedDate)}</td>
                    <td>
                      <button
                        type="button"
                        className="cleanroom-detail-btn"
                        onClick={() => navigate(`/qa-review/${row.id}`)}
                        title={`Review / อนุมัติ ${row.docNo}`}
                      >
                        Review
                      </button>
                      <button
                        type="button"
                        className="cleanroom-detail-btn"
                        onClick={() => navigate(`/forms/import-cleanroom/from-review/${row.id}`)}
                        title={`ดูรายละเอียด ${row.docNo}`}
                      >
                        Detail
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="cleanroom-filter-note">
          Showing {filteredRecords.length} record(s)
          {appliedFilters.status ? ` | Status: ${bucketToLabel(appliedFilters.status)}` : ""}
        </div>
      </div>
    </>
  );
};

export default CleanroomSection;
