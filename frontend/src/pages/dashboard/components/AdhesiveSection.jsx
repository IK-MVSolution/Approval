import React, { useEffect, useMemo, useState } from "react";
import { thStyle, tdStyle } from "../dashboardConstants";
import { formatDatePart, formatTimePart } from "../dashboardUtils";
import http from "../../../api/http";

const ADHESIVE_TYPE_ORDER = [
  "Ablestik 2030SC-1.5g",
  "Ablestik 2030SC-13.5g",
  "Ablestik 2035SC-1B1-3g",
  "Ablestik 2035SC-1B1-5g",
  "Worldrock 8775HD6-3g",
  "Worldrock 87756D20S-14g",
];

const ADHESIVE_LIFECYCLE_CONFIG = {
  "Ablestik 2030SC-1.5g": { hours: 24, colorLabel: "Gray" },
  "Ablestik 2030SC-13.5g": { hours: 24, colorLabel: "Gray" },
  "Ablestik 2035SC-1B1-3g": { hours: 24, colorLabel: "Red" },
  "Ablestik 2035SC-1B1-5g": { hours: 24, colorLabel: "Red" },
  "Worldrock 8775HD6-3g": { hours: 48, colorLabel: "Clear" },
  "Worldrock 87756D20S-14g": { hours: 48, colorLabel: "Clear" },
};

const defaultStockFilters = {
  adhesiveType: "",
  freezerNo: "",
  batchNo: "",
  expireDate: "",
};

const defaultUsageFilters = {
  adhesiveType: "",
  lineNo: "",
  batchNo: "",
  withdrawDate: "",
  usingDate: "",
  disposeDate: "",
};
const DEFAULT_USAGE_STATUS_FILTER = "all_active";
const EXPIRING_HOURS = 3;

const panelStyle = {
  background: "#fff",
  borderRadius: "16px",
  padding: "16px",
  boxShadow: "0 8px 20px rgba(15, 23, 42, 0.05)",
  border: "1px solid #e2e8f0",
};

const sectionTitleStyle = {
  fontSize: "15px",
  fontWeight: 700,
  color: "#0f172a",
  margin: 0,
};

const tableContainerStyle = {
  ...panelStyle,
  padding: "0",
  overflow: "hidden",
};

const searchInputStyle = {
  width: "100%",
  border: "1px solid #cbd5e1",
  borderRadius: "8px",
  padding: "8px 10px",
  fontSize: "14px",
  background: "#fff",
};

const searchSelectStyle = {
  ...searchInputStyle,
  appearance: "none",
  WebkitAppearance: "none",
  MozAppearance: "none",
  paddingRight: "38px",
  backgroundImage:
    'url(\'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 8" fill="none"><path d="M1 1.5L6 6.5L11 1.5" stroke="%2364758B" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>\')',
  backgroundRepeat: "no-repeat",
  backgroundPosition: "right 12px center",
  backgroundSize: "12px 8px",
  cursor: "pointer",
};

const searchButtonStyle = {
  background: "#0f172a",
  color: "#fff",
  border: "none",
  borderRadius: "8px",
  padding: "8px 14px",
  fontWeight: 600,
  cursor: "pointer",
};

const secondaryButtonStyle = {
  background: "#fff",
  color: "#334155",
  border: "1px solid #cbd5e1",
  borderRadius: "8px",
  padding: "8px 14px",
  fontWeight: 600,
  cursor: "pointer",
};

const statusCardStyle = (accent) => ({
  ...panelStyle,
  width: "110px",
  minHeight: "72px",
  display: "flex",
  flexDirection: "column",
  justifyContent: "center",
  alignItems: "center",
  gap: "4px",
  borderColor: accent,
});

const normalizeText = (value) => String(value || "").trim().toLowerCase();
const includesNormalized = (source, needle) => normalizeText(source).includes(normalizeText(needle));
const asNumber = (value) => Number(value) || 0;
const sortAdhesiveTypes = (values = []) => {
  const unique = Array.from(new Set(values.map((value) => String(value || "").trim()).filter(Boolean)));
  return unique.sort((a, b) => {
    const aIndex = ADHESIVE_TYPE_ORDER.indexOf(a);
    const bIndex = ADHESIVE_TYPE_ORDER.indexOf(b);
    if (aIndex !== -1 && bIndex !== -1) return aIndex - bIndex;
    if (aIndex !== -1) return -1;
    if (bIndex !== -1) return 1;
    return a.localeCompare(b);
  });
};

