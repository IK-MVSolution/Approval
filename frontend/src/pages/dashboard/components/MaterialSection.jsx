import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import * as XLSX from "xlsx";
import { thStyle, tdStyle } from "../dashboardConstants";
import { formatDatePart, formatTimePart } from "../dashboardUtils";
import http from "../../../api/http";

const EMPTY_DATA = {
  documents: [],
  requests: [],
  returns: [],
  transfers: [],
};

const DISPLAY_STATUSES = ["Pending", "Using", "Returned", "Depleted"];
const ROWS_PER_PAGE = 20;

const STATUS_BADGE_STYLES = {
  Pending: { color: "#0f4c81", background: "#dbeafe", borderColor: "#93c5fd" },
  Using: { color: "#0c4a6e", background: "#cffafe", borderColor: "#67e8f9" },
  Returned: { color: "#14532d", background: "#dcfce7", borderColor: "#86efac" },
  Depleted: { color: "#7c2d12", background: "#ffedd5", borderColor: "#fdba74" },
};

const toArray = (value) => (Array.isArray(value) ? value : []);

const toNumber = (value) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

const toPositiveNumber = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return parsed;
};

const fmtQty = (value) => {
  const parsed = toNumber(value);
  if (parsed === null) return "-";
  return parsed.toLocaleString("en-US", { maximumFractionDigits: 4 });
};

const normalizeText = (value) => String(value ?? "").trim().toLowerCase();

const parseNoteFields = (note) => {
  const result = {};
  if (!note || typeof note !== "string") return result;
  note
    .split("|")
    .map((part) => part.trim())
    .filter(Boolean)
    .forEach((part) => {
      const idx = part.indexOf(":");
      if (idx <= 0) return;
      const key = part.slice(0, idx).trim().toLowerCase();
      const value = part.slice(idx + 1).trim();
      if (!key || !value) return;
      result[key] = value;
    });
  return result;
};

const parseRequestedTransferQty = (note) => {
  const fields = parseNoteFields(note);
  return toPositiveNumber(fields["requested setup qty"] ?? fields["requested mass qty"]);
};

