# models.py
import json
from datetime import datetime
from extensions import db


def _safe_json_array(raw_value):
    if raw_value is None:
        return []
    if isinstance(raw_value, list):
        values = raw_value
    elif isinstance(raw_value, str):
        text = raw_value.strip()
        if not text:
            return []
        try:
            parsed = json.loads(text)
            values = parsed if isinstance(parsed, list) else [text]
        except Exception:
            values = [item.strip() for item in text.split(",")]
    else:
        values = [raw_value]

    cleaned = []
    for item in values:
        value = str(item or "").strip()
        if value:
            cleaned.append(value)
    return cleaned


# ------------------------------------------------------
# Import Clean Room Form
# ------------------------------------------------------
class ImportCleanRoom(db.Model):
    __tablename__ = "import_cleanroom"

    id = db.Column(db.Integer, primary_key=True)
    doc_no = db.Column(db.String(32), unique=True, index=True, nullable=False)
    issue_date = db.Column(db.String(10))
    import_date = db.Column(db.String(10))
    part_name = db.Column(db.String(255))
    part_detail = db.Column(db.Text)
    reason = db.Column(db.Text)
    location = db.Column(db.String(255))
    photo = db.Column(db.Text)
    remark = db.Column(db.Text)

    # Approvals / comments
    qa_result = db.Column(db.String(50))
    qa_comment = db.Column(db.Text)
    chief_comment = db.Column(db.Text)
    mgr_comment = db.Column(db.Text)
    approve_comment = db.Column(db.Text)
    requester_name = db.Column(db.String(255))
    requester_email = db.Column(db.String(255))

    # Signatures
    sign_requester = db.Column(db.Text)
    sign_chief = db.Column(db.Text)
    sign_mgr = db.Column(db.Text)
    sign_qa_staff = db.Column(db.Text)
    sign_qa_mgr = db.Column(db.Text)

    # Workflow metadata
    status = db.Column(db.String(100))
    request_type = db.Column(db.String(50))
    related_sections = db.Column(db.Text)
    need_inform_customer = db.Column(db.String(10))
    has_msds_or_lab = db.Column(db.String(10))

    created_at = db.Column(db.DateTime, default=datetime.utcnow)


# ------------------------------------------------------
# Import Part to Clean Room Flow
# ------------------------------------------------------

class ImportPartDocument(db.Model):
    __tablename__ = "import_part_documents"

    id = db.Column(db.Integer, primary_key=True)
    doc_no = db.Column(db.String(32), unique=True, index=True, nullable=False)
    request_type = db.Column(db.String(20), default="new")  # new | change
    refer_doc_no = db.Column(db.String(32))

    issue_date = db.Column(db.String(10))
    import_date = db.Column(db.String(10))
    part_name = db.Column(db.String(255))
    brand_maker = db.Column(db.String(255))
    model_type = db.Column(db.String(255))
    part_detail = db.Column(db.Text)
    reason = db.Column(db.Text)
    location = db.Column(db.String(255))
    customer = db.Column(db.String(120))
    photo = db.Column(db.Text)
    comment = db.Column(db.Text)

    has_msds_or_lab = db.Column(db.String(10))
    need_inform_customer = db.Column(db.String(10))
    related_sections = db.Column(db.Text)
    msds_file = db.Column(db.Text)
    lab_file = db.Column(db.Text)

    requester_name = db.Column(db.String(120))
    requester_email = db.Column(db.String(120))

    requester_section = db.Column(db.String(120))
    chief_name = db.Column(db.String(120))
    chief_email = db.Column(db.String(120))
    manager_name = db.Column(db.String(120))
    manager_email = db.Column(db.String(120))

    sign_requester = db.Column(db.Text)
    sign_chief = db.Column(db.Text)
    sign_mgr = db.Column(db.Text)

    submit_at = db.Column(db.DateTime)
    chief_approved_at = db.Column(db.DateTime)
    manager_approved_at = db.Column(db.DateTime)
    related_ack_by = db.Column(db.String(120))
    related_ack_email = db.Column(db.String(120))
    related_ack_at = db.Column(db.DateTime)
    qa_reviewer_name = db.Column(db.String(120))
    qa_reviewer_email = db.Column(db.String(120))
    qa_receive_at = db.Column(db.DateTime)
    qa_chief_name = db.Column(db.String(120))
    qa_chief_email = db.Column(db.String(120))
    qa_mgr_name = db.Column(db.String(120))
    qa_mgr_email = db.Column(db.String(120))
    qa_chief_approved_at = db.Column(db.DateTime)
    qa_mgr_decided_at = db.Column(db.DateTime)

    lab_required = db.Column(db.Boolean, default=False)
    lab_status = db.Column(db.String(50), default="pending")
    lab_decision = db.Column(db.String(50))
    lab_result = db.Column(db.String(120))
    lab_comment = db.Column(db.Text)
    sign_lab = db.Column(db.Text)
    lab_reviewed_at = db.Column(db.DateTime)

    qa_head_result = db.Column(db.String(50))
    qa_head_remark = db.Column(db.Text)
    sign_qa_head = db.Column(db.Text)

    qa_mgr_result = db.Column(db.String(50))
    qa_mgr_comment = db.Column(db.Text)
    sign_qa_mgr = db.Column(db.Text)

    status = db.Column(db.String(50), default="pending")
    current_step = db.Column(db.String(50), default="chief_review")
    completed_at = db.Column(db.DateTime)
    approved_at = db.Column(db.DateTime)

    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    actions = db.relationship("ImportPartAction", back_populates="document", cascade="all, delete-orphan")
    related_ack_entries = db.relationship(
        "ImportPartRelatedAck",
        back_populates="document",
        cascade="all, delete-orphan",
        order_by="ImportPartRelatedAck.section_code",
    )
    items = db.relationship(
        "ImportPartItem",
        back_populates="document",
        cascade="all, delete-orphan",
        order_by="ImportPartItem.sequence_no",
    )

    def to_dict(self):
        related_sections = _safe_json_array(self.related_sections)
        items_payload = [item.to_dict() for item in self.items] if self.items else []
        if not items_payload:
            fallback_item = {
                "id": None,
                "sequenceNo": 1,
                "partName": self.part_name,
                "brandMaker": self.brand_maker,
                "modelType": self.model_type,
                "partDetail": self.part_detail,
                "photo": self.photo,
                "hasMsdsOrLab": self.has_msds_or_lab,
                "msdsFile": self.msds_file,
                "labFile": self.lab_file,
            }
            has_fallback = any(
                fallback_item.get(key)
                for key in (
                    "partName",
                    "brandMaker",
                    "modelType",
                    "partDetail",
                    "photo",
                    "msdsFile",
                    "labFile",
                )
            )
            if has_fallback:
                items_payload = [fallback_item]

        primary_item = items_payload[0] if items_payload else {}

        return {
            "id": self.id,
            "docNo": self.doc_no,
            "requestType": self.request_type,
            "referDocNo": self.refer_doc_no,
            "issueDate": self.issue_date,
            "importDate": self.import_date,
            "partName": primary_item.get("partName") or self.part_name,
            "brandMaker": primary_item.get("brandMaker") or self.brand_maker,
            "modelType": primary_item.get("modelType") or self.model_type,
            "partDetail": primary_item.get("partDetail") or self.part_detail,
            "reason": self.reason,
            "location": self.location,
            "customer": self.customer,
            "photo": primary_item.get("photo") or self.photo,
            "comment": self.comment,
            "hasMsdsOrLab": self.has_msds_or_lab or primary_item.get("hasMsdsOrLab"),
            "needInformCustomer": self.need_inform_customer,
            "relatedSections": related_sections,
            "msdsFile": primary_item.get("msdsFile") or self.msds_file,
            "labFile": primary_item.get("labFile") or self.lab_file,
            "requesterName": self.requester_name,
            "requesterEmail": self.requester_email,
            "requesterSection": self.requester_section,
            "chiefName": self.chief_name,
            "chiefEmail": self.chief_email,
            "managerName": self.manager_name,
            "managerEmail": self.manager_email,
            "signRequester": self.sign_requester,
            "signChief": self.sign_chief,
            "signMgr": self.sign_mgr,
            "submitAt": self.submit_at.isoformat() if self.submit_at else None,
            "chiefApprovedAt": self.chief_approved_at.isoformat() if self.chief_approved_at else None,
            "managerApprovedAt": self.manager_approved_at.isoformat() if self.manager_approved_at else None,
            "relatedAckBy": self.related_ack_by,
            "relatedAckEmail": self.related_ack_email,
            "relatedAckAt": self.related_ack_at.isoformat() if self.related_ack_at else None,
            "qaReviewerName": self.qa_reviewer_name,
            "qaReviewerEmail": self.qa_reviewer_email,
            "qaReceiveAt": self.qa_receive_at.isoformat() if self.qa_receive_at else None,
            "qaChiefName": self.qa_chief_name,
            "qaChiefEmail": self.qa_chief_email,
            "qaMgrName": self.qa_mgr_name,
            "qaMgrEmail": self.qa_mgr_email,
            "qaChiefApprovedAt": self.qa_chief_approved_at.isoformat() if self.qa_chief_approved_at else None,
            "qaMgrDecidedAt": self.qa_mgr_decided_at.isoformat() if self.qa_mgr_decided_at else None,
            "labRequired": self.lab_required,
            "labStatus": self.lab_status,
            "labDecision": self.lab_decision,
            "labResult": self.lab_result,
            "labComment": self.lab_comment,
            "signLab": self.sign_lab,
            "labReviewedAt": self.lab_reviewed_at.isoformat() if self.lab_reviewed_at else None,
            "qaHeadResult": self.qa_head_result,
            "qaHeadRemark": self.qa_head_remark,
            "evaluationResult": self.qa_head_result,
            "evaluationRemark": self.qa_head_remark,
            "signQaHead": self.sign_qa_head,
            "qaMgrResult": self.qa_mgr_result,
            "qaMgrComment": self.qa_mgr_comment,
            "signQaMgr": self.sign_qa_mgr,
            "status": self.status,
            "currentStep": self.current_step,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
            "updatedAt": self.updated_at.isoformat() if self.updated_at else None,
            "completedAt": self.completed_at.isoformat() if self.completed_at else None,
            "approvedAt": self.approved_at.isoformat() if self.approved_at else None,
            "itemCount": len(items_payload),
            "items": items_payload,
            "actions": [action.to_dict() for action in self.actions] if self.actions else [],
            "relatedAckEntries": [
                entry.to_dict()
                for entry in (self.related_ack_entries or [])
            ],
        }


