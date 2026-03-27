const MONTH_MAP = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  sept: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

const pad2 = (value) => String(value).padStart(2, "0");
const collapseScannerWhitespace = (value = "") =>
  Array.from(String(value || ""))
    .map((char) => {
      const code = char.charCodeAt(0);
      return code <= 31 || code === 127 ? " " : char;
    })
    .join("");
const normalizeScanText = (raw) =>
  collapseScannerWhitespace(raw)
    .replace(/\s+/g, " ")
    .trim();
const looksLikeDecodedScanPayload = (raw) => {
  const text = normalizeScanText(raw);
  if (!text) return false;

  return (
    /\b1B6[A-Z0-9]{5,}\b/i.test(text) ||
    /\b2035SC-1B1(?:-30C)?\b\s+[A-Z0-9-]{5,}\s+(?:[A-Za-z]{3,4}[/\s-]\d{1,2}[,\s/-]+\d{4}|20\d{6}|\d{4}[/-]\d{1,2}[/-]\d{1,2})\b/i.test(
      text
    ) ||
    /\b(?:2030SC|2035SC-1B1|WORLDROCK|8775HD6|8775S6D20S|87756D20S)\b/i.test(text) ||
    /\b(?:Batch(?:\s*number)?|LOT\s*NO\.?|Lot\s*No\.?|Expiration\s*Date|EXP\s*DATE|Expire(?:\s*date)?|guaranteed\s*period)\b/i.test(
      text
    ) ||
    /\b\d{6}-\d{3}-\d{4}\b/.test(text) ||
    /\b\d{6}-\d\b/.test(text)
  );
};
const maybeDecodeAsciiTriplets = (raw) => {
  const digits = String(raw || "").replace(/\D+/g, "");
  if (digits.length < 18) return "";

  const decodeFromOffset = (offset) => {
    const candidate = digits.slice(offset);
    const usableLength = candidate.length - (candidate.length % 3);
    if (usableLength < 18) return "";

    let decoded = "";
    let hadNewline = false;
    for (let i = 0; i < usableLength; i += 3) {
      const code = Number(candidate.slice(i, i + 3));
      if (!Number.isInteger(code)) return "";
      if (code === 2 || code === 3) {
        continue;
      }
      if (code === 9 || code === 10 || code === 13 || code === 29 || code === 30) {
        decoded += "\n";
        hadNewline = true;
        continue;
      }
      if (code < 32 || code > 126) return "";
      decoded += String.fromCharCode(code);
    }

    const normalized = normalizeScanText(decoded);
    if (!looksLikeDecodedScanPayload(normalized)) return "";

    const score =
      (hadNewline ? 2 : 0) +
      (/[A-Za-z]/.test(normalized) ? 2 : 0) +
      (/\d/.test(normalized) ? 1 : 0) +
      (/[,:/-]/.test(normalized) ? 1 : 0) +
      normalized.length * 0.1;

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

const toInputDatetime = (year, month, day) => {
  const y = Number(year);
  const m = Number(month);
  const d = Number(day);
  if (!y || !m || !d) return "";
  return `${y}-${pad2(m)}-${pad2(d)}T00:00`;
};

const parseDateToken = (raw) => {
  const value = normalizeScanText(raw);
  if (!value) return "";

  let match = value.match(/\b(\d{4})[/-](\d{1,2})[/-](\d{1,2})\b/);
  if (match) {
    return toInputDatetime(match[1], match[2], match[3]);
  }

  // Compact format from some labels/scanners: YYYYMMDD
  match = value.match(/\b(20\d{2})(\d{2})(\d{2})\b/);
  if (match) {
    return toInputDatetime(match[1], match[2], match[3]);
  }

  match = value.match(/\b([A-Za-z]{3,4})[/\s-](\d{1,2})[,\s/-]+(\d{4})\b/);
  if (match) {
    const month = MONTH_MAP[match[1].toLowerCase()];
    if (!month) return "";
    return toInputDatetime(match[3], month, match[2]);
  }

  return "";
};

const detectAdhesiveType = (raw, currentAdhesiveType = "") => {
  const text = normalizeScanText(raw).toUpperCase();
  const current = String(currentAdhesiveType || "");

  if (text.includes("WORLDROCK") || text.includes("8775HD6") || text.includes("8775S6D20S") || text.includes("87756D20S")) {
    if (text.includes("8775HD6")) return { adhesiveType: "Worldrock 8775HD6-3g" };
    if (text.includes("8775S6D20S") || text.includes("87756D20S")) {
      return { adhesiveType: "Worldrock 87756D20S-14g" };
    }
  }

  if (text.includes("2035SC-1B1")) {
    if (text.includes("5G")) return { adhesiveType: "Ablestik 2035SC-1B1-5g" };
    if (text.includes("-30C") || text.includes("3G")) return { adhesiveType: "Ablestik 2035SC-1B1-3g" };
    if (current.startsWith("Ablestik 2035SC-1B1-")) return { adhesiveType: current };
    return {
      adhesiveType: "Ablestik 2035SC-1B1-3g",
      warning: "Detected 2035SC-1B1 family. Defaulted to 3g, please verify.",
    };
  }

  if (text.includes("2030SC")) {
    if (text.includes("13.5") || text.includes("13.50")) return { adhesiveType: "Ablestik 2030SC-13.5g" };
    if (text.includes("1.5")) return { adhesiveType: "Ablestik 2030SC-1.5g" };
    if (current.startsWith("Ablestik 2030SC-")) return { adhesiveType: current };
    return {
      warning: "Detected 2030SC family but weight was not found. Please select adhesive type manually.",
    };
  }

  return {};
};

const extractBatchNo = (raw) => {
  const text = normalizeScanText(raw);

  let match = text.match(/\b(?:Batch(?:\s*number)?|LOT\s*NO\.?|Lot\s*No\.?)\s*[:#]?\s*([A-Z0-9-]{4,})\b/i);
  if (match) return match[1].trim();

  // Typical Ablestik carton token, sometimes appears inside longer scanned text.
  match = text.match(/\b(1B6[A-Z0-9]{5,})\b/i);
  if (match) return match[1].trim();

  // 2035SC QR style: TYPE,BATCH,DATE
  match = text.match(/^\s*[^,\n]+,\s*([A-Z0-9-]{5,})\s*,\s*[^,\n]+\s*$/i);
  if (match) return match[1].trim();

  // 2035SC scanner payload where separators arrive as spaces/newlines after normalization.
  match = text.match(
    /\b2035SC-1B1(?:-30C)?\b\s+([A-Z0-9-]{5,})\s+(?:[A-Za-z]{3,4}[/\s-]\d{1,2}[,\s/-]+\d{4}|20\d{6}|\d{4}[/-]\d{1,2}[/-]\d{1,2})\b/i
  );
  if (match) return match[1].trim();

  // Worldrock barcode style example: 4-12273-250924-101-0262 => lot 250924-1
  match = text.match(/(?:^|\D)(\d{6})-(\d{3})-(\d{4})(?:\D|$)/);
  if (match) return `${match[1]}-${match[2].charAt(0)}`;

  // Same Worldrock barcode but scanner removes hyphens: 4122732509241010262
  match = text.match(/\b(\d{6})(\d{6})(\d{3})(\d{4})\b/);
  if (match) return `${match[2]}-${match[3].charAt(0)}`;

  // Worldrock lot only style
  match = text.match(/\b(\d{6}-\d)\b/);
  if (match) return match[1];

  return "";
};

const extractExpireDate = (raw) => {
  const text = normalizeScanText(raw);

  let match = text.match(
    /\b(?:Expiration\s*Date|EXP\s*DATE|Expire(?:\s*date)?|guaranteed\s*period)\s*[:#]?\s*([A-Za-z]{3,4}[/\s-]\d{1,2}[,\s/-]+\d{4}|\d{4}[/-]\d{1,2}[/-]\d{1,2})\b/i
  );
  if (match) return parseDateToken(match[1]);

  // 2035SC QR style: TYPE,BATCH,DATE
  match = text.match(/^\s*[^,\n]+,\s*[A-Z0-9-]{5,}\s*,\s*([^,\n]+)\s*$/i);
  if (match) {
    const parsed = parseDateToken(match[1]);
    if (parsed) return parsed;
  }

  // 2035SC scanner payload where separators arrive as spaces/newlines after normalization.
  match = text.match(
    /\b2035SC-1B1(?:-30C)?\b\s+[A-Z0-9-]{5,}\s+([A-Za-z]{3,4}[/\s-]\d{1,2}[,\s/-]+\d{4}|20\d{6}|\d{4}[/-]\d{1,2}[/-]\d{1,2})\b/i
  );
  if (match) {
    const parsed = parseDateToken(match[1]);
    if (parsed) return parsed;
  }

  // Fallback: find one likely date anywhere
  match = text.match(
    /\b(\d{4}[/-]\d{1,2}[/-]\d{1,2}|20\d{6}|[A-Za-z]{3,4}[/\s-]\d{1,2}[,\s/-]+\d{4})\b/
  );
  if (match) return parseDateToken(match[1]);

  return "";
};

const extractQty = (raw) => {
  const text = normalizeScanText(raw);

  let match = text.match(/\bQuantity\s*[:#]?\s*(\d{1,4})\b/i);
  if (match) return match[1];

  // Common text fragments from carton labels: "QTY PC./75"
  match = text.match(/\bQTY\b[^0-9]{0,12}(\d{1,4})\b/i);
  if (match) return match[1];

  return "";
};

export const parseAdhesiveScan = (rawScanText, options = {}) => {
  const originalRaw = String(rawScanText || "");
  const raw = normalizeScanText(rawScanText);
  const decodedTripletRaw = maybeDecodeAsciiTriplets(raw);
  const parseText = normalizeScanText(decodedTripletRaw ? `${raw} ${decodedTripletRaw}` : raw);
  const currentAdhesiveType = options.currentAdhesiveType || "";

  if (!raw) {
    return {
      ok: false,
      profile: "empty",
      warnings: ["Raw scan text is empty."],
      fields: {},
    };
  }

  const warnings = [];
  const fields = {};
  const upper = parseText.toUpperCase();

  let profile = "generic";
  if (/\b1B6[A-Z0-9]{5,}\b/i.test(parseText)) {
    profile = "ablestik_2030_qr_batch_only";
  } else if (
    upper.includes("2035SC-1B1") &&
    (parseText.includes(",") ||
      /\b2035SC-1B1(?:-30C)?\b\s+[A-Z0-9-]{5,}\s+(?:[A-Za-z]{3,4}[/\s-]\d{1,2}[,\s/-]+\d{4}|20\d{6}|\d{4}[/-]\d{1,2}[/-]\d{1,2})\b/i.test(
        parseText
      ))
  ) {
    profile = "ablestik_2035_qr_multi_field";
  } else if (
    upper.includes("WORLDROCK") ||
    /(?:^|\D)\d{6}-\d(?:\D|$)/.test(parseText) ||
    /\d{6}-\d{3}-\d{4}/.test(parseText) ||
    /\b\d{6}\d{6}\d{3}\d{4}\b/.test(parseText)
  ) {
    profile = "worldrock_label_or_barcode";
  } else if (upper.includes("LOCTITE") || upper.includes("ABLESTIK")) {
    profile = "ablestik_label_text";
  }

  const typeResult = detectAdhesiveType(parseText, currentAdhesiveType);
  if (typeResult.adhesiveType) fields.adhesiveType = typeResult.adhesiveType;
  if (typeResult.warning) warnings.push(typeResult.warning);

  const batchNo = extractBatchNo(parseText);
  if (batchNo) fields.batchNo = batchNo;

  const expireDatetime = extractExpireDate(parseText);
  if (expireDatetime) fields.expireDatetime = expireDatetime;

  const qty = extractQty(parseText);
  if (qty) fields.qty = qty;

  if (!fields.batchNo) warnings.push("Batch no could not be parsed automatically.");
  if (!fields.expireDatetime) warnings.push("Expire date could not be parsed automatically (manual input may be required).");
  if (!fields.adhesiveType) warnings.push("Adhesive type could not be parsed automatically.");

  const matchedFields = Object.keys(fields);
  const completeness = matchedFields.length >= 3 ? "high" : matchedFields.length >= 2 ? "medium" : "low";

  return {
    ok: matchedFields.length > 0,
    profile,
    completeness,
    raw: originalRaw,
    fields,
    warnings,
    matchedFields,
  };
};

export default parseAdhesiveScan;