const getDateKey = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

const getLifecycleStatus = (record) => {
  if (record?.lifecycleStatus) return record.lifecycleStatus;
  if (record?.status) return record.status;
  if (record?.disposeDatetime) return "Dispose";
  if (record?.useDatetime) return "Using";
  if (record?.issueDatetime) return "Ready";
  return "Draft";
};

const isUsageExpiringSoon = (record) => {
  const status = getLifecycleStatus(record);
  if (status !== "Ready" && status !== "Using") return false;
  const raw = record?.expireDatetime || record?.expire_datetime;
  if (!raw) return false;
  const expire = new Date(raw);
  if (Number.isNaN(expire.getTime())) return false;
  const now = new Date();
  const diffMs = expire.getTime() - now.getTime();
  if (diffMs <= 0) return false;
  return diffMs <= EXPIRING_HOURS * 60 * 60 * 1000;
};

const getNozzleDisplay = (record) => {
  if (record?.nozzleNumber) return record.nozzleNumber;
  if (record?.nozzleNo) return record.nozzleNo;
  if (Array.isArray(record?.nozzles) && record.nozzles.length > 0) {
    const values = record.nozzles
      .map((item) => item?.nozzle || item?.nozzleNo)
      .filter((value) => String(value || "").trim() !== "");
    if (values.length > 0) return values.join(", ");
  }
  return "-";
};

const compareDatetimeDesc = (a, b) => {
  const ta = a ? new Date(a).getTime() : 0;
  const tb = b ? new Date(b).getTime() : 0;
  return tb - ta;
};