class ImportPartItem(db.Model):
    __tablename__ = "import_part_items"

    id = db.Column(db.Integer, primary_key=True)
    document_id = db.Column(db.Integer, db.ForeignKey("import_part_documents.id"), nullable=False, index=True)
    sequence_no = db.Column(db.Integer, nullable=False, default=1)
    part_name = db.Column(db.String(255))
    brand_maker = db.Column(db.String(255))
    model_type = db.Column(db.String(255))
    part_detail = db.Column(db.Text)
    photo = db.Column(db.Text)
    has_msds_or_lab = db.Column(db.String(10))
    msds_file = db.Column(db.Text)
    lab_file = db.Column(db.Text)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    document = db.relationship("ImportPartDocument", back_populates="items")

    def to_dict(self):
        return {
            "id": self.id,
            "documentId": self.document_id,
            "sequenceNo": self.sequence_no,
            "partName": self.part_name,
            "brandMaker": self.brand_maker,
            "modelType": self.model_type,
            "partDetail": self.part_detail,
            "photo": self.photo,
            "hasMsdsOrLab": self.has_msds_or_lab,
            "msdsFile": self.msds_file,
            "labFile": self.lab_file,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
            "updatedAt": self.updated_at.isoformat() if self.updated_at else None,
        }


class ImportPartAction(db.Model):
    __tablename__ = "import_part_actions"

    id = db.Column(db.Integer, primary_key=True)
    document_id = db.Column(db.Integer, db.ForeignKey("import_part_documents.id"), nullable=False)
    action = db.Column(db.String(50))
    actor_role = db.Column(db.String(30))
    actor_name = db.Column(db.String(120))
    note = db.Column(db.Text)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    document = db.relationship("ImportPartDocument", back_populates="actions")

    def to_dict(self):
        return {
            "id": self.id,
            "action": self.action,
            "actorRole": self.actor_role,
            "actorName": self.actor_name,
            "note": self.note,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
        }


class ImportPartRelatedAck(db.Model):
    __tablename__ = "import_part_related_acks"

    id = db.Column(db.Integer, primary_key=True)
    document_id = db.Column(db.Integer, db.ForeignKey("import_part_documents.id"), nullable=False, index=True)
    section_code = db.Column(db.String(32), nullable=False, index=True)
    recipient_email = db.Column(db.String(120), nullable=False, index=True)
    recipient_name = db.Column(db.String(120))
    recipient_role = db.Column(db.String(60))
    status = db.Column(db.String(20), nullable=False, default="pending")
    acknowledged_by_name = db.Column(db.String(120))
    acknowledged_by_email = db.Column(db.String(120))
    acknowledged_at = db.Column(db.DateTime)
    acknowledged_via = db.Column(db.String(20))
    notified_at = db.Column(db.DateTime)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    document = db.relationship("ImportPartDocument", back_populates="related_ack_entries")

    __table_args__ = (
        db.UniqueConstraint(
            "document_id",
            "section_code",
            "recipient_email",
            name="uq_import_part_related_ack_document_section_email",
        ),
    )

    def to_dict(self):
        return {
            "id": self.id,
            "documentId": self.document_id,
            "sectionCode": self.section_code,
            "recipientEmail": self.recipient_email,
            "recipientName": self.recipient_name,
            "recipientRole": self.recipient_role,
            "status": self.status,
            "acknowledgedByName": self.acknowledged_by_name,
            "acknowledgedByEmail": self.acknowledged_by_email,
            "acknowledgedAt": self.acknowledged_at.isoformat() if self.acknowledged_at else None,
            "acknowledgedVia": self.acknowledged_via,
            "notifiedAt": self.notified_at.isoformat() if self.notified_at else None,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
            "updatedAt": self.updated_at.isoformat() if self.updated_at else None,
        }


# ------------------------------------------------------
# Program Withdraw Material Flow
# ------------------------------------------------------

class MaterialFlowDocument(db.Model):
    """
    Master record for each material withdraw cycle.
    Tracks the current state so Store / TP / Requester can collaborate.
    """

    __tablename__ = "material_flow_documents"

    id = db.Column(db.Integer, primary_key=True)
    doc_no = db.Column(db.String(32), unique=True, index=True, nullable=False)

    # Requester input
    material = db.Column(db.String(100), nullable=False)
    part_no = db.Column(db.String(100), nullable=False)
    requested_qty = db.Column(db.Float, nullable=False)
    budget_no = db.Column(db.String(100))
    line_no = db.Column(db.String(50))
    section = db.Column(db.String(50))
    remark = db.Column(db.String(255))
    requester_name = db.Column(db.String(120))
    requester_email = db.Column(db.String(120))

    # Linkage for transfer-generated documents (child request created from a prior doc/item)
    source_document_id = db.Column(db.Integer, db.ForeignKey("material_flow_documents.id"), index=True)
    source_doc_no = db.Column(db.String(32))
    source_item_no = db.Column(db.Integer)
    source_transfer_kind = db.Column(db.String(50))

    # Stage / status management
    status = db.Column(db.String(50), default="requested")  # requested, store_preparing, issued, in_transit, in_use, awaiting_decision, return_flow, transfer_flow, completed
    current_step = db.Column(db.String(50), default="requester_submitted")
    store_status = db.Column(db.String(50))
    tp_status = db.Column(db.String(50))
    requester_status = db.Column(db.String(50))

    # Quantities captured along the flow
    issued_qty = db.Column(db.Float)
    received_qty = db.Column(db.Float)
    remaining_qty = db.Column(db.Float)
    return_qty = db.Column(db.Float)
    transfer_qty = db.Column(db.Float)

    last_note = db.Column(db.Text)
    completed_at = db.Column(db.DateTime)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    # Relationships
    requests = db.relationship("MaterialRequest", back_populates="document", cascade="all, delete-orphan")
    returns = db.relationship("MaterialReturn", back_populates="document", cascade="all, delete-orphan")
    transfers = db.relationship("MaterialTransfer", back_populates="document", cascade="all, delete-orphan")
    actions = db.relationship("MaterialFlowAction", back_populates="document", cascade="all, delete-orphan")

    def __repr__(self):
        return f"<MaterialFlowDocument {self.doc_no} status={self.status}>"

    def to_dict(self):
        return {
            "id": self.id,
            "docNo": self.doc_no,
            "material": self.material,
            "partNo": self.part_no,
            "requestedQty": self.requested_qty,
            "budgetNo": self.budget_no,
            "lineNo": self.line_no,
            "section": self.section,
            "remark": self.remark,
            "requesterName": self.requester_name,
            "requesterEmail": self.requester_email,
            "sourceDocumentId": self.source_document_id,
            "sourceDocNo": self.source_doc_no,
            "sourceItemNo": self.source_item_no,
            "sourceTransferKind": self.source_transfer_kind,
            "status": self.status,
            "currentStep": self.current_step,
            "storeStatus": self.store_status,
            "tpStatus": self.tp_status,
            "requesterStatus": self.requester_status,
            "issuedQty": self.issued_qty,
            "receivedQty": self.received_qty,
            "remainingQty": self.remaining_qty,
            "returnQty": self.return_qty,
            "transferQty": self.transfer_qty,
            "lastNote": self.last_note,
            "completedAt": self.completed_at.isoformat() if self.completed_at else None,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
            "updatedAt": self.updated_at.isoformat() if self.updated_at else None,
            "actions": [action.to_dict() for action in self.actions] if self.actions else [],
        }


class MaterialRequest(db.Model):
    __tablename__ = "material_requests"

    id = db.Column(db.Integer, primary_key=True)
    document_id = db.Column(db.Integer, db.ForeignKey("material_flow_documents.id"), nullable=False)
    material = db.Column(db.String(100))
    part_no = db.Column(db.String(100))
    qty = db.Column(db.Float)
    lot_no = db.Column(db.String(120))
    input_qty = db.Column(db.Float)
    budget_no = db.Column(db.String(100))
    line_no = db.Column(db.String(50))
    section = db.Column(db.String(50))
    remark = db.Column(db.String(255))

    action_by = db.Column(db.String(120))
    action_role = db.Column(db.String(30), default="requester")
    status_after = db.Column(db.String(50), default="requested")
    item_no = db.Column(db.Integer)

    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    document = db.relationship("MaterialFlowDocument", back_populates="requests")
    returns = db.relationship("MaterialReturn", back_populates="request_item")
    transfers = db.relationship("MaterialTransfer", back_populates="request_item")

    def to_dict(self):
        return {c.name: getattr(self, c.name) for c in self.__table__.columns}


class MaterialReturn(db.Model):
    __tablename__ = "material_returns"

    id = db.Column(db.Integer, primary_key=True)
    document_id = db.Column(db.Integer, db.ForeignKey("material_flow_documents.id"), nullable=False)
    request_id = db.Column(db.Integer, db.ForeignKey("material_requests.id"), nullable=True, index=True)
    material = db.Column(db.String(100))
    part_no = db.Column(db.String(100))
    qty_return = db.Column(db.Float)
    line_no = db.Column(db.String(50))
    reason = db.Column(db.String(100))
    note = db.Column(db.String(255))

    action_by = db.Column(db.String(120))
    action_role = db.Column(db.String(30), default="requester")
    status_after = db.Column(db.String(50), default="return_flow")

    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    document = db.relationship("MaterialFlowDocument", back_populates="returns")
    request_item = db.relationship("MaterialRequest", back_populates="returns")

    def to_dict(self):
        return {c.name: getattr(self, c.name) for c in self.__table__.columns}


