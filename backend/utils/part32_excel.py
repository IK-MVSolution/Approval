"""
Part 3.2 Excel template export/import for JNHK (Japan) approval.
Template is sent to Japan; they fill and return the file; staff upload to update Part 3.2 data and stamp images.
"""
from __future__ import annotations

import io
import json
import mimetypes
import posixpath
from zipfile import ZipFile
from datetime import date, datetime
from typing import Any
import xml.etree.ElementTree as ET

from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill

# Fixed row layout for consistent import
ROW_TITLE = 1
ROW_DOC_NO = 2
ROW_PCN_NAME = 3
ROW_PCN_DATE = 4
ROW_REQUEST_FROM_REQUester = 5
ROW_JNHK_INFORM_DATE = 6
ROW_GPCN_RESULT = 7
ROW_TABLE_HEADER = 8
# JNHK signers: rows 9-14
ROW_PPD_MGR = 9
ROW_ENG_MGR = 10
ROW_KOMA_MFG = 11
ROW_KOMA_PE = 12
ROW_CQE_MGR = 13
ROW_QA_DIRECTOR = 14
ROW_REMARK = 15

# Legacy template row layout kept for import/stamp backward compatibility.
LEGACY_ROW_JNHK_INFORM_DATE = 7
LEGACY_ROW_GPCN_RESULT = 8
LEGACY_ROW_JNHK_REMARK = 9
LEGACY_ROW_PPD_MGR = 11
LEGACY_ROW_ENG_MGR = 12
LEGACY_ROW_KOMA_MFG = 13
LEGACY_ROW_KOMA_PE = 14
LEGACY_ROW_CQE_MGR = 15
LEGACY_ROW_QA_DIRECTOR = 16
LEGACY_ROW_QA_DIRECTOR_DECISION = 15

COL_LABEL = 1  # A
COL_VALUE = 2   # B
COL_STAMP = 3   # C
COL_QA_DECISION = 4  # D

JNHK_ROLE_ROWS = {
    "ppdMgr": ROW_PPD_MGR,
    "engMgr": ROW_ENG_MGR,
    "komaMfgMgr": ROW_KOMA_MFG,
    "komaPeMgr": ROW_KOMA_PE,
    "cqeMgr": ROW_CQE_MGR,
    "qaDirectorSign": ROW_QA_DIRECTOR,
}


def _loads(text: str | None, default: dict | None = None) -> dict:
    if not text or not text.strip():
        return default or {}
    try:
        return json.loads(text)
    except Exception:
        return default or {}


def _cell(ws, row: int, col: int):
    return ws.cell(row=row, column=col)


