import React, { useEffect, useMemo, useState } from "react";
import {
  INTERNAL_CHANGE_SUMMARY,
  INTERNAL_CHANGE_REQUESTS,
  thStyle,
  tdStyle,
} from "../dashboardConstants";
import { formatDateTime } from "../dashboardUtils";
import http from "../../../api/http";

const formatWorkflowLabel = (value) => {
  if (!value) return "-";
  return value
    .replace(/[_-]+/g, " ")
    .trim()
    .replace(/\b\w/g, (char) => char.toUpperCase());
};

const InternalChangeSection = ({ isActive }) => {
  const [summary, setSummary] = useState(INTERNAL_CHANGE_SUMMARY);
  const [recentRequests, setRecentRequests] = useState(INTERNAL_CHANGE_REQUESTS.slice(0, 6));
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let isMounted = true;
    const controller = new AbortController();
    const loadDashboard = async () => {
      setLoading(true);
      setError("");
      try {
        const data = await http.get("/internal-change/dashboard", { signal: controller.signal });
        if (!isMounted) return;
        setSummary({
          total: Number(data?.summary?.total) || 0,
          statusCounts: data?.summary?.statusCounts || INTERNAL_CHANGE_SUMMARY.statusCounts,
          stepCounts: data?.summary?.stepCounts || INTERNAL_CHANGE_SUMMARY.stepCounts,
        });
        setRecentRequests(Array.isArray(data?.recent) ? data.recent : INTERNAL_CHANGE_REQUESTS.slice(0, 6));
      } catch (err) {
        if (controller.signal.aborted) return;
        console.warn("Failed to load internal change dashboard", err);
        setError("ไม่สามารถโหลดข้อมูล Internal Change ได้");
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

  const statusRows = useMemo(() => {
    return Object.entries(summary.statusCounts || {}).map(([status, count]) => ({
      status,
      count,
    }));
  }, [summary.statusCounts]);

  const stepRows = useMemo(() => {
    return Object.entries(summary.stepCounts || {}).map(([step, count]) => ({
      step,
      count,
    }));
  }, [summary.stepCounts]);

  if (!isActive) {
    return null;
  }

  const summaryCards = [
    {
      key: "total",
      icon: "🗂️",
      title: "Total requests",
      description: "Internal change submissions registered in the approval workflow.",
      value: summary.total,
      color: "#2563eb",
    },
    {
      key: "pending",
      icon: "📝",
      title: "Pending approvals",
      description: "Requests waiting for QA or manager decision.",
      value: (summary.statusCounts || {}).in_progress || 0,
      color: "#f59e0b",
    },
    {
      key: "completed",
      icon: "✅",
      title: "Completed",
      description: "Internal changes that have passed the approval workflow.",
      value: (summary.statusCounts || {}).completed || 0,
      color: "#16a34a",
    },
    {
      key: "rejected",
      icon: "🚫",
      title: "Rejected",
      description: "Requests that were rejected or require rework.",
      value: (summary.statusCounts || {}).rejected || 0,
      color: "#dc2626",
    },
  ];

  return (
    <>
      {error && (
        <div className="dashboard-panel" style={{ borderLeft: "4px solid #c62828", color: "#c62828" }}>
          <strong>เกิดข้อผิดพลาด:</strong> {error}
        </div>
      )}
      <div className="form-grid">
        {summaryCards.map((card) => (
          <div key={card.key} className="form-card">
            <div className="stat-icon">
              <span role="img" aria-hidden="true">
                {card.icon}
              </span>
            </div>
            <h3>{card.title}</h3>
            <p>{card.description}</p>
            <h1 style={{ color: card.color, fontSize: "38px" }}>{card.value}</h1>
          </div>
        ))}
      </div>

      <div className="dashboard-panel">
        <h2>Approvals Overview</h2>
        <p style={{ marginTop: "8px", color: "#475569" }}>
          ข้อมูลตัวอย่างอัปเดตเมื่อ {formatDateTime(new Date())}
        </p>
      </div>

      <div className="dashboard-panel">
        <h2>Status Breakdown</h2>
        <div className="table-wrapper">
          <table className="dashboard-table">
            <thead>
              <tr>
                <th style={thStyle}>Status</th>
                <th style={thStyle}>Count</th>
              </tr>
            </thead>
            <tbody>
              {statusRows.map((row) => (
                <tr key={row.status}>
                  <td style={tdStyle}>{formatWorkflowLabel(row.status)}</td>
                  <td style={tdStyle}>{row.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="dashboard-panel">
        <h2>Workflow Stages</h2>
        <div className="table-wrapper">
          <table className="dashboard-table">
            <thead>
              <tr>
                <th style={thStyle}>Stage</th>
                <th style={thStyle}>Requests</th>
              </tr>
            </thead>
            <tbody>
              {stepRows.map((row) => (
                <tr key={row.step}>
                  <td style={tdStyle}>{formatWorkflowLabel(row.step)}</td>
                  <td style={tdStyle}>{row.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="dashboard-panel">
        <h2>Recent Requests</h2>
        <div className="table-wrapper">
          <table className="dashboard-table">
            <thead>
              <tr>
                <th style={thStyle}>Document</th>
                <th style={thStyle}>Requester</th>
                <th style={thStyle}>Customer</th>
                <th style={thStyle}>Status</th>
                <th style={thStyle}>Follow-up</th>
              </tr>
            </thead>
            <tbody>
              {recentRequests.length === 0 ? (
                <tr>
                  <td style={tdStyle} colSpan={5} align="center">
                    {loading ? "กำลังโหลด..." : "No recent requests."}
                  </td>
                </tr>
              ) : (
                recentRequests.map((request) => (
                  <tr key={request.id}>
                    <td style={tdStyle}>{request.docNo || "-"}</td>
                    <td style={tdStyle}>{request.requesterName || "-"}</td>
                    <td style={tdStyle}>{request.customerName || "-"}</td>
                    <td style={tdStyle}>{formatWorkflowLabel(request.status)}</td>
                    <td style={tdStyle}>
                      {request.followupStatus
                        ? formatWorkflowLabel(request.followupStatus)
                        : request.monitorRequired
                        ? "Pending"
                        : "N/A"}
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

export default InternalChangeSection;