class MaterialTransfer(db.Model):
    __tablename__ = "material_transfers"

    id = db.Column(db.Integer, primary_key=True)
    document_id = db.Column(db.Integer, db.ForeignKey("material_flow_documents.id"), nullable=False)
    request_id = db.Column(db.Integer, db.ForeignKey("material_requests.id"), nullable=True, index=True)
    material = db.Column(db.String(100))
    part_no = db.Column(db.String(100))
    qty_transfer = db.Column(db.Float)
    from_line = db.Column(db.String(50))
    to_line = db.Column(db.String(50))
    note = db.Column(db.String(255))

    action_by = db.Column(db.String(120))
    action_role = db.Column(db.String(30), default="store")
    status_after = db.Column(db.String(50), default="transfer_flow")

    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    document = db.relationship("MaterialFlowDocument", back_populates="transfers")
    request_item = db.relationship("MaterialRequest", back_populates="transfers")

    def to_dict(self):
        return {c.name: getattr(self, c.name) for c in self.__table__.columns}


class MaterialFlowAction(db.Model):
    __tablename__ = "material_flow_actions"

    id = db.Column(db.Integer, primary_key=True)
    document_id = db.Column(db.Integer, db.ForeignKey("material_flow_documents.id"), nullable=False)
    action = db.Column(db.String(50))
    actor_role = db.Column(db.String(30))
    actor_name = db.Column(db.String(120))
    note = db.Column(db.Text)
    quantity = db.Column(db.Float)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    document = db.relationship("MaterialFlowDocument", back_populates="actions")

    def to_dict(self):
        return {
            "id": self.id,
            "action": self.action,
            "actorRole": self.actor_role,
            "actorName": self.actor_name,
            "note": self.note,
            "quantity": self.quantity,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
        }


# ------------------------------------------------------
# New Prototype Flow Tables
# ------------------------------------------------------
class PrototypeDocument(db.Model):
    __tablename__ = "prototype_documents"

    id = db.Column(db.Integer, primary_key=True)
    doc_no = db.Column(db.String(40), unique=True, index=True, nullable=False)
    status = db.Column(db.String(32), default="draft", nullable=False)
    current_step = db.Column(db.String(32), default="draft", nullable=False)

    issue_date = db.Column(db.String(10))
    program_name = db.Column(db.String(120))
    line_no = db.Column(db.String(60))
    detail = db.Column(db.Text)
    customer_name = db.Column(db.String(120))
    part_no = db.Column(db.String(120))
    ppi_no = db.Column(db.String(120))
    ifc_master_plan_no = db.Column(db.String(120))
    ecn_or_spcn_no = db.Column(db.String(120))
    sample_shipment_lines = db.Column(db.Text)

    concern_flag = db.Column(db.Boolean, default=False)
    concern_note = db.Column(db.Text)

    created_by_id = db.Column(db.Integer, db.ForeignKey("users.id"))
    created_by_name = db.Column(db.String(120))

    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    check_items = db.relationship(
        "PrototypeCheckItem",
        back_populates="document",
        cascade="all, delete-orphan",
        lazy="joined",
    )
    signatures = db.relationship(
        "PrototypeSignature",
        back_populates="document",
        cascade="all, delete-orphan",
        lazy="joined",
    )
    actions = db.relationship(
        "PrototypeAction",
        back_populates="document",
        cascade="all, delete-orphan",
        lazy="joined",
    )

    def to_dict(self, include_children: bool = True):
        payload = {
            "id": self.id,
            "docNo": self.doc_no,
            "status": self.status,
            "currentStep": self.current_step,
            "issueDate": self.issue_date,
            "programName": self.program_name,
            "lineNo": self.line_no,
            "detail": self.detail,
            "customerName": self.customer_name,
            "partNo": self.part_no,
            "ppiNo": self.ppi_no,
            "ifcMasterPlanNo": self.ifc_master_plan_no,
            "ecnOrSpcnNo": self.ecn_or_spcn_no,
            "concernFlag": self.concern_flag,
            "concernNote": self.concern_note,
            "createdById": self.created_by_id,
            "createdByName": self.created_by_name,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
            "updatedAt": self.updated_at.isoformat() if self.updated_at else None,
        }
        if include_children:
            payload["checkItems"] = [item.to_dict() for item in self.check_items]
            payload["signatures"] = [sig.to_dict() for sig in self.signatures]
            payload["actions"] = [action.to_dict() for action in self.actions]
        return payload


class PrototypeCheckItem(db.Model):
    __tablename__ = "prototype_check_items"

    id = db.Column(db.Integer, primary_key=True)
    document_id = db.Column(db.Integer, db.ForeignKey("prototype_documents.id"), nullable=False)
    part = db.Column(db.String(16), nullable=False)  # part1 | part2 | part3
    group_key = db.Column(db.String(32), nullable=False)  # line_setup | pilot_1500 | pre_mp
    item_no = db.Column(db.Integer, nullable=False)
    review_item = db.Column(db.String(255))
    planned_date = db.Column(db.String(10))
    completion_date = db.Column(db.String(10))
    responsible_section = db.Column(db.String(120))
    comments = db.Column(db.Text)

    document = db.relationship("PrototypeDocument", back_populates="check_items")

    def to_dict(self):
        return {
            "id": self.id,
            "documentId": self.document_id,
            "part": self.part,
            "groupKey": self.group_key,
            "itemNo": self.item_no,
            "reviewItem": self.review_item,
            "plannedDate": self.planned_date,
            "completionDate": self.completion_date,
            "responsibleSection": self.responsible_section,
            "comments": self.comments,
        }


class PrototypeSignature(db.Model):
    __tablename__ = "prototype_signatures"

    id = db.Column(db.Integer, primary_key=True)
    document_id = db.Column(db.Integer, db.ForeignKey("prototype_documents.id"), nullable=False)
    part = db.Column(db.String(16), nullable=False)
    section_code = db.Column(db.String(32), nullable=False)
    role_type = db.Column(db.String(32), nullable=False)  # manager | coordinator | management

    signer_name = db.Column(db.String(120))
    signed_at = db.Column(db.String(10))
    remark = db.Column(db.Text)

    document = db.relationship("PrototypeDocument", back_populates="signatures")

    def to_dict(self):
        return {
            "id": self.id,
            "documentId": self.document_id,
            "part": self.part,
            "sectionCode": self.section_code,
            "roleType": self.role_type,
            "signerName": self.signer_name,
            "signedAt": self.signed_at,
            "remark": self.remark,
        }


class PrototypeAction(db.Model):
    __tablename__ = "prototype_actions"

    id = db.Column(db.Integer, primary_key=True)
    document_id = db.Column(db.Integer, db.ForeignKey("prototype_documents.id"), nullable=False)
    action = db.Column(db.String(50))
    actor_role = db.Column(db.String(50))
    actor_name = db.Column(db.String(120))
    note = db.Column(db.Text)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    document = db.relationship("PrototypeDocument", back_populates="actions")

    def to_dict(self):
        return {
            "id": self.id,
            "documentId": self.document_id,
            "action": self.action,
            "actorRole": self.actor_role,
            "actorName": self.actor_name,
            "note": self.note,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
        }


# ------------------------------------------------------
# Nozzle Flow
# ------------------------------------------------------
class Nozzle(db.Model):
    __tablename__ = "nozzles"

    id = db.Column(db.Integer, primary_key=True)
    tag_no = db.Column(db.String(64), nullable=False, unique=True, index=True)
    nozzle_type = db.Column(db.String(64), nullable=False)
    model = db.Column(db.String(120))
    line = db.Column(db.String(64))
    section = db.Column(db.String(64))
    user_issue = db.Column(db.String(120))
    register_date = db.Column(db.DateTime, default=datetime.utcnow, nullable=False)
    scan_out_date = db.Column(db.DateTime)
    status = db.Column(db.String(32), nullable=False, default="Stock")
    remarks = db.Column(db.Text)

    # Deposit form (customer spec)
    requester_id = db.Column(db.String(120))
    request_name = db.Column(db.String(255))
    nozzle_name = db.Column(db.String(255))
    nozzle_part_no = db.Column(db.String(120))
    qty = db.Column(db.Integer)

    # Withdraw form (customer spec)
    issue_date = db.Column(db.DateTime)
    withdraw_qty = db.Column(db.Integer)
    nozzle_qr_raw = db.Column(db.String(512))
    nozzle_model = db.Column(db.String(255))
    nozzle_line_no = db.Column(db.String(120))
    nozzle_number = db.Column(db.String(120))
    shank_number = db.Column(db.String(120))
    adhesive_batch_no = db.Column(db.String(120))
    reason = db.Column(db.String(255))

    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    events = db.relationship(
        "NozzleEvent",
        back_populates="nozzle",
        cascade="all, delete-orphan",
        lazy="select",
        order_by="NozzleEvent.created_at.desc()",
    )

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "tagNo": self.tag_no,
            "nozzleType": self.nozzle_type,
            "model": self.model,
            "line": self.line,
            "section": self.section,
            "userIssue": self.user_issue,
            "registerDate": self.register_date.isoformat() if self.register_date else None,
            "scanOutDate": self.scan_out_date.isoformat() if self.scan_out_date else None,
            "status": self.status,
            "remarks": self.remarks,
            "requesterId": self.requester_id,
            "requestName": self.request_name,
            "nozzleName": self.nozzle_name,
            "nozzlePartNo": self.nozzle_part_no,
            "qty": self.qty,
            "issueDate": self.issue_date.isoformat() if self.issue_date else None,
            "withdrawQty": self.withdraw_qty,
            "nozzleQrRaw": self.nozzle_qr_raw,
            "nozzleModel": self.nozzle_model,
            "nozzleLineNo": self.nozzle_line_no,
            "nozzleNumber": self.nozzle_number,
            "shankNumber": self.shank_number,
            "adhesiveBatchNo": self.adhesive_batch_no,
            "reason": self.reason,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
            "updatedAt": self.updated_at.isoformat() if self.updated_at else None,
        }