def build_part32_workbook(record) -> io.BytesIO:
    """Build Excel workbook for Part 3.2 template (export)."""
    wb = Workbook()
    ws = wb.active
    ws.title = "Part 3.2 G-PCN"
    header_fill = PatternFill(start_color="E7A6DE", end_color="E7A6DE", fill_type="solid")
    label_fill = PatternFill(start_color="E0E0E0", end_color="E0E0E0", fill_type="solid")
    input_fill = PatternFill(start_color="FFFCE6", end_color="FFFCE6", fill_type="solid")  # light yellow for cells JNHK must fill

    # Title
    _cell(ws, ROW_TITLE, COL_LABEL).value = "Part 3.2 G-PCN Approval"
    _cell(ws, ROW_TITLE, COL_LABEL).font = Font(bold=True, size=14)
    _cell(ws, ROW_TITLE, COL_LABEL).fill = header_fill
    ws.merge_cells(start_row=ROW_TITLE, start_column=COL_LABEL, end_row=ROW_TITLE, end_column=4)

    # Document No
    _cell(ws, ROW_DOC_NO, COL_LABEL).value = "Document No."
    _cell(ws, ROW_DOC_NO, COL_LABEL).fill = label_fill
    _cell(ws, ROW_DOC_NO, COL_VALUE).value = (record.doc_no or "") if record else ""

    # PCN Coordinator
    _cell(ws, ROW_PCN_NAME, COL_LABEL).value = "PCN Coordinator Name"
    _cell(ws, ROW_PCN_NAME, COL_LABEL).fill = label_fill
    m = _loads(getattr(record, "part3_signoff_matrix", None)) if record else {}
    jnhk = m.get("jnhk") or {}
    pcn_name_cell = _cell(ws, ROW_PCN_NAME, COL_VALUE)
    pcn_name_cell.value = jnhk.get("pcnCoordinatorName") or ""
    pcn_name_cell.fill = input_fill

    _cell(ws, ROW_PCN_DATE, COL_LABEL).value = "PCN Coordinator Date"
    _cell(ws, ROW_PCN_DATE, COL_LABEL).fill = label_fill
    pcn_date_cell = _cell(ws, ROW_PCN_DATE, COL_VALUE)
    pcn_date_cell.value = jnhk.get("pcnCoordinatorDate") or ""
    pcn_date_cell.fill = input_fill

    # 3.2.1
    _cell(ws, ROW_REQUEST_FROM_REQUester, COL_LABEL).value = "3.2.1 Request from requester (Refer part 1)"
    _cell(ws, ROW_REQUEST_FROM_REQUester, COL_LABEL).fill = label_fill
    val = getattr(record, "part32_request_from_requester", None) if record else None
    req_cell = _cell(ws, ROW_REQUEST_FROM_REQUester, COL_VALUE)
    req_cell.value = "Yes" if val == "yes" else ("No" if val == "no" else "Yes / No")
    req_cell.fill = input_fill

    # 3.2.2
    _cell(ws, ROW_JNHK_INFORM_DATE, COL_LABEL).value = "3.2.2 JNHK inform Date"
    _cell(ws, ROW_JNHK_INFORM_DATE, COL_LABEL).fill = label_fill
    jnhk_inform_cell = _cell(ws, ROW_JNHK_INFORM_DATE, COL_VALUE)
    jnhk_inform_cell.value = (
        (getattr(record, "part32_jnhk_inform_date", None) or getattr(record, "part32_inform_to_jnhk_date", None) or "")
        if record else ""
    )
    jnhk_inform_cell.fill = input_fill

    # 3.2.3
    _cell(ws, ROW_GPCN_RESULT, COL_LABEL).value = "3.2.3 JNHK G-PCN Approved Result"
    _cell(ws, ROW_GPCN_RESULT, COL_LABEL).fill = label_fill
    res = getattr(record, "part32_gpcn_approved_result", None) if record else None
    gpcn_cell = _cell(ws, ROW_GPCN_RESULT, COL_VALUE)
    gpcn_cell.value = (
        "Approved" if res == "approved" else
        "Conditionally Approved" if res == "conditional" else
        "Unapproved" if res == "rejected" else "Approved / Conditionally Approved / Unapproved"
    )
    gpcn_cell.fill = input_fill

    # Table header
    _cell(ws, ROW_TABLE_HEADER, COL_LABEL).value = "Role"
    _cell(ws, ROW_TABLE_HEADER, COL_VALUE).value = "Name / Sign"
    _cell(ws, ROW_TABLE_HEADER, COL_STAMP).value = "Stamp (paste image here)"
    _cell(ws, ROW_TABLE_HEADER, COL_QA_DECISION).value = "Instruction or remarks from JNHK"
    for c in range(1, 5):
        _cell(ws, ROW_TABLE_HEADER, c).font = Font(bold=True)
        _cell(ws, ROW_TABLE_HEADER, c).fill = label_fill

    roles = [
        (ROW_PPD_MGR, "PPD1/Mgr (sign)", "ppdMgr"),
        (ROW_ENG_MGR, "ENG/Mgr (sign)", "engMgr"),
        (ROW_KOMA_MFG, "Koma MFG/Mgr (sign)", "komaMfgMgr"),
        (ROW_KOMA_PE, "Koma PE/Mgr (sign)", "komaPeMgr"),
        (ROW_CQE_MGR, "CQE/Mgr (sign)", "cqeMgr"),
        (ROW_QA_DIRECTOR, "QA Director of DDS (sign)", "qaDirectorSign"),
    ]
    for row, label, key in roles:
        _cell(ws, row, COL_LABEL).value = label
        _cell(ws, row, COL_LABEL).fill = label_fill
        value_cell = _cell(ws, row, COL_VALUE)
        value_cell.value = jnhk.get(key) or ""
        value_cell.fill = input_fill
        # Stamp column: visually indicate where to paste stamp image
        stamp_cell = _cell(ws, row, COL_STAMP)
        stamp_cell.fill = input_fill
        instruction_key = f"{key}Remark"
        instruction_cell = _cell(ws, row, COL_QA_DECISION)
        instruction_cell.value = jnhk.get(instruction_key) or ""
        instruction_cell.fill = input_fill

    # Remark
    _cell(ws, ROW_REMARK, COL_LABEL).value = "Remark"
    _cell(ws, ROW_REMARK, COL_LABEL).fill = label_fill
    final_remark_cell = _cell(ws, ROW_REMARK, COL_VALUE)
    final_remark_cell.value = jnhk.get("remark") or ""
    final_remark_cell.fill = input_fill
    ws.merge_cells(start_row=ROW_REMARK, start_column=COL_VALUE, end_row=ROW_REMARK, end_column=4)

    # Column widths
    ws.column_dimensions["A"].width = 38
    ws.column_dimensions["B"].width = 28
    ws.column_dimensions["C"].width = 28
    ws.column_dimensions["D"].width = 22

    out = io.BytesIO()
    wb.save(out)
    out.seek(0)
    return out


