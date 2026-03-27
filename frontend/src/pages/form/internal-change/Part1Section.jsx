import React from "react";
import {
  Box, Button, Checkbox, CheckboxGroup, Flex, FormControl, FormLabel,
  HStack, Input, Radio, RadioGroup, Select, SimpleGrid, Stack, Text, Textarea,
} from "@chakra-ui/react";
import SectionCard from "./SectionCard";
import { PART1_ATTACHMENT_SECTION_KEY, resolveAttachmentSectionKey } from "./attachmentSectionUtils";
import { CONTROL_ITEMS, RELATED_SECTION_OPTIONS, today, getInternalChangeStatusLabel } from "./constants";

const Part1Section = ({
  form, setForm, routePlan, setRoutePlan,
  controlItems, setControlItems,
  jnhkConditions, setJnhkConditions,
  askBeforeChange, setAskBeforeChange,
  implementBeforeApproved, setImplementBeforeApproved,
  impactedUnits, setImpactedUnits,
  routeUsers, routeUsersByRole,
  attachments, handleAttachmentUpload, removeAttachment,
  canEditAttachments = false,
  captureFocusRef, handleFieldChange, updateCustomerMeta,
  updatePart1RequesterBlock, applySelectedApprover,
  handleRelatedSectionsChange,
  updateRoutePlanContact,
  canRequesterActions = false,
  actorEmail = "",
  relatedAcknowledgeComments = [],
}) => {
  const attachmentSectionMap = form.customerFormMeta?.part4AttachmentSections
    && typeof form.customerFormMeta.part4AttachmentSections === "object"
    ? form.customerFormMeta.part4AttachmentSections
    : {};
  const generalAttachments = (Array.isArray(attachments) ? attachments : [])
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => {
      const sectionKey = resolveAttachmentSectionKey(item, attachmentSectionMap);
      return !sectionKey || sectionKey === PART1_ATTACHMENT_SECTION_KEY;
    });
  const assigneeCommentPointerEvents = (role) => {
    if (!["chief", "manager", "dgm", "jCoordinator"].includes(role)) return undefined;
    if (canRequesterActions) return undefined;
    const routeEmail = role === "manager"
      ? routePlan?.requestManager?.email
      : routePlan?.[role]?.email;
    const blockEmail = form.customerFormMeta?.part1RequesterBlock?.[role]?.email;
    const em = (blockEmail || routeEmail || "").trim().toLowerCase();
    const actor = (actorEmail || "").trim().toLowerCase();
    return em && actor && em === actor ? "auto" : undefined;
  };
  return (
    <Stack spacing={6}>
      <SectionCard title="PCN No., Status, Expectation date of implement permanent change" description="">
        <SimpleGrid data-print-grid="cols-3" columns={{ base: 1, md: 3 }} spacing={4}>
          <FormControl>
            <FormLabel>PCN No.</FormLabel>
            <Input
              data-field="pcnNo"
              value={form.customerFormMeta?.pcnNo || ""}
              onChange={(e) => {
                captureFocusRef("pcnNo", e);
                updateCustomerMeta("pcnNo", e.target.value);
              }}
              placeholder="e.g. 202508001"
            />
          </FormControl>
          <FormControl>
            <FormLabel>Status:</FormLabel>
            <Input
              data-field="statusLabel"
              value={getInternalChangeStatusLabel(form)}
              placeholder="Status"
              bg="orange.50"
              isReadOnly
            />
          </FormControl>
          <FormControl>
            <FormLabel>Expectation date of implement permanent change</FormLabel>
            <Input
              data-field="expectedImplementDate"
              type="date"
              value={form.expectedPermanentDate || form.customerFormMeta?.expectedImplementDate || ""}
              bg="gray.100"
              isDisabled
              onChange={(e) => {
                // Display-only header. Real input is handled in Part 2 section below.
                captureFocusRef("expectedImplementDate", e);
              }}
            />
          </FormControl>
        </SimpleGrid>
      </SectionCard>

      <SectionCard title="1.1 Description proposal of changes" description="">
        <Stack spacing={4}>
          <SimpleGrid data-print-grid="cols-4" columns={{ base: 1, md: 2, lg: 4 }} spacing={4}>
            <FormControl>
              <FormLabel>Issue Date:</FormLabel>
              <Input data-field="issueDate" type="date" max={today()} value={form.issueDate || today()} onChange={handleFieldChange("issueDate")} />
            </FormControl>
            <FormControl>
              <FormLabel>Customer Name:</FormLabel>
              <Input data-field="customerName" value={form.customerName} onChange={handleFieldChange("customerName")} placeholder="e.g. Seagate" />
            </FormControl>
            <FormControl>
              <FormLabel>Model Name / version:</FormLabel>
              <Input data-field="modelName" value={form.modelName} onChange={handleFieldChange("modelName")} placeholder="e.g. All model (Trident v4.x, Pine v5.x...)" />
            </FormControl>
            <FormControl>
              <FormLabel>Part No.:</FormLabel>
              <Input data-field="partNo" value={form.partNo} onChange={handleFieldChange("partNo")} placeholder="e.g. N/A" />
            </FormControl>
          </SimpleGrid>
          <FormControl>
            <FormLabel>Category items of Change (select add more than 1 item):</FormLabel>
            <CheckboxGroup value={controlItems} onChange={setControlItems}>
              <SimpleGrid data-print-grid="cols-2" columns={{ base: 1, md: 2 }} spacing={2}>
                {CONTROL_ITEMS.map((item) => (
                  <Checkbox key={item.value} value={item.value}>{item.label}</Checkbox>
                ))}
              </SimpleGrid>
            </CheckboxGroup>
          </FormControl>
          <FormControl>
            <FormLabel>Implemented at Processes:</FormLabel>
            <Input data-field="implementedProcessesText" value={form.implementedProcessesText} onChange={handleFieldChange("implementedProcessesText")} placeholder="e.g. Gramload Forming" />
          </FormControl>
          <FormControl>
            <FormLabel>Description key words proposal of changes (max 300 alphabet):</FormLabel>
            <Textarea data-field="part1DescriptionKeywords" maxLength={300} rows={2} value={form.customerFormMeta?.part1DescriptionKeywords || ""} onChange={(e) => { captureFocusRef("part1DescriptionKeywords", e); updateCustomerMeta("part1DescriptionKeywords", e.target.value); }} placeholder="e.g. Improve BP dent problem by change new coating type" />
            <Text fontSize="xs" color="gray.500">{(form.customerFormMeta?.part1DescriptionKeywords || "").length}/300</Text>
          </FormControl>
          <FormControl>
            <FormLabel>Detail of Changes:</FormLabel>
            <Textarea data-field="detailOfChange" rows={4} value={form.detailOfChange} onChange={handleFieldChange("detailOfChange")} placeholder="Detail description of changes" />
          </FormControl>
          <FormControl>
            <FormLabel>Reason / purpose of change:</FormLabel>
            <Textarea data-field="reasonOfChange" rows={4} value={form.reasonOfChange} onChange={handleFieldChange("reasonOfChange")} placeholder="Reason and purpose" />
          </FormControl>
        </Stack>
      </SectionCard>

      <SectionCard title="1.2 Classification proposal of change" description="">
        <Stack spacing={4}>
          <FormControl>
            <FormLabel fontWeight="semibold" color="blue.700">1.2.1 Specify urgency :</FormLabel>
            <RadioGroup value={form.urgencyType || ""} onChange={(v) => handleFieldChange("urgencyType")({ target: { value: v } })}>
              <Stack spacing={3}>
                <Flex align="center" gap={4} flexWrap="wrap">
                  <Radio value="urgent">Urgent Change</Radio>
                  <HStack flex={1} minW="200px">
                    <Text fontSize="sm" whiteSpace="nowrap">Reason :</Text>
                    <Input data-field="urgencyReason" size="sm" placeholder="Reason" value={form.customerFormMeta?.urgencyReason || ""} onChange={(e) => { captureFocusRef("urgencyReason", e); updateCustomerMeta("urgencyReason", e.target.value); }} flex={1} />
                  </HStack>
                </Flex>
                <Radio value="preventive">Preventive or Routine Change</Radio>
              </Stack>
            </RadioGroup>
            <Box mt={3}>
              <FormLabel fontSize="sm" mb={1}>Remark :</FormLabel>
              <Textarea data-field="urgencyRemark" rows={3} placeholder="Remark" value={form.customerFormMeta?.urgencyRemark || ""} onChange={(e) => { captureFocusRef("urgencyRemark", e); updateCustomerMeta("urgencyRemark", e.target.value); }} />
            </Box>
          </FormControl>
          <FormControl>
            <FormLabel>1.2.2 Specify impact on Product:</FormLabel>
            <RadioGroup value={form.specificImpact || ""} onChange={(v) => handleFieldChange("specificImpact")({ target: { value: v } })}>
              <HStack spacing={6}>
                <Radio value="yes">Yes</Radio>
                <Radio value="no">No</Radio>
              </HStack>
            </RadioGroup>
            <Input data-field="specificImpactRemark" mt={2} placeholder="Remark:" value={form.customerFormMeta?.specificImpactRemark || ""} onChange={(e) => { captureFocusRef("specificImpactRemark", e); updateCustomerMeta("specificImpactRemark", e.target.value); }} />
          </FormControl>
          <FormControl>
            <FormLabel>1.2.3 Change Classification:</FormLabel>
            <RadioGroup value={form.changeClassification || ""} onChange={(v) => handleFieldChange("changeClassification")({ target: { value: v } })}>
              <HStack spacing={6}>
                <Radio value="temporary">Temporary</Radio>
                <Radio value="permanent">Permanent</Radio>
                <Radio value="other">Other</Radio>
              </HStack>
            </RadioGroup>
            <Textarea data-field="changeClassificationDetails" mt={2} placeholder="Details:" value={form.customerFormMeta?.changeClassificationDetails || ""} onChange={(e) => { captureFocusRef("changeClassificationDetails", e); updateCustomerMeta("changeClassificationDetails", e.target.value); }} rows={2} />
          </FormControl>
          <FormControl>
            <FormLabel>1.2.4 Implementation schedule:</FormLabel>
            <Checkbox isChecked={askBeforeChange} onChange={(e) => setAskBeforeChange(e.target.checked)} mb={2}>Ask for approve before change</Checkbox>
            <Box pl={4} borderLeft="2px solid" borderColor="gray.200">
              <HStack spacing={4} mb={2}>
                <Checkbox isChecked={form.trialBeforeChange === "need"} onChange={() => setForm((p) => ({ ...p, trialBeforeChange: "need" }))}>Need to trial before changes</Checkbox>
                <Text>Plan to starting trial the change :</Text>
                <Input data-field="trialPlanDate" type="date" min={today()} w="auto" value={form.trialPlanDate || ""} onChange={handleFieldChange("trialPlanDate")} />
              </HStack>
              <Checkbox isChecked={form.trialBeforeChange === "no_need"} onChange={() => setForm((p) => ({ ...p, trialBeforeChange: "no_need" }))} mb={2}>No need to trial before changes</Checkbox>
              <HStack spacing={2} align="center">
                <FormLabel mb="0">Expectation date for Implement by Permanent: *</FormLabel>
                <Input data-field="expectedPermanentDate" type="date" min={today()} w="auto" value={form.expectedPermanentDate || ""} onChange={handleFieldChange("expectedPermanentDate")} />
              </HStack>
            </Box>
          </FormControl>
          <FormControl>
            <FormLabel>Attached plan:</FormLabel>
            <Input
              type="file"
              size="sm"
              isDisabled={!canEditAttachments}
              onChange={(e) => handleAttachmentUpload(e, {
                sectionKey: PART1_ATTACHMENT_SECTION_KEY,
                canUpload: canEditAttachments,
              })}
              accept=".pdf,.ppt,.pptx,.xlsx,.xls,.doc,.docx,.png,.jpg"
              mb={2}
            />
            <Text fontSize="xs" color="gray.500" mb={2}>
              หลังอัปโหลดแล้ว ช่องเลือกไฟล์จะรีเซ็ตอัตโนมัติ และไฟล์ที่อัปโหลดสำเร็จจะแสดงด้านล่าง
            </Text>
            {generalAttachments.length > 0 && (
              <Stack spacing={2} mb={3}>
                <Text fontSize="sm" fontWeight="medium">Uploaded files</Text>
                {generalAttachments.map(({ item: file, index }, displayIndex) => (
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
                        {file.fileName || `Attachment ${displayIndex + 1}`}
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
                    {canRequesterActions && typeof removeAttachment === "function" ? (
                      <Button size="xs" variant="ghost" colorScheme="red" onClick={() => removeAttachment(index)}>
                        ลบ
                      </Button>
                    ) : null}
                  </Flex>
                ))}
              </Stack>
            )}
            <Box>
              <FormLabel fontSize="sm" mb={1}>Remark :</FormLabel>
              <Input data-field="attachedPlanRemark" placeholder="Remark" value={form.customerFormMeta?.attachedPlanRemark || ""} onChange={(e) => { captureFocusRef("attachedPlanRemark", e); updateCustomerMeta("attachedPlanRemark", e.target.value); }} />
            </Box>
          </FormControl>
          <FormControl>
            <Box border="1px solid" borderColor="gray.300" p={4} borderRadius="md" bg="gray.50">
              <Checkbox isChecked={implementBeforeApproved} onChange={(e) => setImplementBeforeApproved(e.target.checked)} mb={2}>
                Implemented before approved (Use for necessary case or urgent case only)
              </Checkbox>
              <HStack spacing={4} mb={2}>
                <FormLabel mb="0">Implementation date:</FormLabel>
                <Input data-field="implementedDate" type="date" w="auto" value={form.implementedDate || ""} onChange={handleFieldChange("implementedDate")} />
              </HStack>
              <Input data-field="reasonImplementBeforeApproved" placeholder="Reason of implement before approved:" value={form.reasonImplementBeforeApproved || ""} onChange={handleFieldChange("reasonImplementBeforeApproved")} />
            </Box>
          </FormControl>
        </Stack>
      </SectionCard>

      <SectionCard title="1.2.5 Necessity of getting approval from JNHK:" description="">
        <Stack spacing={3}>
          <HStack spacing={6}>
            <Checkbox
              isChecked={form.jnhkApproval === "need"}
              onChange={() => {
                setJnhkConditions([]);
                setForm((p) => ({ ...p, jnhkApproval: "need" }));
              }}
            >
              Yes
            </Checkbox>
            <Checkbox
              isChecked={form.jnhkApproval === "no_need"}
              onChange={() => {
                setJnhkConditions([]);
                setForm((p) => ({ ...p, jnhkApproval: "no_need" }));
              }}
            >
              No
            </Checkbox>
          </HStack>
          <Text fontSize="sm" color="gray.600">
            แจ้งเตือน: ความจำเป็นในการขออนุมัติจาก JNHK จะถูกพิจารณาตามเกณฑ์ด้านล่าง (ใช้เป็นข้อมูลประกอบเท่านั้น)
          </Text>
          <Text fontSize="sm" color="gray.600">
            JNHK Criteria: a) Packing materials b) Process flow, PMP c) Measuring theory/method d) Drawing change of dies, tools, fixtures, and machines e) LASER Welding Conditions excluding lamp and LASER power
          </Text>
        </Stack>
      </SectionCard>

      <SectionCard title="1.2.6 Need to share to other sites" description="">
        <HStack>
          <Checkbox isChecked={form.applyToOtherSites === "need"} onChange={() => setForm((p) => ({ ...p, applyToOtherSites: "need" }))}>Yes</Checkbox>
          <Checkbox isChecked={form.applyToOtherSites === "no_need"} onChange={() => setForm((p) => ({ ...p, applyToOtherSites: "no_need" }))}>No</Checkbox>
        </HStack>
      </SectionCard>

      <SectionCard title="1.2.7 Request section / 1.2.8 Select concerned section for reviewing" description="">
        <Stack spacing={4}>
          <FormControl>
            <FormLabel>Select concerned section for reviewing:</FormLabel>
            <CheckboxGroup value={impactedUnits} onChange={(v) => { setImpactedUnits(v); handleRelatedSectionsChange(v); }}>
              <SimpleGrid data-print-grid="cols-4" columns={{ base: 2, md: 4 }} spacing={2}>
                {RELATED_SECTION_OPTIONS.map((section) => (
                  <Checkbox key={section} value={section}>{section}</Checkbox>
                ))}
              </SimpleGrid>
            </CheckboxGroup>
          </FormControl>
          <Box bg="blue.50" p={4} borderRadius="md" border="1px solid" borderColor="blue.200">
            <Text fontWeight="semibold" mb={3}>Requester section checked and approval</Text>
            <Stack spacing={3}>
              {["requesters"].map((role) => (
                <Flex key={role} data-print-row="responsive" direction={{ base: "column", md: "row" }} align={{ base: "stretch", md: "center" }} gap={3} flexWrap="wrap">
                  <HStack spacing={2} w="100%" flex={{ base: "1 1 100%", md: "1 1 58%" }} minW={{ base: "0", md: "420px" }}>
                    <Text fontSize="sm" w="170px" flexShrink={0} whiteSpace="nowrap">{role === "requesters" ? "Requester" : role === "chief" ? "Chief" : role === "manager" ? "Manager" : role === "dgm" ? "DGM" : "J-Coordinator"} : Name / Date</Text>
                    {["chief", "manager", "dgm", "jCoordinator"].includes(role) && (routeUsersByRole?.[role] || []).length > 0 ? (
                      <Select
                        data-field={`part1Req-${role}-email`}
                        size="sm"
                        placeholder="Select"
                        w="220px"
                        value={form.customerFormMeta?.part1RequesterBlock?.[role]?.email || form.customerFormMeta?.part1RequesterBlock?.checked?.email || ""}
                        onChange={(e) => {
                          captureFocusRef(`part1Req-${role}-email`, e);
                          applySelectedApprover("part1", role, e.target.value);
                        }}
                        flex={1}
                      >
                        {(routeUsersByRole?.[role] || []).map((u) => (
                          <option key={u.email} value={u.email}>
                            {u.name} {u.department ? `(${u.department})` : ""}
                          </option>
                        ))}
                      </Select>
                    ) : (
                      <Input
                        data-field={`part1Req-${role}-name`}
                        size="sm"
                        placeholder="Name"
                        flex={1}
                        minW={{ base: "0", md: "220px" }}
                        value={form.customerFormMeta?.part1RequesterBlock?.[role]?.name || form.customerFormMeta?.part1RequesterBlock?.checked?.name || ""}
                        onChange={(e) => {
                          captureFocusRef(`part1Req-${role}-name`, e);
                          updatePart1RequesterBlock(role, "name", e.target.value);
                        }}
                      />
                    )}
                  <Input data-field={`part1Req-${role}-date`} type="date" max={today()} size="sm" w="220px" value={form.customerFormMeta?.part1RequesterBlock?.[role]?.date || today()} onChange={(e) => { captureFocusRef(`part1Req-${role}-date`, e); updatePart1RequesterBlock(role, "date", e.target.value); }} />
                  </HStack>
                  <HStack spacing={2} w="100%" flex={{ base: "1 1 100%", md: "1 1 38%" }} minW={{ base: "0", md: "280px" }} maxW={{ base: "100%", md: "460px" }}>
                    <Text fontSize="sm" w="80px" flexShrink={0}>{role === "requesters" ? "remark :" : "Comments"}</Text>
                    <Input data-field={`part1Req-${role}-comments`} size="sm" placeholder={role === "requesters" ? "remark" : "Comments"} value={form.customerFormMeta?.part1RequesterBlock?.[role]?.comments || ""} onChange={(e) => { captureFocusRef(`part1Req-${role}-comments`, e); updatePart1RequesterBlock(role, "comments", e.target.value); }} flex={1} />
                  </HStack>
                </Flex>
              ))}

              {/* Multi-select Chief */}
              {(() => {
                const list = Array.isArray(routePlan.chiefApprovers) ? routePlan.chiefApprovers : [];
                const effectiveList = list.length > 0 ? list : routePlan.chief?.email ? [routePlan.chief] : [];
                return (
                  <Box>
                    <Flex align="center" justify="space-between" mb={2}>
                      <Text fontSize="sm" w="170px" flexShrink={0} whiteSpace="nowrap">Chief : Name / Date</Text>
                      <Button size="xs" variant="outline" onClick={() => {
                        setRoutePlan((prev) => {
                          const prevList = Array.isArray(prev.chiefApprovers) ? prev.chiefApprovers : [];
                          const nextList = [
                            ...prevList,
                            { name: "", email: "", department: "", date: today(), comments: "" },
                          ];
                          const first = nextList[0];
                          if (prevList.length === 0) {
                            updatePart1RequesterBlock("chief", "name", first?.name || "");
                            updatePart1RequesterBlock("chief", "email", first?.email || "");
                            updatePart1RequesterBlock("chief", "date", first?.date || "");
                          }
                          return {
                            ...prev,
                            chiefApprovers: nextList,
                            chief: {
                              name: first?.name || "",
                              email: first?.email || "",
                              department: first?.department || "",
                            },
                          };
                        });
                      }}>
                        + เพิ่ม
                      </Button>
                    </Flex>
                    <Stack spacing={3}>
                      {effectiveList.map((item, idx) => (
                        <Flex key={`chief-${idx}`} data-print-row="responsive" direction={{ base: "column", md: "row" }} align={{ base: "stretch", md: "center" }} gap={3} flexWrap="wrap">
                          <HStack spacing={2} w="100%" flex={{ base: "1 1 100%", md: "1 1 58%" }} minW={{ base: "0", md: "420px" }}>
                            {(() => {
                              const baseCandidates = routeUsersByRole?.chief || [];
                              const existsInBase = (item.email || "") && baseCandidates.some(
                                (u) => (u.email || "").toLowerCase() === (item.email || "").toLowerCase()
                              );
                              const fromAllUsers =
                                !existsInBase && (item.email || "")
                                  ? (Array.isArray(routeUsers) ? routeUsers : []).find(
                                      (u) => (u.email || "").toLowerCase() === (item.email || "").toLowerCase()
                                    )
                                  : null;
                              const candidates = existsInBase
                                ? baseCandidates
                                : fromAllUsers
                                  ? [fromAllUsers, ...baseCandidates]
                                  : (item.email || "")
                                    ? [{ name: item.name || item.email, email: item.email, department: item.department || "" }, ...baseCandidates]
                                    : baseCandidates;
                              return (
                            <Select
                              data-field={`part1Chief-${idx}-email`}
                              size="sm"
                              placeholder="Select"
                              w="220px"
                              value={item.email || ""}
                              onChange={(e) => {
                                const selectedEmail = e.target.value;
                                const user = candidates.find((u) => (u.email || "").toLowerCase() === selectedEmail.toLowerCase());
                                if (idx === 0) {
                                  updatePart1RequesterBlock("chief", "name", user?.name || "");
                                  updatePart1RequesterBlock("chief", "email", selectedEmail);
                                  updatePart1RequesterBlock("chief", "date", item.date || today());
                                }
                                setRoutePlan((prev) => {
                                  const list2 = Array.isArray(prev.chiefApprovers) ? [...prev.chiefApprovers] : [];
                                  while (list2.length <= idx) list2.push({ name: "", email: "", department: "", date: today(), comments: "" });
                                  list2[idx] = { ...(list2[idx] || {}), name: user?.name || "", email: selectedEmail, department: user?.department || "" };
                                  // keep legacy single field in sync for backend validation
                                  const first = list2[0];
                                  return { ...prev, chiefApprovers: list2, chief: { name: first?.name || "", email: first?.email || "", department: first?.department || "" } };
                                });
                              }}
                              flex={1}
                            >
                              {candidates.map((u) => (
                                <option key={u.email} value={u.email}>
                                  {u.name} {u.department ? `(${u.department})` : ""}
                                </option>
                              ))}
                            </Select>
                              );
                            })()}
                            <Input
                              data-field={`part1Chief-${idx}-date`}
                              type="date"
                              max={today()}
                              size="sm"
                              w="220px"
                              value={item.date || today()}
                              onChange={(e) => {
                                const v = e.target.value;
                                if (idx === 0) {
                                  updatePart1RequesterBlock("chief", "date", v);
                                }
                                setRoutePlan((prev) => {
                                  const list2 = Array.isArray(prev.chiefApprovers) ? [...prev.chiefApprovers] : [];
                                  while (list2.length <= idx) list2.push({ name: "", email: "", department: "", date: today(), comments: "" });
                                  list2[idx] = { ...(list2[idx] || {}), date: v };
                                  const first = list2[0];
                                  return { ...prev, chiefApprovers: list2, chief: { name: first?.name || "", email: first?.email || "", department: first?.department || "" } };
                                });
                              }}
                            />
                          </HStack>
                          <Box
                            pointerEvents={assigneeCommentPointerEvents("chief")}
                            w="100%"
                            flex={{ base: "1 1 100%", md: "1 1 38%" }}
                            minW={{ base: "0", md: "280px" }}
                            maxW={{ base: "100%", md: "460px" }}
                          >
                            <HStack spacing={2} w="100%">
                              <Text fontSize="sm" w="80px" flexShrink={0}>Comments</Text>
                              <Input
                                data-field={`part1Chief-${idx}-comments`}
                                size="sm"
                                placeholder="Comments"
                                flex={1}
                                minW={{ base: "0", md: "200px" }}
                                value={item.comments || (idx === 0 ? form.customerFormMeta?.part1RequesterBlock?.chief?.comments || "" : "")}
                                onChange={(e) => {
                                  captureFocusRef(`part1Chief-${idx}-comments`, e);
                                  const v = e.target.value;
                                  if (idx === 0) {
                                    updatePart1RequesterBlock("chief", "comments", v);
                                  }
                                  setRoutePlan((prev) => {
                                    const list2 = Array.isArray(prev.chiefApprovers) ? [...prev.chiefApprovers] : [];
                                    while (list2.length <= idx) list2.push({ name: "", email: "", department: "", date: today(), comments: "" });
                                    list2[idx] = { ...(list2[idx] || {}), comments: v };
                                    return { ...prev, chiefApprovers: list2 };
                                  });
                                }}
                              />
                            </HStack>
                          </Box>
                          <Button
                            size="xs"
                            variant="ghost"
                            colorScheme="red"
                            onClick={() => {
                              setRoutePlan((prev) => {
                                const list2 = Array.isArray(prev.chiefApprovers) ? [...prev.chiefApprovers] : [];
                                const removed = list2.filter((_, i) => i !== idx);
                                const first = removed[0];
                                if (idx === 0) {
                                  updatePart1RequesterBlock("chief", "name", first?.name || "");
                                  updatePart1RequesterBlock("chief", "email", first?.email || "");
                                  updatePart1RequesterBlock("chief", "date", first?.date || "");
                                  updatePart1RequesterBlock("chief", "comments", first?.comments || "");
                                }
                                return {
                                  ...prev,
                                  chiefApprovers: removed,
                                  chief: {
                                    name: first?.name || "",
                                    email: first?.email || "",
                                    department: first?.department || "",
                                  },
                                };
                              });
                            }}
                          >
                            ลบ
                          </Button>
                        </Flex>
                      ))}
                    </Stack>
                  </Box>
                );
              })()}

              {/* Multi-select Manager */}
              {(() => {
                const list = Array.isArray(routePlan.requestManagerApprovers) ? routePlan.requestManagerApprovers : [];
                const effectiveList = list.length > 0 ? list : routePlan.requestManager?.email ? [routePlan.requestManager] : [];
                return (
                  <Box>
                    <Flex align="center" justify="space-between" mb={2}>
                      <Text fontSize="sm" w="170px" flexShrink={0} whiteSpace="nowrap">Manager : Name / Date</Text>
                      <Button size="xs" variant="outline" onClick={() => {
                        setRoutePlan((prev) => {
                          const prevList = Array.isArray(prev.requestManagerApprovers) ? prev.requestManagerApprovers : [];
                          const nextList = [
                            ...prevList,
                            { name: "", email: "", department: "", date: today(), comments: "" },
                          ];
                          const first = nextList[0];
                          if (prevList.length === 0) {
                            updatePart1RequesterBlock("manager", "name", first?.name || "");
                            updatePart1RequesterBlock("manager", "email", first?.email || "");
                            updatePart1RequesterBlock("manager", "date", first?.date || "");
                          }
                          return {
                            ...prev,
                            requestManagerApprovers: nextList,
                            requestManager: {
                              name: first?.name || "",
                              email: first?.email || "",
                              department: first?.department || "",
                            },
                          };
                        });
                      }}>
                        + เพิ่ม
                      </Button>
                    </Flex>
                    <Stack spacing={3}>
                      {effectiveList.map((item, idx) => (
                        <Flex key={`manager-${idx}`} data-print-row="responsive" direction={{ base: "column", md: "row" }} align={{ base: "stretch", md: "center" }} gap={3} flexWrap="wrap">
                          <HStack spacing={2} w="100%" flex={{ base: "1 1 100%", md: "1 1 58%" }} minW={{ base: "0", md: "420px" }}>
                            {(() => {
                              const baseCandidates = routeUsersByRole?.manager || [];
                              const existsInBase = (item.email || "") && baseCandidates.some(
                                (u) => (u.email || "").toLowerCase() === (item.email || "").toLowerCase()
                              );
                              const fromAllUsers =
                                !existsInBase && (item.email || "")
                                  ? (Array.isArray(routeUsers) ? routeUsers : []).find(
                                      (u) => (u.email || "").toLowerCase() === (item.email || "").toLowerCase()
                                    )
                                  : null;
                              const candidates = existsInBase
                                ? baseCandidates
                                : fromAllUsers
                                  ? [fromAllUsers, ...baseCandidates]
                                  : (item.email || "")
                                    ? [{ name: item.name || item.email, email: item.email, department: item.department || "" }, ...baseCandidates]
                                    : baseCandidates;
                              return (
                            <Select
                              data-field={`part1Manager-${idx}-email`}
                              size="sm"
                              placeholder="Select"
                              w="220px"
                              value={item.email || ""}
                              onChange={(e) => {
                                const selectedEmail = e.target.value;
                                const user = candidates.find((u) => (u.email || "").toLowerCase() === selectedEmail.toLowerCase());
                                if (idx === 0) {
                                  updatePart1RequesterBlock("manager", "name", user?.name || "");
                                  updatePart1RequesterBlock("manager", "email", selectedEmail);
                                  updatePart1RequesterBlock("manager", "date", item.date || today());
                                }
                                setRoutePlan((prev) => {
                                  const list2 = Array.isArray(prev.requestManagerApprovers) ? [...prev.requestManagerApprovers] : [];
                                  while (list2.length <= idx) list2.push({ name: "", email: "", department: "", date: today(), comments: "" });
                                  list2[idx] = { ...(list2[idx] || {}), name: user?.name || "", email: selectedEmail, department: user?.department || "" };
                                  const first = list2[0];
                                  return { ...prev, requestManagerApprovers: list2, requestManager: { name: first?.name || "", email: first?.email || "", department: first?.department || "" } };
                                });
                              }}
                              flex={1}
                            >
                              {candidates.map((u) => (
                                <option key={u.email} value={u.email}>
                                  {u.name} {u.department ? `(${u.department})` : ""}
                                </option>
                              ))}
                            </Select>
                              );
                            })()}
                            <Input
                              data-field={`part1Manager-${idx}-date`}
                              type="date"
                              max={today()}
                              size="sm"
                              w="220px"
                              value={item.date || today()}
                              onChange={(e) => {
                                const v = e.target.value;
                                if (idx === 0) {
                                  updatePart1RequesterBlock("manager", "date", v);
                                }
                                setRoutePlan((prev) => {
                                  const list2 = Array.isArray(prev.requestManagerApprovers) ? [...prev.requestManagerApprovers] : [];
                                  while (list2.length <= idx) list2.push({ name: "", email: "", department: "", date: today(), comments: "" });
                                  list2[idx] = { ...(list2[idx] || {}), date: v };
                                  const first = list2[0];
                                  return { ...prev, requestManagerApprovers: list2, requestManager: { name: first?.name || "", email: first?.email || "", department: first?.department || "" } };
                                });
                              }}
                            />
                          </HStack>
                          <Box
                            pointerEvents={assigneeCommentPointerEvents("manager")}
                            w="100%"
                            flex={{ base: "1 1 100%", md: "1 1 38%" }}
                            minW={{ base: "0", md: "280px" }}
                            maxW={{ base: "100%", md: "460px" }}
                          >
                            <HStack spacing={2} w="100%">
                              <Text fontSize="sm" w="80px" flexShrink={0}>Comments</Text>
                              <Input
                                data-field={`part1Manager-${idx}-comments`}
                                size="sm"
                                placeholder="Comments"
                                flex={1}
                                minW={{ base: "0", md: "200px" }}
                                value={item.comments || (idx === 0 ? form.customerFormMeta?.part1RequesterBlock?.manager?.comments || "" : "")}
                                onChange={(e) => {
                                  captureFocusRef(`part1Manager-${idx}-comments`, e);
                                  const v = e.target.value;
                                  if (idx === 0) {
                                    updatePart1RequesterBlock("manager", "comments", v);
                                  }
                                  setRoutePlan((prev) => {
                                    const list2 = Array.isArray(prev.requestManagerApprovers) ? [...prev.requestManagerApprovers] : [];
                                    while (list2.length <= idx) list2.push({ name: "", email: "", department: "", date: today(), comments: "" });
                                    list2[idx] = { ...(list2[idx] || {}), comments: v };
                                    return { ...prev, requestManagerApprovers: list2 };
                                  });
                                }}
                              />
                            </HStack>
                          </Box>
                          <Button
                            size="xs"
                            variant="ghost"
                            colorScheme="red"
                            onClick={() => {
                              setRoutePlan((prev) => {
                                const list2 = Array.isArray(prev.requestManagerApprovers) ? [...prev.requestManagerApprovers] : [];
                                const removed = list2.filter((_, i) => i !== idx);
                                const first = removed[0];
                                if (idx === 0) {
                                  updatePart1RequesterBlock("manager", "name", first?.name || "");
                                  updatePart1RequesterBlock("manager", "email", first?.email || "");
                                  updatePart1RequesterBlock("manager", "date", first?.date || "");
                                  updatePart1RequesterBlock("manager", "comments", first?.comments || "");
                                }
                                return {
                                  ...prev,
                                  requestManagerApprovers: removed,
                                  requestManager: {
                                    name: first?.name || "",
                                    email: first?.email || "",
                                    department: first?.department || "",
                                  },
                                };
                              });
                            }}
                          >
                            ลบ
                          </Button>
                        </Flex>
                      ))}
                    </Stack>
                  </Box>
                );
              })()}

              {["dgm", "jCoordinator"].map((role) => (
                <Flex key={role} data-print-row="responsive" direction={{ base: "column", md: "row" }} align={{ base: "stretch", md: "center" }} gap={3} flexWrap="wrap">
                  <HStack spacing={2} w="100%" flex={{ base: "1 1 100%", md: "1 1 58%" }} minW={{ base: "0", md: "420px" }}>
                    <Text fontSize="sm" w="170px" flexShrink={0} whiteSpace="nowrap">{role === "requesters" ? "Requester" : role === "chief" ? "Chief" : role === "manager" ? "Manager" : role === "dgm" ? "DGM" : "J-Coordinator"} : Name / Date</Text>
                    {["chief", "manager", "dgm", "jCoordinator"].includes(role) && (routeUsersByRole?.[role] || []).length > 0 ? (
                      <Select
                        data-field={`part1Req-${role}-email`}
                        size="sm"
                        placeholder="Select"
                        w="220px"
                        value={form.customerFormMeta?.part1RequesterBlock?.[role]?.email || form.customerFormMeta?.part1RequesterBlock?.checked?.email || ""}
                        onChange={(e) => {
                          captureFocusRef(`part1Req-${role}-email`, e);
                          applySelectedApprover("part1", role, e.target.value);
                        }}
                        flex={1}
                      >
                        {(routeUsersByRole?.[role] || []).map((u) => (
                          <option key={u.email} value={u.email}>
                            {u.name} {u.department ? `(${u.department})` : ""}
                          </option>
                        ))}
                      </Select>
                    ) : (
                      <Input
                        data-field={`part1Req-${role}-name`}
                        size="sm"
                        placeholder="Name"
                        w="220px"
                        value={form.customerFormMeta?.part1RequesterBlock?.[role]?.name || form.customerFormMeta?.part1RequesterBlock?.checked?.name || ""}
                        onChange={(e) => {
                          captureFocusRef(`part1Req-${role}-name`, e);
                          updatePart1RequesterBlock(role, "name", e.target.value);
                        }}
                      />
                    )}
                    <Input data-field={`part1Req-${role}-date`} type="date" max={today()} size="sm" w="220px" value={form.customerFormMeta?.part1RequesterBlock?.[role]?.date || today()} onChange={(e) => { captureFocusRef(`part1Req-${role}-date`, e); updatePart1RequesterBlock(role, "date", e.target.value); }} />
                  </HStack>
                  <Box
                    pointerEvents={assigneeCommentPointerEvents(role)}
                    w="100%"
                    flex={{ base: "1 1 100%", md: "1 1 38%" }}
                    minW={{ base: "0", md: "280px" }}
                    maxW={{ base: "100%", md: "460px" }}
                  >
                    <HStack spacing={2} w="100%">
                      <Text fontSize="sm" w="80px" flexShrink={0}>{role === "requesters" ? "remark :" : "Comments"}</Text>
                      <Input data-field={`part1Req-${role}-comments`} size="sm" placeholder={role === "requesters" ? "remark" : "Comments"} value={form.customerFormMeta?.part1RequesterBlock?.[role]?.comments || ""} onChange={(e) => { captureFocusRef(`part1Req-${role}-comments`, e); updatePart1RequesterBlock(role, "comments", e.target.value); }} flex={1} minW={{ base: "0", md: "200px" }} />
                    </HStack>
                  </Box>
                </Flex>
              ))}
            </Stack>
          </Box>
          {relatedAcknowledgeComments.length > 0 && (
            <Box bg="orange.50" p={4} borderRadius="md" border="1px solid" borderColor="orange.200">
              <Text fontWeight="semibold" mb={3}>Concerned section acknowledgements</Text>
              <Stack spacing={3}>
                {relatedAcknowledgeComments.map((item) => (
                  <Box key={item.id || `${item.email}-${item.actedAt}`} bg="white" border="1px solid" borderColor="orange.100" borderRadius="md" p={3}>
                    <Text fontSize="sm" fontWeight="semibold">
                      {item.name}
                      {item.department ? ` (${item.department})` : ""}
                    </Text>
                    {item.actedAtLabel && (
                      <Text fontSize="xs" color="gray.500" mb={1}>
                        {item.actedAtLabel}
                      </Text>
                    )}
                    {item.comment && (
                      <Text fontSize="sm" color="gray.700" whiteSpace="pre-wrap">
                        {item.comment}
                      </Text>
                    )}
                  </Box>
                ))}
              </Stack>
            </Box>
          )}
        </Stack>
      </SectionCard>

          </Stack>
  );
};

export default Part1Section;
