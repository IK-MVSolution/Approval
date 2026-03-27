import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  PROTOTYPE_STATUS_META,
  PROTOTYPE_STATUS_OPTIONS,
  PROTOTYPE_PHASES,
  PROTOTYPE_PROJECTS,
  PROTOTYPE_ACTIVITIES,
  PROTOTYPE_TREND,
  tdStyle,
  thStyle,
} from "../dashboardConstants";
import { formatDatePart, formatDateTime } from "../dashboardUtils";
import http from "../../../api/http";

const PrototypeSection = ({ isActive }) => {
  const [statusFilter, setStatusFilter] = useState("all");
  const [ownerFilter, setOwnerFilter] = useState("all");
  const [timeframe, setTimeframe] = useState("30");
  const [search, setSearch] = useState("");
  const [projects, setProjects] = useState(PROTOTYPE_PROJECTS);
  const [overallSummary, setOverallSummary] = useState(() => ({
    total: PROTOTYPE_PROJECTS.length,
    active: PROTOTYPE_PROJECTS.filter((project) => project.status !== "completed").length,
    completed: PROTOTYPE_PROJECTS.filter((project) => project.status === "completed").length,
    blocked: PROTOTYPE_PROJECTS.filter((project) => project.status === "blocked").length,
    overdue: 0,
  }));
  const [trend, setTrend] = useState(PROTOTYPE_TREND);
  const [activities, setActivities] = useState(PROTOTYPE_ACTIVITIES);
  const [error, setError] = useState("");

  useEffect(() => {
    let isMounted = true;
    const controller = new AbortController();
    const loadDashboard = async () => {
      setError("");
      try {
        const data = await http.get("/prototype/dashboard", { signal: controller.signal });
        if (!isMounted) return;
        setProjects(Array.isArray(data?.projects) ? data.projects : PROTOTYPE_PROJECTS);
        setOverallSummary({
          total: Number(data?.summary?.total) || 0,
          active: Number(data?.summary?.active) || 0,
          completed: Number(data?.summary?.completed) || 0,
          blocked: Number(data?.summary?.blocked) || 0,
          overdue: Number(data?.summary?.overdue) || 0,
        });
        setTrend(Array.isArray(data?.trend) && data.trend.length ? data.trend : PROTOTYPE_TREND);
        setActivities(Array.isArray(data?.activities) ? data.activities : PROTOTYPE_ACTIVITIES);
      } catch (err) {
        if (controller.signal.aborted) return;
        console.warn("Failed to load prototype dashboard", err);
        setError("ไม่สามารถโหลดข้อมูล Prototype ได้");
      }
    };
    loadDashboard();
    return () => {
      isMounted = false;
      controller.abort();
    };
  }, []);

  const owners = useMemo(() => {
    const unique = new Set(projects.map((project) => project.owner).filter(Boolean));
    return Array.from(unique).sort((a, b) => a.localeCompare(b));
  }, [projects]);

  const phaseLookup = useMemo(() => {
    return PROTOTYPE_PHASES.reduce((acc, phase) => {
      acc[phase.id] = phase.label;
      return acc;
    }, {});
  }, []);

  const isOverdue = useCallback((project) => {
    const reference = project?.targetDate || project?.issueDate;
    if (!reference) return false;
    const target = new Date(reference);
    if (Number.isNaN(target.getTime())) return false;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return target < today && project.status !== "completed";
  }, []);

  const filteredProjects = useMemo(() => {
    const token = search.trim().toLowerCase();
    const limitDays = timeframe === "all" ? null : Number(timeframe);
    const now = new Date();

    return projects.filter((project) => {
      if (statusFilter !== "all" && project.status !== statusFilter) return false;
      if (ownerFilter !== "all" && project.owner !== ownerFilter) return false;
      if (token) {
        const haystack = `${project.id} ${project.name}`.toLowerCase();
        if (!haystack.includes(token)) return false;
      }
      if (limitDays && Number.isFinite(limitDays)) {
        const checkpoint = new Date(project.updatedAt || project.issueDate || project.startDate || project.targetDate);
        if (Number.isNaN(checkpoint.getTime())) return false;
        const diffDays = (now - checkpoint) / 86400000;
        if (diffDays > limitDays) return false;
      }
      return true;
    }).sort((a, b) => new Date(a.issueDate || 0) - new Date(b.issueDate || 0));
  }, [ownerFilter, projects, search, statusFilter, timeframe]);

  const phaseDistribution = useMemo(() => {
    return PROTOTYPE_PHASES.map((phase) => ({
      phase: phase.label,
      count: filteredProjects.filter((project) => project.phase === phase.id || project.phase === phase.label).length,
    }));
  }, [filteredProjects]);

  const urgentProjects = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return filteredProjects
      .filter((project) => {
        if ((project.status || "").includes("blocked")) return true;
        if (isOverdue(project)) return true;
        return false;
      })
      .slice(0, 6);
  }, [filteredProjects, isOverdue]);

  const recentActivities = useMemo(() => {
    return activities
      .slice()
      .sort((a, b) => new Date(b.timestamp || 0) - new Date(a.timestamp || 0))
      .slice(0, 6);
  }, [activities]);

  const describeDue = useCallback((targetDate) => {
    if (!targetDate) return "No target date";
    const target = new Date(targetDate);
    if (Number.isNaN(target.getTime())) return "Date not set";
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const diff = Math.round((target - today) / 86400000);
    if (diff === 0) return "Due today";
    if (diff > 0) return `Due in ${diff} day${diff === 1 ? "" : "s"}`;
    const overdueDays = Math.abs(diff);
    return `Overdue by ${overdueDays} day${overdueDays === 1 ? "" : "s"}`;
  }, []);

  const renderStatusBadge = useCallback((status) => {
    const meta =
      PROTOTYPE_STATUS_META[status] || {
        label: status,
        fg: "#475569",
        bg: "rgba(148, 163, 184, 0.18)",
      };
    return (
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          padding: "4px 10px",
          borderRadius: "999px",
          fontSize: "12px",
          fontWeight: 600,
          color: meta.fg,
          background: meta.bg,
        }}
      >
        {meta.label}
      </span>
    );
  }, []);

  if (!isActive) {
    return null;
  }

  const summaryCards = [
    {
      key: "total",
      icon: "🌟",
      title: "Projects in scope",
      description: "Prototype projects currently visible under the selected filters.",
      value: overallSummary.total,
      color: "#2563eb",
    },
    {
      key: "active",
      icon: "🛠️",
      title: "Active",
      description: "Items progressing through design, fabrication, or testing stages.",
      value: overallSummary.active,
      color: "#7c3aed",
    },
    {
      key: "completed",
      icon: "✅",
      title: "Completed",
      description: "Prototypes that reached sign-off and are ready for release.",
      value: overallSummary.completed,
      color: "#15803d",
    },
    {
      key: "blocked",
      icon: "🚨",
      title: "Blocked / Overdue",
      description: "Projects requiring attention due to blockers or schedule risk.",
      value: overallSummary.blocked + overallSummary.overdue,
      color: "#c2410c",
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
        <h2>Prototype Portfolio Filters</h2>
        <div className="dashboard-filter-row">
          <div className="form-field">
            <label>Status</label>
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
              {PROTOTYPE_STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label>Owner</label>
            <select value={ownerFilter} onChange={(event) => setOwnerFilter(event.target.value)}>
              <option value="all">All owners</option>
              {owners.map((owner) => (
                <option key={owner} value={owner}>
                  {owner}
                </option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label>Updated timeframe</label>
            <select value={timeframe} onChange={(event) => setTimeframe(event.target.value)}>
              <option value="7">Last 7 days</option>
              <option value="30">Last 30 days</option>
              <option value="90">Last 90 days</option>
              <option value="all">Any time</option>
            </select>
          </div>
          <div className="form-field grow">
            <label>Search</label>
            <input
              type="search"
              placeholder="Search by project or ID"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
        </div>
      </div>

      <div className="dashboard-panel">
        <h2>Phase Distribution</h2>
        <ResponsiveContainer width="100%" height={320}>
          <BarChart data={phaseDistribution}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="phase" />
            <YAxis allowDecimals={false} />
            <Tooltip />
            <Bar dataKey="count" fill="#2563eb" />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="dashboard-panel">
        <h2>Velocity Trend</h2>
        <ResponsiveContainer width="100%" height={320}>
          <LineChart data={trend}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="week" />
            <YAxis />
            <Tooltip />
            <Line type="monotone" dataKey="completed" stroke="#22c55e" strokeWidth={2} />
            <Line type="monotone" dataKey="active" stroke="#2563eb" strokeWidth={2} />
            <Line type="monotone" dataKey="blocked" stroke="#c2410c" strokeWidth={2} />
          </LineChart>
        </ResponsiveContainer>
      </div>

      <div className="dashboard-panel">
        <h2>Urgent Attention</h2>
        <div className="table-wrapper">
          <table className="dashboard-table">
            <thead>
              <tr>
                <th style={thStyle}>Project</th>
                <th style={thStyle}>Owner</th>
                <th style={thStyle}>Phase</th>
                <th style={thStyle}>Status</th>
                <th style={thStyle}>Issue date</th>
                <th style={thStyle}>Due</th>
              </tr>
            </thead>
            <tbody>
              {urgentProjects.length === 0 ? (
                <tr>
                  <td style={tdStyle} colSpan={6} align="center">
                    No outstanding risks detected.
                  </td>
                </tr>
              ) : (
                urgentProjects.map((project) => (
                  <tr key={project.id || project.docNo}>
                    <td style={tdStyle}>
                      <div style={{ fontWeight: 600 }}>{project.name || project.docNo}</div>
                      <div style={{ fontSize: "12px", color: "#64748b" }}>{project.docNo || project.id}</div>
                    </td>
                    <td style={tdStyle}>{project.owner || "-"}</td>
                    <td style={tdStyle}>{phaseLookup[project.phase] || project.phase || "-"}</td>
                    <td style={tdStyle}>{renderStatusBadge(project.status)}</td>
                    <td style={tdStyle}>{formatDatePart(project.issueDate)}</td>
                    <td style={tdStyle}>{describeDue(project.issueDate)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="dashboard-panel">
        <h2>Recent Activity</h2>
        <div className="table-wrapper">
          <table className="dashboard-table">
            <thead>
              <tr>
                <th style={thStyle}>Timestamp</th>
                <th style={thStyle}>Project</th>
                <th style={thStyle}>Activity</th>
                <th style={thStyle}>Actor</th>
              </tr>
            </thead>
            <tbody>
              {recentActivities.length === 0 ? (
                <tr>
                  <td style={tdStyle} colSpan={4} align="center">
                    No recent activity for the selected filters.
                  </td>
                </tr>
              ) : (
                recentActivities.map((activity) => (
                  <tr key={activity.id}>
                    <td style={tdStyle}>{formatDateTime(activity.timestamp)}</td>
                    <td style={tdStyle}>{activity.docNo || "-"}</td>
                    <td style={tdStyle}>{activity.message || activity.action || "-"}</td>
                    <td style={tdStyle}>{activity.actor}</td>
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

export default PrototypeSection;
