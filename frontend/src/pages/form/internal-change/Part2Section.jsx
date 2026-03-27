import React from "react";
import {
  Box, Button, Checkbox, CheckboxGroup, Flex, FormControl, FormLabel, HStack, Input,
  Select, SimpleGrid, Stack, Text, Textarea,
} from "@chakra-ui/react";
import { FiCloud } from "react-icons/fi";
import SectionCard from "./SectionCard";
import { today, getInternalChangeStatusLabel, RELATED_SECTION_OPTIONS } from "./constants";

const Part2Section = ({
  form, setForm,
  routePlan, setRoutePlan,
  routeUsers, routeUsersByRole,
  canRequesterActions, phaseSubmitting,
  submitImplementPhase,
  handleAttachmentUpload,
  canEditAttachments = false,
  captureFocusRef, updateCustomerMeta,
  updatePart2RequesterBlock, applySelectedApprover,
  part2ConcernedSections = [],
  handlePart2RelatedSectionsChange,
  actorEmail = "",
  relatedAcknowledgeComments = [],
}) => {
  const assigneeCommentPointerEvents = (role) => {
    if (!["chief", "manager", "dgm", "jCoordinator"].includes(role)) return undefined;
    if (canRequesterActions) return undefined;
    const routeEmail = role === "manager"
      ? routePlan?.requestManager?.email
      : routePlan?.[role]?.email;
    const blockEmail = form.customerFormMeta?.part2RequesterBlock?.[role]?.email
      || form.customerFormMeta?.part1RequesterBlock?.[role]?.email;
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
              data-field="part2ExpectationDate"
              type="date"
              value={form.customerFormMeta?.part2ExpectationDate || form.expectedPermanentDate || ""}
              bg="gray.100"
              isDisabled
              onChange={(e) => {
                // Display-only header. Real input is handled in Part 2 section below.
                captureFocusRef("part2ExpectationDate", e);
              }}
            />
          </FormControl>
        </SimpleGrid>
      </SectionCard>

      <SectionCard title="Part 2 : Implement request change" description="">
        <Stack spacing={4}>
          <FormControl>
            <FormLabel>แนบไฟล์ (Attach file)</FormLabel>
            <Input type="file" multiple isDisabled={!canEditAttachments} onChange={(e) => handleAttachmentUpload(e, { canUpload: canEditAttachments })} accept=".pdf,.ppt,.pptx,.xlsx,.xls,.doc,.docx,.png,.jpg,.jpeg" />
            <Text fontSize="xs" color="gray.500" mt={1}>PDF, Excel, Word, PPT, images</Text>
          </FormControl>
          <FormControl>
            <FormLabel>
              <HStack spacing={2}>
                <Box as={FiCloud} color="blue.500" />
                <Text>Remark :</Text>
              </HStack>
            </FormLabel>
            <Input data-field="part2Remark" placeholder="Remark" value={form.customerFormMeta?.part2Remark || ""} onChange={(e) => { captureFocusRef("part2Remark", e); updateCustomerMeta("part2Remark", e.target.value); }} />
          </FormControl>
          <FormControl>
            <Flex data-print-row="responsive" direction={{ base: "column", md: "row" }} align={{ base: "stretch", md: "center" }} justify="space-between" gap={4} flexWrap="wrap">
              <Box>
                <FormLabel fontWeight="semibold" mb={2}>4.1 Need to permanent implement of change</FormLabel>
                <HStack spacing={6}>
                  <Checkbox isChecked={form.customerFormMeta?.part2NeedPermanentImplement === "yes"} onChange={() => updateCustomerMeta("part2NeedPermanentImplement", "yes")}>Yes</Checkbox>
                  <Checkbox isChecked={form.customerFormMeta?.part2NeedPermanentImplement === "no"} onChange={() => updateCustomerMeta("part2NeedPermanentImplement", "no")}>No</Checkbox>
                </HStack>
              </Box>
              {form.customerFormMeta?.part2NeedPermanentImplement === "yes" && (
                <HStack align="center" spacing={2}>
                  <Text fontSize="sm" color="red.500" whiteSpace="nowrap">* Expectation date for Implement by Permanent</Text>
                  <Input data-field="part2ExpectationDate" type="date" min={today()} minW="160px" value={form.customerFormMeta?.part2ExpectationDate || form.expectedPermanentDate || ""} onChange={(e) => { captureFocusRef("part2ExpectationDate", e); const v = e.target.value; updateCustomerMeta("part2ExpectationDate", v); setForm((p) => ({ ...p, expectedPermanentDate: v })); }} />
                </HStack>
              )}
            </Flex>
          </FormControl>
          <FormControl>
            <FormLabel>Remark :</FormLabel>
            <Textarea
              data-field="part2RemarkDetail"
              rows={4}
              placeholder="e.g. Need to implement DLC Coating Gramload Forming Die (BP Dent) for all model CP: start in Aug'25"
              value={form.customerFormMeta?.part2RemarkDetail || ""}
              onChange={(e) => {
                captureFocusRef("part2RemarkDetail", e);
                updateCustomerMeta("part2RemarkDetail", e.target.value);
              }}
            />
          </FormControl>
          <FormControl>
            <FormLabel>Select concerned section for reviewing:</FormLabel>
            <CheckboxGroup
              value={part2ConcernedSections}
              onChange={handlePart2RelatedSectionsChange}
            >
              <SimpleGrid data-print-grid="cols-4" columns={{ base: 2, md: 4 }} spacing={2}>
                {RELATED_SECTION_OPTIONS.map((section) => (
                  <Checkbox key={section} value={section}>
                    {section}
                  </Checkbox>
                ))}
              </SimpleGrid>
            </CheckboxGroup>
          </FormControl>

          {/* Requester section checked and approval — same multi-select logic as Part 1 */}
          <Box bg="blue.50" p={4} borderRadius="md" border="1px solid" borderColor="blue.200">
            <Text fontWeight="semibold" mb={3}>Requester section checked and approval</Text>
            <Stack spacing={3}>
              {/* Requesters (single row) */}
              {["requesters"].map((role) => (
                <Flex key={role} data-print-row="responsive" direction={{ base: "column", md: "row" }} align={{ base: "stretch", md: "center" }} gap={3} flexWrap="wrap">
                  <HStack spacing={2} w="100%" flex={{ base: "1 1 100%", md: "1 1 58%" }} minW={{ base: "0", md: "420px" }}>
                    <Text fontSize="sm" w="170px" flexShrink={0} whiteSpace="nowrap">Requester : Name / Date</Text>
                    <Input
                      data-field={`part2Req-${role}-name`}
                      size="sm"
                      placeholder="Name"
                      flex={1}
                      minW={{ base: "0", md: "220px" }}
                      value={form.customerFormMeta?.part2RequesterBlock?.[role]?.name || form.customerFormMeta?.part1RequesterBlock?.[role]?.name || ""}
                      onChange={(e) => { captureFocusRef(`part2Req-${role}-name`, e); updatePart2RequesterBlock(role, "name", e.target.value); }}
                    />
                    <Input data-field={`part2Req-${role}-date`} type="date" max={today()} size="sm" w="220px" value={form.customerFormMeta?.part2RequesterBlock?.[role]?.date || today()} onChange={(e) => { captureFocusRef(`part2Req-${role}-date`, e); updatePart2RequesterBlock(role, "date", e.target.value); }} />
                  </HStack>
                  <HStack spacing={2} w="100%" flex={{ base: "1 1 100%", md: "1 1 38%" }} minW={{ base: "0", md: "280px" }} maxW={{ base: "100%", md: "460px" }}>
                    <Text fontSize="sm" w="80px" flexShrink={0}>remark :</Text>
                    <Input data-field={`part2Req-${role}-comments`} size="sm" placeholder="remark" value={form.customerFormMeta?.part2RequesterBlock?.[role]?.comments || ""} onChange={(e) => { captureFocusRef(`part2Req-${role}-comments`, e); updatePart2RequesterBlock(role, "comments", e.target.value); }} flex={1} minW={{ base: "0", md: "200px" }} />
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
                          const nextList = [...prevList, { name: "", email: "", department: "", date: today(), comments: "" }];
                          const first = nextList[0];
                          if (prevList.length === 0) {
                            updatePart2RequesterBlock("chief", "name", first?.name || "");
                            updatePart2RequesterBlock("chief", "email", first?.email || "");
                            updatePart2RequesterBlock("chief", "date", first?.date || "");
                          }
                          return { ...prev, chiefApprovers: nextList, chief: { name: first?.name || "", email: first?.email || "", department: first?.department || "" } };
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
                              const existsInBase = (item.email || "") && baseCandidates.some((u) => (u.email || "").toLowerCase() === (item.email || "").toLowerCase());
                              const fromAllUsers = !existsInBase && (item.email || "") ? (Array.isArray(routeUsers) ? routeUsers : []).find((u) => (u.email || "").toLowerCase() === (item.email || "").toLowerCase()) : null;
                              const candidates = existsInBase ? baseCandidates : fromAllUsers ? [fromAllUsers, ...baseCandidates] : (item.email || "") ? [{ name: item.name || item.email, email: item.email, department: item.department || "" }, ...baseCandidates] : baseCandidates;
                              return (
                            <Select
                              data-field={`part2Chief-${idx}-email`}
                              size="sm"
                              placeholder="Select"
                              w="220px"
                              value={item.email || ""}
                              onChange={(e) => {
                                const selectedEmail = e.target.value;
                                const user = candidates.find((u) => (u.email || "").toLowerCase() === selectedEmail.toLowerCase());
                                if (idx === 0) {
                                  updatePart2RequesterBlock("chief", "name", user?.name || "");
                                  updatePart2RequesterBlock("chief", "email", selectedEmail);
                                  updatePart2RequesterBlock("chief", "date", item.date || today());
                                }
                                setRoutePlan((prev) => {
                                  const list2 = Array.isArray(prev.chiefApprovers) ? [...prev.chiefApprovers] : [];
                                  while (list2.length <= idx) list2.push({ name: "", email: "", department: "", date: today(), comments: "" });
                                  list2[idx] = { ...(list2[idx] || {}), name: user?.name || "", email: selectedEmail, department: user?.department || "" };
                                  const first = list2[0];
                                  return { ...prev, chiefApprovers: list2, chief: { name: first?.name || "", email: first?.email || "", department: first?.department || "" } };
                                });
                              }}
                              flex={1}
                            >
                              {candidates.map((u) => (
                                <option key={u.email} value={u.email}>{u.name} {u.department ? `(${u.department})` : ""}</option>
                              ))}
                            </Select>
                              );
                            })()}
                            <Input
                              data-field={`part2Chief-${idx}-date`}
                              type="date" max={today()} size="sm" w="220px"
                              value={item.date || today()}
                              onChange={(e) => {
                                const v = e.target.value;
                                if (idx === 0) updatePart2RequesterBlock("chief", "date", v);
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
                                data-field={`part2Chief-${idx}-comments`}
                                size="sm"
                                placeholder="Comments"
                                flex={1}
                                minW={{ base: "0", md: "200px" }}
                                value={item.comments || (idx === 0 ? form.customerFormMeta?.part2RequesterBlock?.chief?.comments || "" : "")}
                                onChange={(e) => {
                                  const v = e.target.value;
                                  captureFocusRef(`part2Chief-${idx}-comments`, e);
                                  if (idx === 0) updatePart2RequesterBlock("chief", "comments", v);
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
                          <Button size="xs" variant="ghost" colorScheme="red" onClick={() => {
                            setRoutePlan((prev) => {
                              const list2 = Array.isArray(prev.chiefApprovers) ? [...prev.chiefApprovers] : [];
                              const removed = list2.filter((_, i) => i !== idx);
                              const first = removed[0];
                              if (idx === 0) {
                                updatePart2RequesterBlock("chief", "name", first?.name || "");
                                updatePart2RequesterBlock("chief", "email", first?.email || "");
                                updatePart2RequesterBlock("chief", "date", first?.date || "");
                                updatePart2RequesterBlock("chief", "comments", first?.comments || "");
                              }
                              return { ...prev, chiefApprovers: removed, chief: { name: first?.name || "", email: first?.email || "", department: first?.department || "" } };
                            });
                          }}>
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
                          const nextList = [...prevList, { name: "", email: "", department: "", date: today(), comments: "" }];
                          const first = nextList[0];
                          if (prevList.length === 0) {
                            updatePart2RequesterBlock("manager", "name", first?.name || "");
                            updatePart2RequesterBlock("manager", "email", first?.email || "");
                            updatePart2RequesterBlock("manager", "date", first?.date || "");
                          }
                          return { ...prev, requestManagerApprovers: nextList, requestManager: { name: first?.name || "", email: first?.email || "", department: first?.department || "" } };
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
                              const existsInBase = (item.email || "") && baseCandidates.some((u) => (u.email || "").toLowerCase() === (item.email || "").toLowerCase());
                              const fromAllUsers = !existsInBase && (item.email || "") ? (Array.isArray(routeUsers) ? routeUsers : []).find((u) => (u.email || "").toLowerCase() === (item.email || "").toLowerCase()) : null;
                              const candidates = existsInBase ? baseCandidates : fromAllUsers ? [fromAllUsers, ...baseCandidates] : (item.email || "") ? [{ name: item.name || item.email, email: item.email, department: item.department || "" }, ...baseCandidates] : baseCandidates;
                              return (
                            <Select
                              data-field={`part2Manager-${idx}-email`}
                              size="sm"
                              placeholder="Select"
                              w="220px"
                              value={item.email || ""}
                              onChange={(e) => {
                                const selectedEmail = e.target.value;
                                const user = candidates.find((u) => (u.email || "").toLowerCase() === selectedEmail.toLowerCase());
                                if (idx === 0) {
                                  updatePart2RequesterBlock("manager", "name", user?.name || "");
                                  updatePart2RequesterBlock("manager", "email", selectedEmail);
                                  updatePart2RequesterBlock("manager", "date", item.date || today());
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
                                <option key={u.email} value={u.email}>{u.name} {u.department ? `(${u.department})` : ""}</option>
                              ))}
                            </Select>
                              );
                            })()}
                            <Input
                              data-field={`part2Manager-${idx}-date`}
                              type="date" max={today()} size="sm" w="220px"
                              value={item.date || today()}
                              onChange={(e) => {
                                const v = e.target.value;
                                if (idx === 0) updatePart2RequesterBlock("manager", "date", v);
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
                                data-field={`part2Manager-${idx}-comments`}
                                size="sm"
                                placeholder="Comments"
                                flex={1}
                                minW={{ base: "0", md: "200px" }}
                                value={item.comments || (idx === 0 ? form.customerFormMeta?.part2RequesterBlock?.manager?.comments || "" : "")}
                                onChange={(e) => {
                                  const v = e.target.value;
                                  captureFocusRef(`part2Manager-${idx}-comments`, e);
                                  if (idx === 0) updatePart2RequesterBlock("manager", "comments", v);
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
                          <Button size="xs" variant="ghost" colorScheme="red" onClick={() => {
                            setRoutePlan((prev) => {
                              const list2 = Array.isArray(prev.requestManagerApprovers) ? [...prev.requestManagerApprovers] : [];
                              const removed = list2.filter((_, i) => i !== idx);
                              const first = removed[0];
                              if (idx === 0) {
                                updatePart2RequesterBlock("manager", "name", first?.name || "");
                                updatePart2RequesterBlock("manager", "email", first?.email || "");
                                updatePart2RequesterBlock("manager", "date", first?.date || "");
                                updatePart2RequesterBlock("manager", "comments", first?.comments || "");
                              }
                              return { ...prev, requestManagerApprovers: removed, requestManager: { name: first?.name || "", email: first?.email || "", department: first?.department || "" } };
                            });
                          }}>
                            ลบ
                          </Button>
                        </Flex>
                      ))}
                    </Stack>
                  </Box>
                );
              })()}

              {/* DGM, J-Coordinator (single select) */}
              {["dgm", "jCoordinator"].map((role) => (
                <Flex key={role} data-print-row="responsive" direction={{ base: "column", md: "row" }} align={{ base: "stretch", md: "center" }} gap={3} flexWrap="wrap">
                  <HStack spacing={2} w="100%" flex={{ base: "1 1 100%", md: "1 1 58%" }} minW={{ base: "0", md: "420px" }}>
                    <Text fontSize="sm" w="170px" flexShrink={0} whiteSpace="nowrap">{role === "dgm" ? "DGM" : "J-Coordinator"} : Name / Date</Text>
                    {(routeUsersByRole?.[role] || []).length > 0 ? (
                      <Select
                        data-field={`part2Req-${role}-email`}
                        size="sm"
                        placeholder="Select"
                        w="220px"
                        value={form.customerFormMeta?.part2RequesterBlock?.[role]?.email || form.customerFormMeta?.part1RequesterBlock?.[role]?.email || ""}
                        onChange={(e) => { captureFocusRef(`part2Req-${role}-email`, e); applySelectedApprover("part2", role, e.target.value); }}
                        flex={1}
                      >
                        {(routeUsersByRole?.[role] || []).map((u) => (
                          <option key={u.email} value={u.email}>{u.name} {u.department ? `(${u.department})` : ""}</option>
                        ))}
                      </Select>
                    ) : (
                      <Input
                        data-field={`part2Req-${role}-name`}
                        size="sm"
                        placeholder="Name"
                        w="220px"
                        value={form.customerFormMeta?.part2RequesterBlock?.[role]?.name || form.customerFormMeta?.part1RequesterBlock?.[role]?.name || ""}
                        onChange={(e) => { captureFocusRef(`part2Req-${role}-name`, e); updatePart2RequesterBlock(role, "name", e.target.value); }}
                      />
                    )}
                    <Input data-field={`part2Req-${role}-date`} type="date" max={today()} size="sm" w="220px" value={form.customerFormMeta?.part2RequesterBlock?.[role]?.date || today()} onChange={(e) => { captureFocusRef(`part2Req-${role}-date`, e); updatePart2RequesterBlock(role, "date", e.target.value); }} />
                  </HStack>
                  <Box
                    pointerEvents={assigneeCommentPointerEvents(role)}
                    w="100%"
                    flex={{ base: "1 1 100%", md: "1 1 38%" }}
                    minW={{ base: "0", md: "280px" }}
                    maxW={{ base: "100%", md: "460px" }}
                  >
                    <HStack spacing={2} w="100%">
                      <Text fontSize="sm" w="80px" flexShrink={0}>Comments</Text>
                      <Input data-field={`part2Req-${role}-comments`} size="sm" placeholder="Comments" value={form.customerFormMeta?.part2RequesterBlock?.[role]?.comments || ""} onChange={(e) => { captureFocusRef(`part2Req-${role}-comments`, e); updatePart2RequesterBlock(role, "comments", e.target.value); }} flex={1} minW={{ base: "0", md: "200px" }} />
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
      {form.id && canRequesterActions && (
        <Flex justify="flex-end" pt={4} borderTop="1px solid" borderColor="gray.200">
          <Button colorScheme="teal" onClick={submitImplementPhase} isLoading={phaseSubmitting}>Submit Part 2 (Implement)</Button>
        </Flex>
      )}
    </Stack>
  );
};

export default Part2Section;