class NozzleMasterOption(db.Model):
    """Master options for dropdowns: Model, Nozzle name, Nozzle Part no., Reason (สามารถเพิ่ม/ลด ได้ภายหลัง)."""
    __tablename__ = "nozzle_master_options"
    __table_args__ = (
        db.UniqueConstraint("option_type", "value", name="uq_nozzle_master_options_type_value"),
    )

    id = db.Column(db.Integer, primary_key=True)
    option_type = db.Column(db.String(64), nullable=False, index=True)  # model | nozzle_name | part_no | reason
    value = db.Column(db.String(255), nullable=False)
    label = db.Column(db.String(255))
    sort_order = db.Column(db.Integer, nullable=False, default=0)
    is_active = db.Column(db.Boolean, nullable=False, default=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "optionType": self.option_type,
            "value": self.value,
            "label": self.label or self.value,
            "sortOrder": self.sort_order,
            "isActive": bool(self.is_active),
        }


class NozzleEvent(db.Model):
    __tablename__ = "nozzle_events"

    id = db.Column(db.Integer, primary_key=True)
    nozzle_id = db.Column(db.Integer, db.ForeignKey("nozzles.id"), nullable=False, index=True)
    action = db.Column(db.String(64), nullable=False)
    from_status = db.Column(db.String(32))
    to_status = db.Column(db.String(32))
    performed_by = db.Column(db.String(120))
    note = db.Column(db.Text)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    nozzle = db.relationship("Nozzle", back_populates="events")

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "nozzleId": self.nozzle_id,
            "action": self.action,
            "fromStatus": self.from_status,
            "toStatus": self.to_status,
            "performedBy": self.performed_by,
            "note": self.note,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
        }


class NozzleMaintenancePlan(db.Model):
    __tablename__ = "nozzle_maintenance_plans"

    id = db.Column(db.Integer, primary_key=True)
    nozzle_id = db.Column(db.Integer, db.ForeignKey("nozzles.id"), nullable=False, index=True)
    frequency = db.Column(db.String(64))  # e.g., weekly, bi-weekly, every_n_days
    every_n_days = db.Column(db.Integer)
    weekday_mask = db.Column(db.String(20))  # comma-separated weekdays if needed
    next_due_date = db.Column(db.DateTime)
    last_done_date = db.Column(db.DateTime)
    responsible = db.Column(db.String(120))
    priority = db.Column(db.String(20))
    status = db.Column(db.String(20), default="active")  # active/paused
    notes = db.Column(db.Text)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    nozzle = db.relationship("Nozzle")
    tasks = db.relationship(
        "NozzleMaintenanceTask",
        back_populates="plan",
        cascade="all, delete-orphan",
        order_by="NozzleMaintenanceTask.due_date.desc().nullslast()",
    )

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "nozzleId": self.nozzle_id,
            "nozzleTag": self.nozzle.tag_no if self.nozzle else None,
            "line": self.nozzle.line if self.nozzle else None,
            "section": self.nozzle.section if self.nozzle else None,
            "frequency": self.frequency,
            "everyNDays": self.every_n_days,
            "weekdayMask": self.weekday_mask,
            "nextDueDate": self.next_due_date.isoformat() if self.next_due_date else None,
            "lastDoneDate": self.last_done_date.isoformat() if self.last_done_date else None,
            "responsible": self.responsible,
            "priority": self.priority,
            "status": self.status,
            "notes": self.notes,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
            "updatedAt": self.updated_at.isoformat() if self.updated_at else None,
        }


class NozzleMaintenanceTask(db.Model):
    __tablename__ = "nozzle_maintenance_tasks"

    id = db.Column(db.Integer, primary_key=True)
    plan_id = db.Column(db.Integer, db.ForeignKey("nozzle_maintenance_plans.id"), index=True)
    nozzle_id = db.Column(db.Integer, db.ForeignKey("nozzles.id"), nullable=False, index=True)
    action = db.Column(db.String(120), nullable=False)
    due_date = db.Column(db.DateTime)
    assigned_to = db.Column(db.String(120))
    status = db.Column(db.String(20), default="pending")  # pending/in_progress/done/overdue
    result = db.Column(db.String(20))  # ok/ng
    notes = db.Column(db.Text)
    completed_at = db.Column(db.DateTime)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    plan = db.relationship("NozzleMaintenancePlan", back_populates="tasks")
    nozzle = db.relationship("Nozzle")

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "planId": self.plan_id,
            "nozzleId": self.nozzle_id,
            "nozzleTag": self.nozzle.tag_no if self.nozzle else None,
            "line": self.nozzle.line if self.nozzle else None,
            "section": self.nozzle.section if self.nozzle else None,
            "action": self.action,
            "dueDate": self.due_date.isoformat() if self.due_date else None,
            "assignedTo": self.assigned_to,
            "status": self.status,
            "result": self.result,
            "notes": self.notes,
            "completedAt": self.completed_at.isoformat() if self.completed_at else None,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
            "updatedAt": self.updated_at.isoformat() if self.updated_at else None,
        }


# ------------------------------------------------------
# Adhesive Deposit & Freezer Stock
# ------------------------------------------------------
class AdhesiveFreezerStock(db.Model):
    __tablename__ = "adhesive_freezer_stock"

    id = db.Column(db.Integer, primary_key=True)
    freezer_no = db.Column(db.Integer, nullable=False, index=True)
    adhesive_type = db.Column(db.String(255))
    batch_no = db.Column(db.String(120), index=True)
    adhesive_cc = db.Column(db.String(80))
    viscosity = db.Column(db.String(80))
    expire_datetime = db.Column(db.DateTime)
    qty_available = db.Column(db.Integer, nullable=False, default=0)
    last_received_datetime = db.Column(db.DateTime)

    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    deposit_records = db.relationship("AdhesiveDeposit", back_populates="stock")
    usage_records = db.relationship("AdhesiveUsage", back_populates="stock")

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "freezerNo": self.freezer_no,
            "adhesiveType": self.adhesive_type,
            "batchNo": self.batch_no,
            "adhesiveCc": self.adhesive_cc,
            "viscosity": self.viscosity,
            "expireDatetime": self.expire_datetime.isoformat() if self.expire_datetime else None,
            "qtyAvailable": self.qty_available,
            "lastReceivedDatetime": self.last_received_datetime.isoformat()
            if self.last_received_datetime
            else None,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
            "updatedAt": self.updated_at.isoformat() if self.updated_at else None,
        }


class AdhesiveMasterOption(db.Model):
    __tablename__ = "adhesive_master_options"
    __table_args__ = (
        db.UniqueConstraint("option_type", "value", name="uq_adhesive_master_options_type_value"),
    )

    id = db.Column(db.Integer, primary_key=True)
    option_type = db.Column(db.String(64), nullable=False, index=True)  # freezerNo | adhesiveType
    value = db.Column(db.String(255), nullable=False)
    label = db.Column(db.String(255))
    sort_order = db.Column(db.Integer, nullable=False, default=0)
    is_active = db.Column(db.Boolean, nullable=False, default=True)

    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "type": self.option_type,
            "optionType": self.option_type,
            "value": self.value,
            "label": self.label or self.value,
            "sortOrder": self.sort_order,
            "isActive": bool(self.is_active),
            "createdAt": self.created_at.isoformat() if self.created_at else None,
            "updatedAt": self.updated_at.isoformat() if self.updated_at else None,
        }


class AdhesiveDeposit(db.Model):
    __tablename__ = "adhesive_deposit_records"

    id = db.Column(db.Integer, primary_key=True)
    record_id = db.Column(db.String(32), unique=True, index=True, nullable=False)
    freezer_no = db.Column(db.Integer, nullable=False, index=True)
    operator_id = db.Column(db.String(64))
    operator_name = db.Column(db.String(255))
    adhesive_type = db.Column(db.String(255))
    batch_no = db.Column(db.String(120))
    adhesive_cc = db.Column(db.String(80))
    viscosity = db.Column(db.String(80))
    qty = db.Column(db.Integer)
    barcode = db.Column(db.String(255))
    received_datetime = db.Column(db.DateTime)
    expire_datetime = db.Column(db.DateTime)
    remark = db.Column(db.Text)
    stock_id = db.Column(db.Integer, db.ForeignKey("adhesive_freezer_stock.id"))

    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    stock = db.relationship("AdhesiveFreezerStock", back_populates="deposit_records")

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "recordId": self.record_id,
            "freezerNo": self.freezer_no,
            "operatorId": self.operator_id,
            "operatorName": self.operator_name,
            "adhesiveType": self.adhesive_type,
            "batchNo": self.batch_no,
            "adhesiveCc": self.adhesive_cc,
            "viscosity": self.viscosity,
            "qty": self.qty,
            "barcode": self.barcode,
            "receivedDatetime": self.received_datetime.isoformat() if self.received_datetime else None,
            "expireDatetime": self.expire_datetime.isoformat() if self.expire_datetime else None,
            "remark": self.remark,
            "stockId": self.stock_id,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
            "updatedAt": self.updated_at.isoformat() if self.updated_at else None,
        }