def _image_row(anchor) -> int | None:
    """Get 1-based row from openpyxl image anchor (for mapping stamp to role)."""
    try:
        if isinstance(anchor, str) and anchor:
            # e.g. "C10" -> row 10
            import re
            m = re.match(r"^[A-Z]+(\d+)$", anchor.strip().upper())
            if m:
                return int(m.group(1))
        if hasattr(anchor, "_from") and anchor._from:
            # 0-based row in openpyxl -> 1-based
            r = getattr(anchor._from, "row", None)
            return (r + 1) if r is not None else None
        if hasattr(anchor, "one_cell_anchor") and anchor.one_cell_anchor:
            a = anchor.one_cell_anchor
            fr = getattr(a, "from", None) or getattr(a, "_from", None)
            if fr is not None:
                r = getattr(fr, "row", None)
                return (r + 1) if r is not None else None
        if hasattr(anchor, "two_cell_anchor") and anchor.two_cell_anchor:
            a = anchor.two_cell_anchor
            fr = getattr(a, "from", None) or getattr(a, "_from", None)
            if fr is not None:
                r = getattr(fr, "row", None)
                return (r + 1) if r is not None else None
    except Exception:
        pass
    return None


def _row_to_stamp_key(row_1based: int) -> str | None:
    """Map Excel row (1-based) to jnhk signer key for stamp."""
    return {
        ROW_PPD_MGR: "ppdMgrStampUrl",
        ROW_ENG_MGR: "engMgrStampUrl",
        ROW_KOMA_MFG: "komaMfgMgrStampUrl",
        ROW_KOMA_PE: "komaPeMgrStampUrl",
        ROW_CQE_MGR: "cqeMgrStampUrl",
        ROW_QA_DIRECTOR: "qaDirectorStampUrl",
        LEGACY_ROW_PPD_MGR: "ppdMgrStampUrl",
        LEGACY_ROW_ENG_MGR: "engMgrStampUrl",
        LEGACY_ROW_KOMA_MFG: "komaMfgMgrStampUrl",
        LEGACY_ROW_KOMA_PE: "komaPeMgrStampUrl",
        LEGACY_ROW_CQE_MGR: "cqeMgrStampUrl",
        LEGACY_ROW_QA_DIRECTOR: "qaDirectorStampUrl",
    }.get(row_1based)


def _resolve_zip_target(base_part: str, target: str) -> str:
    base_dir = posixpath.dirname(base_part)
    return posixpath.normpath(posixpath.join(base_dir, target))


