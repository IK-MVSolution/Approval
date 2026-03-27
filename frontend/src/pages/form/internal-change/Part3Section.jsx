import React from "react";
import {
  Box,
  Button,
  Checkbox,
  Flex,
  FormControl,
  FormLabel,
  HStack,
  Image,
  Input,
  Select,
  SimpleGrid,
  Stack,
  Table,
  Tbody,
  Td,
  Text,
  Textarea,
  Tr,
  VStack,
  useToast,
} from "@chakra-ui/react";
import { FiCloud } from "react-icons/fi";
import { internalChangeApi } from "../../../api/internalChange";
import { getAuthItem } from "../../../utils/authStorage";
import { PART32_ATTACHMENT_SECTION_KEY, resolveAttachmentSectionKey } from "./attachmentSectionUtils";
import SectionCard from "./SectionCard";
import { today } from "./constants";

const Part3Section = ({
  form,
  setForm,
  phaseSubmitting,
  canRequesterActions,
  captureFocusRef,
  handleFieldChange,
  updatePart3Review,
  updateSignoffGroup,
  cancelPcnRequest,
  attachments = [],
  removeAttachment,
  handleAttachmentUpload,
  canEditAttachments = false,
  actorName = "",
  actorEmail = "",
  routeUsers = [],
  actionableApprovalStepKey = "",
  showPart32 = true,
}) => {
  const toast = useToast();
  const pr = form.customerFormMeta?.part3Review || {};
  const m = form.part3SignoffMatrix || {};
  const cqe = m.cqeDevStaff || {};
  const part3QualityImpactReason = pr.qualityImpactReason || form.qualityImpactReason || "";
  const part3QualityImpactRemark = pr.qualityImpactRemark || "";
  const part31InformCustomerRemark = pr.informChangeToCustomerRemark || form.informCustomerRemark || "";
  const part31MonitoringRemark = pr.requestDataAfterChangeRemark || form.monitoringRequestDetail || "";
  const part31FollowupRemark = pr.requestFollowUpAuditRemark || form.followupAuditDetail || "";
  const firstNonEmpty = (...values) => {
    for (const value of values) {
      if (value === null || value === undefined) continue;
      const text = String(value).trim();
      if (text) return text;
    }
    return "";
  };
  const cqeReceivedName = firstNonEmpty(cqe.receivedName, cqe.name);
  const cqeReceivedEmail = firstNonEmpty(cqe.receivedEmail, cqe.email);
  const cqeReceivedDate = firstNonEmpty(cqe.receivedDate, cqe.date);
  const cqeReceivedComment = firstNonEmpty(
    cqe.receivedComment,
    cqe.receivedComments,
    cqe.receivedRemark,
    cqe.staffComment
  );
  const cqeReviewedName = firstNonEmpty(cqe.reviewedName, cqe.chiefName);
  const cqeReviewedEmail = firstNonEmpty(cqe.reviewedEmail, cqe.chiefEmail);
  const cqeReviewedDate = firstNonEmpty(cqe.reviewedDate, cqe.chiefDate);
  const cqeReviewedComment = firstNonEmpty(cqe.reviewedComment, cqe.chiefComment);
  const cqeManagerName = firstNonEmpty(cqe.managerName);
  const cqeManagerEmail = firstNonEmpty(cqe.managerEmail);
  const cqeManagerDate = firstNonEmpty(cqe.managerDate);
  const cqeManagerComment = firstNonEmpty(cqe.comment, cqe.managerComment);
  const loginName = (actorName || getAuthItem("name") || getAuthItem("email") || "").trim();
  const loginEmail = (actorEmail || getAuthItem("email") || "").trim().toLowerCase();
  const autoStampToday = today();
  const normalizeTextKey = (value) => String(value || "").trim().toLowerCase().replace(/\s+/g, "");
  const normalizeRoleKey = (value) => String(value || "").trim().toLowerCase().replace(/\s+/g, "_");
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
  const selectedReceivedEmail = cqeReceivedEmail || findUserByName(cqeReceivedName)?.email || "";
  const selectedReviewedEmail = cqeReviewedEmail || findUserByName(cqeReviewedName)?.email || "";
  const selectedManagerEmail = cqeManagerEmail || findUserByName(cqeManagerName)?.email || "";
  const selectedFgmEmail = m.fgm?.email || findUserByName(m.fgm?.name)?.email || "";
  const selectedVpEmail = m.vp?.email || findUserByName(m.vp?.name)?.email || "";
  const buildCandidateOptions = (predicate) => users
    .filter((user) => user?.email && predicate(user))
    .sort((left, right) => String(left.name || "").localeCompare(String(right.name || "")));
  const qeDevStaffOptions = buildCandidateOptions((user) => {
    const departmentKey = resolveReviewSectionKey(user?.department);
    const positionKey = normalizeTextKey(user?.position);
    return ["qe", "dev"].includes(departmentKey) && (positionKey.includes("staff") || positionKey.includes("coordinator"));
  });
  const qeDevChiefOptions = buildCandidateOptions((user) => {
    const departmentKey = resolveReviewSectionKey(user?.department);
    const positionKey = normalizeTextKey(user?.position);
    return ["qe", "dev"].includes(departmentKey) && positionKey.includes("chief");
  });
  const qeDevManagerOptions = buildCandidateOptions((user) => {
    const departmentKey = resolveReviewSectionKey(user?.department);
    const positionKey = normalizeTextKey(user?.position);
    if (!positionKey.includes("manager") || positionKey.includes("generalmanager")) return false;
    return ["qe", "dev"].includes(departmentKey);
  });
  const fgmOptions = buildCandidateOptions((user) => {
    const positionKey = normalizeTextKey(user?.position);
    const roleKey = normalizeRoleKey(user?.role);
    return positionKey.includes("fgm") || positionKey.includes("factorygeneralmanager") || roleKey === "fgm";
  });
  const vpOptions = buildCandidateOptions((user) => {
    const positionKey = normalizeTextKey(user?.position);
    const roleKey = normalizeRoleKey(user?.role);
    return positionKey.includes("vp") || positionKey.includes("vicepresident") || roleKey === "vp";
  });
  const updateSignoffSelection = (groupKey, nameKey, emailKey, selectedEmail) => {
    const selectedUser = findUserByEmail(selectedEmail);
    updateSignoffGroup("part3SignoffMatrix", groupKey, nameKey, selectedUser?.name || "");
    updateSignoffGroup("part3SignoffMatrix", groupKey, emailKey, selectedEmail);
  };
  const autoStampConfig = {
    cqe_review: { groupKey: "cqeDevStaff", nameKey: "receivedName", emailKey: "receivedEmail", dateKey: "receivedDate" },
    cqe_chief_review: { groupKey: "cqeDevStaff", nameKey: "reviewedName", emailKey: "reviewedEmail", dateKey: "reviewedDate" },
    cqe_manager_review: { groupKey: "cqeDevStaff", nameKey: "managerName", emailKey: "managerEmail", dateKey: "managerDate" },
    exec_fgm_review: { groupKey: "fgm", nameKey: "name", emailKey: "email", dateKey: "date" },
    exec_vp_review: { groupKey: "vp", nameKey: "name", emailKey: "email", dateKey: "date" },
  }[actionableApprovalStepKey];
  const stepKey = String(actionableApprovalStepKey || "").trim().toLowerCase();
  const canSelectManager = ["cqe_review", "cqe_chief_review"].includes(stepKey);
  const canSelectFgm = ["cqe_review", "cqe_chief_review", "cqe_manager_review"].includes(stepKey);
  const canSelectVp = ["cqe_review", "cqe_chief_review", "cqe_manager_review", "exec_fgm_review"].includes(stepKey);
  const canEditCqeStaffRow = actionableApprovalStepKey === "cqe_review";
  const canEditPart31Review = Boolean(canRequesterActions || actionableApprovalStepKey === "cqe_review");
  const canSelectChief = actionableApprovalStepKey === "cqe_review";
  const canEditCqeChiefRow = actionableApprovalStepKey === "cqe_chief_review";
  const canEditCqeManagerRow = actionableApprovalStepKey === "cqe_manager_review";
  const canEditFgmRow = actionableApprovalStepKey === "exec_fgm_review";
  const canEditVpRow = actionableApprovalStepKey === "exec_vp_review";
  const attachmentItems = Array.isArray(attachments) ? attachments : [];
  const attachmentSectionMap = form.customerFormMeta?.part4AttachmentSections
    && typeof form.customerFormMeta.part4AttachmentSections === "object"
    ? form.customerFormMeta.part4AttachmentSections
    : {};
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
                <Text
                  as="a"
                  href={file.filePath}
                  target="_blank"
                  rel="noreferrer"
                  fontSize="xs"
                  color="blue.600"
                  textDecoration="underline"
                  noOfLines={1}
                >
                  {file.filePath}
                </Text>
              ) : null}
            </Box>
            {canEditAttachments && typeof removeAttachment === "function" ? (
              <Button size="xs" variant="ghost" colorScheme="red" onClick={() => removeAttachment(index)}>
                ลบ
              </Button>
            ) : null}
          </Flex>
        ))}
      </Stack>
    ) : null;
  };

  const renderStampPreview = (stampUrl, alt) => (
    <Box
      data-print-stamp-preview="part32"
      minH="72px"
      w="100%"
      display="flex"
      alignItems="center"
      justifyContent="center"
      border="1px dashed"
      borderColor={stampUrl ? "gray.300" : "gray.200"}
      borderRadius="md"
      bg="gray.50"
      px={2}
      py={2}
    >
      {stampUrl ? (
        <Image
          src={stampUrl}
          alt={alt}
          maxH="56px"
          objectFit="contain"
          borderRadius="md"
          bg="white"
        />
      ) : (
        <Text fontSize="xs" color="gray.500" textAlign="center">
          No stamp image
        </Text>
      )}
    </Box>
  );

  React.useEffect(() => {
    if (!autoStampConfig || !loginName) return;
    setForm((prev) => {
      const matrix = prev.part3SignoffMatrix || {};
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
        part3SignoffMatrix: {
          ...matrix,
          [autoStampConfig.groupKey]: {
            ...group,
            [autoStampConfig.nameKey]: nextName,
            [autoStampConfig.emailKey]: nextEmail,
            [autoStampConfig.dateKey]: nextDate,
          },
        },
      };
    });
  }, [autoStampConfig, autoStampToday, loginEmail, loginName, setForm]);
  return (
      <Stack spacing={6}>
        <SectionCard title="Part 3: Review result and Final approved for change" description="">
          <Stack spacing={0}>
            <Box bg="#E7A6DE" px={4} py={2} borderRadius="md" mb={4}>
              <Text fontWeight="semibold">Part 3.1: TNHK PCN Review result and approved for changes</Text>
            </Box>

            {/* Review Result Section — light gray */}
            <Box bg="gray.100" p={4} borderRadius="md" border="1px solid" borderColor="gray.200">
              <FormControl mb={4}>
                <FormLabel fontSize="sm">CQE / DEV staff : received name / date</FormLabel>
                <HStack spacing={3}>
                  <Input data-field="part3-cqe-receivedName" size="sm" bg="white" placeholder="Name" value={cqeReceivedName} isReadOnly maxW="200px" />
                  <Input data-field="part3-cqe-receivedDate" type="date" max={today()} size="sm" bg="white" w="160px" value={cqeReceivedDate} isReadOnly />
                </HStack>
              </FormControl>

              {/* 3.1.1 */}
              <Box bg="gray.200" p={3} borderRadius="md" mb={3}>
                <FormLabel fontWeight="semibold" fontSize="sm">3.1.1 Review of change for qulity impact</FormLabel>
                <Flex data-print-row="responsive" direction={{ base: "column", md: "row" }} align={{ base: "stretch", md: "center" }} gap={3} flexWrap="wrap" mb={2}>
                  <HStack spacing={6} bg="white" px={3} py={2} borderRadius="md">
                    <Checkbox isChecked={pr.qualityImpact === "PASS"} onChange={() => updatePart3Review("qualityImpact", "PASS")} isDisabled={!canEditPart31Review}>PASS</Checkbox>
                    <Checkbox isChecked={pr.qualityImpact === "Not PASS"} onChange={() => updatePart3Review("qualityImpact", "Not PASS")} isDisabled={!canEditPart31Review}>Not PASS</Checkbox>
                    <Checkbox isChecked={pr.qualityImpact === "Pending"} onChange={() => updatePart3Review("qualityImpact", "Pending")} isDisabled={!canEditPart31Review}>Pending</Checkbox>
                  </HStack>
                  <HStack flex={1} minW="200px">
                    <Text fontSize="sm" w="60px">Reason :</Text>
                    <Input data-field="part3-qualityImpactReason" size="sm" bg="white" value={part3QualityImpactReason} onChange={(e) => { captureFocusRef("part3-qualityImpactReason", e); updatePart3Review("qualityImpactReason", e.target.value); handleFieldChange("qualityImpactReason")(e); }} placeholder="Reason" flex={1} isReadOnly={!canEditPart31Review} />
                  </HStack>
                </Flex>
                <FormControl>
                  <FormLabel fontSize="sm">Remark :</FormLabel>
                  <Input data-field="part3-qualityImpactRemark" size="sm" bg="white" value={part3QualityImpactRemark} onChange={(e) => { captureFocusRef("part3-qualityImpactRemark", e); updatePart3Review("qualityImpactRemark", e.target.value); }} placeholder="Remark" isReadOnly={!canEditPart31Review} />
                </FormControl>
              </Box>

              {/* 3.1.2 */}
              <Box bg="gray.200" p={3} borderRadius="md" mb={3}>
                <FormLabel fontWeight="semibold" fontSize="sm">3.1.2 Inform change to customer</FormLabel>
                <HStack spacing={6} mb={2} bg="white" px={3} py={2} borderRadius="md">
                  <Checkbox isChecked={form.informCustomerRequired === "yes"} onChange={() => handleFieldChange("informCustomerRequired")({ target: { value: "yes" } })} isDisabled={!canEditPart31Review}>Yes</Checkbox>
                  <Checkbox isChecked={form.informCustomerRequired === "no"} onChange={() => handleFieldChange("informCustomerRequired")({ target: { value: "no" } })} isDisabled={!canEditPart31Review}>No</Checkbox>
                </HStack>
                <FormControl>
                  <FormLabel fontSize="sm">Remark :</FormLabel>
                  <Input data-field="part3-informChangeRemark" size="sm" bg="white" value={part31InformCustomerRemark} onChange={(e) => { captureFocusRef("part3-informChangeRemark", e); updatePart3Review("informChangeToCustomerRemark", e.target.value); handleFieldChange("informCustomerRemark")(e); }} placeholder="Remark" isReadOnly={!canEditPart31Review} />
                </FormControl>
              </Box>

              {/* 3.1.3 */}
              <Box bg="gray.200" p={3} borderRadius="md" mb={3}>
                <FormLabel fontWeight="semibold" fontSize="sm">3.1.3 Request data after change for monitoring</FormLabel>
                <HStack spacing={6} mb={2} bg="white" px={3} py={2} borderRadius="md">
                  <Checkbox isChecked={form.monitoringRequestRequired === "yes"} onChange={() => handleFieldChange("monitoringRequestRequired")({ target: { value: "yes" } })} isDisabled={!canEditPart31Review}>Yes</Checkbox>
                  <Checkbox isChecked={form.monitoringRequestRequired === "no"} onChange={() => handleFieldChange("monitoringRequestRequired")({ target: { value: "no" } })} isDisabled={!canEditPart31Review}>No</Checkbox>
                </HStack>
                <FormControl>
                  <FormLabel fontSize="sm">Remark :</FormLabel>
                  <Input data-field="part3-requestDataRemark" size="sm" bg="white" value={part31MonitoringRemark} onChange={(e) => { captureFocusRef("part3-requestDataRemark", e); updatePart3Review("requestDataAfterChangeRemark", e.target.value); handleFieldChange("monitoringRequestDetail")(e); }} placeholder="Remark" isReadOnly={!canEditPart31Review} />
                </FormControl>
              </Box>

              {/* 3.1.4 */}
              <Box bg="gray.200" p={3} borderRadius="md">
                <FormLabel fontWeight="semibold" fontSize="sm">3.1.4 Request follow up/audit actual implement change</FormLabel>
                <HStack spacing={6} mb={2} bg="white" px={3} py={2} borderRadius="md">
                  <Checkbox isChecked={form.followupAuditRequired === "yes"} onChange={() => handleFieldChange("followupAuditRequired")({ target: { value: "yes" } })} isDisabled={!canEditPart31Review}>Yes</Checkbox>
                  <Checkbox isChecked={form.followupAuditRequired === "no"} onChange={() => handleFieldChange("followupAuditRequired")({ target: { value: "no" } })} isDisabled={!canEditPart31Review}>No</Checkbox>
                </HStack>
                <FormControl>
                  <FormLabel fontSize="sm">Remark :</FormLabel>
                  <Input data-field="part3-requestFollowUpRemark" size="sm" bg="white" value={part31FollowupRemark} onChange={(e) => { captureFocusRef("part3-requestFollowUpRemark", e); updatePart3Review("requestFollowUpAuditRemark", e.target.value); handleFieldChange("followupAuditDetail")(e); }} placeholder="Remark" isReadOnly={!canEditPart31Review} />
                </FormControl>
              </Box>
            </Box>

            <Box bg="orange.50" p={4} borderRadius="md" border="1px solid" borderColor="orange.200" mt={4}>
              <Text fontWeight="semibold" mb={4}>Part 3 review routing / notification</Text>
              <SimpleGrid data-print-grid="cols-2" columns={{ base: 1, md: 2 }} spacing={4}>
                <FormControl>
                  <FormLabel fontSize="sm">Need JNHK approval?</FormLabel>
                  <Select data-field="part3-jnhkApproval" size="sm" bg="white" value={form.jnhkApproval || "no_need"} onChange={handleFieldChange("jnhkApproval")}>
                    <option value="need">Need</option>
                    <option value="no_need">No need</option>
                  </Select>
                </FormControl>
              </SimpleGrid>
            </Box>

            {/* Final Approval Section — light blue */}
            <Box bg="blue.50" p={4} borderRadius="md" border="1px solid" borderColor="blue.200" mt={4}>
              <Text fontWeight="semibold" mb={4}>Final approval</Text>
              <Stack spacing={4}>
                {/* Row template: label 220px | Name 160px | Date 140px | comment 70px | Comments input flex */}
                <Flex data-print-row="responsive" direction={{ base: "column", md: "row" }} align={{ base: "stretch", md: "center" }} gap={4} flexWrap="wrap">
                  <Text fontSize="sm" w="220px" flexShrink={0} lineHeight="32px">CQE / DEV staff : received name / date</Text>
                  {qeDevStaffOptions.length > 0 ? (
                    <Select
                      data-field="part3-approval-cqe-receivedEmail"
                      size="sm"
                      placeholder="Select"
                      w="260px"
                      flexShrink={0}
                      bg="white"
                      value={selectedReceivedEmail}
                      isDisabled
                      onChange={(e) => {
                        captureFocusRef("part3-approval-cqe-receivedEmail", e);
                        updateSignoffSelection("cqeDevStaff", "receivedName", "receivedEmail", e.target.value);
                      }}
                    >
                      {qeDevStaffOptions.map((user) => (
                        <option key={user.email} value={user.email}>
                          {user.name} {user.department ? `(${user.department})` : ""}
                        </option>
                      ))}
                    </Select>
                  ) : (
                    <Input data-field="part3-approval-cqe-receivedName" size="sm" placeholder="Name" w="160px" flexShrink={0} bg="white" value={cqeReceivedName} isReadOnly />
                  )}
                  <Input data-field="part3-approval-cqe-receivedDate" type="date" max={today()} size="sm" w="140px" flexShrink={0} bg="white" value={cqeReceivedDate} isReadOnly />
                  <HStack flex={1} minW="240px" align="center" spacing={2}>
                    <Text fontSize="sm" w="70px" flexShrink={0} lineHeight="32px">comment :</Text>
                    <Input data-field="part3-approval-cqe-receivedComment" size="sm" bg="white" value={cqeReceivedComment} onChange={(e) => { captureFocusRef("part3-approval-cqe-receivedComment", e); updateSignoffGroup("part3SignoffMatrix", "cqeDevStaff", "receivedComment", e.target.value); }} placeholder="Comments" flex={1} minW="120px" isReadOnly={!canEditCqeStaffRow} />
                  </HStack>
                </Flex>
                <Flex data-print-row="responsive" direction={{ base: "column", md: "row" }} align={{ base: "stretch", md: "center" }} gap={4} flexWrap="wrap">
                  <Text fontSize="sm" w="220px" flexShrink={0} lineHeight="32px">CQE / DEV Chief : name / date</Text>
                  {qeDevChiefOptions.length > 0 ? (
                    <Select
                      data-field="part3-cqe-reviewedEmail"
                      size="sm"
                      placeholder="Select"
                      w="260px"
                      flexShrink={0}
                      bg="white"
                      value={selectedReviewedEmail}
                      isDisabled={!canSelectChief}
                      onChange={(e) => {
                        captureFocusRef("part3-cqe-reviewedEmail", e);
                        updateSignoffSelection("cqeDevStaff", "reviewedName", "reviewedEmail", e.target.value);
                      }}
                    >
                      {qeDevChiefOptions.map((user) => (
                        <option key={user.email} value={user.email}>
                          {user.name} {user.department ? `(${user.department})` : ""}
                        </option>
                      ))}
                    </Select>
                  ) : (
                    <Input data-field="part3-cqe-reviewedName" size="sm" placeholder="Name" w="160px" flexShrink={0} bg="white" value={cqeReviewedName} isReadOnly />
                  )}
                  <Input data-field="part3-cqe-reviewedDate" type="date" max={today()} size="sm" w="140px" flexShrink={0} bg="white" value={cqeReviewedDate} isReadOnly />
                  <HStack flex={1} minW="240px" align="center" spacing={2}>
                    <Text fontSize="sm" w="70px" flexShrink={0} lineHeight="32px">comment :</Text>
                    <Input data-field="part3-cqe-reviewedComment" size="sm" bg="white" value={cqeReviewedComment} onChange={(e) => { captureFocusRef("part3-cqe-reviewedComment", e); updateSignoffGroup("part3SignoffMatrix", "cqeDevStaff", "reviewedComment", e.target.value); }} placeholder="Comments" flex={1} minW="120px" isReadOnly={!canEditCqeChiefRow} />
                  </HStack>
                </Flex>
                <Flex data-print-row="responsive" direction={{ base: "column", md: "row" }} align={{ base: "stretch", md: "center" }} gap={4} flexWrap="wrap">
                  <Text fontSize="sm" w="220px" flexShrink={0} lineHeight="32px">QE / DEV Manager : name / date</Text>
                  {qeDevManagerOptions.length > 0 ? (
                    <Select
                      data-field="part3-manager-email"
                      size="sm"
                      placeholder="Select"
                      w="260px"
                      flexShrink={0}
                      bg="white"
                      value={selectedManagerEmail}
                      isDisabled={!canSelectManager}
                      onChange={(e) => {
                        captureFocusRef("part3-manager-email", e);
                        updateSignoffSelection("cqeDevStaff", "managerName", "managerEmail", e.target.value);
                      }}
                    >
                      {qeDevManagerOptions.map((user) => (
                        <option key={user.email} value={user.email}>
                          {user.name} {user.department ? `(${user.department})` : ""}
                        </option>
                      ))}
                    </Select>
                  ) : (
                    <Input data-field="part3-manager-name" size="sm" placeholder="Name" w="160px" flexShrink={0} bg="white" value={cqeManagerName} isReadOnly />
                  )}
                  <Input data-field="part3-manager-date" type="date" max={today()} size="sm" w="140px" flexShrink={0} bg="white" value={cqeManagerDate} isReadOnly />
                  <HStack flex={1} minW="240px" align="center" spacing={2}>
                    <Text fontSize="sm" w="70px" flexShrink={0} lineHeight="32px">comment :</Text>
                    <Input data-field="part3-manager-comment" size="sm" bg="white" value={cqeManagerComment} onChange={(e) => { captureFocusRef("part3-manager-comment", e); updateSignoffGroup("part3SignoffMatrix", "cqeDevStaff", "comment", e.target.value); }} placeholder="Comments" flex={1} minW="120px" isReadOnly={!canEditCqeManagerRow} />
                  </HStack>
                </Flex>
                <Flex data-print-row="responsive" direction={{ base: "column", md: "row" }} align={{ base: "stretch", md: "center" }} gap={4} flexWrap="wrap">
                  <Text fontSize="sm" w="220px" flexShrink={0} lineHeight="32px">FGM reviewd : name / date</Text>
                  {fgmOptions.length > 0 ? (
                    <Select
                      data-field="part3-fgm-email"
                      size="sm"
                      placeholder="Select"
                      w="260px"
                      flexShrink={0}
                      bg="white"
                      value={selectedFgmEmail}
                      isDisabled={!canSelectFgm}
                      onChange={(e) => {
                        captureFocusRef("part3-fgm-email", e);
                        updateSignoffSelection("fgm", "name", "email", e.target.value);
                      }}
                    >
                      {fgmOptions.map((user) => (
                        <option key={user.email} value={user.email}>
                          {user.name} {user.department ? `(${user.department})` : ""}
                        </option>
                      ))}
                    </Select>
                  ) : (
                    <Input data-field="part3-fgm-name" size="sm" placeholder="Name" w="160px" flexShrink={0} bg="white" value={m.fgm?.name || ""} isReadOnly />
                  )}
                  <Input data-field="part3-fgm-date" type="date" max={today()} size="sm" w="140px" flexShrink={0} bg="white" value={m.fgm?.date || ""} isReadOnly />
                  <HStack flex={1} minW="240px" align="center" spacing={2}>
                    <Text fontSize="sm" w="70px" flexShrink={0} lineHeight="32px">comment :</Text>
                    <Input data-field="part3-fgm-comment" size="sm" bg="white" value={m.fgm?.comment || ""} onChange={(e) => { captureFocusRef("part3-fgm-comment", e); updateSignoffGroup("part3SignoffMatrix", "fgm", "comment", e.target.value); }} placeholder="Comments" flex={1} minW="120px" isReadOnly={!canEditFgmRow} />
                  </HStack>
                </Flex>
                <Flex data-print-row="responsive" direction={{ base: "column", md: "row" }} align={{ base: "stretch", md: "center" }} gap={4} flexWrap="wrap">
                  <Text fontSize="sm" w="220px" flexShrink={0} lineHeight="32px">VP : name / date</Text>
                  {vpOptions.length > 0 ? (
                    <Select
                      data-field="part3-vp-email"
                      size="sm"
                      placeholder="Select"
                      w="260px"
                      flexShrink={0}
                      bg="white"
                      value={selectedVpEmail}
                      isDisabled={!canSelectVp}
                      onChange={(e) => {
                        captureFocusRef("part3-vp-email", e);
                        updateSignoffSelection("vp", "name", "email", e.target.value);
                      }}
                    >
                      {vpOptions.map((user) => (
                        <option key={user.email} value={user.email}>
                          {user.name} {user.department ? `(${user.department})` : ""}
                        </option>
                      ))}
                    </Select>
                  ) : (
                    <Input data-field="part3-vp-name" size="sm" placeholder="Name" w="160px" flexShrink={0} bg="white" value={m.vp?.name || ""} isReadOnly />
                  )}
                  <Input data-field="part3-vp-date" type="date" max={today()} size="sm" w="140px" flexShrink={0} bg="white" value={m.vp?.date || ""} isReadOnly />
                  <HStack flex={1} minW="240px" align="center" spacing={2}>
                    <Text fontSize="sm" w="70px" flexShrink={0} lineHeight="32px">comment :</Text>
                    <Input data-field="part3-vp-rowComment" size="sm" bg="white" value={m.vp?.rowComment || ""} onChange={(e) => { captureFocusRef("part3-vp-rowComment", e); updateSignoffGroup("part3SignoffMatrix", "vp", "rowComment", e.target.value); }} placeholder="Comments" flex={1} minW="120px" isReadOnly={!canEditVpRow} />
                  </HStack>
                </Flex>
                <Box pt={1}>
                  <HStack spacing={6} mb={4}>
                    <Checkbox isChecked={m.vp?.decision === "approved"} onChange={() => updateSignoffGroup("part3SignoffMatrix", "vp", "decision", "approved")} bg="white" px={2} py={1} borderRadius="md" isDisabled={!canEditVpRow}>Approved</Checkbox>
                    <Checkbox isChecked={m.vp?.decision === "conditional"} onChange={() => updateSignoffGroup("part3SignoffMatrix", "vp", "decision", "conditional")} bg="white" px={2} py={1} borderRadius="md" isDisabled={!canEditVpRow}>Conditionally Approved</Checkbox>
                    <Checkbox isChecked={m.vp?.decision === "unapproved"} onChange={() => updateSignoffGroup("part3SignoffMatrix", "vp", "decision", "unapproved")} bg="white" px={2} py={1} borderRadius="md" isDisabled={!canEditVpRow}>Unapproved</Checkbox>
                  </HStack>
                  <FormControl>
                    <FormLabel fontSize="sm">Comments :</FormLabel>
                    <Textarea data-field="part3-vp-comment" size="sm" rows={3} bg="white" value={m.vp?.comment || ""} onChange={(e) => { captureFocusRef("part3-vp-comment", e); updateSignoffGroup("part3SignoffMatrix", "vp", "comment", e.target.value); }} placeholder="Comments" isReadOnly={!canEditVpRow} />
                  </FormControl>
                </Box>
              </Stack>
            </Box>

            {showPart32 ? (
              /* Part 3.2 : G-PCN Approval — ตามฟอร์มลูกค้า */
              <Box mt={6} border="1px solid" borderColor="gray.300" borderRadius="md" overflow="hidden" data-print-part32="container">
                <Box bg="#E7A6DE" px={4} py={2}>
                  <Text fontWeight="bold">Part 3.2 : G-PCN Approval</Text>
                </Box>
                <Box p={4} bg="gray.100" data-print-part32="body">
                  <Stack spacing={4}>
                  {/* Export template for JNHK (Japan) to fill offline; then upload filled Excel back */}
                  <Flex gap={3} flexWrap="wrap" align="center" p={3} bg="white" borderRadius="md" border="1px solid" borderColor="gray.200">
                    {form.id ? (
                      <HStack spacing={2}>
                        <Button
                          size="sm"
                          colorScheme="blue"
                          variant="outline"
                          onClick={async () => {
                            try {
                              const blob = await internalChangeApi.exportPart32Excel(form.id);
                              const url = URL.createObjectURL(blob);
                              const a = document.createElement("a");
                              a.href = url;
                              a.download = `Part32_G-PCN_${(form.docNo || form.id).replace(/\//g, "-")}.xlsx`;
                              a.click();
                              URL.revokeObjectURL(url);
                              toast({ title: "ดาวน์โหลดเทมเพลต Part 3.2 แล้ว", status: "success", isClosable: true });
                            } catch (e) {
                              toast({ title: "ดาวน์โหลดไม่สำเร็จ", description: e?.message, status: "error", isClosable: true });
                            }
                          }}
                        >
                          ดาวน์โหลดเทมเพลต Part 3.2 (Excel)
                        </Button>
                        <Button
                          size="sm"
                          colorScheme="green"
                          variant="outline"
                          as="label"
                          htmlFor="part32-excel-upload"
                          cursor="pointer"
                        >
                          อัปโหลดไฟล์ Excel ที่ญี่ปุ่นกรอกแล้ว
                        </Button>
                        <input
                          id="part32-excel-upload"
                          type="file"
                          accept=".xlsx,.xls,.xlsm,.xlsb,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,application/vnd.ms-excel.sheet.macroEnabled.12"
                          style={{ display: "none" }}
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (!file || !form.id) return;
                            try {
                              const { item } = await internalChangeApi.importPart32Excel(form.id, file, {
                                actorRole: getAuthItem("role"),
                                actorEmail: getAuthItem("email"),
                              });
                              setForm((prev) => ({ ...prev, ...item }));
                              toast({ title: "อัปโหลด Part 3.2 สำเร็จ", status: "success", isClosable: true });
                            } catch (err) {
                              toast({ title: "อัปโหลดไม่สำเร็จ", description: err?.message, status: "error", isClosable: true });
                            }
                            e.target.value = "";
                          }}
                        />
                      </HStack>
                    ) : (
                      <Text fontSize="xs" color="red.500">
                        ต้องบันทึกคำขอ (ให้ระบบสร้างเลขเอกสาร) ก่อน จึงจะดาวน์โหลดเทมเพลต / อัปโหลด Excel ได้
                      </Text>
                    )}
                  </Flex>
                  <FormControl>
                    <FormLabel fontSize="sm">PCN Coordinator : Received name / date <Text as="span" color="gray.600" fontWeight="normal">(if part 1 need to submit GPCN)</Text></FormLabel>
                    <HStack spacing={3}>
                      <Input data-field="part32-pcnCoordinator-name" size="sm" bg="white" placeholder="Name" w="200px" value={m.jnhk?.pcnCoordinatorName || ""} onChange={(e) => { captureFocusRef("part32-pcnCoordinator-name", e); updateSignoffGroup("part3SignoffMatrix", "jnhk", "pcnCoordinatorName", e.target.value); }} />
                      <Text fontSize="sm">date :</Text>
                      <Input data-field="part32-pcnCoordinator-date" type="date" max={today()} size="sm" bg="white" w="160px" value={m.jnhk?.pcnCoordinatorDate || ""} onChange={(e) => { captureFocusRef("part32-pcnCoordinator-date", e); updateSignoffGroup("part3SignoffMatrix", "jnhk", "pcnCoordinatorDate", e.target.value); }} />
                    </HStack>
                  </FormControl>

                  <FormControl>
                    <FormLabel fontSize="sm" fontWeight="bold" color="blue.700">3.2.1 Request from requester : (Refer part 1)</FormLabel>
                    <HStack spacing={6} mt={1}>
                      <Checkbox size="sm" isChecked={form.part32RequestFromRequester === "yes"} onChange={() => handleFieldChange("part32RequestFromRequester")({ target: { value: "yes" } })} bg="white" px={2} py={1} borderRadius="md">Yes</Checkbox>
                      <Checkbox size="sm" isChecked={form.part32RequestFromRequester === "no"} onChange={() => handleFieldChange("part32RequestFromRequester")({ target: { value: "no" } })} bg="white" px={2} py={1} borderRadius="md">No</Checkbox>
                    </HStack>
                  </FormControl>

                  <FormControl>
                    <FormLabel fontSize="sm" fontWeight="bold" color="blue.700">3.2.2 JNHK inform Date :</FormLabel>
                    <Input
                      data-field="part32JnhkInformDate"
                      type="date"
                      max={today()}
                      size="sm"
                      bg="white"
                      mt={1}
                      w="200px"
                      value={form.part32JnhkInformDate || ""}
                      onChange={handleFieldChange("part32JnhkInformDate")}
                    />
                  </FormControl>

                  <FormControl>
                    <FormLabel fontSize="sm" fontWeight="bold" color="blue.700">3.2.3 JNHK G-PCN Approved Result(QA Director decision)</FormLabel>
                    <Select data-field="part32GpcnApprovedResult" size="sm" bg="white" mt={1} w="220px" value={form.part32GpcnApprovedResult} onChange={handleFieldChange("part32GpcnApprovedResult")} placeholder="Select">
                      <option value="approved">Approved</option>
                      <option value="conditional">Conditionally Approved</option>
                      <option value="rejected">Unapproved</option>
                    </Select>
                  </FormControl>

                  <Box border="1px solid" borderColor="gray.300" borderRadius="md" overflow="hidden" bg="white">
                    <Table size="sm" w="100%" sx={{ tableLayout: "fixed" }} data-print-part32-table="main">
                      <Tbody>
                        <Tr bg="gray.50">
                          <Td w="22%" fontWeight="bold">Role</Td>
                          <Td w="30%" fontWeight="bold">Name / Sign</Td>
                          <Td w="16%" fontWeight="bold">Stamp</Td>
                          <Td w="32%" fontWeight="bold">Instruction or remarks from JNHK</Td>
                        </Tr>
                        <Tr>
                          <Td fontWeight="medium">PPD1/Mgr (sign)</Td>
                          <Td>
                            <Input
                              data-field="part32-jnhk-ppdMgr"
                              size="sm"
                              bg="gray.50"
                              placeholder="Name / sign"
                              value={m.jnhk?.ppdMgr || ""}
                              onChange={(e) => {
                                captureFocusRef("part32-jnhk-ppdMgr", e);
                                updateSignoffGroup("part3SignoffMatrix", "jnhk", "ppdMgr", e.target.value);
                              }}
                            />
                          </Td>
                          <Td>{renderStampPreview(m.jnhk?.ppdMgrStampUrl, "PPD1/Mgr stamp")}</Td>
                          <Td><Text fontSize="sm" whiteSpace="pre-wrap">{m.jnhk?.ppdMgrRemark || "-"}</Text></Td>
                        </Tr>
                        <Tr>
                          <Td fontWeight="medium">ENG/Mgr (sign)</Td>
                          <Td>
                            <Input
                              data-field="part32-jnhk-engMgr"
                              size="sm"
                              bg="gray.50"
                              placeholder="Name / sign"
                              value={m.jnhk?.engMgr || ""}
                              onChange={(e) => {
                                captureFocusRef("part32-jnhk-engMgr", e);
                                updateSignoffGroup("part3SignoffMatrix", "jnhk", "engMgr", e.target.value);
                              }}
                            />
                          </Td>
                          <Td>{renderStampPreview(m.jnhk?.engMgrStampUrl, "ENG/Mgr stamp")}</Td>
                          <Td><Text fontSize="sm" whiteSpace="pre-wrap">{m.jnhk?.engMgrRemark || "-"}</Text></Td>
                        </Tr>
                        <Tr>
                          <Td fontWeight="medium">Koma MFG/Mgr (sign)</Td>
                          <Td>
                            <Input
                              data-field="part32-jnhk-komaMfgMgr"
                              size="sm"
                              bg="gray.50"
                              placeholder="Name / sign"
                              value={m.jnhk?.komaMfgMgr || ""}
                              onChange={(e) => {
                                captureFocusRef("part32-jnhk-komaMfgMgr", e);
                                updateSignoffGroup("part3SignoffMatrix", "jnhk", "komaMfgMgr", e.target.value);
                              }}
                            />
                          </Td>
                          <Td>{renderStampPreview(m.jnhk?.komaMfgMgrStampUrl, "Koma MFG/Mgr stamp")}</Td>
                          <Td><Text fontSize="sm" whiteSpace="pre-wrap">{m.jnhk?.komaMfgMgrRemark || "-"}</Text></Td>
                        </Tr>
                        <Tr>
                          <Td fontWeight="medium">Koma PE/Mgr (sign)</Td>
                          <Td>
                            <Input
                              data-field="part32-jnhk-komaPeMgr"
                              size="sm"
                              bg="gray.50"
                              placeholder="Name / sign"
                              value={m.jnhk?.komaPeMgr || ""}
                              onChange={(e) => {
                                captureFocusRef("part32-jnhk-komaPeMgr", e);
                                updateSignoffGroup("part3SignoffMatrix", "jnhk", "komaPeMgr", e.target.value);
                              }}
                            />
                          </Td>
                          <Td>{renderStampPreview(m.jnhk?.komaPeMgrStampUrl, "Koma PE/Mgr stamp")}</Td>
                          <Td><Text fontSize="sm" whiteSpace="pre-wrap">{m.jnhk?.komaPeMgrRemark || "-"}</Text></Td>
                        </Tr>
                        <Tr>
                          <Td fontWeight="medium">CQE/Mgr (sign)</Td>
                          <Td>
                            <Input
                              data-field="part32-jnhk-cqeMgr"
                              size="sm"
                              bg="gray.50"
                              placeholder="Name / sign"
                              value={m.jnhk?.cqeMgr || ""}
                              onChange={(e) => {
                                captureFocusRef("part32-jnhk-cqeMgr", e);
                                updateSignoffGroup("part3SignoffMatrix", "jnhk", "cqeMgr", e.target.value);
                              }}
                            />
                          </Td>
                          <Td>{renderStampPreview(m.jnhk?.cqeMgrStampUrl, "CQE/Mgr stamp")}</Td>
                          <Td><Text fontSize="sm" whiteSpace="pre-wrap">{m.jnhk?.cqeMgrRemark || "-"}</Text></Td>
                        </Tr>
                        <Tr>
                          <Td fontWeight="medium">QA Director of DDS (sign)</Td>
                          <Td>
                            <Input
                              data-field="part32-jnhk-qaDirectorSign"
                              size="sm"
                              bg="gray.50"
                              placeholder="Name / sign"
                              value={m.jnhk?.qaDirectorSign || ""}
                              onChange={(e) => {
                                captureFocusRef("part32-jnhk-qaDirectorSign", e);
                                updateSignoffGroup("part3SignoffMatrix", "jnhk", "qaDirectorSign", e.target.value);
                              }}
                            />
                          </Td>
                          <Td>{renderStampPreview(m.jnhk?.qaDirectorStampUrl, "QA Director stamp")}</Td>
                          <Td><Text fontSize="sm" whiteSpace="pre-wrap">{m.jnhk?.qaDirectorSignRemark || "-"}</Text></Td>
                        </Tr>
                      </Tbody>
                    </Table>
                  </Box>

                  <Box pt={2}>
                    <FormControl mb={3}>
                      <FormLabel fontSize="sm">แนบไฟล์ (Attach file)</FormLabel>
                      <Input
                        type="file"
                        size="sm"
                        multiple
                        isDisabled={!canEditAttachments}
                        onChange={(e) => handleAttachmentUpload(e, {
                          sectionKey: PART32_ATTACHMENT_SECTION_KEY,
                          canUpload: canEditAttachments,
                        })}
                        accept=".pdf,.ppt,.pptx,.xlsx,.xls,.doc,.docx,.png,.jpg,.jpeg"
                      />
                      <Text fontSize="xs" color="gray.500" mt={1}>PDF, Excel, Word, PPT, images</Text>
                      {renderAttachmentList(PART32_ATTACHMENT_SECTION_KEY)}
                    </FormControl>
                    <HStack spacing={2} mb={2}>
                      <Box as={FiCloud} color="blue.500" />
                      <Text fontSize="sm" fontWeight="medium">Remark :</Text>
                    </HStack>
                    <Textarea
                      data-field="part32JnhkRemark"
                      size="sm"
                      rows={4}
                      bg="white"
                      placeholder="Remark"
                      value={form.part32JnhkRemark || ""}
                      onChange={(e) => {
                        captureFocusRef("part32JnhkRemark", e);
                        handleFieldChange("part32JnhkRemark")(e);
                      }}
                    />
                  </Box>
                  </Stack>
                </Box>
              </Box>
            ) : null}
          </Stack>
        </SectionCard>
        {form.id && canRequesterActions && (form.phase || "").toLowerCase() !== "cancelled" && (
          <Flex justify="flex-end" pt={4} borderTop="1px solid" borderColor="gray.200">
            <Button variant="outline" colorScheme="red" onClick={cancelPcnRequest} isLoading={phaseSubmitting}>Cancel PCN</Button>
          </Flex>
        )}
      </Stack>
  );
};

export default Part3Section;