# ------------------------------------------------------
# Adhesive Usage Form (MFG2)
# ------------------------------------------------------
class AdhesiveUsage(db.Model):
    __tablename__ = "adhesive_usage_records"

    id = db.Column(db.Integer, primary_key=True)
    record_id = db.Column(db.String(32), unique=True, index=True, nullable=False)
    operator_id = db.Column(db.String(64))
    operator_name = db.Column(db.String(255))
    line_no = db.Column(db.String(64))
    model_no = db.Column(db.String(120))
    freezer_no = db.Column(db.Integer, index=True)
    adhesive_type = db.Column(db.String(255))
    adhesive_cc = db.Column(db.String(80))
    batch_no = db.Column(db.String(120))
    stock_id = db.Column(db.Integer, db.ForeignKey("adhesive_freezer_stock.id"), index=True)
    withdraw_qty = db.Column(db.Integer)
    reason = db.Column(db.String(255))
    issue_datetime = db.Column(db.DateTime)
    expire_datetime = db.Column(db.DateTime)
    use_datetime = db.Column(db.DateTime)
    dispose_datetime = db.Column(db.DateTime)
    nozzle_qr_raw = db.Column(db.String(512))
    nozzle_model = db.Column(db.String(255))
    nozzle_line_no = db.Column(db.String(120))
    nozzle_number = db.Column(db.String(120))
    shank_number = db.Column(db.String(120))
    remark = db.Column(db.Text)

    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    stock = db.relationship("AdhesiveFreezerStock", back_populates="usage_records")
    nozzle_records = db.relationship(
        "AdhesiveNozzleRecord",
        back_populates="usage",
        cascade="all, delete-orphan",
        order_by="AdhesiveNozzleRecord.slot",
    )

    def to_dict(self) -> dict:
        if self.dispose_datetime:
            lifecycle_status = "Dispose"
        elif self.use_datetime:
            lifecycle_status = "Using"
        elif self.issue_datetime:
            lifecycle_status = "Ready"
        else:
            lifecycle_status = "Draft"
        return {
            "id": self.id,
            "recordId": self.record_id,
            "operatorId": self.operator_id,
            "operatorName": self.operator_name,
            "lineNo": self.line_no,
            "modelNo": self.model_no,
            "freezerNo": self.freezer_no,
            "adhesiveType": self.adhesive_type,
            "adhesiveCc": self.adhesive_cc,
            "batchNo": self.batch_no,
            "stockId": self.stock_id,
            "withdrawQty": self.withdraw_qty,
            "reason": self.reason,
            "issueDatetime": self.issue_datetime.isoformat() if self.issue_datetime else None,
            "expireDatetime": self.expire_datetime.isoformat() if self.expire_datetime else None,
            "useDatetime": self.use_datetime.isoformat() if self.use_datetime else None,
            "disposeDatetime": self.dispose_datetime.isoformat() if self.dispose_datetime else None,
            "nozzleQrRaw": self.nozzle_qr_raw,
            "nozzleQrCode": self.nozzle_qr_raw,
            "nozzleModel": self.nozzle_model,
            "nozzleLineNo": self.nozzle_line_no,
            "nozzleNumber": self.nozzle_number,
            "shankNumber": self.shank_number,
            "remark": self.remark,
            "status": lifecycle_status,
            "lifecycleStatus": lifecycle_status,
            "nozzles": [record.to_dict() for record in self.nozzle_records],
            "createdAt": self.created_at.isoformat() if self.created_at else None,
            "updatedAt": self.updated_at.isoformat() if self.updated_at else None,
        }


class AdhesiveNozzleRecord(db.Model):
    __tablename__ = "adhesive_nozzle_records"

    id = db.Column(db.Integer, primary_key=True)
    usage_id = db.Column(db.Integer, db.ForeignKey("adhesive_usage_records.id"), nullable=False, index=True)
    slot = db.Column(db.Integer, nullable=False)
    lot = db.Column(db.String(120))
    nozzle = db.Column(db.String(120))

    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    usage = db.relationship("AdhesiveUsage", back_populates="nozzle_records")

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "slot": self.slot,
            "lot": self.lot,
            "nozzle": self.nozzle,
        }


# ------------------------------------------------------
# Internal Change Request doc number counter
# ------------------------------------------------------
class InternalChangeDocCounter(db.Model):
    __tablename__ = "internal_change_doc_counters"

    prefix = db.Column(db.String(16), primary_key=True)
    last_seq = db.Column(db.Integer, nullable=False, default=0)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


