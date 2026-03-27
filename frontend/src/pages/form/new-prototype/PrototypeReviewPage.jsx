import React, { useEffect, useMemo, useState } from "react";
import {
  Alert,
  AlertIcon,
  Badge,
  Box,
  Button,
  Flex,
  Grid,
  GridItem,
  Heading,
  HStack,
  Icon,
  Select,
  Skeleton,
  Stack,
  Tag,
  Text,
  VStack,
  useToast,
} from "@chakra-ui/react";
import { useNavigate, useParams, Link as RouterLink } from "react-router-dom";
import { FiArrowLeft, FiClock, FiFileText, FiShield, FiUserCheck } from "react-icons/fi";
import prototypeApi from "../../../api/prototype";
import { getAuthItem } from "../../../utils/authStorage";
import {
  ADMIN_ACK_ROLES,
  MANAGER_ACK_SECTION_BY_ROLE,
  STAGE_META,
  statusTagColor,
} from "../../../api/prototypeFlowModel";


const SECTION_FALLBACK = ["MFG1", "MFG2", "ENG1", "ENG2", "QA", "QE", "DEV", "MCA", "POS", "SHE"];
const PrototypeReviewPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [document, setDocument] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [acknowledging, setAcknowledging] = useState(false);
  const [selectedSectionCode, setSelectedSectionCode] = useState("");

  const normalizedRole = useMemo(
    () => String(getAuthItem("role") || "").toLowerCase().trim().replace(/\s+/g, "_"),
    []
  );
  const actorName = useMemo(() => getAuthItem("name") || "", []);
  const actorEmail = useMemo(() => getAuthItem("email") || "", []);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const res = await prototypeApi.getDocument(Number(id));
        setDocument(res);
      } catch (err) {
        console.error(err);
        setError(err?.message || "Failed to load prototype document");
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [id]);

  const actions = (document?.actions || []).slice().sort((a, b) => {
    const at = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const bt = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    return bt - at;
  });

  const sampleShipmentSummary = useMemo(() => {
    const lines = document?.sampleShipmentLines;
    if (Array.isArray(lines) && lines.length > 0) {
      return lines
        .map(
          (row, i) =>
            `${i + 1}) ${row?.sampleDetailsQty || "-"} / ${row?.shipmentDate || "-"}`
        )
        .join(" · ");
    }
    return [document?.partNo, document?.ecnOrSpcnNo].filter(Boolean).join(" / ") || "-";
  }, [document]);

  const headerInfo = [
    { label: "Program", value: document?.programName },
    { label: "PPI No.", value: document?.ppiNo },
    { label: "IFC Master Plan", value: document?.ifcMasterPlanNo },
    { label: "Line", value: document?.lineNo },
    { label: "Customer", value: document?.customerName },
    { label: "Sample details & Qty / Shipment", value: sampleShipmentSummary },
    { label: "Issue Date", value: document?.issueDate },
  ];

  const requiredSections = useMemo(() => {
    const stages = document?.stageProgress?.stages || {};
    const first = Object.values(stages)[0];
    const fromStageProgress = Array.isArray(first?.requiredSections) ? first.requiredSections : [];
    if (fromStageProgress.length > 0) {
      return fromStageProgress.map((section) => String(section || "").toUpperCase());
    }
    return SECTION_FALLBACK;
  }, [document]);

  const stageProgressStages = document?.stageProgress?.stages || {};
  const submittedStageKeys = Object.keys(stageProgressStages).filter((k) => STAGE_META[k]);

  const userSectionCode = MANAGER_ACK_SECTION_BY_ROLE[normalizedRole] || "";
  const isAdminAcknowledger = ADMIN_ACK_ROLES.has(normalizedRole);

  const [ackTargetStage, setAckTargetStage] = useState("");

  useEffect(() => {
    if (submittedStageKeys.length > 0 && !ackTargetStage) {
      setAckTargetStage(submittedStageKeys[submittedStageKeys.length - 1]);
    }
  }, [submittedStageKeys, ackTargetStage]);

  const handleAcknowledge = async (stage, sectionCode) => {
    if (!document?.id || !stage || !sectionCode) return;
    setAcknowledging(true);
    try {
      const res = await prototypeApi.acknowledgeStage(document.id, {
        actorRole: normalizedRole,
        actorName,
        actorEmail,
        stage,
        sectionCode: isAdminAcknowledger ? sectionCode : undefined,
      });
      setDocument(res);
      toast({
        title: `Receipt confirmed for ${sectionCode} (FYI)`,
        status: "success",
        duration: 2500,
        isClosable: true,
      });
    } catch (err) {
      console.error(err);
      toast({
        title: "Unable to confirm receipt",
        description: err?.message || "Please try again.",
        status: "error",
        duration: 4000,
        isClosable: true,
      });
    } finally {
      setAcknowledging(false);
    }
  };

  if (loading) {
    return (
      <Box maxW="1200px" mx="auto" py={10} px={6}>
        <Skeleton height="40px" mb={4} />
        <Skeleton height="200px" mb={4} />
        <Skeleton height="400px" />
      </Box>
    );
  }

  if (error) {
    return (
      <Box maxW="800px" mx="auto" py={10} px={6}>
        <Alert status="error" borderRadius="md" mb={4}>
          <AlertIcon />
          {error}
        </Alert>
        <Button leftIcon={<FiArrowLeft />} onClick={() => navigate(-1)}>
          Back
        </Button>
      </Box>
    );
  }

  return (
    <Box bg="linear-gradient(135deg,#f7fbff,#f4f7fb)" minH="100vh" py={{ base: 6, md: 10 }}>
      <Box maxW="1200px" mx="auto" px={{ base: 4, md: 6 }}>
        <Flex justify="space-between" align="center" mb={6} gap={3} flexWrap="wrap">
          <HStack spacing={3}>
            <Button
              variant="ghost"
              leftIcon={<FiArrowLeft />}
              onClick={() => navigate("/forms/new-prototype")}
            >
              Dashboard
            </Button>
            <Button
              variant="outline"
              leftIcon={<FiFileText />}
              as={RouterLink}
              to={`/forms/new-prototype/${document?.id}`}
            >
              Open Form
            </Button>
          </HStack>
          <Tag size="lg" colorScheme={statusTagColor(document?.status)}>
            {document?.status || "draft"}
          </Tag>
        </Flex>

        <Box
          bg="white"
          p={{ base: 5, md: 6 }}
          rounded="24px"
          boxShadow="0 20px 55px rgba(15, 23, 42, 0.18)"
          mb={6}
        >
          <Flex align="center" justify="space-between" gap={4} flexWrap="wrap">
            <Stack spacing={2}>
              <Heading size="lg" color="gray.900">
                Prototype Review
              </Heading>
              <Text color="gray.600">Doc No: {document?.docNo || "-"}</Text>
              <HStack spacing={3}>
                <Badge colorScheme="blue" px={3} py={1} borderRadius="full">
                  {document?.currentStep || "draft"}
                </Badge>
              </HStack>
            </Stack>
            <VStack align="flex-end" spacing={2}>
              <Text color="gray.500">Updated</Text>
              <Text fontWeight="semibold">
                {document?.updatedAt
                  ? new Date(document.updatedAt).toLocaleString(undefined, {
                      timeZone: "Asia/Bangkok",
                    })
                  : "-"}
              </Text>
            </VStack>
          </Flex>
          <Grid templateColumns={{ base: "1fr", md: "repeat(2, 1fr)" }} gap={4} mt={4}>
            {headerInfo.map((item) => (
              <GridItem key={item.label}>
                <Text fontSize="sm" color="gray.500">
                  {item.label}
                </Text>
                <Text fontWeight="semibold" color="gray.800">
                  {item.value || "-"}
                </Text>
              </GridItem>
            ))}
          </Grid>
        </Box>

        <Box
          bg="white"
          p={{ base: 5, md: 6 }}
          rounded="24px"
          boxShadow="0 20px 55px rgba(15, 23, 42, 0.12)"
          mb={6}
        >
          <Flex justify="space-between" align={{ base: "stretch", lg: "center" }} gap={4} flexWrap="wrap" mb={4}>
            <Stack spacing={1}>
              <HStack spacing={2}>
                <Icon as={FiUserCheck} />
                <Heading size="md">Notification tracking (FYI)</Heading>
              </HStack>
              <Text color="gray.600">
                Managers are informed for each stage. This section records who has confirmed receipt (informational only).
              </Text>
            </Stack>
          </Flex>

          {submittedStageKeys.length > 0 ? (
            <Stack spacing={4}>
              {submittedStageKeys.map((stageKey) => {
                const meta = STAGE_META[stageKey];
                const progress = stageProgressStages[stageKey] || {};
                const ackSections = (progress.acknowledgedSections || []).map((s) =>
                  String(s || "").toUpperCase()
                );
                const pendSections = (progress.pendingSections || []).map((s) =>
                  String(s || "").toUpperCase()
                );
                const stageUpdate = document?.stageUpdates?.[stageKey] || null;
                const sectionForUser = userSectionCode;
                const userAlreadyDone = sectionForUser && ackSections.includes(sectionForUser);
                const userCanConfirm = sectionForUser && pendSections.includes(sectionForUser);

                return (
                  <Box
                    key={stageKey}
                    borderWidth="1px"
                    borderRadius="16px"
                    p={4}
                    bg="white"
                    boxShadow="sm"
                  >
                    <HStack justify="space-between" mb={3} flexWrap="wrap">
                      <HStack spacing={2}>
                        <Text fontWeight="semibold">{meta?.label || stageKey}</Text>
                        <Tag colorScheme={meta?.color || "gray"} size="sm">
                          {progress.acknowledgedCount || 0}/{progress.requiredCount || 0} confirmed
                        </Tag>
                      </HStack>
                      <HStack spacing={2}>
                        <Text fontSize="xs" color="gray.500">
                          Updated: {stageUpdate?.updatedAt
                            ? new Date(stageUpdate.updatedAt).toLocaleString("en-GB", { timeZone: "Asia/Bangkok" })
                            : "-"}
                        </Text>
                      </HStack>
                    </HStack>

                    <HStack spacing={1} mb={2} flexWrap="wrap">
                      {requiredSections.map((sec) => (
                        <Tag
                          key={`${stageKey}-${sec}`}
                          size="sm"
                          colorScheme={ackSections.includes(sec) ? "green" : "orange"}
                          variant={ackSections.includes(sec) ? "solid" : "subtle"}
                        >
                          {sec}
                        </Tag>
                      ))}
                    </HStack>

                    {(isAdminAcknowledger || userCanConfirm) && !userAlreadyDone ? (
                      <HStack mt={2} spacing={2}>
                        {isAdminAcknowledger ? (
                          <Select
                            size="sm"
                            maxW="150px"
                            value={ackTargetStage === stageKey ? selectedSectionCode : ""}
                            onChange={(e) => {
                              setAckTargetStage(stageKey);
                              setSelectedSectionCode(e.target.value);
                            }}
                          >
                            {(pendSections.length ? pendSections : requiredSections).map((sec) => (
                              <option key={sec} value={sec}>
                                {sec}
                              </option>
                            ))}
                          </Select>
                        ) : null}
                        <Button
                          size="sm"
                          colorScheme={meta?.color || "blue"}
                          onClick={() =>
                            handleAcknowledge(
                              stageKey,
                              isAdminAcknowledger
                                ? selectedSectionCode || pendSections[0] || ""
                                : sectionForUser
                            )
                          }
                          isLoading={acknowledging}
                        >
                          Confirm receipt
                        </Button>
                      </HStack>
                    ) : userAlreadyDone ? (
                      <Text fontSize="sm" color="green.600" mt={1}>
                        Your section ({sectionForUser}) already confirmed.
                      </Text>
                    ) : null}
                  </Box>
                );
              })}
            </Stack>
          ) : (
            <Text color="gray.600">
              No stages submitted yet — notification tracking will appear once a stage is approved.
            </Text>
          )}
        </Box>

        <Grid templateColumns={{ base: "1fr", lg: "2fr 1fr" }} gap={4} mt={6}>
          <Box bg="white" p={5} rounded="18px" shadow="md" borderWidth="1px" borderColor="gray.100">
            <HStack spacing={2} mb={3}>
              <Icon as={FiShield} />
              <Heading size="sm">Concerns & Notes</Heading>
            </HStack>
            <Text color="gray.700" mb={2}>
              Concern Flag:{" "}
              <Badge colorScheme={document?.concernFlag ? "red" : "green"}>
                {document?.concernFlag ? "Yes" : "No"}
              </Badge>
            </Text>
            <Text color="gray.700">{document?.concernNote || "No concerns recorded."}</Text>
          </Box>

          <Box bg="white" p={5} rounded="18px" shadow="md" borderWidth="1px" borderColor="gray.100">
            <HStack spacing={2} mb={3}>
              <Icon as={FiClock} />
              <Heading size="sm">Timeline</Heading>
            </HStack>
            <Stack spacing={3} maxH="320px" overflowY="auto">
              {actions.length === 0 ? (
                <Text color="gray.500">No history yet.</Text>
              ) : (
                actions.map((action) => (
                  <Box key={action.id} borderLeft="3px solid #3182ce" pl={3}>
                    <Text fontWeight="semibold">{action.action}</Text>
                    <Text fontSize="sm" color="gray.600">
                      {action.actorName || "-"} · {action.actorRole || "n/a"}
                    </Text>
                    <Text fontSize="sm" color="gray.500">
                      {action.createdAt
                        ? new Date(action.createdAt).toLocaleString(undefined, {
                            timeZone: "Asia/Bangkok",
                          })
                        : "-"}
                    </Text>
                    {action.note && (
                      <Text fontSize="sm" color="gray.700">
                        {action.note}
                      </Text>
                    )}
                  </Box>
                ))
              )}
            </Stack>
          </Box>
        </Grid>
      </Box>
    </Box>
  );
};

export default PrototypeReviewPage;