def _extract_rich_cell_images(raw_bytes: bytes) -> dict[str, tuple[bytes, str]]:
    """
    Extract Excel "in-cell image" values (Rich Data / LocalImage) as cell_ref -> (image_bytes, mime).
    This covers newer Excel files where stamped images are stored as rich values instead of drawings.
    """
    main_ns = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
    rich_ns = {"rd": "http://schemas.microsoft.com/office/spreadsheetml/2017/richdata"}
    rich_rel_ns = {"rr": "http://schemas.microsoft.com/office/spreadsheetml/2022/richvaluerel"}
    rel_ns = {"rel": "http://schemas.openxmlformats.org/package/2006/relationships"}

    def _read_xml(zip_file: ZipFile, name: str):
        try:
            return ET.fromstring(zip_file.read(name))
        except KeyError:
            return None

    with ZipFile(io.BytesIO(raw_bytes)) as zf:
        workbook = _read_xml(zf, "xl/workbook.xml")
        workbook_rels = _read_xml(zf, "xl/_rels/workbook.xml.rels")
        metadata = _read_xml(zf, "xl/metadata.xml")
        rich_values = _read_xml(zf, "xl/richData/rdrichvalue.xml")
        rich_value_rel = _read_xml(zf, "xl/richData/richValueRel.xml")
        rich_value_rel_rels = _read_xml(zf, "xl/richData/_rels/richValueRel.xml.rels")
        if not all([workbook, workbook_rels, metadata, rich_values, rich_value_rel, rich_value_rel_rels]):
            return {}

        sheet = workbook.find("m:sheets/m:sheet", main_ns)
        if sheet is None:
            return {}
        sheet_rel_id = sheet.attrib.get("{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id")
        if not sheet_rel_id:
            return {}

        sheet_target = None
        for rel in workbook_rels.findall("rel:Relationship", rel_ns):
            if rel.attrib.get("Id") == sheet_rel_id:
                sheet_target = _resolve_zip_target("xl/workbook.xml", rel.attrib.get("Target", ""))
                break
        if not sheet_target:
            return {}

        sheet_xml = _read_xml(zf, sheet_target)
        if sheet_xml is None:
            return {}

        future_meta = metadata.find("m:futureMetadata", main_ns)
        future_books = future_meta.findall("m:bk", main_ns) if future_meta is not None else []
        value_meta = metadata.find("m:valueMetadata", main_ns)
        value_books = value_meta.findall("m:bk", main_ns) if value_meta is not None else []
        rich_value_nodes = rich_values.findall("rd:rv", rich_ns)
        rich_rel_nodes = rich_value_rel.findall("rr:rel", rich_rel_ns)

        image_target_by_rel_id: dict[str, str] = {}
        for rel in rich_value_rel_rels.findall("rel:Relationship", rel_ns):
            image_target_by_rel_id[rel.attrib.get("Id", "")] = _resolve_zip_target(
                "xl/richData/richValueRel.xml",
                rel.attrib.get("Target", ""),
            )

        image_cache: dict[str, tuple[bytes, str]] = {}
        cell_images: dict[str, tuple[bytes, str]] = {}

        def _load_image_by_rich_index(rich_index: int):
            if rich_index < 0 or rich_index >= len(rich_value_nodes):
                return None
            value_nodes = rich_value_nodes[rich_index].findall("rd:v", rich_ns)
            if not value_nodes:
                return None
            try:
                image_rel_index = int((value_nodes[0].text or "").strip())
            except Exception:
                return None
            if image_rel_index < 0 or image_rel_index >= len(rich_rel_nodes):
                return None
            rel_id = rich_rel_nodes[image_rel_index].attrib.get("{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id")
            if not rel_id:
                return None
            image_part = image_target_by_rel_id.get(rel_id)
            if not image_part:
                return None
            if image_part in image_cache:
                return image_cache[image_part]
            data = zf.read(image_part)
            mime = mimetypes.guess_type(image_part)[0] or "image/png"
            image_cache[image_part] = (data, mime)
            return image_cache[image_part]

        for cell in sheet_xml.findall(".//m:c", main_ns):
            cell_ref = cell.attrib.get("r", "")
            vm_raw = cell.attrib.get("vm")
            if not cell_ref or vm_raw is None:
                continue
            try:
                vm_index = int(vm_raw)
            except Exception:
                continue

            candidate_value_meta_indexes = []
            if 0 <= vm_index - 1 < len(value_books):
                candidate_value_meta_indexes.append(vm_index - 1)
            if 0 <= vm_index < len(value_books):
                candidate_value_meta_indexes.append(vm_index)

            image_payload = None
            for value_meta_index in candidate_value_meta_indexes:
                rc = value_books[value_meta_index].find("m:rc", main_ns)
                if rc is None:
                    continue
                try:
                    future_index = int((rc.attrib.get("v") or "").strip())
                except Exception:
                    continue
                if future_index < 0 or future_index >= len(future_books):
                    continue
                rvb = future_books[future_index].find(".//rd:rvb", rich_ns)
                if rvb is None:
                    continue
                try:
                    rich_index = int((rvb.attrib.get("i") or "").strip())
                except Exception:
                    continue
                image_payload = _load_image_by_rich_index(rich_index)
                if image_payload:
                    break

            if image_payload:
                cell_images[cell_ref] = image_payload

        return cell_images


