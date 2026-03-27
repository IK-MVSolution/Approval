import React from "react";
import {
  Box,
  Button,
  Checkbox,
  Flex,
  FormControl,
  FormLabel,
  HStack,
  Input,
  Select,
  Stack,
  Text,
  Textarea,
} from "@chakra-ui/react";
import { FiCloud } from "react-icons/fi";
import { getAuthItem } from "../../../utils/authStorage";
import { PART4_LEGACY_ATTACHMENT_SECTION_KEY, resolveAttachmentSectionKey } from "./attachmentSectionUtils";
import SectionCard from "./SectionCard";
import { today } from "./constants";

const Part4Section = ({
  form,
  setForm,
  routePlan,
  routeUsers = [],
  routeUsersByRole = {},
  attachments = [],
  removeAttachment,
  canRequesterActions,
  canEditAttachments = false,
  phaseSubmitting,
  submitClosurePhase,
  handleFieldChange,
  captureFocusRef,
  handleAttachmentUpload,
  updateSignoffGroup,
  persistPart4SignoffDraft,
  recordApprovals = [],
  actorName = "",
  actorEmail = "",
  actionableApprovalStepKey = "",
}) => {
  const p4 = form.part4ClosureSignoff || {};
  const requester = p4.requester || {};
  const chief = p4.chief || {};
  const manager = p4.manager || {};
  const dgm = p4.dgm || {};
  const jCoordinator = p4.jCoordinator || {};
  const routing = p4.cqeRouting || {};
  const cqe = p4.cqeDev || {};
  const loginName = (actorName || getAuthItem("name") || getAuthItem("email") || "").trim();
  const loginEmail = (actorEmail || getAuthItem("email") || "").trim().toLowerCase();
  const autoStampToday = today();
  const routingValue = String(routing.reviewRequired || "").trim().toLowerCase();
  const normalizeTextKey = (value) => String(value || "").trim().toLowerCase().replace(/\s+/g, "");
  const resolveReviewSectionKey = (department) => {
    const key = normalizeTextKey(department);
    if (!key) return "";
    if (key.includes("dev")) return "dev";
    if (key.includes("qe") || key.includes("cqe")) return "qe";
    return "";
  };
  const users = Array.isArray(routeUsers) ? routeUsers : [];
  const findUserByEmail = (email) => users.find((user) => (user?.email || "").trim().toLowerCase() === (email || "").trim().toLowerCase());
  const findUserByName = (name) => users.find((user) => normalizeTextKey(user?.name) === normalizeTextKey(name));
  const cqeReviewRequired =
    routingValue === "yes"
      ? true
      : routingValue === "no"
        ? false
        : form.closureMonitoringResultRequired === "yes" || form.closureFollowupAuditRequired === "yes";
  const attachmentItems = Array.isArray(attachments) ? attachments : [];
  const approvalItems = Array.isArray(recordApprovals) ? recordApprovals : [];
  const chiefApproval = approvalItems.find((approval) => approval?.stepKey === "cqe_chief_review");
  const managerApproval = approvalItems.find((approval) => approval?.stepKey === "cqe_manager_review");
  const attachmentSectionMap = form.customerFormMeta?.part4AttachmentSections
    && typeof form.customerFormMeta.part4AttachmentSections === "object"
    ? form.customerFormMeta.part4AttachmentSections
    : {};
  const selectedCqeStaffUser = findUserByEmail(cqe.judgementReceivedEmail) || findUserByName(cqe.judgementReceivedName);
  const reviewSectionKey = resolveReviewSectionKey(selectedCqeStaffUser?.department);

  const buildCandidateOptions = (baseUsers, fallbackEntries = []) => {
    const seen = new Set();
    const options = [];
    [...(Array.isArray(baseUsers) ? baseUsers : []), ...fallbackEntries].forEach((user) => {
      const email = String(user?.email || "").trim().toLowerCase();
      const name = String(user?.name || "").trim();
      if (!email || !name || seen.has(email)) return;
      seen.add(email);
      options.push({
        email,
        name,
        department: user?.department || "",
        position: user?.position || "",
      });
    });
    return options.sort((left, right) => String(left.name || "").localeCompare(String(right.name || "")));
  };

  const chiefOptions = buildCandidateOptions(routeUsersByRole?.chief, [
    chief,
    routePlan?.chief,
  ]);
  const managerOptions = buildCandidateOptions(routeUsersByRole?.manager, [
    manager,
    routePlan?.requestManager,
  ]);
  const dgmOptions = buildCandidateOptions(routeUsersByRole?.dgm, [
    dgm,
    routePlan?.dgm,
    routePlan?.dom,
  ]);
  const jCoordinatorOptions = buildCandidateOptions(routeUsersByRole?.jCoordinator, [
    jCoordinator,
    routePlan?.jCoordinator,
  ]);
  const qeDevStaffOptions = buildCandidateOptions(
    users.filter((user) => {
      const departmentKey = resolveReviewSectionKey(user?.department);
      const positionKey = normalizeTextKey(user?.position);
      return ["qe", "dev"].includes(departmentKey) && (positionKey.includes("staff") || positionKey.includes("coordinator"));
    }),
    [{ name: cqe.judgementReceivedName, email: cqe.judgementReceivedEmail }],
  );
  const qeDevChiefOptions = buildCandidateOptions(
    users.filter((user) => {
      const departmentKey = resolveReviewSectionKey(user?.department);
      const positionKey = normalizeTextKey(user?.position);
      return ["qe", "dev"].includes(departmentKey) && positionKey.includes("chief");
    }),
    [
      { name: cqe.reviewedName, email: cqe.reviewedEmail },
      findUserByEmail(chiefApproval?.assigneeEmail) || { name: "", email: chiefApproval?.assigneeEmail || "" },
    ],
  );
  const qeDevManagerOptions = buildCandidateOptions(
    users.filter((user) => {
      const departmentKey = resolveReviewSectionKey(user?.department);
      const positionKey = normalizeTextKey(user?.position);
      if (!positionKey.includes("manager") || positionKey.includes("generalmanager")) return false;
      return reviewSectionKey ? departmentKey === reviewSectionKey : ["qe", "dev"].includes(departmentKey);
    }),
    [
      { name: cqe.managerName, email: cqe.managerEmail },
      findUserByEmail(managerApproval?.assigneeEmail) || { name: "", email: managerApproval?.assigneeEmail || "" },
    ],
  );
  const chiefApprovalFallback = findUserByEmail(chiefApproval?.assigneeEmail) || {};
  const managerApprovalFallback = findUserByEmail(managerApproval?.assigneeEmail) || {};
  const fallbackChiefRows = Array.isArray(p4.chiefApprovers) && p4.chiefApprovers.length > 0
    ? p4.chiefApprovers.map((item, index) => (
      index === 0
        ? {
          ...item,
          date: item?.date || chief.issueDate || today(),
          comments: item?.comments || chief.comment || "",
        }
        : item
    ))
    : (chief.email || routePlan?.chief?.email)
      ? [{
        name: chief.name || routePlan?.chief?.name || "",
        email: chief.email || routePlan?.chief?.email || "",
        department: routePlan?.chief?.department || "",
        date: chief.issueDate || today(),
        comments: chief.comment || "",
      }]
      : [];
  const fallbackManagerRows = Array.isArray(p4.managerApprovers) && p4.managerApprovers.length > 0
    ? p4.managerApprovers.map((item, index) => (
      index === 0
        ? {
          ...item,
          date: item?.date || manager.issueDate || today(),
          comments: item?.comments || manager.comment || "",
        }
        : item
    ))
    : (manager.email || routePlan?.requestManager?.email)
      ? [{
        name: manager.name || routePlan?.requestManager?.name || "",
        email: manager.email || routePlan?.requestManager?.email || "",
        department: routePlan?.requestManager?.department || "",
        date: manager.issueDate || today(),
        comments: manager.comment || "",
      }]
      : [];

  const autoStampConfig = {
    chief_review: { groupKey: "chief", nameKey: "name", emailKey: "email", dateKey: "issueDate" },
    request_manager_review: { groupKey: "manager", nameKey: "name", emailKey: "email", dateKey: "issueDate" },
    dom_review: { groupKey: "dgm", nameKey: "name", emailKey: "email", dateKey: "issueDate" },
    j_coordinator_review: { groupKey: "jCoordinator", nameKey: "name", emailKey: "email", dateKey: "issueDate" },
    cqe_review: { groupKey: "cqeDev", nameKey: "judgementReceivedName", emailKey: "judgementReceivedEmail", dateKey: "judgementIssueDate" },
    cqe_chief_review: { groupKey: "cqeDev", nameKey: "reviewedName", emailKey: "reviewedEmail", dateKey: "reviewedIssueDate" },
    cqe_manager_review: { groupKey: "cqeDev", nameKey: "managerName", emailKey: "managerEmail", dateKey: "managerIssueDate" },
  }[actionableApprovalStepKey];
  const canEditCqeStaffRow = actionableApprovalStepKey === "cqe_review";
  const canSelectChief = actionableApprovalStepKey === "cqe_review";
  const canEditCqeChiefRow = actionableApprovalStepKey === "cqe_chief_review";
  const canSelectManager = actionableApprovalStepKey === "cqe_review" || actionableApprovalStepKey === "cqe_chief_review";
  const canEditCqeManagerRow = actionableApprovalStepKey === "cqe_manager_review";
  const persistPart4ApproverEdits = () => {
    if (typeof persistPart4SignoffDraft === "function") {
      void persistPart4SignoffDraft();
    }
  };

  React.useEffect(() => {
    if (!canRequesterActions) return;
    setForm((prev) => {
      const matrix = prev.part4ClosureSignoff || {};
      const group = matrix.requester || {};
      const fallbackRequesterName = String(prev.requesterName || form.requesterName || "").trim();
      const fallbackRequesterEmail = String(prev.requesterEmail || form.requesterEmail || "").trim().toLowerCase();
      const nextName = String(group.name || "").trim() || loginName || fallbackRequesterName;
      const nextEmail = String(group.email || "").trim() || loginEmail || fallbackRequesterEmail;
      const nextDate = String(group.issueDate || "").trim() || autoStampToday;
      if (
        nextName === (group.name || "")
        && nextEmail === (group.email || "")
        && nextDate === (group.issueDate || "")
      ) {
        return prev;
      }
      return {
        ...prev,
        part4ClosureSignoff: {
          ...matrix,
          requester: {
            ...group,
            name: nextName,
            email: nextEmail,
            issueDate: nextDate,
          },
        },
      };
    });
  }, [autoStampToday, canRequesterActions, form.requesterEmail, form.requesterName, loginEmail, loginName, setForm]);

  React.useEffect(() => {
    if (!autoStampConfig || !loginName) return;
    setForm((prev) => {
      const matrix = prev.part4ClosureSignoff || {};
      const group = matrix[autoStampConfig.groupKey] || {};
      const nextName = String(group[autoStampConfig.nameKey] || "").trim() || loginName;
      const nextEmail = String(group[autoStampConfig.emailKey] || "").trim() || loginEmail;
      const nextDate = String(group[autoStampConfig.dateKey] || "").trim() || autoStampToday;
      if (
        nextName === (group[autoStampConfig.nameKey] || "")
        && nextEmail === (group[autoStampConfig.emailKey] || "")
        && nextDate === (group[autoStampConfig.dateKey] || "")
      ) {
        return prev;
      }
      return {
        ...prev,
        part4ClosureSignoff: {
          ...matrix,
          [autoStampConfig.groupKey]: {
            ...group,
            [autoStampConfig.nameKey]: nextName,
            [autoStampConfig.emailKey]: nextEmail,
            [autoStampConfig.dateKey]: nextDate,
          },
          ...(autoStampConfig.groupKey === "chief" && Array.isArray(matrix.chiefApprovers) && matrix.chiefApprovers.length > 0
            ? {
              chiefApprovers: matrix.chiefApprovers.map((item, index) => (
                index === 0 ? { ...item, name: nextName, email: nextEmail, date: nextDate } : item
              )),
            }
            : {}),
          ...(autoStampConfig.groupKey === "manager" && Array.isArray(matrix.managerApprovers) && matrix.managerApprovers.length > 0
            ? {
              managerApprovers: matrix.managerApprovers.map((item, index) => (
                index === 0 ? { ...item, name: nextName, email: nextEmail, date: nextDate } : item
              )),
            }
            : {}),
        },
      };
    });
  }, [autoStampConfig, autoStampToday, loginEmail, loginName, setForm]);

  const updateApproverList = (listKey, singleKey, updater) => {
    setForm((prev) => {
      const matrix = prev.part4ClosureSignoff || {};
      const currentList = Array.isArray(matrix[listKey]) ? [...matrix[listKey]] : [];
      const nextRaw = typeof updater === "function" ? updater(currentList) : updater;
      const nextList = Array.isArray(nextRaw) ? nextRaw : [];
      const first = nextList[0] || {};
      const currentSingle = matrix[singleKey] || {};
      return {
        ...prev,
        part4ClosureSignoff: {
          ...matrix,
          [listKey]: nextList,
          [singleKey]: {
            ...currentSingle,
            name: first.name || "",
            email: first.email || "",
            issueDate: first.date || "",
            comment: first.comments || "",
          },
        },
      };
    });
  };

  const renderMultiApproverBlock = ({
    title,
    listKey,
    singleKey,
    rows,
    options,
  }) => (
    <Box>
      <Flex align="center" justify="space-between" mb={2}>
        <Text fontSize="sm" w="240px" flexShrink={0} whiteSpace="nowrap">{title}</Text>
        {canRequesterActions && (
          <Button
            size="xs"
            variant="outline"
            onClick={() => updateApproverList(listKey, singleKey, (prevList) => [
              ...prevList,
              { name: "", email: "", department: "", date: today(), comments: "" },
            ])}
          >
            + เพิ่ม
          </Button>
        )}
      </Flex>
      <Stack spacing={3}>
        {rows.map((item, idx) => {
          const approvalStepKey = listKey === "chiefApprovers"
            ? "chief_review"
            : listKey === "managerApprovers"
              ? "request_manager_review"
              : "";
          const actorCanEditOwnRow = Boolean(
            approvalStepKey
            && actionableApprovalStepKey === approvalStepKey
            && loginEmail
            && (item.email || "").trim().toLowerCase() === loginEmail
          );
          const canEditRowValues = canRequesterActions || actorCanEditOwnRow;
          const baseCandidates = Array.isArray(options) ? options : [];
          const existsInBase = (item.email || "") && baseCandidates.some((u) => (u.email || "").toLowerCase() === (item.email || "").toLowerCase());
          const fromAllUsers = !existsInBase && (item.email || "")
            ? users.find((u) => (u.email || "").toLowerCase() === (item.email || "").toLowerCase())
            : null;
          const candidates = existsInBase
            ? baseCandidates
            : fromAllUsers
              ? [fromAllUsers, ...baseCandidates]
              : (item.email || "")
                ? [{ name: item.name || item.email, email: item.email, department: item.department || "" }, ...baseCandidates]
                : baseCandidates;
          return (
            <Flex key={`${listKey}-${idx}`} data-print-row="responsive" direction={{ base: "column", md: "row" }} align={{ base: "stretch", md: "center" }} gap={3} flexWrap="wrap">
              <HStack spacing={2} w="100%" flex={{ base: "1 1 100%", md: "1 1 58%" }} minW={{ base: "0", md: "420px" }}>
                <Select
                  data-field={`${listKey}-${idx}-email`}
                  size="sm"
                  placeholder="Select"
                  w="220px"
                  value={item.email || ""}
                  isDisabled={!canRequesterActions}
                  onBlur={persistPart4ApproverEdits}
                  onChange={(e) => {
                    captureFocusRef?.(`${listKey}-${idx}-email`, e);
                    const selectedEmail = e.target.value;
                    const user = candidates.find((u) => (u.email || "").toLowerCase() === selectedEmail.toLowerCase());
                    updateApproverList(listKey, singleKey, (prevList) => {
                      const nextList = Array.isArray(prevList) ? [...prevList] : [];
                      while (nextList.length <= idx) nextList.push({ name: "", email: "", department: "", date: today(), comments: "" });
                      nextList[idx] = {
                        ...(nextList[idx] || {}),
                        name: user?.name || "",
                        email: selectedEmail,
                        department: user?.department || "",
                      };
                      return nextList;
                    });
                  }}
                >
                  {candidates.map((u) => (
                    <option key={u.email} value={u.email}>
                      {u.name} {u.department ? `(${u.department})` : ""}
                    </option>
                  ))}
                </Select>
                <Input
                  data-field={`${listKey}-${idx}-date`}
                  type="date"
                  max={today()}
                  size="sm"
                  w="220px"
                  bg={canEditRowValues ? "white" : "gray.100"}
                  value={item.date || today()}
                  isReadOnly={!canEditRowValues}
                  onBlur={persistPart4ApproverEdits}
                  onChange={(e) => {
                    captureFocusRef?.(`${listKey}-${idx}-date`, e);
                    const v = e.target.value;
                    updateApproverList(listKey, singleKey, (prevList) => {
                      const nextList = Array.isArray(prevList) ? [...prevList] : [];
                      while (nextList.length <= idx) nextList.push({ name: "", email: "", department: "", date: today(), comments: "" });
                      nextList[idx] = { ...(nextList[idx] || {}), date: v };
                      return nextList;
                    });
                  }}
                />
              </HStack>
              <HStack spacing={2} w="100%" flex={{ base: "1 1 100%", md: "1 1 38%" }} minW={{ base: "0", md: "280px" }} maxW={{ base: "100%", md: "460px" }}>
                <Text fontSize="sm" w="80px" flexShrink={0}>Comments</Text>
                <Input
                  data-field={`${listKey}-${idx}-comments`}
                  size="sm"
                  placeholder="Comments"
                  flex={1}
                  minW={{ base: "0", md: "200px" }}
                  bg={canEditRowValues ? "white" : "gray.100"}
                  value={item.comments || ""}
                  isReadOnly={!canEditRowValues}
                  onBlur={persistPart4ApproverEdits}
                  onChange={(e) => {
                    captureFocusRef?.(`${listKey}-${idx}-comments`, e);
                    const v = e.target.value;
                    updateApproverList(listKey, singleKey, (prevList) => {
                      const nextList = Array.isArray(prevList) ? [...prevList] : [];
                      while (nextList.length <= idx) nextList.push({ name: "", email: "", department: "", date: today(), comments: "" });
                      nextList[idx] = { ...(nextList[idx] || {}), comments: v };
                      return nextList;
                    });
                  }}
                />
              </HStack>
              {canRequesterActions && (
                <Button
                  size="xs"
                  variant="ghost"
                  colorScheme="red"
                  onClick={() => updateApproverList(listKey, singleKey, (prevList) => prevList.filter((_, rowIndex) => rowIndex !== idx))}
                >
                  ลบ
                </Button>
              )}
            </Flex>
          );
        })}
      </Stack>
    </Box>
  );

  const handleSignoffSelection = (groupKey, nameKey, emailKey, selectedEmail) => {
    const selectedUser = findUserByEmail(selectedEmail);
    updateSignoffGroup("part4ClosureSignoff", groupKey, nameKey, selectedUser?.name || "");
    updateSignoffGroup("part4ClosureSignoff", groupKey, emailKey, selectedEmail);
  };

  const renderSignoffRow = ({
    label,
    groupKey,
    nameKey,
    emailKey,
    dateKey,
    row,
    fallbackName = "",
    fallbackEmail = "",
    options = [],
    allowManualName = false,
    canEditName = false,
    canSelectName = false,
    canEditDate = false,
    commentKey = "",
    canEditComment = false,
    namePlaceholder = "Name",
  }) => (
    <Flex data-print-row="responsive" direction={{ base: "column", md: "row" }} align={{ base: "stretch", md: "center" }} gap={3}>
      <Text fontSize="sm" w="240px" flexShrink={0}>
        {label}
      </Text>
      {canEditName && (allowManualName || options.length === 0) ? (
        <Input
          data-field={`${groupKey}-${nameKey}`}
          size="sm"
          bg="white"
          value={row?.[nameKey] || fallbackName || ""}
          placeholder={namePlaceholder}
          w="220px"
          onBlur={persistPart4ApproverEdits}
          onChange={(e) => {
            captureFocusRef?.(`${groupKey}-${nameKey}`, e);
            updateSignoffGroup("part4ClosureSignoff", groupKey, nameKey, e.target.value);
          }}
        />
      ) : canSelectName && options.length > 0 ? (
        <Select
          data-field={`${groupKey}-${emailKey}`}
          size="sm"
          bg="white"
          placeholder="Select name"
          value={row?.[emailKey] || fallbackEmail || ""}
          w="220px"
          onBlur={persistPart4ApproverEdits}
          onChange={(e) => {
            captureFocusRef?.(`${groupKey}-${emailKey}`, e);
            handleSignoffSelection(groupKey, nameKey, emailKey, e.target.value);
          }}
        >
          {options.map((option) => (
            <option key={option.email} value={option.email}>
              {option.name}
            </option>
          ))}
        </Select>
      ) : (
        <Input
          size="sm"
          bg="gray.100"
          value={row?.[nameKey] || fallbackName || ""}
          placeholder={namePlaceholder}
          w="220px"
          isReadOnly
        />
      )}
      <Input
        data-field={`${groupKey}-${dateKey}`}
        type="date"
        size="sm"
        bg={canEditDate ? "white" : "gray.100"}
        value={row?.[dateKey] || ""}
        max={today()}
        w="170px"
        isReadOnly={!canEditDate}
        onBlur={persistPart4ApproverEdits}
        onChange={(e) => {
          captureFocusRef?.(`${groupKey}-${dateKey}`, e);
          updateSignoffGroup("part4ClosureSignoff", groupKey, dateKey, e.target.value);
        }}
      />
      {commentKey ? (
        <HStack spacing={2} w="100%" flex={{ base: "1 1 100%", md: "1 1 38%" }} minW={{ base: "0", md: "280px" }} maxW={{ base: "100%", md: "460px" }}>
          <Text fontSize="sm" w="80px" flexShrink={0}>Comments</Text>
          <Input
            data-field={`${groupKey}-${commentKey}`}
            size="sm"
            placeholder="Comments"
            flex={1}
            minW={{ base: "0", md: "200px" }}
            bg={canEditComment ? "white" : "gray.100"}
            value={row?.[commentKey] || ""}
            isReadOnly={!canEditComment}
            onBlur={persistPart4ApproverEdits}
            onChange={(e) => {
              captureFocusRef?.(`${groupKey}-${commentKey}`, e);
              updateSignoffGroup("part4ClosureSignoff", groupKey, commentKey, e.target.value);
            }}
          />
        </HStack>
      ) : null}
    </Flex>
  );

  const renderAttachmentList = (sectionKey = "") => {
    const filteredAttachments = attachmentItems
      .map((file, index) => ({
        file,
        index,
        mappedSectionKey: resolveAttachmentSectionKey(file, attachmentSectionMap),
      }))
      .filter(({ mappedSectionKey }) => mappedSectionKey === sectionKey);

    return filteredAttachments.length > 0 ? (
      <Stack spacing={2} mt={3}>
        <Text fontSize="sm" fontWeight="medium">Uploaded files</Text>
        {filteredAttachments.map(({ file, index }, displayIndex) => (
          <Flex
            key={`${file.filePath || file.fileName || "attachment"}-${displayIndex}`}
            align="center"
            justify="space-between"
            gap={3}
            bg="white"
            border="1px solid"
            borderColor="gray.200"
            borderRadius="md"
            px={3}
            py={2}
          >
            <Box minW={0}>
              <Text fontSize="sm" fontWeight="medium" noOfLines={1}>
                {file.fileName || `Attachment ${index + 1}`}
              </Text>
              {file.filePath ? (
                <Text as="a" href={file.filePath} target="_blank" rel="noreferrer" fontSize="xs" color="blue.600" textDecoration="underline" noOfLines={1}>
                  {file.filePath}
                </Text>
              ) : null}
            </Box>
            {canRequesterActions && typeof removeAttachment === "function" ? (
              <Button size="xs" variant="ghost" colorScheme="red" onClick={() => removeAttachment(index)}>
                ลบ
              </Button>
            ) : null}
          </Flex>
        ))}
      </Stack>
    ) : null;
  };

  const legacyPart4AttachmentCount = attachmentItems.filter(
    (file) => resolveAttachmentSectionKey(file, attachmentSectionMap) === PART4_LEGACY_ATTACHMENT_SECTION_KEY
  ).length;

  return (
    <Stack spacing={6}>
      <SectionCard title="Part 4 : Result form and internal approval" description="">
        <Stack spacing={6}>
          <Box bg="gray.50" p={4} borderRadius="md" border="1px solid" borderColor="gray.200">
            <FormLabel fontWeight="semibold">4.1 Changes implement Date for traceability :</FormLabel>
            <FormControl mt={2}>
              <FormLabel fontSize="sm">Details :</FormLabel>
              <Textarea
                data-field="closureTraceabilityDetail"
                rows={3}
                bg="white"
                value={form.closureTraceabilityDetail || ""}
                onChange={handleFieldChange("closureTraceabilityDetail")}
                placeholder="Remark : Inform date / Lead Lot / details for traceability"
              />
            </FormControl>
            <Text fontSize="xs" color="gray.600" mt={1}>
              (Remark : Inform date / Lead Lot / details for traceability)
            </Text>
            <HStack mt={2} spacing={2}>
              <Box as={FiCloud} color="blue.500" />
              <Input type="file" size="sm" multiple isDisabled={!canEditAttachments} onChange={(e) => handleAttachmentUpload(e, { sectionKey: "part4_traceability", canUpload: canEditAttachments })} accept=".pdf,.ppt,.pptx,.xlsx,.doc,.docx,.png,.jpg,.jpeg" />
            </HStack>
            {renderAttachmentList("part4_traceability")}
          </Box>

          <Box bg="gray.50" p={4} borderRadius="md" border="1px solid" borderColor="gray.200">
            <FormLabel fontWeight="semibold">4.2 Documents updated :</FormLabel>
            <FormControl mt={2}>
              <FormLabel fontSize="sm">Details :</FormLabel>
              <Textarea
                data-field="closureDocumentsUpdatedDetail"
                rows={3}
                bg="white"
                value={form.closureDocumentsUpdatedDetail || ""}
                onChange={handleFieldChange("closureDocumentsUpdatedDetail")}
                placeholder="Name / Document no. / Revision"
              />
            </FormControl>
            <Text fontSize="xs" color="gray.600" mt={1}>
              (Name / Document no. / Revision)
            </Text>
            <HStack mt={2} spacing={2}>
              <Box as={FiCloud} color="blue.500" />
              <Input type="file" size="sm" multiple isDisabled={!canEditAttachments} onChange={(e) => handleAttachmentUpload(e, { sectionKey: "part4_documents_updated", canUpload: canEditAttachments })} accept=".pdf,.ppt,.pptx,.xlsx,.doc,.docx,.png,.jpg,.jpeg" />
            </HStack>
            {renderAttachmentList("part4_documents_updated")}
          </Box>

          <Box bg="gray.50" p={4} borderRadius="md" border="1px solid" borderColor="gray.200">
            <FormLabel fontWeight="semibold">4.3 Customer approval result (Refer 3.1.2)</FormLabel>
            <HStack spacing={6} mt={2}>
              <Checkbox size="sm" isChecked={form.closureCustomerApprovalResult === "yes"} onChange={() => handleFieldChange("closureCustomerApprovalResult")({ target: { value: "yes" } })}>Yes</Checkbox>
              <Checkbox size="sm" isChecked={form.closureCustomerApprovalResult === "no"} onChange={() => handleFieldChange("closureCustomerApprovalResult")({ target: { value: "no" } })}>No</Checkbox>
            </HStack>
            <FormControl mt={3}>
              <FormLabel fontSize="sm">Details :</FormLabel>
              <Textarea data-field="closureCustomerApprovalDetail" rows={2} bg="white" value={form.closureCustomerApprovalDetail || ""} onChange={handleFieldChange("closureCustomerApprovalDetail")} />
            </FormControl>
            <HStack mt={2} spacing={2}>
              <Box as={FiCloud} color="blue.500" />
              <Input type="file" size="sm" multiple isDisabled={!canEditAttachments} onChange={(e) => handleAttachmentUpload(e, { sectionKey: "part4_customer_approval", canUpload: canEditAttachments })} accept=".pdf,.ppt,.pptx,.xlsx,.doc,.docx,.png,.jpg,.jpeg" />
            </HStack>
            {renderAttachmentList("part4_customer_approval")}
          </Box>

          <Box bg="gray.50" p={4} borderRadius="md" border="1px solid" borderColor="gray.200">
            <FormLabel fontWeight="semibold">4.4 Request for monitoring data result after changes (Refer 3.1.3)</FormLabel>
            <HStack spacing={6} mt={2}>
              <Checkbox size="sm" isChecked={form.closureMonitoringResultRequired === "yes"} onChange={() => handleFieldChange("closureMonitoringResultRequired")({ target: { value: "yes" } })}>Yes</Checkbox>
              <Checkbox size="sm" isChecked={form.closureMonitoringResultRequired === "no"} onChange={() => handleFieldChange("closureMonitoringResultRequired")({ target: { value: "no" } })}>No</Checkbox>
            </HStack>
            <FormControl mt={3}>
              <FormLabel fontSize="sm">Details :</FormLabel>
              <Textarea data-field="closureMonitoringResultDetail" rows={2} bg="white" value={form.closureMonitoringResultDetail || ""} onChange={handleFieldChange("closureMonitoringResultDetail")} />
            </FormControl>
            <HStack mt={2} spacing={2}>
              <Box as={FiCloud} color="blue.500" />
              <Input type="file" size="sm" multiple isDisabled={!canEditAttachments} onChange={(e) => handleAttachmentUpload(e, { sectionKey: "part4_monitoring_result", canUpload: canEditAttachments })} accept=".pdf,.ppt,.pptx,.xlsx,.doc,.docx,.png,.jpg,.jpeg" />
            </HStack>
            {renderAttachmentList("part4_monitoring_result")}
          </Box>

          <Box bg="gray.50" p={4} borderRadius="md" border="1px solid" borderColor="gray.200">
            <FormLabel fontWeight="semibold">4.5 Request follow up/audit actual implement change (Refer 3.1.4)</FormLabel>
            <HStack spacing={6} mt={2}>
              <Checkbox size="sm" isChecked={form.closureFollowupAuditRequired === "yes"} onChange={() => handleFieldChange("closureFollowupAuditRequired")({ target: { value: "yes" } })}>Yes</Checkbox>
              <Checkbox size="sm" isChecked={form.closureFollowupAuditRequired === "no"} onChange={() => handleFieldChange("closureFollowupAuditRequired")({ target: { value: "no" } })}>No</Checkbox>
            </HStack>
            <FormControl mt={3}>
              <FormLabel fontSize="sm">Details :</FormLabel>
              <Textarea data-field="closureFollowupAuditDetail" rows={2} bg="white" value={form.closureFollowupAuditDetail || ""} onChange={handleFieldChange("closureFollowupAuditDetail")} />
            </FormControl>
            <HStack mt={2} spacing={2}>
              <Box as={FiCloud} color="blue.500" />
              <Input type="file" size="sm" multiple isDisabled={!canEditAttachments} onChange={(e) => handleAttachmentUpload(e, { sectionKey: "part4_followup_audit", canUpload: canEditAttachments })} accept=".pdf,.ppt,.pptx,.xlsx,.doc,.docx,.png,.jpg,.jpeg" />
            </HStack>
            {renderAttachmentList("part4_followup_audit")}
          </Box>

          {legacyPart4AttachmentCount > 0 ? (
            <Box bg="gray.50" p={4} borderRadius="md" border="1px solid" borderColor="gray.200">
              <Text fontSize="sm" color="gray.600">
                Legacy Part 4 files are kept here until they are uploaded again in a specific Part 4 field.
              </Text>
              {renderAttachmentList(PART4_LEGACY_ATTACHMENT_SECTION_KEY)}
            </Box>
          ) : null}

          <Box bg="orange.50" p={4} borderRadius="md" border="1px solid" borderColor="orange.200">
            <FormControl>
              <FormLabel fontWeight="semibold">Need CQE / DEV approval?</FormLabel>
              <HStack spacing={6} mt={2}>
                <Checkbox
                  size="sm"
                  isChecked={routing.reviewRequired === "yes"}
                  isDisabled={!canRequesterActions}
                  onChange={() => updateSignoffGroup("part4ClosureSignoff", "cqeRouting", "reviewRequired", "yes")}
                >
                  Yes
                </Checkbox>
                <Checkbox
                  size="sm"
                  isChecked={routing.reviewRequired === "no"}
                  isDisabled={!canRequesterActions}
                  onChange={() => updateSignoffGroup("part4ClosureSignoff", "cqeRouting", "reviewRequired", "no")}
                >
                  No
                </Checkbox>
              </HStack>
            </FormControl>
            <Text fontSize="sm" color="gray.700" mt={3}>
              If set to <strong>Yes</strong>, the flow continues to CQE / DEV Staff, Chief, and Manager review. If set to <strong>No</strong>, the process ends after requester section approval.
            </Text>
          </Box>

          <Box border="1px solid" borderColor="gray.300" borderRadius="md" p={4} bg="blue.50">
            <Text fontWeight="semibold" mb={4}>Result form sign-off</Text>
            <Stack spacing={4}>
              {renderSignoffRow({
                label: "Requester : name / issue date",
                groupKey: "requester",
                nameKey: "name",
                emailKey: "email",
                dateKey: "issueDate",
                commentKey: "comment",
                row: requester,
                fallbackName: form.requesterName,
                fallbackEmail: form.requesterEmail,
                allowManualName: true,
                canEditName: canRequesterActions,
                canEditDate: canRequesterActions,
                canEditComment: canRequesterActions,
              })}
              {renderMultiApproverBlock({
                title: "Chief : name / issue date",
                listKey: "chiefApprovers",
                singleKey: "chief",
                rows: fallbackChiefRows,
                options: chiefOptions,
              })}
              {renderMultiApproverBlock({
                title: "Manager : name / issue date",
                listKey: "managerApprovers",
                singleKey: "manager",
                rows: fallbackManagerRows,
                options: managerOptions,
              })}
              {renderSignoffRow({
                label: "DGM : name / issue date",
                groupKey: "dgm",
                nameKey: "name",
                emailKey: "email",
                dateKey: "issueDate",
                commentKey: "comment",
                row: dgm,
                fallbackName: routePlan?.dgm?.name || routePlan?.dom?.name,
                fallbackEmail: routePlan?.dgm?.email || routePlan?.dom?.email,
                options: dgmOptions,
                canSelectName: canRequesterActions,
                canEditDate: canRequesterActions,
                canEditComment: canRequesterActions || actionableApprovalStepKey === "dom_review",
              })}
              {renderSignoffRow({
                label: "J-Coordinator : name / issue date",
                groupKey: "jCoordinator",
                nameKey: "name",
                emailKey: "email",
                dateKey: "issueDate",
                commentKey: "comment",
                row: jCoordinator,
                fallbackName: routePlan?.jCoordinator?.name,
                fallbackEmail: routePlan?.jCoordinator?.email,
                options: jCoordinatorOptions,
                canSelectName: canRequesterActions,
                canEditDate: canRequesterActions,
                canEditComment: canRequesterActions || actionableApprovalStepKey === "j_coordinator_review",
              })}

              {cqeReviewRequired && (
                <Box pt={2} borderTop="1px solid" borderColor="blue.200">
                  <Text fontSize="sm" fontWeight="semibold" mb={3}>
                    CQE / DEV review chain
                  </Text>
                  <Stack spacing={4}>
                    {renderSignoffRow({
                      label: "CQE / DEV staff : received name / issue date",
                      groupKey: "cqeDev",
                      nameKey: "judgementReceivedName",
                      emailKey: "judgementReceivedEmail",
                      dateKey: "judgementIssueDate",
                      commentKey: "judgementComment",
                      row: cqe,
                      canEditDate: canEditCqeStaffRow,
                      canEditComment: canEditCqeStaffRow,
                      namePlaceholder: "Assigned automatically",
                    })}
                    {renderSignoffRow({
                      label: "CQE / DEV Chief : name / issue date",
                      groupKey: "cqeDev",
                      nameKey: "reviewedName",
                      emailKey: "reviewedEmail",
                      dateKey: "reviewedIssueDate",
                      commentKey: "reviewedComment",
                      row: cqe,
                      fallbackName: chiefApprovalFallback?.name || "",
                      fallbackEmail: chiefApproval?.assigneeEmail || "",
                      options: qeDevChiefOptions,
                      canSelectName: canSelectChief,
                      canEditDate: canEditCqeChiefRow,
                      canEditComment: canEditCqeChiefRow,
                    })}
                    {renderSignoffRow({
                      label: "QE / DEV Manager : name / issue date",
                      groupKey: "cqeDev",
                      nameKey: "managerName",
                      emailKey: "managerEmail",
                      dateKey: "managerIssueDate",
                      commentKey: "managerComment",
                      row: cqe,
                      fallbackName: managerApprovalFallback?.name || "",
                      fallbackEmail: managerApproval?.assigneeEmail || "",
                      options: qeDevManagerOptions,
                      canSelectName: canSelectManager,
                      canEditDate: canEditCqeManagerRow,
                      canEditComment: canEditCqeManagerRow,
                    })}
                  </Stack>
                </Box>
              )}
            </Stack>
          </Box>
        </Stack>
      </SectionCard>

      {form.id && canRequesterActions && (
        <Flex justify="flex-end" pt={4} borderTop="1px solid" borderColor="gray.200">
          <Button colorScheme="purple" onClick={submitClosurePhase} isLoading={phaseSubmitting}>
            Submit Part 4
          </Button>
        </Flex>
      )}
    </Stack>
  );
};

export default Part4Section;
