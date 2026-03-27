const sanitizeText = (value) => {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length ? trimmed : undefined;
};

const isValidPositiveInteger = (value) => {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 1;
};

const validateWithdrawForm = (form) => {
  if (!form?.issueDate) return "กรุณาระบุ Withdraw date & Time";
  if (!sanitizeText(form.requesterId)) return "กรุณากรอก Requester ID";
  if (!sanitizeText(form.requestName)) return "กรุณากรอก Request name";
  if (!isValidPositiveInteger(form.withdrawQty)) return "Withdraw Qty ต้องเป็นตัวเลขมากกว่า 0";
  if (!sanitizeText(form.nozzleQrRaw)) return "กรุณาสแกน Nozzle QR code";
  if (!sanitizeText(form.nozzleLineNo) || !sanitizeText(form.nozzleNumber) || !sanitizeText(form.shankNumber)) {
    return "ข้อมูล Nozzle QR ยังไม่ครบ กรุณาสแกนใหม่ให้ได้ Line / Nozzle / Shank";
  }
  if (!sanitizeText(form.reason)) return "กรุณาเลือก Reason";
  return "";
};

const normalizeNozzleScanText = (value = "") =>
  String(value || "")
    .replace(/[\u001d\u001e\u0009]/g, "|")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001c\u001f\u007f]+/g, " ")
    .trim();

const maybeDecodeAsciiTriplets = (raw = "") => {
  const digits = String(raw || "").replace(/\D+/g, "");
  if (digits.length < 6) return "";

  const decodeFromOffset = (offset) => {
    const candidate = digits.slice(offset);
    const usableLength = candidate.length - (candidate.length % 3);
    if (usableLength < 6) return "";

    let decoded = "";
    let hadNewline = false;
    for (let i = 0; i < usableLength; i += 3) {
      const code = Number(candidate.slice(i, i + 3));
      if (!Number.isInteger(code)) return "";
      if (code === 10 || code === 13) {
        decoded += "\n";
        hadNewline = true;
        continue;
      }
      if (code < 32 || code > 126) return "";
      decoded += String.fromCharCode(code);
    }
    const normalized = normalizeNozzleScanText(decoded);
    if (!normalized) return "";
    if (normalized.length < 3 && /[A-Za-z]/.test(normalized)) return "";

    const hasAlpha = /[A-Za-z]/.test(normalized);
    const hasDigits = /\d/.test(normalized);
    const score = (hadNewline ? 2 : 0) + (hasAlpha ? 2 : 0) + (hasDigits ? 1 : 0) + normalized.length * 0.1;
    return { normalized, score };
  };

  let best = "";
  let bestScore = -1;
  for (let offset = 0; offset < 3; offset += 1) {
    const decoded = decodeFromOffset(offset);
    if (decoded && decoded.score > bestScore) {
      best = decoded.normalized;
      bestScore = decoded.score;
    }
  }
  return best;
};

const decodeAsciiDigitPayload = (value = "") => {
  const digits = String(value || "").replace(/\D+/g, "");
  if (digits.length < 7) return "";

  let index = digits.length;
  let decoded = "";
  let asciiCount = 0;

  while (index >= 2) {
    let consumed = false;
    if (index >= 3) {
      const code3 = Number(digits.slice(index - 3, index));
      if (code3 >= 48 && code3 <= 57) {
        decoded = `${String.fromCharCode(code3)}${decoded}`;
        asciiCount += 1;
        index -= 3;
        consumed = true;
      }
    }
    if (consumed) continue;

    const code2 = Number(digits.slice(index - 2, index));
    if (code2 >= 48 && code2 <= 57) {
      decoded = `${String.fromCharCode(code2)}${decoded}`;
      asciiCount += 1;
      index -= 2;
      continue;
    }
    break;
  }

  const prefix = digits.slice(0, index);
  if (!/^\d{0,3}$/.test(prefix)) return "";
  if (asciiCount < 2) return "";

  const candidate = `${prefix}${decoded}`;
  return /^\d{4,8}$/.test(candidate) ? candidate : "";
};

const looksLikeCompactModelToken = (value = "") => {
  const token = String(value || "").trim();
  if (!token || /[:=]/.test(token)) return false;
  if (!/[A-Za-z]/.test(token)) return false;
  if (/^\d+$/.test(token)) return false;
  if (!/\d/.test(token) && !/[./_-]/.test(token)) return false;
  if (/^\d{1,2}[/-][A-Za-z]{3}[/-]\d{2,4}$/i.test(token)) return false;
  return /^[A-Z0-9./_ -]{3,}$/i.test(token);
};