# ------------------------------------------------------
# Internal Change Request (Phase 1 core)
# ------------------------------------------------------
class InternalChangeRequest(db.Model):
    __tablename__ = "internal_change_requests"

    id = db.Column(db.Integer, primary_key=True)
    doc_no = db.Column(db.String(32), unique=True, index=True)
    revision = db.Column(db.Integer, default=0)
    parent_request_id = db.Column(db.Integer, db.ForeignKey("internal_change_requests.id"))

    requester_id = db.Column(db.Integer, db.ForeignKey("users.id"))
    requester_name = db.Column(db.String(120))
    requester_email = db.Column(db.String(120))
    requester_department = db.Column(db.String(120))

    issue_date = db.Column(db.String(10))
    model_name = db.Column(db.String(255))
    customer_name = db.Column(db.String(255))
    part_no = db.Column(db.String(120))

    control_items = db.Column(db.Text)  # JSON encoded list of selected control items
    implemented_processes = db.Column(db.Text)  # JSON encoded list / description
    detail_of_change = db.Column(db.Text)
    reason_of_change = db.Column(db.Text)

    apply_to_other_sites = db.Column(db.String(10))  # need | no_need
    jnhk_approval = db.Column(db.String(10))  # need | no_need
    jnhk_conditions = db.Column(db.Text)  # reference to the selected conditions

    ask_for_approved_before_change = db.Column(db.Boolean, default=False)
    plan_effective_date = db.Column(db.String(10))
    implemented_date = db.Column(db.String(10))
    implement_before_approved = db.Column(db.Boolean, default=False)
    reason_implement_before_approved = db.Column(db.Text)
    urgency_type = db.Column(db.String(30))
    specific_impact = db.Column(db.String(10))
    change_classification = db.Column(db.String(30))
    trial_before_change = db.Column(db.String(20))
    trial_plan_date = db.Column(db.String(10))
    expected_permanent_date = db.Column(db.String(10))
    requester_section_remark = db.Column(db.Text)
    requester_section_checked_by = db.Column(db.String(120))
    requester_section_checked_at = db.Column(db.String(10))

    status = db.Column(db.String(50), default="draft")
    current_step = db.Column(db.String(50), default="draft")
    phase = db.Column(db.String(20), default="request")
    phase_status = db.Column(db.String(30), default="draft")
    phase_step = db.Column(db.String(50), default="draft")
    pending_reason = db.Column(db.Text)
    cancel_reason = db.Column(db.Text)
    implement_submitted_at = db.Column(db.DateTime)
    closure_submitted_at = db.Column(db.DateTime)
    jnhk_submitted_at = db.Column(db.DateTime)
    jnhk_result_date = db.Column(db.String(10))
    is_hidden = db.Column(db.Boolean, default=False, index=True)
    monitor_required = db.Column(db.Boolean, default=False)
    followup_status = db.Column(db.String(50))

    site_name = db.Column(db.String(120))
    impacted_units = db.Column(db.Text)
    route_plan = db.Column(db.Text)
    control_rank = db.Column(db.String(10))
    exec_review_required = db.Column(db.Boolean, default=False)
    exec_review_status = db.Column(db.String(50))
    fgm_comment = db.Column(db.Text)
    fgm_signed_at = db.Column(db.DateTime)
    vp_comment = db.Column(db.Text)
    vp_signed_at = db.Column(db.DateTime)

    jnhk_reference = db.Column(db.String(120))
    jnhk_sent_at = db.Column(db.String(10))
    jnhk_approved_at = db.Column(db.String(10))
    jnhk_result = db.Column(db.String(50))
    jnhk_comment = db.Column(db.Text)

    customer_approval_required = db.Column(db.Boolean, default=False)
    customer_approval_status = db.Column(db.String(50))
    customer_approval_date = db.Column(db.String(10))
    customer_approval_reference = db.Column(db.String(120))
    customer_approval_comment = db.Column(db.Text)

    monitoring_plan_note = db.Column(db.Text)
    qa_closeout_status = db.Column(db.String(50))
    qa_closeout_comment = db.Column(db.Text)
    qa_closeout_completed_at = db.Column(db.DateTime)
    qa_closeout_completed_by = db.Column(db.String(120))
    quality_impact_result = db.Column(db.String(20))
    quality_impact_reason = db.Column(db.Text)
    inform_customer_required = db.Column(db.String(10))
    inform_customer_remark = db.Column(db.Text)
    monitoring_request_required = db.Column(db.String(10))
    monitoring_request_detail = db.Column(db.Text)
    followup_audit_required = db.Column(db.String(10))
    followup_audit_detail = db.Column(db.Text)
    part32_request_from_requester = db.Column(db.String(10))
    part32_inform_to_jnhk_date = db.Column(db.String(10))
    part32_jnhk_inform_date = db.Column(db.String(10))
    part32_gpcn_approved_result = db.Column(db.String(30))
    part32_jnhk_remark = db.Column(db.Text)
    closure_traceability_detail = db.Column(db.Text)
    closure_documents_updated_detail = db.Column(db.Text)
    closure_customer_approval_result = db.Column(db.String(10))
    closure_customer_approval_detail = db.Column(db.Text)
    closure_monitoring_result_required = db.Column(db.String(10))
    closure_monitoring_result_detail = db.Column(db.Text)
    closure_followup_audit_required = db.Column(db.String(10))
    closure_followup_audit_detail = db.Column(db.Text)
    customer_form_version = db.Column(db.String(20))
    customer_form_meta = db.Column(db.Text)
    part1_concerned_sections = db.Column(db.Text)
    part1_review_rows = db.Column(db.Text)
    part2_review_rows = db.Column(db.Text)
    part3_signoff_matrix = db.Column(db.Text)
    part4_closure_signoff = db.Column(db.Text)

    hidden_reason = db.Column(db.Text)
    hidden_by = db.Column(db.String(120))
    hidden_at = db.Column(db.DateTime)

    # New form fields (application info, internal evaluation, other)
    theme = db.Column(db.String(255))
    project_name = db.Column(db.String(255))
    period_start = db.Column(db.String(10))
    period_end = db.Column(db.String(10))
    man_hours = db.Column(db.String(20))
    cost = db.Column(db.String(50))
    purpose = db.Column(db.Text)
    challenges = db.Column(db.Text)
    internal_evaluation = db.Column(db.Text)  # JSON: technical, marketability, businessContribution, roi, overall
    related_departments = db.Column(db.String(255))
    special_notes = db.Column(db.Text)

    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    parent_request = db.relationship("InternalChangeRequest", remote_side=[id], uselist=False)
    related_documents = db.relationship(
        "InternalChangeRelatedDocument", back_populates="change_request", cascade="all, delete-orphan"
    )
    attachments = db.relationship(
        "InternalChangeAttachment", back_populates="change_request", cascade="all, delete-orphan"
    )
    approvals = db.relationship(
        "InternalChangeApproval",
        back_populates="change_request",
        cascade="all, delete-orphan",
        order_by="InternalChangeApproval.order_index",
    )
    followups = db.relationship(
        "InternalChangeFollowUp",
        back_populates="change_request",
        cascade="all, delete-orphan",
        order_by="InternalChangeFollowUp.created_at",
    )

    def to_dict(self) -> dict:
        def _loads(value, default=None):
            if not value:
                return default
            try:
                return json.loads(value)
            except (TypeError, json.JSONDecodeError):
                return value

        part32_jnhk_inform_date = self.part32_jnhk_inform_date or self.part32_inform_to_jnhk_date

        return {
            "id": self.id,
            "docNo": self.doc_no,
            "revision": self.revision,
            "parentRequestId": self.parent_request_id,
            "requesterName": self.requester_name,
            "requesterEmail": self.requester_email,
            "requesterDepartment": self.requester_department,
            "issueDate": self.issue_date,
            "modelName": self.model_name,
            "customerName": self.customer_name,
            "partNo": self.part_no,
            "controlItems": _loads(self.control_items, default=[]),
            "implementedProcesses": _loads(self.implemented_processes, default=[]),
            "detailOfChange": self.detail_of_change,
            "reasonOfChange": self.reason_of_change,
            "applyToOtherSites": self.apply_to_other_sites,
            "jnhkApproval": self.jnhk_approval,
            "jnhkConditions": _loads(self.jnhk_conditions, default=[]),
            "askForApprovedBeforeChange": self.ask_for_approved_before_change,
            "planEffectiveDate": self.plan_effective_date,
            "implementedDate": self.implemented_date,
            "implementBeforeApproved": self.implement_before_approved,
            "reasonImplementBeforeApproved": self.reason_implement_before_approved,
            "urgencyType": self.urgency_type,
            "specificImpact": self.specific_impact,
            "changeClassification": self.change_classification,
            "trialBeforeChange": self.trial_before_change,
            "trialPlanDate": self.trial_plan_date,
            "expectedPermanentDate": self.expected_permanent_date,
            "requesterSectionRemark": self.requester_section_remark,
            "requesterSectionCheckedBy": self.requester_section_checked_by,
            "requesterSectionCheckedAt": self.requester_section_checked_at,
            "status": self.status,
            "currentStep": self.current_step,
            "phase": self.phase,
            "phaseStatus": self.phase_status,
            "phaseStep": self.phase_step,
            "pendingReason": self.pending_reason,
            "cancelReason": self.cancel_reason,
            "implementSubmittedAt": self.implement_submitted_at.isoformat() if self.implement_submitted_at else None,
            "closureSubmittedAt": self.closure_submitted_at.isoformat() if self.closure_submitted_at else None,
            "jnhkSubmittedAt": self.jnhk_submitted_at.isoformat() if self.jnhk_submitted_at else None,
            "jnhkResultDate": self.jnhk_result_date,
            "isHidden": self.is_hidden,
            "monitorRequired": self.monitor_required,
            "followupStatus": self.followup_status,
            "siteName": self.site_name,
            "impactedUnits": _loads(self.impacted_units, default=[]),
            "routePlan": _loads(self.route_plan, default={}),
            "controlRank": self.control_rank,
            "execReviewRequired": self.exec_review_required,
            "execReviewStatus": self.exec_review_status,
            "fgmComment": self.fgm_comment,
            "fgmSignedAt": self.fgm_signed_at.isoformat() if self.fgm_signed_at else None,
            "vpComment": self.vp_comment,
            "vpSignedAt": self.vp_signed_at.isoformat() if self.vp_signed_at else None,
            "jnhkReference": self.jnhk_reference,
            "jnhkSentAt": self.jnhk_sent_at,
            "jnhkApprovedAt": self.jnhk_approved_at,
            "jnhkResult": self.jnhk_result,
            "jnhkComment": self.jnhk_comment,
            "customerApprovalRequired": self.customer_approval_required,
            "customerApprovalStatus": self.customer_approval_status,
            "customerApprovalDate": self.customer_approval_date,
            "customerApprovalReference": self.customer_approval_reference,
            "customerApprovalComment": self.customer_approval_comment,
            "monitoringPlanNote": self.monitoring_plan_note,
            "qaCloseoutStatus": self.qa_closeout_status,
            "qaCloseoutComment": self.qa_closeout_comment,
            "qaCloseoutCompletedAt": self.qa_closeout_completed_at.isoformat() if self.qa_closeout_completed_at else None,
            "qaCloseoutCompletedBy": self.qa_closeout_completed_by,
            "qualityImpactResult": self.quality_impact_result,
            "qualityImpactReason": self.quality_impact_reason,
            "informCustomerRequired": self.inform_customer_required,
            "informCustomerRemark": self.inform_customer_remark,
            "monitoringRequestRequired": self.monitoring_request_required,
            "monitoringRequestDetail": self.monitoring_request_detail,
            "followupAuditRequired": self.followup_audit_required,
            "followupAuditDetail": self.followup_audit_detail,
            "part32RequestFromRequester": self.part32_request_from_requester,
            "part32InformToJnhkDate": part32_jnhk_inform_date,
            "part32JnhkInformDate": part32_jnhk_inform_date,
            "part32GpcnApprovedResult": self.part32_gpcn_approved_result,
            "part32JnhkRemark": self.part32_jnhk_remark,
            "closureTraceabilityDetail": self.closure_traceability_detail,
            "closureDocumentsUpdatedDetail": self.closure_documents_updated_detail,
            "closureCustomerApprovalResult": self.closure_customer_approval_result,
            "closureCustomerApprovalDetail": self.closure_customer_approval_detail,
            "closureMonitoringResultRequired": self.closure_monitoring_result_required,
            "closureMonitoringResultDetail": self.closure_monitoring_result_detail,
            "closureFollowupAuditRequired": self.closure_followup_audit_required,
            "closureFollowupAuditDetail": self.closure_followup_audit_detail,
            "customerFormVersion": self.customer_form_version,
            "customerFormMeta": _loads(self.customer_form_meta, default={}),
            "part1ConcernedSections": _loads(self.part1_concerned_sections, default=[]),
            "part1ReviewRows": _loads(self.part1_review_rows, default=[]),
            "part2ReviewRows": _loads(self.part2_review_rows, default=[]),
            "part3SignoffMatrix": _loads(self.part3_signoff_matrix, default={}),
            "part4ClosureSignoff": _loads(self.part4_closure_signoff, default={}),
            "hiddenReason": self.hidden_reason,
            "hiddenBy": self.hidden_by,
            "hiddenAt": self.hidden_at.isoformat() if self.hidden_at else None,
            "theme": self.theme,
            "projectName": self.project_name,
            "periodStart": self.period_start,
            "periodEnd": self.period_end,
            "manHours": self.man_hours,
            "cost": self.cost,
            "purpose": self.purpose,
            "challenges": self.challenges,
            "internalEvaluation": _loads(self.internal_evaluation, default={}),
            "relatedDepartments": self.related_departments,
            "specialNotes": self.special_notes,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
            "updatedAt": self.updated_at.isoformat() if self.updated_at else None,
            "relatedDocuments": [doc.to_dict() for doc in self.related_documents],
            "attachments": [file.to_dict() for file in self.attachments],
            "approvals": [approval.to_dict() for approval in self.approvals],
            "followups": [followup.to_dict() for followup in self.followups],
        }


class InternalChangeRelatedDocument(db.Model):
    __tablename__ = "internal_change_related_documents"

    id = db.Column(db.Integer, primary_key=True)
    change_request_id = db.Column(db.Integer, db.ForeignKey("internal_change_requests.id"), nullable=False)
    document_name = db.Column(db.String(255))
    document_number = db.Column(db.String(120))
    responsible = db.Column(db.String(120))
    due_date = db.Column(db.String(10))

    change_request = db.relationship("InternalChangeRequest", back_populates="related_documents")

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "documentName": self.document_name,
            "documentNumber": self.document_number,
            "responsible": self.responsible,
            "dueDate": self.due_date,
        }


class InternalChangeAttachment(db.Model):
    __tablename__ = "internal_change_attachments"

    id = db.Column(db.Integer, primary_key=True)
    change_request_id = db.Column(db.Integer, db.ForeignKey("internal_change_requests.id"), nullable=False)
    file_name = db.Column(db.String(255))
    file_path = db.Column(db.Text)
    file_type = db.Column(db.String(50))

    change_request = db.relationship("InternalChangeRequest", back_populates="attachments")

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "fileName": self.file_name,
            "fileType": self.file_type,
            "filePath": self.file_path,
        }


