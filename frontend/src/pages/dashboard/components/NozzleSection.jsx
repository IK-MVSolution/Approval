import React, { useEffect, useMemo, useState } from "react";
import {
  NOZZLE_ALERTS,
  NOZZLE_ASSETS,
  NOZZLE_STATUS_META,
  NOZZLE_STATUS_OPTIONS,
  NOZZLE_UTILIZATION,
  NOZZLE_SLOTS,
  thStyle,
  tdStyle,
} from "../dashboardConstants";
import {
  LineChart,
  Line,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { formatDateTime } from "../dashboardUtils";
import http from "../../../api/http";

const NozzleSection = ({ isActive }) => {
  const [assets, setAssets] = useState(NOZZLE_ASSETS);
  const [trend, setTrend] = useState(NOZZLE_UTILIZATION);
  const [alerts, setAlerts] = useState(NOZZLE_ALERTS);
  const [summary, setSummary] = useState(() => ({
    total: NOZZLE_ASSETS.length,
    scheduled: NOZZLE_ASSETS.filter((asset) => asset.status === "Stock").length,
    in_use: NOZZLE_ASSETS.filter((asset) => asset.status === "in_use").length,
    maintenance: 0,
  }));
  const [statusFilter, setStatusFilter] = useState("all");
  const [lineFilter, setLineFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let isMounted = true;
    const controller = new AbortController();
    const loadDashboard = async () => {
      setLoading(true);
      setError("");
      try {
        const data = await http.get("/nozzles/dashboard", { signal: controller.signal });
        if (!isMounted) return;
        setAssets(Array.isArray(data?.assets) ? data.assets : NOZZLE_ASSETS);
        setTrend(Array.isArray(data?.trend) && data.trend.length ? data.trend : NOZZLE_UTILIZATION);
        setAlerts(Array.isArray(data?.alerts) ? data.alerts : []);
        setSummary({
          total: Number(data?.summary?.total) || 0,
          scheduled: Number(data?.summary?.scheduled) || 0,
          in_use: Number(data?.summary?.in_use) || 0,
          maintenance: Number(data?.summary?.maintenance) || 0,
        });
      } catch (err) {
        if (controller.signal.aborted) return;
        console.warn("Failed to load nozzle dashboard", err);
        setError("ไม่สามารถโหลดข้อมูล Nozzle ได้");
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

  const lineOptions = useMemo(() => {
    const unique = Array.from(new Set(assets.map((asset) => asset.line).filter(Boolean)));
    unique.sort((a, b) => a.localeCompare(b));
    return unique;
  }, [assets]);

  const filteredAssets = useMemo(() => {
    const token = search.trim().toLowerCase();
    return assets.filter((asset) => {
      if (statusFilter !== "all" && asset.status !== statusFilter) return false;
      if (lineFilter !== "all" && asset.line !== lineFilter) return false;
      if (token) {
        const haystack = `${asset.nozzleId} ${asset.type}`.toLowerCase();
        if (!haystack.includes(token)) return false;
      }
      return true;
    });
  }, [assets, lineFilter, search, statusFilter]);

  if (!isActive) {
    return null;
  }

  const summaryCards = [
    {
      key: "total",
      icon: "🧪",
      title: "Nozzle assets",
      description: "Registered nozzles with maintenance tracking enabled.",
      value: summary.total,
      color: "#2563EB",
    },
    {
      key: "scheduled",
      icon: "📅",
      title: "Scheduled",
      description: "Nozzles reserved or awaiting production cycles.",
      value: summary.scheduled || 0,
      color: "#7c3aed",
    },
    {
      key: "inuse",
      icon: "⚙️",
      title: "In production",
      description: "Currently attached to lines with active dispensing.",
      value: summary.in_use || 0,
      color: "#16a34a",
    },
    {
      key: "maintenance",
      icon: "🧽",
      title: "Near maintenance",
      description: "Nozzles approaching cleaning or replacement thresholds.",
      value: summary.maintenance || 0,
      color: "#f97316",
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
        <h2>Nozzle Filters</h2>
        <div className="dashboard-filter-row">
          <div className="form-field">
            <label>Status</label>
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
              {NOZZLE_STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label>Line</label>
            <select value={lineFilter} onChange={(event) => setLineFilter(event.target.value)}>
              <option value="all">All lines</option>
              {lineOptions.map((line) => (
                <option key={line} value={line}>
                  {line}
                </option>
              ))}
            </select>
          </div>
          <div className="form-field grow">
            <label>Search</label>
            <input
              type="search"
              placeholder="Search by nozzle ID"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
        </div>
      </div>

      <div className="dashboard-panel">
        <h2>Utilization Trend</h2>
        <ResponsiveContainer width="100%" height={320}>
          <LineChart data={trend}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="week" />
            <YAxis />
            <Tooltip />
            <Line type="monotone" dataKey="avg_cycles" stroke="#2563EB" strokeWidth={2} />
            <Line type="monotone" dataKey="avg_lifetime" stroke="#16a34a" strokeWidth={2} />
          </LineChart>
        </ResponsiveContainer>
      </div>

      <div className="dashboard-panel">
        <h2>Asset Register</h2>
        <div className="table-wrapper">
          <table className="dashboard-table">
            <thead>
              <tr>
                <th style={thStyle}>Nozzle ID</th>
                <th style={thStyle}>Type</th>
                <th style={thStyle}>Line / Location</th>
                <th style={thStyle}>Status</th>
                <th style={thStyle}>Cycles</th>
                <th style={thStyle}>Last used</th>
                <th style={thStyle}>Last cleaned</th>
                <th style={thStyle}>Technician</th>
              </tr>
            </thead>
            <tbody>
              {filteredAssets.length === 0 ? (
                <tr>
                  <td style={tdStyle} colSpan={8} align="center">
                    {loading ? "กำลังโหลด..." : "No nozzle records under the selected filters."}
                  </td>
                </tr>
              ) : (
                filteredAssets.slice(0, 12).map((asset) => (
                  <tr key={asset.nozzleId}>
                    <td style={tdStyle}>{asset.nozzleId}</td>
                    <td style={tdStyle}>
                      <div style={{ fontWeight: 600 }}>{asset.type}</div>
                      <div style={{ fontSize: "12px", color: "#64748b" }}>{asset.size}</div>
                    </td>
                    <td style={tdStyle}>
                      <div style={{ fontWeight: 600 }}>{asset.line}</div>
                      <div style={{ fontSize: "12px", color: "#64748b" }}>{asset.location}</div>
                    </td>
                    <td style={tdStyle}>
                      <span
                        style={{
                          display: "inline-block",
                          padding: "4px 10px",
                          borderRadius: "999px",
                          fontSize: "12px",
                          fontWeight: 600,
                          color: NOZZLE_STATUS_META[asset.status]?.fg || "#475569",
                          background:
                            NOZZLE_STATUS_META[asset.status]?.bg || "rgba(148,163,184,0.16)",
                        }}
                      >
                        {NOZZLE_STATUS_META[asset.status]?.label || asset.status}
                      </span>
                    </td>
                    <td style={tdStyle}>{asset.cycles}</td>
                    <td style={tdStyle}>{formatDateTime(asset.lastUsed)}</td>
                    <td style={tdStyle}>{formatDateTime(asset.lastCleaned)}</td>
                    <td style={tdStyle}>{asset.technician || "-"}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="dashboard-panel">
        <h2>Alerts</h2>
        <div className="table-wrapper">
          <table className="dashboard-table">
            <thead>
              <tr>
                <th style={thStyle}>Timestamp</th>
                <th style={thStyle}>Severity</th>
                <th style={thStyle}>Message</th>
              </tr>
            </thead>
            <tbody>
              {alerts.length === 0 ? (
                <tr>
                  <td style={tdStyle} colSpan={3} align="center">
                    {loading ? "กำลังโหลด..." : "No alerts"}
                  </td>
                </tr>
              ) : (
                alerts.map((alert) => (
                  <tr key={alert.id}>
                    <td style={tdStyle}>{formatDateTime(alert.timestamp)}</td>
                    <td style={tdStyle}>{alert.severity?.toUpperCase()}</td>
                    <td style={tdStyle}>{alert.message}</td>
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

export default NozzleSection;