const looksLikeNozzleNumberToken = (value = "") => {
  const token = String(value || "").replace(/\s+/g, "");
  if (!token || token.includes(".")) return false;
  return (
    /[A-Za-z]/.test(token) &&
    /\d/.test(token) &&
    /^[A-Z0-9-]{3,}$/i.test(token) &&
    !/^(LN|LINE)\s*#?\s*\d{1,3}$/i.test(token)
  );
};

const parseNozzleQrString = (value = "") => {
  const original = normalizeNozzleScanText(value);
  if (!original) return { qrDisplay: "", nozzleModel: "", nozzleLineNo: "", nozzleNumber: "", shankNumber: "" };

  const rawLines = String(value || "").split(/\r?\n+/).map((l) => l.trim()).filter(Boolean);
  if (rawLines.length === 3) {
    const [lineCandidate, nozzleCandidate, shankCandidate] = rawLines;
    const lineNumeric = lineCandidate.replace(/[^0-9]/g, "");
    const shankNumeric = shankCandidate.replace(/\D+/g, "");
    if (lineNumeric && lineNumeric.length <= 3 && looksLikeNozzleNumberToken(nozzleCandidate) && shankNumeric.length >= 4 && shankNumeric.length <= 8) {
      return {
        qrDisplay: rawLines.join(" | "),
        nozzleModel: "",
        nozzleLineNo: `#${lineNumeric.padStart(2, "0")}`,
        nozzleNumber: nozzleCandidate.replace(/\s+/g, "").toUpperCase(),
        shankNumber: shankNumeric,
      };
    }
  }

  if (rawLines.length === 4) {
    const [modelCandidate, lineCandidate, nozzleCandidate, shankCandidate] = rawLines;
    const lineNumeric = lineCandidate.replace(/[^0-9]/g, "");
    const shankNumeric = shankCandidate.replace(/\D+/g, "");
    if (looksLikeCompactModelToken(modelCandidate) && lineNumeric && lineNumeric.length <= 3 && looksLikeNozzleNumberToken(nozzleCandidate) && shankNumeric.length >= 4 && shankNumeric.length <= 8) {
      return {
        qrDisplay: rawLines.join(" | "),
        nozzleModel: modelCandidate,
        nozzleLineNo: `#${lineNumeric.padStart(2, "0")}`,
        nozzleNumber: nozzleCandidate.replace(/\s+/g, "").toUpperCase(),
        shankNumber: shankNumeric,
      };
    }
  }

  if (rawLines.length >= 3 && rawLines.length <= 5) {
    const digitLines = rawLines.map((l) => l.replace(/\D+/g, "")).filter(Boolean);
    if (digitLines.length >= 3) {
      const lineDecoded = maybeDecodeAsciiTriplets(digitLines[1]) || "";
      const nozzleDecoded = maybeDecodeAsciiTriplets(digitLines[2]) || "";
      const shankDecoded = digitLines[3] ? maybeDecodeAsciiTriplets(digitLines[3]) || decodeAsciiDigitPayload(digitLines[3]) || "" : "";
      const lineNumeric = lineDecoded.replace(/[^\d]/g, "");
      const nozzleClean = nozzleDecoded.replace(/\s+/g, "");
      const shankNumeric = shankDecoded.replace(/[^\d]/g, "");
      if (lineNumeric && lineNumeric.length <= 2 && nozzleClean && /[A-Za-z]/.test(nozzleClean) && /\d/.test(nozzleClean) && shankNumeric && shankNumeric.length >= 4 && shankNumeric.length <= 8) {
        return {
          qrDisplay: rawLines.join(" | "),
          nozzleModel: "",
          nozzleLineNo: `#${lineNumeric.padStart(2, "0")}`,
          nozzleNumber: nozzleClean,
          shankNumber: shankNumeric,
        };
      }
    }
  }

  const parsed = {};
  const segments = original.split(/[|,;\n]+/).map((s) => s.trim()).filter(Boolean);
  const segResults = segments.map((seg) => {
    const digitsOnly = seg.replace(/\D+/g, "");
    const tripletDecoded = maybeDecodeAsciiTriplets(seg);
    const digitDecoded = /^\d{7,}$/.test(digitsOnly) ? decodeAsciiDigitPayload(seg) : "";
    let decoded = "";
    if (tripletDecoded && /^\d+$/.test(tripletDecoded) && digitDecoded && digitDecoded.length > tripletDecoded.length) decoded = digitDecoded;
    else if (tripletDecoded) decoded = tripletDecoded;
    else if (digitDecoded) decoded = digitDecoded;
    return { raw: seg, decoded, display: decoded || seg };
  });

  for (const { decoded } of segResults) {
    if (!decoded) continue;
    const subParts = decoded.split(/[\n]+/).map((s) => s.trim()).filter(Boolean);
    for (const part of subParts) {
      if (!parsed.nozzleNumber || parsed.nozzleNumber.includes(".")) {
        if (/[A-Za-z]/.test(part) && /\d/.test(part) && !part.includes(".") && /^[A-Z0-9-]{3,}$/i.test(part) && !/^(LN|LINE)\s*\d{1,3}$/i.test(part)) parsed.nozzleNumber = part;
      }
      if (!parsed.nozzleLineNo && /^\d{1,2}$/.test(part)) parsed.nozzleLineNo = `#${part.padStart(2, "0")}`;
      if (!parsed.shankNumber && /^\d{4,8}$/.test(part)) parsed.shankNumber = part;
    }
  }

  for (const { raw, decoded } of segResults) {
    if (decoded) continue;
    const [rawKey, ...rest] = raw.split(/[:=]/);
    if (rawKey && rest.length > 0) {
      const key = rawKey.toLowerCase().replace(/\s+/g, "");
      const val = rest.join(":").trim();
      if (val) {
        if (["model", "nozzlemodel"].includes(key) && !parsed.nozzleModel) parsed.nozzleModel = val;
        if (["line", "lineno", "nozzleline", "nozzlelineno"].includes(key) && !parsed.nozzleLineNo) parsed.nozzleLineNo = val;
        if (["nozzle", "nozzleno", "nozzlenumber"].includes(key) && !parsed.nozzleNumber) parsed.nozzleNumber = val;
        if (["shank", "shankno", "shanknumber"].includes(key) && !parsed.shankNumber) parsed.shankNumber = val;
      }
      continue;
    }
    const lineMatch = raw.match(/^#\s*(\d{1,3})$/) || raw.match(/^(?:LN|LINE)\s*#?\s*(\d{1,3})$/i);
    if (lineMatch && !parsed.nozzleLineNo) {
      parsed.nozzleLineNo = `#${lineMatch[1].padStart(2, "0")}`;
      continue;
    }
    if (!parsed.nozzleNumber || parsed.nozzleNumber.includes(".")) {
      if (/[A-Za-z]/.test(raw) && /\d/.test(raw) && !raw.includes(".") && /^[A-Z0-9-]{3,}$/i.test(raw) && !/^(LN|LINE)\s*\d{1,3}$/i.test(raw)) {
        parsed.nozzleNumber = raw;
        continue;
      }
    }
    if (!parsed.shankNumber && /^\d{4,8}$/.test(raw)) {
      parsed.shankNumber = raw;
      continue;
    }
    if (!parsed.shankNumber && /^\d{7,}$/.test(raw)) {
      const dd = decodeAsciiDigitPayload(raw);
      if (dd && /^\d{4,8}$/.test(dd)) {
        parsed.shankNumber = dd;
        continue;
      }
    }
    if (!parsed.nozzleLineNo && parsed.nozzleNumber && /^\d{1,2}$/.test(raw)) parsed.nozzleLineNo = `#${raw.padStart(2, "0")}`;
  }

  if (!parsed.nozzleLineNo) {
    const lineMatch = original.match(/line\s*no\.?\s*[:#]?\s*(#?\s*\d{1,3})/i);
    if (lineMatch) {
      const numeric = lineMatch[1].replace(/[^0-9]/g, "");
      if (numeric) parsed.nozzleLineNo = `#${numeric.padStart(2, "0")}`;
    }
  }

  return {
    qrDisplay: segResults.map((r) => r.display).join(" | "),
    nozzleModel: parsed.nozzleModel || "",
    nozzleLineNo: parsed.nozzleLineNo || "",
    nozzleNumber: parsed.nozzleNumber || "",
    shankNumber: parsed.shankNumber || "",
  };
};

export { sanitizeText, validateWithdrawForm, parseNozzleQrString };