def _extract_drawing_images_by_row(raw_bytes: bytes) -> list[tuple[int | None, bytes, str]]:
    """
    Extract drawing images with their anchored row (1-based) directly from XLSX zip parts.
    This complements openpyxl ws._images which can miss some modern Excel image forms.
    """
    rel_ns = {"rel": "http://schemas.openxmlformats.org/package/2006/relationships"}
    main_ns = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
    xdr_ns = {"xdr": "http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing"}
    a_ns = {"a": "http://schemas.openxmlformats.org/drawingml/2006/main"}

    def _read_xml(zip_file: ZipFile, name: str):
        try:
            return ET.fromstring(zip_file.read(name))
        except Exception:
            return None

    def _iter_sheet_parts(zf: ZipFile) -> list[str]:
        workbook = _read_xml(zf, "xl/workbook.xml")
        workbook_rels = _read_xml(zf, "xl/_rels/workbook.xml.rels")
        if workbook is None or workbook_rels is None:
            return []
        rel_target_by_id: dict[str, str] = {}
        for rel in workbook_rels.findall("rel:Relationship", rel_ns):
            rid = rel.attrib.get("Id", "")
            target = rel.attrib.get("Target", "")
            if rid and target:
                rel_target_by_id[rid] = _resolve_zip_target("xl/workbook.xml", target)
        parts: list[str] = []
        sheets = workbook.findall("m:sheets/m:sheet", main_ns)
        for sheet in sheets:
            rid = sheet.attrib.get("{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id")
            part = rel_target_by_id.get(rid or "")
            if part:
                parts.append(part)
        return parts

    extracted: list[tuple[int | None, bytes, str]] = []
    with ZipFile(io.BytesIO(raw_bytes)) as zf:
        for sheet_part in _iter_sheet_parts(zf):
            rel_part = f"{posixpath.dirname(sheet_part)}/_rels/{posixpath.basename(sheet_part)}.rels"
            sheet_rels = _read_xml(zf, rel_part)
            if sheet_rels is None:
                continue
            drawing_part = None
            for rel in sheet_rels.findall("rel:Relationship", rel_ns):
                rel_type = rel.attrib.get("Type", "")
                if rel_type.endswith("/drawing"):
                    drawing_part = _resolve_zip_target(sheet_part, rel.attrib.get("Target", ""))
                    break
            if not drawing_part:
                continue

            drawing_xml = _read_xml(zf, drawing_part)
            drawing_rels = _read_xml(zf, f"{posixpath.dirname(drawing_part)}/_rels/{posixpath.basename(drawing_part)}.rels")
            if drawing_xml is None or drawing_rels is None:
                continue

            image_part_by_rid: dict[str, str] = {}
            for rel in drawing_rels.findall("rel:Relationship", rel_ns):
                rid = rel.attrib.get("Id", "")
                target = rel.attrib.get("Target", "")
                if rid and target:
                    image_part_by_rid[rid] = _resolve_zip_target(drawing_part, target)

            for anchor_tag in ("xdr:oneCellAnchor", "xdr:twoCellAnchor"):
                for anchor in drawing_xml.findall(anchor_tag, xdr_ns):
                    from_node = anchor.find("xdr:from", xdr_ns)
                    row_node = from_node.find("xdr:row", xdr_ns) if from_node is not None else None
                    if row_node is None:
                        continue
                    try:
                        row_1based = int((row_node.text or "").strip()) + 1
                    except Exception:
                        continue
                    blip = anchor.find(".//a:blip", a_ns)
                    if blip is None:
                        continue
                    rid = blip.attrib.get("{http://schemas.openxmlformats.org/officeDocument/2006/relationships}embed")
                    image_part = image_part_by_rid.get(rid or "")
                    if not image_part:
                        continue
                    try:
                        image_bytes = zf.read(image_part)
                    except Exception:
                        continue
                    mime = mimetypes.guess_type(image_part)[0] or "image/png"
                    extracted.append((row_1based, image_bytes, mime))
            for anchor in drawing_xml.findall("xdr:absoluteAnchor", xdr_ns):
                blip = anchor.find(".//a:blip", a_ns)
                if blip is None:
                    continue
                rid = blip.attrib.get("{http://schemas.openxmlformats.org/officeDocument/2006/relationships}embed")
                image_part = image_part_by_rid.get(rid or "")
                if not image_part:
                    continue
                try:
                    image_bytes = zf.read(image_part)
                except Exception:
                    continue
                mime = mimetypes.guess_type(image_part)[0] or "image/png"
                extracted.append((None, image_bytes, mime))
    return extracted