class InternalChangeApproval(db.Model):
    __tablename__ = "internal_change_approvals"

    id = db.Column(db.Integer, primary_key=True)
    change_request_id = db.Column(
        db.Integer, db.ForeignKey("internal_change_requests.id"), nullable=False, index=True
    )
    step_key = db.Column(db.String(50), nullable=False)
    step_label = db.Column(db.String(120), nullable=False)
    assignee_role = db.Column(db.String(50))
    assignee_email = db.Column(db.String(120))
    order_index = db.Column(db.Integer, default=0)
    status = db.Column(db.String(20), default="pending")  # pending, approved, rejected, skipped
    decision = db.Column(db.String(20))
    comment = db.Column(db.Text)
    acted_at = db.Column(db.DateTime)
    due_date = db.Column(db.String(10))
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    last_notified_at = db.Column(db.DateTime)

    change_request = db.relationship("InternalChangeRequest", back_populates="approvals")

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "stepKey": self.step_key,
            "stepLabel": self.step_label,
            "assigneeRole": self.assignee_role,
            "assigneeEmail": self.assignee_email,
            "orderIndex": self.order_index,
            "status": self.status,
            "decision": self.decision,
            "comment": self.comment,
            "actedAt": self.acted_at.isoformat() if self.acted_at else None,
            "dueDate": self.due_date,
            "lastNotifiedAt": self.last_notified_at.isoformat() if self.last_notified_at else None,
        }


class InternalChangeFollowUp(db.Model):
    __tablename__ = "internal_change_followups"

    id = db.Column(db.Integer, primary_key=True)
    change_request_id = db.Column(
        db.Integer, db.ForeignKey("internal_change_requests.id"), nullable=False, index=True
    )
    item_type = db.Column(db.String(50), nullable=False)  # monitoring, implementation_result, customer_feedback
    description = db.Column(db.Text)
    responsible = db.Column(db.String(120))
    due_date = db.Column(db.String(10))
    status = db.Column(db.String(20), default="pending")  # pending, in_progress, completed, overdue
    stage = db.Column(db.String(30), default="respond")  # respond, qa_review, cqe_chief, cqe_manager, completed
    comment = db.Column(db.Text)
    result = db.Column(db.Text)
    updated_by = db.Column(db.String(120))
    evidence_file_name = db.Column(db.String(255))
    evidence_file_path = db.Column(db.Text)
    evidence_file_type = db.Column(db.String(80))
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    change_request = db.relationship("InternalChangeRequest", back_populates="followups")

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "itemType": self.item_type,
            "description": self.description,
            "responsible": self.responsible,
            "dueDate": self.due_date,
            "status": self.status,
            "stage": self.stage,
            "comment": self.comment,
            "result": self.result,
            "updatedBy": self.updated_by,
            "evidenceFileName": self.evidence_file_name,
            "evidenceFilePath": self.evidence_file_path,
            "evidenceFileType": self.evidence_file_type,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
            "updatedAt": self.updated_at.isoformat() if self.updated_at else None,
        }


# ------------------------------------------------------
# Measurement Request Flow
# ------------------------------------------------------
class MeasurementRequest(db.Model):
    __tablename__ = "measurement_requests"

    id = db.Column(db.Integer, primary_key=True)
    doc_no = db.Column(db.String(32), unique=True, nullable=False, index=True)

    requester_name = db.Column(db.String(120))
    requester_email = db.Column(db.String(120))
    plant = db.Column(db.String(20))
    flow_type = db.Column(db.String(40))
    process = db.Column(db.String(40))
    line_no = db.Column(db.String(20))
    model = db.Column(db.String(120))
    version = db.Column(db.String(80))
    tag_no = db.Column(db.String(40))
    zone_code = db.Column(db.String(20))
    sample_set = db.Column(db.String(40))
    lot_type = db.Column(db.String(20))
    laser_jig = db.Column(db.String(40))
    bg_jig = db.Column(db.String(40))
    pvi_name = db.Column(db.String(120))
    part_code = db.Column(db.String(40))
    unit = db.Column(db.String(20), default="pcs")
    requester_section = db.Column(db.String(120))
    measurement_parameters = db.Column(db.Text)
    remark = db.Column(db.Text)
    department = db.Column(db.String(120))
    purpose = db.Column(db.Text)
    part_number = db.Column(db.String(120))
    lot_number = db.Column(db.String(120))
    sample_qr = db.Column(db.String(180))
    qr_key = db.Column(db.String(220), index=True)
    qa_sample_qr = db.Column(db.String(180))
    new_qr_code = db.Column(db.String(180))
    measurement_type = db.Column(db.String(120))
    sample_quantity = db.Column(db.Integer)
    due_date = db.Column(db.String(10))

    attachment_path = db.Column(db.String(255))
    attachment_name = db.Column(db.String(160))

    qa_status = db.Column(db.String(50))
    qa_comment = db.Column(db.Text)
    qa_machine = db.Column(db.String(120))
    qa_inspector = db.Column(db.String(120))
    qa_area = db.Column(db.String(120))
    receive_by = db.Column(db.String(120))
    qa_received_at = db.Column(db.DateTime)
    qa_file_path = db.Column(db.String(255))
    qa_file_name = db.Column(db.String(160))
    qa_completed_at = db.Column(db.DateTime)
    qa_started_at = db.Column(db.DateTime)
    sample_return = db.Column(db.Boolean)
    tp_transfer_data = db.Column(db.Text)
    judgment_data = db.Column(db.String(120))
    data_receiver = db.Column(db.String(120))
    closed_at = db.Column(db.DateTime)

    manager_decision = db.Column(db.String(20))
    manager_comment = db.Column(db.Text)
    manager_decided_at = db.Column(db.DateTime)

    current_role = db.Column(db.String(30), default="qa")
    status = db.Column(db.String(30), default="pending")
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    history_entries = db.relationship(
        "MeasurementWorkflowHistory",
        back_populates="measurement",
        order_by="MeasurementWorkflowHistory.created_at",
        cascade="all, delete-orphan",
    )
    active_qr_lock = db.relationship(
        "MeasurementActiveQrLock",
        back_populates="measurement",
        uselist=False,
        cascade="all, delete-orphan",
    )

    def to_dict(self) -> dict:
        items = []
        raw_items = self.measurement_parameters
        if raw_items:
            try:
                parsed = json.loads(raw_items)
                if isinstance(parsed, list):
                    for index, entry in enumerate(parsed, start=1):
                        if not isinstance(entry, dict):
                            continue
                        sample_qty = entry.get("sampleQty")
                        try:
                            sample_qty = int(sample_qty)
                        except (TypeError, ValueError):
                            sample_qty = 0
                        items.append(
                            {
                                "sequenceNo": int(entry.get("sequenceNo") or index),
                                "zoneCode": str(entry.get("zoneCode") or "").strip(),
                                "zoneLabel": str(entry.get("zoneLabel") or "").strip(),
                                "processCode": str(entry.get("processCode") or "").strip(),
                                "parameterCode": str(entry.get("parameterCode") or "").strip(),
                                "measurementParameter": str(entry.get("measurementParameter") or "").strip(),
                                "specialTestDetail": str(entry.get("specialTestDetail") or "").strip(),
                                "sampleQty": sample_qty,
                                "unit": str(entry.get("unit") or "pcs").strip() or "pcs",
                                "remark": str(entry.get("remark") or "").strip(),
                                "sampleReturn": entry.get("sampleReturn"),
                                "tpTransferData": str(entry.get("tpTransferData") or "").strip(),
                            }
                        )
            except (TypeError, json.JSONDecodeError):
                items = []

        if not items and self.measurement_type:
            items = [
                {
                    "sequenceNo": 1,
                    "zoneCode": "",
                    "zoneLabel": "",
                    "processCode": "",
                    "parameterCode": "",
                    "measurementParameter": self.measurement_type,
                    "specialTestDetail": "",
                    "sampleQty": self.sample_quantity or 0,
                    "unit": self.unit or "pcs",
                    "remark": self.remark or "",
                    "sampleReturn": self.sample_return,
                    "tpTransferData": self.tp_transfer_data or "",
                }
            ]

        return {
            "id": self.id,
            "docNo": self.doc_no,
            "requesterName": self.requester_name,
            "requesterEmail": self.requester_email,
            "plant": self.plant,
            "flowType": self.flow_type,
            "process": self.process,
            "lineNo": self.line_no,
            "model": self.model,
            "version": self.version,
            "tagNo": self.tag_no,
            "zoneCode": self.zone_code,
            "sampleSet": self.sample_set,
            "lotType": self.lot_type,
            "laserJig": self.laser_jig,
            "bgJig": self.bg_jig,
            "pviName": self.pvi_name,
            "partCode": self.part_code,
            "unit": self.unit or "pcs",
            "requesterSection": self.requester_section,
            "measurementParameters": [item["measurementParameter"] for item in items if item.get("measurementParameter")],
            "items": items,
            "remark": self.remark,
            "department": self.department,
            "purpose": self.purpose,
            "partNumber": self.part_number,
            "lotNumber": self.lot_number,
            "sampleQr": self.sample_qr,
            "qrKey": self.qr_key,
            "qaSampleQr": self.qa_sample_qr,
            "newQrCode": self.new_qr_code,
            "measurementType": self.measurement_type,
            "sampleQuantity": self.sample_quantity,
            "dueDate": self.due_date,
            "attachmentName": self.attachment_name,
            "attachmentPath": self.attachment_path,
            "qaStatus": self.qa_status,
            "qaComment": self.qa_comment,
            "qaMachine": self.qa_machine,
            "qaInspector": self.qa_inspector,
            "qaArea": self.qa_area,
            "receiveBy": self.receive_by,
            "qaReceivedAt": self.qa_received_at.isoformat() if self.qa_received_at else None,
            "qaFileName": self.qa_file_name,
            "qaFilePath": self.qa_file_path,
            "qaStartedAt": self.qa_started_at.isoformat() if self.qa_started_at else None,
            "sampleReturn": self.sample_return,
            "tpTransferData": self.tp_transfer_data,
            "judgmentData": self.judgment_data,
            "dataReceiver": self.data_receiver,
            "closedAt": self.closed_at.isoformat() if self.closed_at else None,
            "managerDecision": self.manager_decision,
            "managerComment": self.manager_comment,
            "status": self.status,
            "currentRole": self.current_role,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
            "updatedAt": self.updated_at.isoformat() if self.updated_at else None,
            "qaCompletedAt": self.qa_completed_at.isoformat() if self.qa_completed_at else None,
            "managerDecidedAt": self.manager_decided_at.isoformat() if self.manager_decided_at else None,
        }