const AdhesiveSection = ({ isActive }) => {
  const [stockFilters, setStockFilters] = useState(defaultStockFilters);
  const [appliedStockFilters, setAppliedStockFilters] = useState(defaultStockFilters);
  const [usageFilters, setUsageFilters] = useState(defaultUsageFilters);
  const [appliedUsageFilters, setAppliedUsageFilters] = useState(defaultUsageFilters);
  const [usageStatusFilter, setUsageStatusFilter] = useState(DEFAULT_USAGE_STATUS_FILTER);

  const [stockRecords, setStockRecords] = useState([]);
  const [depositRecords, setDepositRecords] = useState([]);
  const [stockLoading, setStockLoading] = useState(false);
  const [stockError, setStockError] = useState("");

  const [usageRecords, setUsageRecords] = useState([]);
  const [usageLoading, setUsageLoading] = useState(false);
  const [usageError, setUsageError] = useState("");

  useEffect(() => {
    if (!isActive) return;
    let isMounted = true;
    const controller = new AbortController();

    const loadStockData = async () => {
      setStockLoading(true);
      setStockError("");
      try {
        const [stockData, depositsData] = await Promise.all([
          http.get("/adhesive/stock?includeZero=true", { signal: controller.signal }),
          http.get("/adhesive/deposits", { signal: controller.signal }),
        ]);
        if (!isMounted) return;
        setStockRecords(Array.isArray(stockData) ? stockData : []);
        setDepositRecords(Array.isArray(depositsData) ? depositsData : []);
      } catch (error) {
        if (controller.signal.aborted) return;
        console.warn("Failed to load adhesive stock/deposits", error);
        setStockError("ไม่สามารถโหลดข้อมูลสต๊อก/ฝากกาวได้");
      } finally {
        if (isMounted) setStockLoading(false);
      }
    };

    loadStockData();
    return () => {
      isMounted = false;
      controller.abort();
    };
  }, [isActive]);

  useEffect(() => {
    if (!isActive) return;
    let isMounted = true;
    const controller = new AbortController();

    const loadUsageRecords = async () => {
      setUsageLoading(true);
      setUsageError("");
      try {
        const params = new URLSearchParams();
        if (appliedUsageFilters.adhesiveType) params.set("adhesiveType", appliedUsageFilters.adhesiveType);
        if (appliedUsageFilters.lineNo) params.set("line", appliedUsageFilters.lineNo);
        if (appliedUsageFilters.batchNo) params.set("batchNo", appliedUsageFilters.batchNo);
        if (appliedUsageFilters.withdrawDate) params.set("withdrawDate", appliedUsageFilters.withdrawDate);
        if (appliedUsageFilters.usingDate) params.set("usingDate", appliedUsageFilters.usingDate);
        if (appliedUsageFilters.disposeDate) params.set("disposeDate", appliedUsageFilters.disposeDate);
        params.set("limit", "500");

        const data = await http.get(`/adhesive/records?${params.toString()}`, { signal: controller.signal });
        if (!isMounted) return;
        setUsageRecords(Array.isArray(data) ? data : []);
      } catch (error) {
        if (controller.signal.aborted) return;
        console.warn("Failed to load adhesive usage records", error);
        setUsageError("ไม่สามารถโหลดข้อมูลการเบิก/ใช้งานกาวได้");
      } finally {
        if (isMounted) setUsageLoading(false);
      }
    };

    loadUsageRecords();
    return () => {
      isMounted = false;
      controller.abort();
    };
  }, [isActive, appliedUsageFilters]);

  const latestDepositByStockId = useMemo(() => {
    const map = new Map();
    const sorted = [...depositRecords].sort((a, b) =>
      compareDatetimeDesc(a?.receivedDatetime || a?.createdAt, b?.receivedDatetime || b?.createdAt)
    );
    sorted.forEach((deposit) => {
      const key = deposit?.stockId;
      if (key == null || map.has(key)) return;
      map.set(key, deposit);
    });
    return map;
  }, [depositRecords]);

  const stockRows = useMemo(() => {
    return (Array.isArray(stockRecords) ? stockRecords : []).map((stock) => {
      const latestDeposit = latestDepositByStockId.get(stock.id) || null;
      const depositTimestamp = latestDeposit?.receivedDatetime || latestDeposit?.createdAt || null;
      return {
        ...stock,
        requesterName: latestDeposit?.operatorName || latestDeposit?.requesterName || "-",
        depositDatetime: depositTimestamp,
      };
    });
  }, [stockRecords, latestDepositByStockId]);

  const filteredStockRows = useMemo(() => {
    return stockRows
      .filter((row) => asNumber(row.qtyAvailable) > 0)
      .filter((row) => {
        if (appliedStockFilters.adhesiveType && !includesNormalized(row.adhesiveType, appliedStockFilters.adhesiveType)) {
          return false;
        }
        if (appliedStockFilters.freezerNo && String(row.freezerNo || "") !== String(appliedStockFilters.freezerNo)) {
          return false;
        }
        if (appliedStockFilters.batchNo && !includesNormalized(row.batchNo, appliedStockFilters.batchNo)) {
          return false;
        }
        if (appliedStockFilters.expireDate && getDateKey(row.expireDatetime) !== appliedStockFilters.expireDate) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (asNumber(a.freezerNo) !== asNumber(b.freezerNo)) return asNumber(a.freezerNo) - asNumber(b.freezerNo);
        const expireA = a?.expireDatetime ? new Date(a.expireDatetime).getTime() : 0;
        const expireB = b?.expireDatetime ? new Date(b.expireDatetime).getTime() : 0;
        return expireA - expireB;
      });
  }, [stockRows, appliedStockFilters]);

  const stockTotalQty = useMemo(
    () => filteredStockRows.reduce((sum, row) => sum + asNumber(row.qtyAvailable), 0),
    [filteredStockRows]
  );

  const stockAdhesiveFilterOptions = useMemo(
    () => sortAdhesiveTypes(stockRows.map((row) => row?.adhesiveType)),
    [stockRows]
  );

  const stockFreezerFilterOptions = useMemo(() => {
    return Array.from(
      new Set(
        stockRows
          .map((row) => String(row?.freezerNo ?? "").trim())
          .filter(Boolean)
      )
    ).sort((a, b) => asNumber(a) - asNumber(b));
  }, [stockRows]);

  const stockQtyByType = useMemo(() => {
    const map = new Map(ADHESIVE_TYPE_ORDER.map((type) => [type, 0]));
    filteredStockRows.forEach((row) => {
      const type = row.adhesiveType || "Unknown";
      map.set(type, (map.get(type) || 0) + asNumber(row.qtyAvailable));
    });
    return ADHESIVE_TYPE_ORDER.map((type) => ({
      adhesiveType: type,
      qty: map.get(type) || 0,
      lifecycle: ADHESIVE_LIFECYCLE_CONFIG[type] || null,
    }));
  }, [filteredStockRows]);

  const stockTypeSummaryColumns = useMemo(() => {
    return [stockQtyByType.slice(0, 4), stockQtyByType.slice(4)];
  }, [stockQtyByType]);

  const activeUsageRows = useMemo(() => {
    return [...usageRecords]
      .filter((record) => {
        const status = getLifecycleStatus(record);
        return status === "Ready" || status === "Using";
      })
      .sort((a, b) => compareDatetimeDesc(a?.issueDatetime, b?.issueDatetime));
  }, [usageRecords]);

  const usageRows = useMemo(() => {
    if (usageStatusFilter === "Ready") {
      return activeUsageRows.filter((record) => getLifecycleStatus(record) === "Ready");
    }
    if (usageStatusFilter === "Using") {
      return activeUsageRows.filter((record) => getLifecycleStatus(record) === "Using");
    }
    return activeUsageRows;
  }, [activeUsageRows, usageStatusFilter]);

  const usageReadyCount = useMemo(
    () => activeUsageRows.filter((record) => getLifecycleStatus(record) === "Ready").length,
    [activeUsageRows]
  );
  const usageUsingCount = useMemo(
    () => activeUsageRows.filter((record) => getLifecycleStatus(record) === "Using").length,
    [activeUsageRows]
  );

  const usageAdhesiveFilterOptions = useMemo(
    () => sortAdhesiveTypes(activeUsageRows.map((row) => row?.adhesiveType)),
    [activeUsageRows]
  );

  const handleStockFilterChange = (event) => {
    const { name, value } = event.target;
    setStockFilters((prev) => ({ ...prev, [name]: value }));
  };

  const handleUsageFilterChange = (event) => {
    const { name, value } = event.target;
    setUsageFilters((prev) => ({ ...prev, [name]: value }));
  };

  const toggleUsageStatusFilter = (status) => {
    setUsageStatusFilter((prev) => (prev === status ? DEFAULT_USAGE_STATUS_FILTER : status));
  };

  if (!isActive) return null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
      <div id="adhesive-freezer" style={{ ...panelStyle, padding: "18px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "18px", flexWrap: "wrap" }}>
          <h2 style={{ ...sectionTitleStyle, fontSize: "16px" }}>Dashboard 1 : Stock</h2>
          {stockLoading && <span style={{ color: "#64748b", fontSize: "13px" }}>Loading stock...</span>}
          {stockError && <span style={{ color: "#b91c1c", fontSize: "13px" }}>{stockError}</span>}
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
            gap: "14px",
            alignItems: "start",
            marginTop: "14px",
          }}
        >
          <div
            style={{
              border: "2px solid #1f2937",
              borderRadius: "4px",
              padding: "10px 12px",
              textAlign: "center",
              background: "#fff",
            }}
          >
            <div style={{ color: "#0ea5e9", fontWeight: 700, fontSize: "12px" }}>Stock Total</div>
            <div style={{ marginTop: "6px", color: "#0f4c81", fontSize: "34px", fontWeight: 700 }}>
              {stockTotalQty.toLocaleString()}
            </div>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
              gap: "12px",
            }}
          >
            {stockTypeSummaryColumns.map((column, colIndex) => (
              <div key={`stock-summary-col-${colIndex}`} style={{ ...tableContainerStyle }}>
                <div className="table-wrapper adhesive-table-wrapper">
                  <table className="dashboard-table adhesive-table" style={{ margin: 0 }}>
                    <thead>
                      <tr>
                        <th style={thStyle}>Adhesive Type</th>
                        <th style={thStyle}>Qty (syringes)</th>
                        <th style={thStyle}>L (hr)</th>
                        <th style={thStyle}>Color</th>
                      </tr>
                    </thead>
                    <tbody>
                      {column.map((row) => (
                        <tr key={row.adhesiveType}>
                          <td style={tdStyle}>{row.adhesiveType}</td>
                          <td style={tdStyle}>{row.qty}</td>
                          <td style={tdStyle}>{row.lifecycle?.hours ?? "-"}</td>
                          <td style={tdStyle}>{row.lifecycle?.colorLabel ?? "-"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div
          style={{
            marginTop: "14px",
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
            gap: "10px",
            alignItems: "end",
          }}
        >
          <div>
            <label style={{ display: "block", fontSize: "12px", marginBottom: "4px" }}>Adhesive type</label>
            <select
              style={searchSelectStyle}
              name="adhesiveType"
              value={stockFilters.adhesiveType}
              onChange={handleStockFilterChange}
            >
              <option value="">All adhesive types</option>
              {stockAdhesiveFilterOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label style={{ display: "block", fontSize: "12px", marginBottom: "4px" }}>Freezer no.</label>
            <select
              style={searchSelectStyle}
              name="freezerNo"
              value={stockFilters.freezerNo}
              onChange={handleStockFilterChange}
            >
              <option value="">All freezers</option>
              {stockFreezerFilterOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label style={{ display: "block", fontSize: "12px", marginBottom: "4px" }}>Batch no.</label>
            <input
              style={searchInputStyle}
              name="batchNo"
              value={stockFilters.batchNo}
              onChange={handleStockFilterChange}
            />
          </div>
          <div>
            <label style={{ display: "block", fontSize: "12px", marginBottom: "4px" }}>Expire date</label>
            <input
              style={searchInputStyle}
              type="date"
              name="expireDate"
              value={stockFilters.expireDate}
              onChange={handleStockFilterChange}
            />
          </div>
          <div style={{ display: "flex", gap: "8px" }}>
            <button type="button" style={searchButtonStyle} onClick={() => setAppliedStockFilters(stockFilters)}>
              Search
            </button>
            <button
              type="button"
              style={secondaryButtonStyle}
              onClick={() => {
                setStockFilters(defaultStockFilters);
                setAppliedStockFilters(defaultStockFilters);
              }}
            >
              Reset
            </button>
          </div>
        </div>
      </div>

      <div style={tableContainerStyle}>
        <div className="table-wrapper adhesive-table-wrapper">
          <table className="dashboard-table adhesive-table">
            <thead>
              <tr>
                <th style={thStyle}>Adhesive type</th>
                <th style={thStyle}>Freezer no.</th>
                <th style={thStyle}>Batch no.</th>
                <th style={thStyle}>Qty (syringes)</th>
                <th style={thStyle}>Expire date</th>
                <th style={thStyle}>Requester name</th>
                <th style={thStyle}>Deposit date</th>
                <th style={thStyle}>Deposit time</th>
              </tr>
            </thead>
            <tbody>
              {filteredStockRows.length === 0 ? (
                <tr>
                  <td style={tdStyle} colSpan={8} align="center">
                    {stockLoading ? "กำลังโหลด..." : "ไม่พบข้อมูลสต๊อก"}
                  </td>
                </tr>
              ) : (
                filteredStockRows.map((row) => (
                  <tr key={row.id}>
                    <td style={tdStyle}>{row.adhesiveType || "-"}</td>
                    <td style={tdStyle}>{row.freezerNo ?? "-"}</td>
                    <td style={tdStyle}>{row.batchNo || "-"}</td>
                    <td style={tdStyle}>{row.qtyAvailable ?? 0}</td>
                    <td style={tdStyle}>{formatDatePart(row.expireDatetime)}</td>
                    <td style={tdStyle}>{row.requesterName || "-"}</td>
                    <td style={tdStyle}>{formatDatePart(row.depositDatetime)}</td>
                    <td style={tdStyle}>{formatTimePart(row.depositDatetime)}</td>
                  </tr>
                ))
              )}
              <tr style={{ background: "#f8fafc", fontWeight: 700 }}>
                <td style={tdStyle}></td>
                <td style={tdStyle}></td>
                <td style={tdStyle} align="right">
                  TOTAL
                </td>
                <td style={tdStyle}>{stockTotalQty.toLocaleString()}</td>
                <td style={tdStyle}></td>
                <td style={tdStyle}></td>
                <td style={tdStyle}></td>
                <td style={tdStyle}></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div style={{ ...panelStyle, padding: "18px", marginTop: "8px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "18px", flexWrap: "wrap" }}>
          <h2 style={{ ...sectionTitleStyle, fontSize: "16px" }}>Dashboard 2</h2>
          {usageLoading && <span style={{ color: "#64748b", fontSize: "13px" }}>Loading usage...</span>}
          {usageError && <span style={{ color: "#b91c1c", fontSize: "13px" }}>{usageError}</span>}
        </div>

        <div style={{ display: "flex", gap: "14px", marginTop: "12px", flexWrap: "wrap" }}>
          <button
            type="button"
            style={{
              ...statusCardStyle("#f59e0b"),
              cursor: "pointer",
              background: usageStatusFilter === "Ready" ? "#fff7ed" : "#fff",
              boxShadow:
                usageStatusFilter === "Ready"
                  ? "0 0 0 2px rgba(245, 158, 11, 0.22)"
                  : panelStyle.boxShadow,
            }}
            onClick={() => toggleUsageStatusFilter("Ready")}
            aria-pressed={usageStatusFilter === "Ready"}
            title="Filter Dashboard 2 by Ready"
          >
            <div style={{ fontSize: "12px", color: "#0f4c81", fontWeight: 600 }}>Ready</div>
            <div style={{ fontSize: "32px", lineHeight: 1, color: "#0f4c81", fontWeight: 700 }}>
              {usageReadyCount}
            </div>
          </button>
          <button
            type="button"
            style={{
              ...statusCardStyle("#007A53"),
              cursor: "pointer",
              background: usageStatusFilter === "Using" ? "#ecfdf5" : "#fff",
              boxShadow:
                usageStatusFilter === "Using"
                  ? "0 0 0 2px rgba(0, 122, 83, 0.18)"
                  : panelStyle.boxShadow,
            }}
            onClick={() => toggleUsageStatusFilter("Using")}
            aria-pressed={usageStatusFilter === "Using"}
            title="Filter Dashboard 2 by Using"
          >
            <div style={{ fontSize: "12px", color: "#0f4c81", fontWeight: 600 }}>Using</div>
            <div style={{ fontSize: "32px", lineHeight: 1, color: "#0f4c81", fontWeight: 700 }}>
              {usageUsingCount}
            </div>
          </button>
        </div>

        <div style={{ marginTop: "8px", fontSize: "12px", color: "#64748b" }}>
          Status filter:{" "}
          {usageStatusFilter === "Ready"
            ? "Ready"
            : usageStatusFilter === "Using"
            ? "Using"
            : "Ready + Using"}
          . Click the status cards to focus one status; click the same card again to show both.
        </div>

        <div
          style={{
            marginTop: "14px",
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))",
            gap: "10px",
            alignItems: "end",
          }}
        >
          <div>
            <label style={{ display: "block", fontSize: "12px", marginBottom: "4px" }}>Adhesive type</label>
            <select
              style={searchSelectStyle}
              name="adhesiveType"
              value={usageFilters.adhesiveType}
              onChange={handleUsageFilterChange}
            >
              <option value="">All adhesive types</option>
              {usageAdhesiveFilterOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label style={{ display: "block", fontSize: "12px", marginBottom: "4px" }}>Line no.</label>
            <input style={searchInputStyle} name="lineNo" value={usageFilters.lineNo} onChange={handleUsageFilterChange} />
          </div>
          <div>
            <label style={{ display: "block", fontSize: "12px", marginBottom: "4px" }}>Batch no.</label>
            <input style={searchInputStyle} name="batchNo" value={usageFilters.batchNo} onChange={handleUsageFilterChange} />
          </div>
          <div>
            <label style={{ display: "block", fontSize: "12px", marginBottom: "4px" }}>Withdraw date</label>
            <input
              style={searchInputStyle}
              type="date"
              name="withdrawDate"
              value={usageFilters.withdrawDate}
              onChange={handleUsageFilterChange}
            />
          </div>
          <div>
            <label style={{ display: "block", fontSize: "12px", marginBottom: "4px" }}>Using date</label>
            <input
              style={searchInputStyle}
              type="date"
              name="usingDate"
              value={usageFilters.usingDate}
              onChange={handleUsageFilterChange}
            />
          </div>
          <div>
            <label style={{ display: "block", fontSize: "12px", marginBottom: "4px" }}>Dispose date</label>
            <input
              style={searchInputStyle}
              type="date"
              name="disposeDate"
              value={usageFilters.disposeDate}
              onChange={handleUsageFilterChange}
            />
          </div>
          <div style={{ display: "flex", gap: "8px" }}>
            <button type="button" style={searchButtonStyle} onClick={() => setAppliedUsageFilters(usageFilters)}>
              Search
            </button>
            <button
              type="button"
              style={secondaryButtonStyle}
              onClick={() => {
                setUsageFilters(defaultUsageFilters);
                setAppliedUsageFilters(defaultUsageFilters);
                setUsageStatusFilter(DEFAULT_USAGE_STATUS_FILTER);
              }}
            >
              Reset
            </button>
          </div>
        </div>
      </div>

      <div style={tableContainerStyle}>
        <div className="table-wrapper adhesive-table-wrapper">
          <table className="dashboard-table adhesive-table">
            <thead>
              <tr>
                <th style={thStyle}>Alert</th>
                <th style={thStyle}>Adhesive type</th>
                <th style={thStyle}>Batch no.</th>
                <th style={thStyle}>Qty (syringes)</th>
                <th style={thStyle}>Line no.</th>
                <th style={thStyle}>Reason</th>
                <th style={thStyle}>Nozzle no.</th>
                <th style={thStyle}>Withdraw date</th>
                <th style={thStyle}>Withdraw time</th>
                <th style={thStyle}>Using date</th>
                <th style={thStyle}>Using time</th>
                <th style={thStyle}>Dispose date</th>
                <th style={thStyle}>Dispose time</th>
              </tr>
            </thead>
            <tbody>
              {usageRows.length === 0 ? (
                <tr>
                  <td style={tdStyle} colSpan={13} align="center">
                    {usageLoading ? "กำลังโหลด..." : "ไม่พบข้อมูลการเบิก/ใช้งานกาว"}
                  </td>
                </tr>
              ) : (
                usageRows.map((record) => {
                  const expiringSoon = isUsageExpiringSoon(record);
                  const rowStyle = expiringSoon ? { background: "#FEF2F2" } : undefined;
                  return (
                  <tr key={record.id || record.recordId} style={rowStyle}>
                    <td style={{ ...tdStyle, whiteSpace: "nowrap", borderLeft: expiringSoon ? "4px solid #DC2626" : tdStyle.borderLeft }}>
                      {expiringSoon ? (
                        <span
                          style={{
                            display: "inline-block",
                            background: "#DC2626",
                            color: "#fff",
                            borderRadius: "999px",
                            padding: "4px 8px",
                            fontSize: "11px",
                            fontWeight: 700,
                          }}
                        >
                          หมดอายุใน {EXPIRING_HOURS} ชม.
                        </span>
                      ) : (
                        "-"
                      )}
                    </td>
                    <td style={tdStyle}>{record.adhesiveType || "-"}</td>
                    <td style={tdStyle}>{record.batchNo || "-"}</td>
                    <td style={tdStyle}>{record.withdrawQty ?? "-"}</td>
                    <td style={tdStyle}>{record.lineNo || "-"}</td>
                    <td style={tdStyle}>{record.reason || "-"}</td>
                    <td style={tdStyle}>{getNozzleDisplay(record)}</td>
                    <td style={tdStyle}>{formatDatePart(record.issueDatetime)}</td>
                    <td style={tdStyle}>{formatTimePart(record.issueDatetime)}</td>
                    <td style={tdStyle}>{formatDatePart(record.useDatetime)}</td>
                    <td style={tdStyle}>{formatTimePart(record.useDatetime)}</td>
                    <td style={tdStyle}>{formatDatePart(record.disposeDatetime)}</td>
                    <td style={tdStyle}>{formatTimePart(record.disposeDatetime)}</td>
                  </tr>
                )})
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default AdhesiveSection;