def parse_part32_workbook(stream, save_image_callback=None) -> tuple[dict[str, Any], dict[str, str]]:
    """
    Parse uploaded Part 3.2 Excel.
    Returns (field_updates, stamp_urls).
    field_updates: dict suitable for PATCH (camelCase keys) and part3SignoffMatrix.jnhk updates.
    stamp_urls: role key -> uploaded image URL (from save_image_callback(role_key, image_bytes, mime)).
    """
    from openpyxl import load_workbook

    raw_bytes = stream.read() if hasattr(stream, "read") else stream
    wb = load_workbook(io.BytesIO(raw_bytes), read_only=False, data_only=True)
    ws = wb.active
    if not ws:
        return {}, {}

    def _v(r, c):
        cell = ws.cell(row=r, column=c)
        val = cell.value
        if val is None:
            return ""
        if isinstance(val, str):
            return val.strip()
        return str(val).strip()

    def _date_v(r, c):
        cell = ws.cell(row=r, column=c)
        val = cell.value
        if val in (None, ""):
            return None
        if isinstance(val, datetime):
            return val.date().isoformat()
        if isinstance(val, date):
            return val.isoformat()
        text = str(val).strip()
        if not text:
            return None
        # Excel/openpyxl can produce "YYYY-MM-DD 00:00:00" for date cells.
        if " " in text:
            head = text.split(" ", 1)[0].strip()
            if len(head) == 10 and head[4] == "-" and head[7] == "-":
                return head
        if len(text) == 10 and text[4] == "-" and text[7] == "-":
            return text
        return text

    def _find_row_by_label(*needles, default=None, min_row=1, max_row=None):
        wanted = [str(needle or "").strip().lower() for needle in needles if str(needle or "").strip()]
        upper = min(max_row or ws.max_row or 1, ws.max_row or 1)
        for row in range(max(1, min_row), upper + 1):
            label = _v(row, COL_LABEL).lower()
            if label and all(needle in label for needle in wanted):
                return row
        return default

    row_request_from_requester = _find_row_by_label(
        "3.2.1", "request from requester", default=ROW_REQUEST_FROM_REQUester, max_row=12
    )
    row_jnhk_inform_date = _find_row_by_label(
        "3.2.2", "jnhk inform date", max_row=12
    ) or _find_row_by_label(
        "jnhk inform date", default=ROW_JNHK_INFORM_DATE, max_row=12
    )
    row_gpcn_result = _find_row_by_label("3.2.3", "g-pcn", default=ROW_GPCN_RESULT, max_row=12)
    row_ppd_mgr = _find_row_by_label("ppd1/mgr", default=ROW_PPD_MGR, min_row=ROW_TABLE_HEADER, max_row=20)
    row_eng_mgr = _find_row_by_label("eng/mgr", default=ROW_ENG_MGR, min_row=ROW_TABLE_HEADER, max_row=20)
    row_koma_mfg = _find_row_by_label("koma mfg/mgr", default=ROW_KOMA_MFG, min_row=ROW_TABLE_HEADER, max_row=20)
    row_koma_pe = _find_row_by_label("koma pe/mgr", default=ROW_KOMA_PE, min_row=ROW_TABLE_HEADER, max_row=20)
    row_cqe_mgr = _find_row_by_label("cqe/mgr", default=ROW_CQE_MGR, min_row=ROW_TABLE_HEADER, max_row=20)
    row_qa_director = _find_row_by_label("qa director", default=ROW_QA_DIRECTOR, min_row=ROW_TABLE_HEADER, max_row=20)
    row_qa_decision = _find_row_by_label("qa director decision", min_row=row_qa_director, max_row=22)
    row_remark = _find_row_by_label("remark", default=ROW_REMARK, min_row=row_qa_director + 1, max_row=22)

    # Cell values
    part32_request_from_requester = _v(row_request_from_requester, COL_VALUE).lower()
    if part32_request_from_requester in ("yes", "no"):
        pass
    else:
        part32_request_from_requester = "yes" if "yes" in (part32_request_from_requester or "") else "no"

    part32_jnhk_inform_date = _date_v(row_jnhk_inform_date, COL_VALUE)
    gpcn = _v(row_gpcn_result, COL_VALUE).lower()
    if "approv" in gpcn and "condition" not in gpcn and "un" not in gpcn:
        part32_gpcn_approved_result = "approved"
    elif "condition" in gpcn:
        part32_gpcn_approved_result = "conditional"
    elif "un" in gpcn or "reject" in gpcn:
        part32_gpcn_approved_result = "rejected"
    else:
        part32_gpcn_approved_result = ""
    legacy_part32_jnhk_remark = _find_row_by_label("optional instruction", "jnhk", default=None, max_row=12)
    part32_jnhk_remark = _v(legacy_part32_jnhk_remark, COL_VALUE) or None if legacy_part32_jnhk_remark else None

    jnhk = {
        "pcnCoordinatorName": _v(ROW_PCN_NAME, COL_VALUE) or "",
        "pcnCoordinatorDate": _date_v(ROW_PCN_DATE, COL_VALUE) or "",
        "ppdMgr": _v(row_ppd_mgr, COL_VALUE) or "",
        "ppdMgrRemark": _v(row_ppd_mgr, COL_QA_DECISION) or "",
        "engMgr": _v(row_eng_mgr, COL_VALUE) or "",
        "engMgrRemark": _v(row_eng_mgr, COL_QA_DECISION) or "",
        "komaMfgMgr": _v(row_koma_mfg, COL_VALUE) or "",
        "komaMfgMgrRemark": _v(row_koma_mfg, COL_QA_DECISION) or "",
        "komaPeMgr": _v(row_koma_pe, COL_VALUE) or "",
        "komaPeMgrRemark": _v(row_koma_pe, COL_QA_DECISION) or "",
        "cqeMgr": _v(row_cqe_mgr, COL_VALUE) or "",
        "cqeMgrRemark": _v(row_cqe_mgr, COL_QA_DECISION) or "",
        "qaDirectorSign": _v(row_qa_director, COL_VALUE) or "",
        "qaDirectorSignRemark": _v(row_qa_director, COL_QA_DECISION) or "",
        "qaDirectorDecision": "",
        "remark": _v(row_remark, COL_VALUE) or "",
    }
    qa_dec_sources = []
    if row_qa_decision:
        qa_dec_sources.append(_v(row_qa_decision, COL_VALUE))
    if LEGACY_ROW_QA_DIRECTOR_DECISION != ROW_REMARK:
        qa_dec_sources.append(_v(LEGACY_ROW_QA_DIRECTOR_DECISION, COL_VALUE))
    qa_dec_sources.append(_v(row_qa_director, COL_QA_DECISION))
    qa_dec = next((str(value).strip().lower() for value in qa_dec_sources if str(value or "").strip()), "")
    if "approv" in qa_dec and "condition" not in qa_dec and "un" not in qa_dec:
        jnhk["qaDirectorDecision"] = "approved"
    elif "condition" in qa_dec:
        jnhk["qaDirectorDecision"] = "conditional"
    elif "un" in qa_dec or "reject" in qa_dec:
        jnhk["qaDirectorDecision"] = "unapproved"

    field_updates = {
        "part32RequestFromRequester": part32_request_from_requester,
        "part32JnhkInformDate": part32_jnhk_inform_date,
        "part32GpcnApprovedResult": part32_gpcn_approved_result or None,
        "part32JnhkRemark": part32_jnhk_remark,
        "part3SignoffMatrix": {"jnhk": jnhk},
    }

    stamp_urls = {}
    unassigned_images: list[tuple[bytes, str]] = []
    if save_image_callback and hasattr(ws, "_images"):
        for img in getattr(ws, "_images", []):
            try:
                row = _image_row(getattr(img, "anchor", None))
                key = _row_to_stamp_key(row) if row else None
                data = img._data() if hasattr(img, "_data") else None
                if not data:
                    continue
                mime = "image/png"
                if data[:2] == b"\xff\xd8":
                    mime = "image/jpeg"
                if not key or key in stamp_urls:
                    unassigned_images.append((data, mime))
                    continue
                url = save_image_callback(key, data, mime)
                if url:
                    stamp_urls[key] = url
                    # Store in jnhk for frontend (e.g. ppdMgrStampUrl)
                    jnhk[key] = url
            except Exception:
                continue

    if save_image_callback:
        try:
            rich_cell_images = _extract_rich_cell_images(raw_bytes)
        except Exception:
            rich_cell_images = {}
        for cell_ref, (image_bytes, mime) in rich_cell_images.items():
            try:
                row = _image_row(cell_ref)
                key = _row_to_stamp_key(row) if row else None
                if not key or key in stamp_urls:
                    unassigned_images.append((image_bytes, mime))
                    continue
                url = save_image_callback(key, image_bytes, mime)
                if url:
                    stamp_urls[key] = url
                    jnhk[key] = url
            except Exception:
                continue

    if save_image_callback:
        try:
            drawing_images = _extract_drawing_images_by_row(raw_bytes)
        except Exception:
            drawing_images = []
        for row, image_bytes, mime in drawing_images:
            try:
                key = _row_to_stamp_key(row) if row else None
                if not key:
                    unassigned_images.append((image_bytes, mime))
                    continue
                if key in stamp_urls:
                    unassigned_images.append((image_bytes, mime))
                    continue
                url = save_image_callback(key, image_bytes, mime)
                if url:
                    stamp_urls[key] = url
                    jnhk[key] = url
            except Exception:
                continue
        if unassigned_images:
            preferred_missing = []
            for role_key in ("ppdMgrStampUrl", "engMgrStampUrl", "komaMfgMgrStampUrl", "komaPeMgrStampUrl", "cqeMgrStampUrl", "qaDirectorStampUrl"):
                if role_key not in stamp_urls:
                    preferred_missing.append(role_key)
            for (image_bytes, mime), role_key in zip(unassigned_images, preferred_missing):
                try:
                    url = save_image_callback(role_key, image_bytes, mime)
                    if url:
                        stamp_urls[role_key] = url
                        jnhk[role_key] = url
                except Exception:
                    continue

    return field_updates, stamp_urls