class MeasurementActiveQrLock(db.Model):
    __tablename__ = "measurement_active_qr"

    id = db.Column(db.Integer, primary_key=True)
    request_id = db.Column(
        db.Integer,
        db.ForeignKey("measurement_requests.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
        index=True,
    )
    qr_key = db.Column(db.String(220), nullable=False, unique=True, index=True)
    qr_raw = db.Column(db.String(220))
    created_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    measurement = db.relationship("MeasurementRequest", back_populates="active_qr_lock")

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "requestId": self.request_id,
            "qrKey": self.qr_key,
            "qrRaw": self.qr_raw,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
            "updatedAt": self.updated_at.isoformat() if self.updated_at else None,
        }


class MeasurementParameterMaster(db.Model):
    __tablename__ = "measurement_parameter_master"

    id = db.Column(db.Integer, primary_key=True)
    plant = db.Column(db.String(20), nullable=False, index=True)
    model_family = db.Column(db.String(120), nullable=False, index=True)
    zone_code = db.Column(db.String(20), nullable=False, index=True)
    zone_label = db.Column(db.String(120))
    parameter_code = db.Column(db.String(60), nullable=False)
    parameter_name = db.Column(db.String(120), nullable=False)
    sort_order = db.Column(db.Integer, default=100)
    active = db.Column(db.Boolean, default=True, nullable=False)
    requires_special_detail = db.Column(db.Boolean, default=False, nullable=False)
    default_unit = db.Column(db.String(20), default="pcs")
    default_qty = db.Column(db.Integer)
    require_remark = db.Column(db.Boolean, default=False, nullable=False)
    source_file = db.Column(db.String(255))
    note = db.Column(db.Text)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "plant": self.plant,
            "modelFamily": self.model_family,
            "zoneCode": self.zone_code,
            "zoneLabel": self.zone_label,
            "parameterCode": self.parameter_code,
            "parameterName": self.parameter_name,
            "sortOrder": self.sort_order or 0,
            "active": bool(self.active),
            "requiresSpecialDetail": bool(self.requires_special_detail),
            "defaultUnit": self.default_unit or "pcs",
            "defaultQty": self.default_qty,
            "requireRemark": bool(self.require_remark),
            "sourceFile": self.source_file,
            "note": self.note,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
            "updatedAt": self.updated_at.isoformat() if self.updated_at else None,
        }


class MeasurementWorkflowHistory(db.Model):
    __tablename__ = "measurement_request_history"

    id = db.Column(db.Integer, primary_key=True)
    measurement_id = db.Column(
        db.Integer,
        db.ForeignKey("measurement_requests.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    stage = db.Column(db.String(32))
    action = db.Column(db.String(32))
    actor_id = db.Column(db.Integer)
    actor_name = db.Column(db.String(120))
    actor_email = db.Column(db.String(120))
    actor_role = db.Column(db.String(60))
    comment = db.Column(db.Text)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    measurement = db.relationship("MeasurementRequest", back_populates="history_entries")

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "measurementId": self.measurement_id,
            "stage": self.stage,
            "action": self.action,
            "actorId": self.actor_id,
            "actorName": self.actor_name,
            "actorEmail": self.actor_email,
            "actorRole": self.actor_role,
            "comment": self.comment,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
        }


# ------------------------------------------------------
# Notification Table
# ------------------------------------------------------
class Notification(db.Model):
    __tablename__ = "notifications"

    id = db.Column(db.Integer, primary_key=True)
    user_email = db.Column(db.String(120))
    title = db.Column(db.String(255))
    message = db.Column(db.Text)
    is_read = db.Column(db.Boolean, default=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    def __repr__(self):
        return f"<Notification {self.title}>"


# ------------------------------------------------------
# Email Approval Token
# ------------------------------------------------------
class EmailApprovalToken(db.Model):
    __tablename__ = "email_approval_tokens"

    id = db.Column(db.Integer, primary_key=True)
    document_id = db.Column(db.Integer, db.ForeignKey("import_part_documents.id"), nullable=False)
    token = db.Column(db.String(128), unique=True, index=True, nullable=False)
    action_key = db.Column(db.String(50), nullable=False)
    actor_role = db.Column(db.String(30))
    actor_name = db.Column(db.String(120))
    actor_email = db.Column(db.String(120))
    note = db.Column(db.Text)
    expires_at = db.Column(db.DateTime, nullable=False)
    consumed_at = db.Column(db.DateTime)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    def mark_consumed(self):
        self.consumed_at = datetime.utcnow()


# ------------------------------------------------------
# Audit Log Table
# ------------------------------------------------------
class AuditLog(db.Model):
    __tablename__ = "audit_logs"

    id = db.Column(db.Integer, primary_key=True)
    module = db.Column(db.String(64), index=True)
    action = db.Column(db.String(128))
    actor_email = db.Column(db.String(120), index=True)
    actor_role = db.Column(db.String(60))
    actor_name = db.Column(db.String(120))
    reference = db.Column(db.String(64), index=True)
    description = db.Column(db.Text)
    extra_data = db.Column(db.Text)
    created_at = db.Column(db.DateTime, default=datetime.utcnow, index=True)

    def to_dict(self) -> dict:
        try:
            payload = json.loads(self.extra_data) if self.extra_data else None
        except Exception:
            payload = None
        return {
            "id": self.id,
            "module": self.module,
            "action": self.action,
            "actorEmail": self.actor_email,
            "actorRole": self.actor_role,
            "actorName": self.actor_name,
            "reference": self.reference,
            "description": self.description,
            "metadata": payload,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
        }

    def __repr__(self):
        return f"<AuditLog module={self.module} action={self.action}>"


# ------------------------------------------------------
# User Table
# ------------------------------------------------------
class User(db.Model):
    __tablename__ = "users"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100), nullable=False)
    email = db.Column(db.String(120), unique=True, nullable=False)
    employee_id = db.Column(db.String(32), unique=True, index=True)
    password_hash = db.Column(db.String(255))
    role = db.Column(db.String(50))
    system_role = db.Column(db.String(20))
    department = db.Column(db.String(120))
    position = db.Column(db.String(120))
    signature_image = db.Column(db.Text)
    aad_object_id = db.Column(db.String(64), unique=True, index=True)
    aad_upn = db.Column(db.String(255))
    login_provider = db.Column(db.String(50), default="local")
    must_change_password = db.Column(db.Boolean, nullable=False, default=False)
    last_login_at = db.Column(db.DateTime)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "email": self.email,
            "employee_id": self.employee_id,
            "role": self.role,
            "system_role": self.system_role,
            "department": self.department,
            "position": self.position,
            "login_provider": self.login_provider,
            "must_change_password": bool(self.must_change_password),
            "last_login_at": self.last_login_at.isoformat() if self.last_login_at else None,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }

    def __repr__(self):
        return f"<User {self.email}>"


class FlowAccessRule(db.Model):
    __tablename__ = "flow_access_rules"

    id = db.Column(db.Integer, primary_key=True)
    flow_key = db.Column(db.String(64), nullable=False, index=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False, index=True)
    system_role = db.Column(db.String(20))
    can_view = db.Column(db.Boolean, nullable=False, default=True)
    can_request = db.Column(db.Boolean, nullable=False, default=False)
    can_approve = db.Column(db.Boolean, nullable=False, default=False)
    responsibility = db.Column(db.String(255))
    active = db.Column(db.Boolean, nullable=False, default=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    user = db.relationship("User", backref=db.backref("flow_access_rules", lazy="dynamic"))

    __table_args__ = (
        db.UniqueConstraint("flow_key", "user_id", name="uq_flow_access_rules_flow_user"),
    )

    def to_dict(self):
        payload = {
            "id": self.id,
            "flowKey": self.flow_key,
            "userId": self.user_id,
            "systemRole": self.system_role,
            "canView": bool(self.can_view),
            "canRequest": bool(self.can_request),
            "canApprove": bool(self.can_approve),
            "responsibility": self.responsibility,
            "active": bool(self.active),
            "createdAt": self.created_at.isoformat() if self.created_at else None,
            "updatedAt": self.updated_at.isoformat() if self.updated_at else None,
        }
        if self.user:
            payload["user"] = {
                "id": self.user.id,
                "employeeId": self.user.employee_id,
                "name": self.user.name,
                "email": self.user.email,
                "role": self.user.role,
                "department": self.user.department,
                "position": self.user.position,
            }
        return payload

    def __repr__(self):
        return f"<FlowAccessRule flow={self.flow_key} user={self.user_id}>"


# ------------------------------------------------------
# Push Subscription Table
# ------------------------------------------------------
class PushSubscription(db.Model):
    __tablename__ = "push_subscriptions"

    id = db.Column(db.Integer, primary_key=True)
    user_email = db.Column(db.String(120), index=True)
    endpoint = db.Column(db.Text, nullable=False, unique=True)
    p256dh = db.Column(db.String(255), nullable=False)
    auth = db.Column(db.String(255), nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    def __repr__(self):
        return f"<PushSubscription {self.user_email}>"