const pickFirst = (obj, keys) => {
  for (const key of keys) {
    const value = obj?.[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
};

const actionTime = (action) => {
  if (!action?.createdAt) return 0;
  const ts = new Date(action.createdAt).getTime();
  return Number.isFinite(ts) ? ts : 0;
};

const findLatestAction = (doc, actionNames) => {
  const wanted = new Set(actionNames.map((name) => normalizeText(name)));
  return toArray(doc?.actions)
    .filter((action) => wanted.has(normalizeText(action?.action)))
    .sort((a, b) => actionTime(b) - actionTime(a))[0] || null;
};

const findEarliestAction = (doc, actionNames) => {
  const wanted = new Set(actionNames.map((name) => normalizeText(name)));
  return toArray(doc?.actions)
    .filter((action) => wanted.has(normalizeText(action?.action)))
    .sort((a, b) => actionTime(a) - actionTime(b))[0] || null;
};

const getTransferDisplayQty = (doc, req, transferRow) => {
  const noteQty = parseRequestedTransferQty(transferRow?.note);
  if (noteQty !== null) return noteQty;

  const targetItemNo = req?.itemNo;
  const transferAt = actionTime({ createdAt: transferRow?.created_at });
  const matchedAction = toArray(doc?.actions)
    .filter((action) => normalizeText(action?.action) === "transfer_item")
    .filter((action) => {
      if (!targetItemNo) return true;
      return String(action?.note || "").includes(`Item #${targetItemNo}`);
    })
    .sort((a, b) => Math.abs(actionTime(a) - transferAt) - Math.abs(actionTime(b) - transferAt))[0];

  const actionQty = parseRequestedTransferQty(matchedAction?.note);
  if (actionQty !== null) return actionQty;

  return toNumber(transferRow?.qtyTransfer);
};

const getBangkokDateInputValue = (value) => {
  if (!value) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(parsed);
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;
  if (!year || !month || !day) return "";
  return `${year}-${month}-${day}`;
};

const deriveDisplayStatus = (doc) => {
  const status = normalizeText(doc?.status);
  if (["returned", "completed"].includes(status)) return "Returned";
  if (status === "depleted") return "Depleted";
  if (["store_issued", "awaiting_decision", "return_flow", "transfer_flow"].includes(status)) {
    return "Using";
  }
  return "Pending";
};

const isTransferRequestDoc = (docLike) => {
  if (docLike?.sourceDocNo || docLike?.sourceDocumentId) return true;
  return normalizeText(docLike?.remark).includes("transfer");
};

const fallbackRemark = (doc) => (isTransferRequestDoc(doc) ? "Transfer" : "New request");

const tableTh = {
  ...thStyle,
  fontSize: "12px",
  letterSpacing: "0.02em",
  textTransform: "none",
  color: "#0f172a",
  background: "#f8fafc",
  border: "1px solid #dbe2ea",
  padding: "8px 10px",
  whiteSpace: "nowrap",
  textAlign: "center",
};

const tableTd = {
  ...tdStyle,
  border: "1px solid #e2e8f0",
  background: "#ffffff",
  padding: "6px 8px",
  fontSize: "13px",
  whiteSpace: "nowrap",
  verticalAlign: "middle",
  textAlign: "center",
};

const smallLabelStyle = {
  fontSize: "11px",
  fontWeight: 600,
  color: "#475569",
  marginBottom: "4px",
};

const plainTableSectionStyle = {
  padding: 0,
  background: "transparent",
  border: "none",
  borderRadius: 0,
  boxShadow: "none",
  maxWidth: "100%",
  margin: 0,
  minWidth: 0,
};

const buildSignatureStub = () => (
  <table style={{ borderCollapse: "collapse", minWidth: "270px", background: "#fff" }}>
    <tbody>
      <tr>
        <td style={{ border: "1px solid #cbd5e1", height: "28px", width: "90px" }} />
        <td style={{ border: "1px solid #cbd5e1", height: "28px", width: "90px" }} />
        <td style={{ border: "1px solid #cbd5e1", height: "28px", width: "90px" }} />
      </tr>
      <tr>
        <td style={{ border: "1px solid #cbd5e1", fontSize: "12px", textAlign: "center" }}>Prepared by</td>
        <td style={{ border: "1px solid #cbd5e1", fontSize: "12px", textAlign: "center" }}>Checked by</td>
        <td style={{ border: "1px solid #cbd5e1", fontSize: "12px", textAlign: "center" }}>Approved by</td>
      </tr>
    </tbody>
  </table>
);

const MaterialSection = ({ isActive }) => {
  const navigate = useNavigate();
  const [data, setData] = useState(EMPTY_DATA);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [lastUpdated, setLastUpdated] = useState("");
  const [hasFetched, setHasFetched] = useState(false);
  const [filters, setFilters] = useState({
    status: "all",
    lineNo: "",
    withdrawReason: "all",
    requestDate: "",
    usingDate: "",
    returnDate: "",
    search: "",
  });
  const [appliedFilters, setAppliedFilters] = useState({
    status: "all",
    lineNo: "",
    withdrawReason: "all",
    requestDate: "",
    usingDate: "",
    returnDate: "",
    search: "",
  });
  const [issuePage, setIssuePage] = useState(1);
  const [returnPage, setReturnPage] = useState(1);

  useEffect(() => {
    if (!isActive || hasFetched) return;
    let isMounted = true;
    const controller = new AbortController();

    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const response = await http.get("/material/all", { signal: controller.signal });
        if (!isMounted) return;
        setData({
          documents: toArray(response?.documents),
          requests: toArray(response?.requests),
          returns: toArray(response?.returns),
          transfers: toArray(response?.transfers),
        });
        setLastUpdated(
          new Date().toLocaleString("en-GB", {
            timeZone: "Asia/Bangkok",
            day: "2-digit",
            month: "short",
            year: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
          })
        );
        setHasFetched(true);
      } catch (err) {
        if (!isMounted || controller.signal.aborted) return;
        console.warn("Failed to load material dashboard", err);
        setError(err?.message || "ไม่สามารถโหลดข้อมูล Material dashboard ได้");
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    void load();

    return () => {
      isMounted = false;
      controller.abort();
    };
  }, [hasFetched, isActive]);

  const refreshData = async () => {
    setLoading(true);
    setError("");
    try {
      const response = await http.get("/material/all");
      setData({
        documents: toArray(response?.documents),
        requests: toArray(response?.requests),
        returns: toArray(response?.returns),
        transfers: toArray(response?.transfers),
      });
      setLastUpdated(
        new Date().toLocaleString("en-GB", {
          timeZone: "Asia/Bangkok",
          day: "2-digit",
          month: "short",
          year: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
        })
      );
      setHasFetched(true);
    } catch (err) {
      console.warn("Failed to refresh material dashboard", err);
      setError(err?.message || "ไม่สามารถโหลดข้อมูล Material dashboard ได้");
    } finally {
      setLoading(false);
    }
  };

  const requestsByDocId = useMemo(() => {
    const map = new Map();
    data.requests.forEach((item) => {
      const list = map.get(item.documentId) || [];
      list.push(item);
      map.set(item.documentId, list);
    });
    return map;
  }, [data.requests]);

  const returnsByDocId = useMemo(() => {
    const map = new Map();
    data.returns.forEach((item) => {
      const list = map.get(item.documentId) || [];
      list.push(item);
      map.set(item.documentId, list);
    });
    return map;
  }, [data.returns]);

  const transfersByDocId = useMemo(() => {
    const map = new Map();
    data.transfers.forEach((item) => {
      const list = map.get(item.documentId) || [];
      list.push(item);
      map.set(item.documentId, list);
    });
    return map;
  }, [data.transfers]);

  const requestById = useMemo(() => {
    const map = new Map();
    data.requests.forEach((item) => map.set(item.id, item));
    return map;
  }, [data.requests]);

  const docsById = useMemo(() => {
    const map = new Map();
    data.documents.forEach((doc) => map.set(doc.id, doc));
    return map;
  }, [data.documents]);

  const docsByNo = useMemo(() => {
    const map = new Map();
    data.documents.forEach((doc) => {
      if (doc.docNo) map.set(doc.docNo, doc);
    });
    return map;
  }, [data.documents]);

  const documentMetaMap = useMemo(() => {
    const metaMap = new Map();

    const deriveMeta = (doc) => {
      if (!doc || metaMap.has(doc.id)) return metaMap.get(doc?.id);

      const requestCreateAction =
        findEarliestAction(doc, ["request_create"]) ||
        findEarliestAction(doc, ["request_create_from_transfer"]);
      const issueAction = findLatestAction(doc, ["store_issue"]);
      const returnReceiveAction = findLatestAction(doc, ["store_return_done", "store_transfer_done"]);
      const depletedAction = findLatestAction(doc, ["deplete_material"]);
      const requestFields = parseNoteFields(requestCreateAction?.note);
      const issueFields = parseNoteFields(issueAction?.note);
      const generatedFields = parseNoteFields(doc?.lastNote);

      let withdrawReason = pickFirst(requestFields, ["reason", "withdraw reason"]);
      let model = pickFirst(requestFields, ["model"]);

      if ((!withdrawReason || !model) && doc.sourceDocumentId) {
        const sourceDoc = docsById.get(doc.sourceDocumentId) || docsByNo.get(doc.sourceDocNo);
        const sourceMeta = sourceDoc ? deriveMeta(sourceDoc) : null;
        if (!withdrawReason) {
          withdrawReason = sourceMeta?.withdrawReason || pickFirst(generatedFields, ["withdraw reason"]);
        }
        if (!model) {
          model = sourceMeta?.model || "";
        }
      }

      const meta = {
        requestCreateAction,
        issueAction,
        returnReceiveAction,
        depletedAction,
        requestDateTime: requestCreateAction?.createdAt || doc.createdAt || null,
        usingDateTime: issueAction?.createdAt || null,
        returnDateTime: returnReceiveAction?.createdAt || null,
        depletedDateTime: depletedAction?.createdAt || null,
        withdrawReason: withdrawReason || "-",
        model: model || "-",
        issueOperatorId: pickFirst(issueFields, ["operator id"]),
        issueLotNoFromAction: pickFirst(issueFields, ["lot no"]),
        displayStatus: deriveDisplayStatus(doc),
      };

      metaMap.set(doc.id, meta);
      return meta;
    };

    data.documents.forEach((doc) => {
      deriveMeta(doc);
    });

    return metaMap;
  }, [data.documents, docsById, docsByNo]);

  const summaryRows = useMemo(() => {
    return data.documents
      .map((doc) => {
        const docRequests = requestsByDocId.get(doc.id) || [];
        const docReturns = returnsByDocId.get(doc.id) || [];
        const docTransfers = transfersByDocId.get(doc.id) || [];
        const firstRequest = docRequests[0] || null;
        const firstItem = toArray(doc.items)[0] || null;
        const meta = documentMetaMap.get(doc.id) || {};

        const lineNo = doc.lineNo || firstRequest?.lineNo || firstItem?.lineNo || "-";
        const section = doc.section || firstRequest?.section || firstItem?.section || "-";
        const budgetType = doc.budgetNo || firstRequest?.budgetNo || firstItem?.budgetNo || "-";
        const remark = (doc.remark || firstRequest?.remark || "").trim() || fallbackRemark(doc);

        let returnRemark = "-";
        if (docTransfers.length > 0) {
          returnRemark = "Transfer";
        } else if (docReturns.length > 0) {
          returnRemark = docReturns[docReturns.length - 1]?.reason || "Return";
        }

        const searchTokens = [
          doc.docNo,
          lineNo,
          meta.model,
          meta.withdrawReason,
          budgetType,
          remark,
          doc.requesterName,
          section,
          doc.partNo,
          doc.material,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();

        return {
          id: doc.id,
          docNo: doc.docNo,
          lineNo,
          model: meta.model || "-",
          withdrawReason: meta.withdrawReason || "-",
          budgetType,
          remark,
          requester: doc.requesterName || "-",
          section,
          requestDate: meta.requestDateTime,
          usingDate: meta.usingDateTime,
          returnDate: meta.returnDateTime,
          returnRemark,
          depletedDate: meta.depletedDateTime,
          status: meta.displayStatus || "Pending",
          isTransferRequest: isTransferRequestDoc(doc) || normalizeText(remark) === "transfer",
          searchTokens,
        };
      })
      .sort((a, b) => {
        const at = new Date(b.requestDate || 0).getTime();
        const bt = new Date(a.requestDate || 0).getTime();
        return at - bt;
      });
  }, [data.documents, documentMetaMap, requestsByDocId, returnsByDocId, transfersByDocId]);

  const summaryRowByDocId = useMemo(() => {
    const map = new Map();
    summaryRows.forEach((row) => map.set(row.id, row));
    return map;
  }, [summaryRows]);

  const lineOptions = useMemo(() => {
    const set = new Set(summaryRows.map((row) => row.lineNo).filter((value) => value && value !== "-"));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [summaryRows]);

  const withdrawReasonOptions = useMemo(() => {
    const set = new Set(
      summaryRows.map((row) => row.withdrawReason).filter((value) => value && value !== "-")
    );
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [summaryRows]);

  const filteredSummaryRows = useMemo(() => {
    const token = normalizeText(appliedFilters.search);
    const lineNeedle = normalizeText(appliedFilters.lineNo);

    return summaryRows.filter((row) => {
      if (appliedFilters.status !== "all" && row.status !== appliedFilters.status) return false;
      if (appliedFilters.withdrawReason !== "all" && row.withdrawReason !== appliedFilters.withdrawReason) {
        return false;
      }
      if (lineNeedle && !normalizeText(row.lineNo).includes(lineNeedle)) return false;
      if (appliedFilters.requestDate && getBangkokDateInputValue(row.requestDate) !== appliedFilters.requestDate) {
        return false;
      }
      if (appliedFilters.usingDate && getBangkokDateInputValue(row.usingDate) !== appliedFilters.usingDate) {
        return false;
      }
      if (appliedFilters.returnDate && getBangkokDateInputValue(row.returnDate) !== appliedFilters.returnDate) {
        return false;
      }
      if (token && !row.searchTokens.includes(token)) return false;
      return true;
    });
  }, [appliedFilters, summaryRows]);

  const includedDocIds = useMemo(() => new Set(filteredSummaryRows.map((row) => row.id)), [filteredSummaryRows]);

  const issueRows = useMemo(() => {
    return data.requests
      .map((req) => {
        const doc = docsById.get(req.documentId);
        if (!doc || !includedDocIds.has(doc.id)) return null;
        const meta = documentMetaMap.get(doc.id) || {};
        const summary = summaryRowByDocId.get(doc.id);
        const issueAction = meta.issueAction || null;
        const docRequestItems = requestsByDocId.get(doc.id) || [];
        const fallbackIssueQty = docRequestItems.length === 1 ? toPositiveNumber(doc.issuedQty) : null;
        const issueQty = toPositiveNumber(req.inputQty) ?? fallbackIssueQty;
        const lotNo = (req.lotNo || meta.issueLotNoFromAction || "").trim() || "-";
        const requestDateTime = req.created_at || meta.requestDateTime || doc.createdAt;
        const hasIssueRecord = Boolean(issueAction) || issueQty !== null || lotNo !== "-";

        if (!hasIssueRecord) return null;

        return {
          key: `issue-${req.id}`,
          requestDate: requestDateTime,
          lineNo: req.lineNo || summary?.lineNo || "-",
          model: summary?.model || "-",
          withdrawReason: summary?.withdrawReason || "-",
          remark: summary?.remark || fallbackRemark(doc),
          requester: doc.requesterName || "-",
          section: req.section || summary?.section || "-",
          partName: req.material || doc.material || "-",
          partNo: req.partNo || doc.partNo || "-",
          lotNo,
          requestQty: req.qty,
          issueQty,
          storeOperator: issueAction?.actorName || "-",
          issueDate: issueAction?.createdAt || (issueQty !== null ? doc.updatedAt || null : null),
        };
      })
      .filter(Boolean)
      .sort((a, b) => actionTime({ createdAt: b.issueDate || b.requestDate }) - actionTime({ createdAt: a.issueDate || a.requestDate }));
  }, [data.requests, docsById, documentMetaMap, includedDocIds, requestsByDocId, summaryRowByDocId]);

  const returnRows = useMemo(() => {
    const rowsFromReturns = data.returns
      .map((ret) => {
        const doc = docsById.get(ret.documentId);
        if (!doc || !includedDocIds.has(doc.id)) return null;
        const req = requestById.get(ret.requestId);
        const summary = summaryRowByDocId.get(doc.id);
        const meta = documentMetaMap.get(doc.id) || {};
        const receiveAction = meta.returnReceiveAction || null;

        return {
          key: `ret-${ret.id}`,
          returnDate: ret.created_at,
          lineNo: ret.lineNo || req?.lineNo || summary?.lineNo || "-",
          model: summary?.model || "-",
          withdrawReason: summary?.withdrawReason || "-",
          remark: summary?.remark || fallbackRemark(doc),
          returnBy: ret.actionBy || doc.requesterName || "-",
          section: req?.section || summary?.section || doc.section || "-",
          partName: ret.material || req?.material || doc.material || "-",
          partNo: ret.partNo || req?.partNo || doc.partNo || "-",
          lotNo: req?.lotNo || meta.issueLotNoFromAction || "-",
          returnQty: ret.qtyReturn,
          storeOperator: receiveAction?.actorName || "-",
          receiveDate: receiveAction?.createdAt || null,
        };
      });

    const rowsFromTransfers = data.transfers
      .map((tr) => {
        const doc = docsById.get(tr.documentId);
        if (!doc || !includedDocIds.has(doc.id)) return null;
        const req = requestById.get(tr.requestId);
        const summary = summaryRowByDocId.get(doc.id);
        const displayTransferQty = getTransferDisplayQty(doc, req, tr);

        return {
          key: `tr-${tr.id}`,
          returnDate: tr.created_at,
          lineNo: tr.fromLine || req?.lineNo || summary?.lineNo || "-",
          model: summary?.model || "-",
          withdrawReason: summary?.withdrawReason || "-",
          remark: summary?.remark || fallbackRemark(doc),
          returnBy: tr.actionBy || doc.requesterName || "-",
          section: req?.section || summary?.section || doc.section || "-",
          partName: tr.material || req?.material || doc.material || "-",
          partNo: tr.partNo || req?.partNo || doc.partNo || "-",
          lotNo: req?.lotNo || "-",
          returnQty: displayTransferQty ?? tr.qtyTransfer,
          storeOperator: "-",
          receiveDate: null,
        };
      });

    return [...rowsFromReturns, ...rowsFromTransfers]
      .filter(Boolean)
      .sort((a, b) => actionTime({ createdAt: b.returnDate }) - actionTime({ createdAt: a.returnDate }));
  }, [data.returns, data.transfers, docsById, documentMetaMap, includedDocIds, requestById, summaryRowByDocId]);

  const issuePageCount = Math.max(1, Math.ceil(issueRows.length / ROWS_PER_PAGE));
  const returnPageCount = Math.max(1, Math.ceil(returnRows.length / ROWS_PER_PAGE));

  const paginatedIssueRows = useMemo(() => {
    const start = (issuePage - 1) * ROWS_PER_PAGE;
    return issueRows.slice(start, start + ROWS_PER_PAGE);
  }, [issuePage, issueRows]);

  const paginatedReturnRows = useMemo(() => {
    const start = (returnPage - 1) * ROWS_PER_PAGE;
    return returnRows.slice(start, start + ROWS_PER_PAGE);
  }, [returnPage, returnRows]);

  useEffect(() => {
    setIssuePage(1);
    setReturnPage(1);
  }, [appliedFilters]);

  useEffect(() => {
    setIssuePage((prev) => Math.min(prev, issuePageCount));
  }, [issuePageCount]);

  useEffect(() => {
    setReturnPage((prev) => Math.min(prev, returnPageCount));
  }, [returnPageCount]);

  const exportRowsToExcel = (title, headers, rows, fileName) => {
    const rowMatrix = rows.map((row) => headers.map((header) => row[header] ?? ""));
    const signaturePadding = Array(Math.max(headers.length - 3, 0)).fill("");
    const sheetData = [
      [title],
      [],
      headers,
      ...rowMatrix,
      [],
      [...signaturePadding, "", "", ""],
      [...signaturePadding, "Prepared by", "Checked by", "Approved by"],
    ];

    const worksheet = XLSX.utils.aoa_to_sheet(sheetData);
    worksheet["!merges"] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: headers.length - 1 } }];
    worksheet["!cols"] = headers.map((header, columnIndex) => {
      const maxLength = Math.max(
        String(header).length,
        ...rowMatrix.map((row) => String(row[columnIndex] ?? "").length),
        12
      );
      return { wch: Math.min(Math.max(maxLength + 2, 12), 28) };
    });

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, title);
    XLSX.writeFile(workbook, fileName);
  };

  const exportIssueReport = () => {
    const bangkokDate = getBangkokDateInputValue(new Date()) || "report";
    const headers = [
      "Request date",
      "Time",
      "Line no.",
      "Model",
      "Withdraw reason",
      "Remark",
      "Requester",
      "Section",
      "Part name",
      "Part no.",
      "Lot no.",
      "Request Qty (pcs)",
      "Issue Qty (pcs)",
      "Store operator",
      "Issue date",
      "Time (issue)",
    ];

    const rows = issueRows.map((row) => ({
      "Request date": formatDatePart(row.requestDate),
      Time: formatTimePart(row.requestDate),
      "Line no.": row.lineNo,
      Model: row.model,
      "Withdraw reason": row.withdrawReason,
      Remark: row.remark,
      Requester: row.requester,
      Section: row.section,
      "Part name": row.partName,
      "Part no.": row.partNo,
      "Lot no.": row.lotNo,
      "Request Qty (pcs)": fmtQty(row.requestQty),
      "Issue Qty (pcs)": fmtQty(row.issueQty),
      "Store operator": row.storeOperator,
      "Issue date": formatDatePart(row.issueDate),
      "Time (issue)": formatTimePart(row.issueDate),
    }));

    exportRowsToExcel("Store report - Issue", headers, rows, `store-report-issue-${bangkokDate}.xlsx`);
  };

  const exportReturnReport = () => {
    const bangkokDate = getBangkokDateInputValue(new Date()) || "report";
    const headers = [
      "Return date",
      "Time",
      "Line no.",
      "Model",
      "Withdraw reason",
      "Remark",
      "Return by",
      "Section",
      "Part name",
      "Part no.",
      "Lot no.",
      "Return Qty (pcs)",
      "Store operator",
      "Receive date",
      "Time (receive)",
    ];

    const rows = returnRows.map((row) => ({
      "Return date": formatDatePart(row.returnDate),
      Time: formatTimePart(row.returnDate),
      "Line no.": row.lineNo,
      Model: row.model,
      "Withdraw reason": row.withdrawReason,
      Remark: row.remark,
      "Return by": row.returnBy,
      Section: row.section,
      "Part name": row.partName,
      "Part no.": row.partNo,
      "Lot no.": row.lotNo,
      "Return Qty (pcs)": fmtQty(row.returnQty),
      "Store operator": row.storeOperator,
      "Receive date": formatDatePart(row.receiveDate),
      "Time (receive)": formatTimePart(row.receiveDate),
    }));

    exportRowsToExcel("Store report - Return", headers, rows, `store-report-return-${bangkokDate}.xlsx`);
  };

  const dashboardCounts = useMemo(() => {
    const counts = {
      Pending: 0,
      Using: 0,
      Returned: 0,
      Depleted: 0,
      pendingNewRequest: 0,
      pendingTransfer: 0,
    };

    filteredSummaryRows.forEach((row) => {
      counts[row.status] = (counts[row.status] || 0) + 1;
      if (row.status === "Pending") {
        if (row.isTransferRequest) counts.pendingTransfer += 1;
        else counts.pendingNewRequest += 1;
      }
    });

    return counts;
  }, [filteredSummaryRows]);

  const applySearch = () => {
    setAppliedFilters({ ...filters, search: filters.search.trim() });
  };

  const resetFilters = () => {
    const reset = {
      status: "all",
      lineNo: "",
      withdrawReason: "all",
      requestDate: "",
      usingDate: "",
      returnDate: "",
      search: "",
    };
    setFilters(reset);
    setAppliedFilters(reset);
  };

  const onFilterKeyDown = (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      applySearch();
    }
  };

  const buildPaginationInfo = (page, pageCount, totalRows) => {
    const start = totalRows === 0 ? 0 : (page - 1) * ROWS_PER_PAGE + 1;
    const end = totalRows === 0 ? 0 : Math.min(page * ROWS_PER_PAGE, totalRows);
    return { start, end, totalRows, page, pageCount };
  };

  const issuePagination = buildPaginationInfo(issuePage, issuePageCount, issueRows.length);
  const returnPagination = buildPaginationInfo(returnPage, returnPageCount, returnRows.length);

  if (!isActive) return null;

  return (
    <div style={{ display: "grid", gap: "18px", width: "100%", minWidth: 0 }}>
      <div className="dashboard-panel" style={{ ...plainTableSectionStyle, padding: "8px 0 0" }}>
        <div
          style={{
            display: "flex",
            gap: "12px",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
          }}
        >
          <div>
            <h2 style={{ margin: 0 }}>Material Withdraw Dashboard</h2>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
            <span style={{ color: "#64748b", fontSize: "12px" }}>Last update: {lastUpdated || "-"}</span>
            <button className="open-btn" type="button" onClick={() => void refreshData()} disabled={loading}>
              {loading ? "Loading..." : "Refresh"}
            </button>
          </div>
        </div>
        {error ? (
          <div
            style={{
              marginTop: "12px",
              border: "1px solid #fecaca",
              background: "#fef2f2",
              color: "#b91c1c",
              borderRadius: "10px",
              padding: "10px 12px",
              fontSize: "13px",
            }}
          >
            {error}
          </div>
        ) : null}
      </div>

      <div className="dashboard-panel" style={{ ...plainTableSectionStyle, padding: "4px 0" }}>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
            gap: "12px",
            width: "100%",
            minWidth: 0,
          }}
        >
          <div
            style={{
              border: "2px solid #0f4c81",
              borderRadius: "12px",
              background: "#fff",
              overflow: "hidden",
            }}
          >
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1.15fr 1fr",
                alignItems: "stretch",
                minHeight: "92px",
              }}
            >
              <div
                style={{
                  display: "grid",
                  placeItems: "center",
                  borderRight: "1px solid #cbd5e1",
                  padding: "8px",
                }}
              >
                <div style={{ textAlign: "center" }}>
                  <div style={{ color: "#0f4c81", fontSize: "13px", fontWeight: 600 }}>Pending</div>
                  <div style={{ color: "#0f4c81", fontSize: "30px", fontWeight: 700, lineHeight: 1.1 }}>
                    {dashboardCounts.Pending}
                  </div>
                </div>
              </div>
              <div style={{ display: "grid", gridTemplateRows: "1fr 1fr" }}>
                <div style={{ display: "grid", gridTemplateColumns: "1fr auto", borderBottom: "1px solid #cbd5e1" }}>
                  <div style={{ padding: "8px 10px", fontSize: "12px", color: "#0f4c81" }}>New request</div>
                  <div
                    style={{
                      minWidth: "38px",
                      display: "grid",
                      placeItems: "center",
                      borderLeft: "1px solid #cbd5e1",
                      fontWeight: 700,
                      color: "#0f4c81",
                    }}
                  >
                    {dashboardCounts.pendingNewRequest}
                  </div>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr auto" }}>
                  <div style={{ padding: "8px 10px", fontSize: "12px", color: "#0f4c81" }}>Transfer</div>
                  <div
                    style={{
                      minWidth: "38px",
                      display: "grid",
                      placeItems: "center",
                      borderLeft: "1px solid #cbd5e1",
                      fontWeight: 700,
                      color: "#0f4c81",
                    }}
                  >
                    {dashboardCounts.pendingTransfer}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {[
            { label: "Using", value: dashboardCounts.Using, border: "#0b5d8b" },
            { label: "Returned", value: dashboardCounts.Returned, border: "#0f766e" },
            { label: "Depleted", value: dashboardCounts.Depleted, border: "#7c2d12" },
          ].map((card) => (
            <div
              key={card.label}
              style={{
                border: `2px solid ${card.border}`,
                borderRadius: "12px",
                background: "#fff",
                minHeight: "92px",
                display: "grid",
                placeItems: "center",
                textAlign: "center",
              }}
            >
              <div>
                <div style={{ fontSize: "13px", color: card.border, fontWeight: 600 }}>{card.label}</div>
                <div style={{ fontSize: "30px", color: card.border, fontWeight: 700, lineHeight: 1.1 }}>
                  {card.value}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="dashboard-panel" style={{ ...plainTableSectionStyle, padding: "4px 0" }}>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "10px",
            alignItems: "end",
            width: "100%",
            minWidth: 0,
          }}
        >
          <div style={{ flex: "1 1 160px", minWidth: 0 }}>
            <div style={smallLabelStyle}>Status</div>
            <select
              value={filters.status}
              onChange={(event) => setFilters((prev) => ({ ...prev, status: event.target.value }))}
              onKeyDown={onFilterKeyDown}
              style={{ width: "100%" }}
            >
              <option value="all">All</option>
              {DISPLAY_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
          </div>

          <div style={{ flex: "1 1 160px", minWidth: 0 }}>
            <div style={smallLabelStyle}>Line no.</div>
            <input
              value={filters.lineNo}
              onChange={(event) => setFilters((prev) => ({ ...prev, lineNo: event.target.value }))}
              onKeyDown={onFilterKeyDown}
              placeholder="Line no."
              style={{ width: "100%" }}
            />
          </div>

          <div style={{ flex: "1 1 160px", minWidth: 0 }}>
            <div style={smallLabelStyle}>Withdraw reason</div>
            <select
              value={filters.withdrawReason}
              onChange={(event) =>
                setFilters((prev) => ({ ...prev, withdrawReason: event.target.value }))
              }
              onKeyDown={onFilterKeyDown}
              style={{ width: "100%" }}
            >
              <option value="all">All</option>
              {withdrawReasonOptions.map((reason) => (
                <option key={reason} value={reason}>
                  {reason}
                </option>
              ))}
            </select>
          </div>

          <div style={{ flex: "1 1 160px", minWidth: 0 }}>
            <div style={smallLabelStyle}>Request date</div>
            <input
              type="date"
              value={filters.requestDate}
              onChange={(event) => setFilters((prev) => ({ ...prev, requestDate: event.target.value }))}
              onKeyDown={onFilterKeyDown}
              style={{ width: "100%" }}
            />
          </div>

          <div style={{ flex: "1 1 160px", minWidth: 0 }}>
            <div style={smallLabelStyle}>Using date</div>
            <input
              type="date"
              value={filters.usingDate}
              onChange={(event) => setFilters((prev) => ({ ...prev, usingDate: event.target.value }))}
              onKeyDown={onFilterKeyDown}
              style={{ width: "100%" }}
            />
          </div>

          <div style={{ flex: "1 1 160px", minWidth: 0 }}>
            <div style={smallLabelStyle}>Return date</div>
            <input
              type="date"
              value={filters.returnDate}
              onChange={(event) => setFilters((prev) => ({ ...prev, returnDate: event.target.value }))}
              onKeyDown={onFilterKeyDown}
              style={{ width: "100%" }}
            />
          </div>

          <div style={{ flex: "1.6 1 360px", minWidth: "320px" }}>
            <div style={smallLabelStyle}>Search</div>
            <div style={{ display: "flex", gap: "8px", minWidth: 0, flexWrap: "nowrap", alignItems: "center" }}>
              <input
                value={filters.search}
                onChange={(event) => setFilters((prev) => ({ ...prev, search: event.target.value }))}
                onKeyDown={onFilterKeyDown}
                placeholder="Doc no. / requester / part no."
                style={{ flex: 1, minWidth: 0 }}
              />
              <button
                type="button"
                className="open-btn"
                onClick={applySearch}
                disabled={loading}
                style={{ flexShrink: 0, whiteSpace: "nowrap" }}
              >
                Search
              </button>
              <button
                type="button"
                className="open-btn"
                onClick={resetFilters}
                style={{ background: "#64748b", flexShrink: 0, whiteSpace: "nowrap" }}
              >
                Reset
              </button>
            </div>
          </div>
        </div>

        <div style={{ marginTop: "10px", display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <span style={{ color: "#64748b", fontSize: "12px", alignSelf: "center" }}>
            Result documents: {filteredSummaryRows.length}
          </span>
        </div>
      </div>

      <div className="dashboard-panel" style={plainTableSectionStyle}>
        <h2 style={{ marginBottom: "10px" }}>Dashboard</h2>
        <div className="table-wrapper" style={{ overflowX: "auto", width: "100%", maxWidth: "100%" }}>
          <table className="dashboard-table" style={{ minWidth: "1450px", borderCollapse: "collapse" }}>
            <thead>
              <tr>
                <th style={tableTh}>Document no.</th>
                <th style={tableTh}>Line no.</th>
                <th style={tableTh}>Model</th>
                <th style={tableTh}>Withdraw reason</th>
                <th style={tableTh}>Budget type</th>
                <th style={tableTh}>Remark</th>
                <th style={tableTh}>Requester</th>
                <th style={tableTh}>Section</th>
                <th style={tableTh}>Request date</th>
                <th style={tableTh}>Using date</th>
                <th style={tableTh}>Return date</th>
                <th style={tableTh}>Return remark</th>
                <th style={tableTh}>Depleted date</th>
                <th style={tableTh}>Status</th>
                <th style={tableTh}>...</th>
              </tr>
            </thead>
            <tbody>
              {filteredSummaryRows.length === 0 ? (
                <tr>
                  <td style={{ ...tableTd, textAlign: "center" }} colSpan={15}>
                    {loading ? "Loading..." : "No records"}
                  </td>
                </tr>
              ) : (
                filteredSummaryRows.map((row) => {
                  const badgeStyle = STATUS_BADGE_STYLES[row.status] || STATUS_BADGE_STYLES.Pending;
                  return (
                    <tr key={row.id}>
                      <td style={{ ...tableTd, textAlign: "left", fontWeight: 600 }}>{row.docNo || "-"}</td>
                      <td style={tableTd}>{row.lineNo || "-"}</td>
                      <td style={tableTd}>{row.model || "-"}</td>
                      <td style={tableTd}>{row.withdrawReason || "-"}</td>
                      <td style={tableTd}>{row.budgetType || "-"}</td>
                      <td style={tableTd}>{row.remark || "-"}</td>
                      <td style={tableTd}>{row.requester || "-"}</td>
                      <td style={tableTd}>{row.section || "-"}</td>
                      <td style={tableTd}>{formatDatePart(row.requestDate)}</td>
                      <td style={tableTd}>{formatDatePart(row.usingDate)}</td>
                      <td style={tableTd}>{formatDatePart(row.returnDate)}</td>
                      <td style={tableTd}>{row.returnRemark || "-"}</td>
                      <td style={tableTd}>{formatDatePart(row.depletedDate)}</td>
                      <td style={tableTd}>
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            padding: "3px 10px",
                            borderRadius: "999px",
                            border: `1px solid ${badgeStyle.borderColor}`,
                            color: badgeStyle.color,
                            background: badgeStyle.background,
                            fontWeight: 600,
                            fontSize: "12px",
                          }}
                        >
                          {row.status}
                        </span>
                      </td>
                      <td style={tableTd}>
                        <button
                          type="button"
                          onClick={() => navigate("/forms/material-withdraw/list")}
                          style={{
                            border: "1px solid #94a3b8",
                            borderRadius: "4px",
                            minWidth: "34px",
                            height: "22px",
                            cursor: "pointer",
                            background: "#f8fafc",
                          }}
                          title="Open document list"
                        >
                          ...
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="dashboard-panel" style={plainTableSectionStyle}>
        <h2 style={{ marginBottom: "10px" }}>Store report : Issue</h2>
        <div className="table-wrapper" style={{ overflowX: "auto", width: "100%", maxWidth: "100%" }}>
          <table className="dashboard-table" style={{ minWidth: "1820px", borderCollapse: "collapse" }}>
            <thead>
              <tr>
                <th style={{ ...tableTh, background: "#e8f7e8" }}>Request date</th>
                <th style={{ ...tableTh, background: "#e8f7e8" }}>Time</th>
                <th style={{ ...tableTh, background: "#e8f7e8" }}>Line no.</th>
                <th style={{ ...tableTh, background: "#e8f7e8" }}>Model</th>
                <th style={{ ...tableTh, background: "#e8f7e8" }}>Withdraw reason</th>
                <th style={{ ...tableTh, background: "#e8f7e8" }}>Remark</th>
                <th style={{ ...tableTh, background: "#e8f7e8" }}>Requester</th>
                <th style={{ ...tableTh, background: "#e8f7e8" }}>Section</th>
                <th style={{ ...tableTh, background: "#e8f7e8" }}>Part name</th>
                <th style={{ ...tableTh, background: "#e8f7e8" }}>Part no.</th>
                <th style={{ ...tableTh, background: "#e8f7e8" }}>Lot no.</th>
                <th style={{ ...tableTh, background: "#e8f7e8" }}>Request Qty (pcs)</th>
                <th style={{ ...tableTh, background: "#e8f7e8" }}>Issue Qty (pcs)</th>
                <th style={{ ...tableTh, background: "#e8f7e8" }}>Store operator</th>
                <th style={{ ...tableTh, background: "#e8f7e8" }}>Issue date</th>
                <th style={{ ...tableTh, background: "#e8f7e8" }}>Time</th>
              </tr>
            </thead>
            <tbody>
              {issueRows.length === 0 ? (
                <tr>
                  <td style={{ ...tableTd, textAlign: "center" }} colSpan={16}>
                    {loading ? "Loading..." : "No issue records"}
                  </td>
                </tr>
              ) : (
                paginatedIssueRows.map((row) => (
                  <tr key={row.key}>
                    <td style={tableTd}>{formatDatePart(row.requestDate)}</td>
                    <td style={tableTd}>{formatTimePart(row.requestDate)}</td>
                    <td style={tableTd}>{row.lineNo}</td>
                    <td style={tableTd}>{row.model}</td>
                    <td style={tableTd}>{row.withdrawReason}</td>
                    <td style={tableTd}>{row.remark}</td>
                    <td style={tableTd}>{row.requester}</td>
                    <td style={tableTd}>{row.section}</td>
                    <td style={{ ...tableTd, textAlign: "left" }}>{row.partName}</td>
                    <td style={{ ...tableTd, textAlign: "left" }}>{row.partNo}</td>
                    <td style={{ ...tableTd, textAlign: "left" }}>{row.lotNo}</td>
                    <td style={{ ...tableTd, textAlign: "right" }}>{fmtQty(row.requestQty)}</td>
                    <td style={{ ...tableTd, textAlign: "right" }}>{fmtQty(row.issueQty)}</td>
                    <td style={tableTd}>{row.storeOperator}</td>
                    <td style={tableTd}>{formatDatePart(row.issueDate)}</td>
                    <td style={tableTd}>{formatTimePart(row.issueDate)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-end",
            gap: "12px",
            marginTop: "12px",
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", color: "#475569" }}>
            <span style={{ fontSize: "12px" }}>
              Showing {issuePagination.start}-{issuePagination.end} of {issuePagination.totalRows}
            </span>
            <button
              type="button"
              className="open-btn"
              onClick={() => setIssuePage((prev) => Math.max(prev - 1, 1))}
              disabled={issuePage <= 1}
              style={{ minWidth: "72px" }}
            >
              Prev
            </button>
            <span style={{ fontSize: "12px", fontWeight: 600 }}>
              Page {issuePagination.page} / {issuePagination.pageCount}
            </span>
            <button
              type="button"
              className="open-btn"
              onClick={() => setIssuePage((prev) => Math.min(prev + 1, issuePageCount))}
              disabled={issuePage >= issuePageCount}
              style={{ minWidth: "72px" }}
            >
              Next
            </button>
          </div>

          <div style={{ display: "flex", alignItems: "flex-end", gap: "12px", flexWrap: "wrap", marginLeft: "auto" }}>
            <button
              type="button"
              className="open-btn"
              onClick={exportIssueReport}
              disabled={issueRows.length === 0}
              style={{ whiteSpace: "nowrap" }}
            >
              Export Excel
            </button>
            {buildSignatureStub()}
          </div>
        </div>
      </div>

      <div className="dashboard-panel" style={plainTableSectionStyle}>
        <h2 style={{ marginBottom: "10px" }}>Store report : Return</h2>
        <div className="table-wrapper" style={{ overflowX: "auto", width: "100%", maxWidth: "100%" }}>
          <table className="dashboard-table" style={{ minWidth: "1770px", borderCollapse: "collapse" }}>
            <thead>
              <tr>
                <th style={{ ...tableTh, background: "#dff4fb" }}>Return date</th>
                <th style={{ ...tableTh, background: "#dff4fb" }}>Time</th>
                <th style={{ ...tableTh, background: "#dff4fb" }}>Line no.</th>
                <th style={{ ...tableTh, background: "#dff4fb" }}>Model</th>
                <th style={{ ...tableTh, background: "#dff4fb" }}>Withdraw reason</th>
                <th style={{ ...tableTh, background: "#dff4fb" }}>Remark</th>
                <th style={{ ...tableTh, background: "#dff4fb" }}>Return by</th>
                <th style={{ ...tableTh, background: "#dff4fb" }}>Section</th>
                <th style={{ ...tableTh, background: "#dff4fb" }}>Part name</th>
                <th style={{ ...tableTh, background: "#dff4fb" }}>Part no.</th>
                <th style={{ ...tableTh, background: "#dff4fb" }}>Lot no.</th>
                <th style={{ ...tableTh, background: "#dff4fb" }}>Return Qty (pcs)</th>
                <th style={{ ...tableTh, background: "#dff4fb" }}>Store operator</th>
                <th style={{ ...tableTh, background: "#dff4fb" }}>Receive date</th>
                <th style={{ ...tableTh, background: "#dff4fb" }}>Time</th>
              </tr>
            </thead>
            <tbody>
              {returnRows.length === 0 ? (
                <tr>
                  <td style={{ ...tableTd, textAlign: "center" }} colSpan={15}>
                    {loading ? "Loading..." : "No return records"}
                  </td>
                </tr>
              ) : (
                paginatedReturnRows.map((row) => (
                  <tr key={row.key}>
                    <td style={tableTd}>{formatDatePart(row.returnDate)}</td>
                    <td style={tableTd}>{formatTimePart(row.returnDate)}</td>
                    <td style={tableTd}>{row.lineNo}</td>
                    <td style={tableTd}>{row.model}</td>
                    <td style={tableTd}>{row.withdrawReason}</td>
                    <td style={tableTd}>{row.remark}</td>
                    <td style={tableTd}>{row.returnBy}</td>
                    <td style={tableTd}>{row.section}</td>
                    <td style={{ ...tableTd, textAlign: "left" }}>{row.partName}</td>
                    <td style={{ ...tableTd, textAlign: "left" }}>{row.partNo}</td>
                    <td style={{ ...tableTd, textAlign: "left" }}>{row.lotNo}</td>
                    <td style={{ ...tableTd, textAlign: "right" }}>{fmtQty(row.returnQty)}</td>
                    <td style={tableTd}>{row.storeOperator}</td>
                    <td style={tableTd}>{formatDatePart(row.receiveDate)}</td>
                    <td style={tableTd}>{formatTimePart(row.receiveDate)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-end",
            gap: "12px",
            marginTop: "12px",
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", color: "#475569" }}>
            <span style={{ fontSize: "12px" }}>
              Showing {returnPagination.start}-{returnPagination.end} of {returnPagination.totalRows}
            </span>
            <button
              type="button"
              className="open-btn"
              onClick={() => setReturnPage((prev) => Math.max(prev - 1, 1))}
              disabled={returnPage <= 1}
              style={{ minWidth: "72px" }}
            >
              Prev
            </button>
            <span style={{ fontSize: "12px", fontWeight: 600 }}>
              Page {returnPagination.page} / {returnPagination.pageCount}
            </span>
            <button
              type="button"
              className="open-btn"
              onClick={() => setReturnPage((prev) => Math.min(prev + 1, returnPageCount))}
              disabled={returnPage >= returnPageCount}
              style={{ minWidth: "72px" }}
            >
              Next
            </button>
          </div>

          <div style={{ display: "flex", alignItems: "flex-end", gap: "12px", flexWrap: "wrap", marginLeft: "auto" }}>
            <button
              type="button"
              className="open-btn"
              onClick={exportReturnReport}
              disabled={returnRows.length === 0}
              style={{ whiteSpace: "nowrap" }}
            >
              Export Excel
            </button>
            {buildSignatureStub()}
          </div>
        </div>
      </div>

    </div>
  );
};

export default MaterialSection;
