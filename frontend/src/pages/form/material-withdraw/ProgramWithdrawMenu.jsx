// src/pages/form/material-withdraw/ProgramWithdrawMenu.jsx
import React, { useEffect, useMemo } from "react";
import {
  Badge,
  Box,
  Button,
  Flex,
  Heading,
  Icon,
  Image,
  SimpleGrid,
  Stack,
  Text,
  useToast,
} from "@chakra-ui/react";
import { useNavigate } from "react-router-dom";
import {
  FiClipboard,
  FiCornerDownLeft,
  FiHome,
  FiList,
  FiPackage,
} from "react-icons/fi";
import { http } from "../../../api/http";
import { getAuthItem } from "../../../utils/authStorage";

const baseActions = {
  request: {
    title: "Withdraw Request",
    description: "สร้างคำขอเบิกวัสดุใหม่สำหรับสายการผลิต",
    icon: FiPackage,
    accent: "#E94E1B",
    cta: "เริ่มคำขอใหม่",
    path: "/form/request",
  },
  return: {
    title: "Return & Transfer",
    description: "คืนหรือโอนวัสดุโดยอ้างอิง Doc No เดิม",
    icon: FiCornerDownLeft,
    accent: "#1D4ED8",
    cta: "เปิดฟอร์ม Return & Transfer",
    path: "/form/return",
  },
  list: {
    title: "Document List",
    description: "ค้นหาและตรวจสอบสถานะเอกสารทั้งหมด",
    icon: FiList,
    accent: "#334155",
    cta: "เปิดรายการเอกสาร",
    path: "/forms/material-withdraw/list",
  },
  store: {
    title: "Store Queue",
    description: "รายการที่ต้องเตรียมจ่ายจากคลัง",
    icon: FiClipboard,
    accent: "#475569",
    cta: "ดูคิวคลัง",
    path: "/forms/material-withdraw/store",
  },
};

const ActionCard = ({ action, onClick, badge }) => (
  <Box
    bg="white"
    borderRadius="xl"
    border="1px solid #E2E8F0"
    p={5}
    boxShadow="0 10px 25px rgba(0,0,0,0.06)"
  >
    <Flex align="center" gap={3} mb={3}>
      <Box
        w="42px"
        h="42px"
        borderRadius="14px"
        bg={`${action.accent}1A`}
        display="flex"
        alignItems="center"
        justifyContent="center"
      >
        <Icon as={action.icon} color={action.accent} />
      </Box>
      <Stack spacing={0} flex="1">
        <Text fontWeight="600">{action.title}</Text>
        {badge ? (
          <Badge mt={1} width="fit-content" bg="gray.100" color="gray.600" borderRadius="full" px={2}>
            {badge}
          </Badge>
        ) : null}
      </Stack>
    </Flex>
    <Text fontSize="sm" color="gray.600" mb={4}>
      {action.description}
    </Text>
    <Button
      size="sm"
      bg={action.accent}
      color="white"
      _hover={{ filter: "brightness(0.95)" }}
      onClick={onClick}
    >
      {action.cta}
    </Button>
  </Box>
);

const ProgramWithdrawMenu = () => {
  const navigate = useNavigate();
  const toast = useToast();
  const role = useMemo(() => {
    const raw = getAuthItem("role") || "";
    return raw.toLowerCase().trim().replace(/\s+/g, "_");
  }, []);
  const roleLabel = useMemo(() => {
    if (!role) return "Guest";
    return role
      .split("_")
      .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
      .join(" ");
  }, [role]);
  const isStore = ["store", "admin"].includes(role);
  const canUseReturnTransfer = ["admin", "operator", "line_leader", "requester", "store"].includes(role);

  useEffect(() => {
    const email = getAuthItem("email");
    if (!email) return;
    const loadNotifications = async () => {
      try {
        const params = new URLSearchParams({ email });
        const notifications = await http.get(`/material/notifications?${params.toString()}`);
        if (Array.isArray(notifications)) {
          for (const note of notifications) {
            if (!note.is_read) {
              toast({
                status: "info",
                title: note.title,
                description: note.message,
              });
              try {
                await http.patch(`/material/notifications/${note.id}/read`);
              } catch {
                // ignore marking errors
              }
            }
          }
        }
      } catch {
        // ignore notification fetch errors
      }
    };
    void loadNotifications();
  }, [toast]);

  const primaryActions = useMemo(() => {
    const actions = [baseActions.request];
    if (canUseReturnTransfer) {
      actions.push(baseActions.return);
    }
    return actions;
  }, [canUseReturnTransfer]);

  const opsActions = useMemo(() => {
    const actions = [baseActions.list];
    if (isStore) {
      actions.push(baseActions.store);
    }
    return actions;
  }, [isStore]);

  return (
    <Box bg="#FAFBFC" minH="100vh" pb={10} fontFamily="Poppins, sans-serif">
      <Flex
        align="center"
        justify="space-between"
        px={10}
        py={3}
        bg="white"
        position="sticky"
        top="0"
        zIndex={20}
        boxShadow="0 4px 10px rgba(0,0,0,0.06)"
        borderBottom="3px solid #1E293B"
      >
        <Image src="/nhk_logo.png" alt="NHK Logo" h="50px" />
        <Heading color="#1E293B" fontWeight="600" fontSize="xl">
          Material Withdraw Flow
        </Heading>
        <Flex align="center" gap={3}>
          <Badge bg="gray.100" color="gray.700" borderRadius="full" px={3}>
            ROLE: {roleLabel.toUpperCase()}
          </Badge>
          <Button size="sm" variant="outline" onClick={() => navigate("/forms/material-withdraw")}>
            Dashboard
          </Button>
          <Button size="sm" leftIcon={<FiHome />} onClick={() => navigate("/home")}>
            Home
          </Button>
        </Flex>
      </Flex>

      <Box maxW="1100px" mx="auto" mt={8} px={{ base: 4, md: 8 }}>
        <Stack spacing={8}>
          <Box
            bg="white"
            borderRadius="xl"
            p={6}
            boxShadow="0 10px 25px rgba(0,0,0,0.05)"
          >
            <Heading size="md" color="#1E293B" mb={2}>
              Quick Actions
            </Heading>
            <Text color="gray.600" mb={5}>
              ใช้ Doc No เดียวกันสำหรับ Return และ Transfer เพื่อให้ระบบเชื่อม flow ได้ครบถ้วน
            </Text>
            <SimpleGrid columns={{ base: 1, md: 3 }} spacing={4}>
              {primaryActions.map((action) => (
                <ActionCard
                  key={action.title}
                  action={action}
                  onClick={() => navigate(action.path)}
                  badge={action === baseActions.request ? "START" : "DOC NO REQUIRED"}
                />
              ))}
            </SimpleGrid>
          </Box>

          <Box
            bg="white"
            borderRadius="xl"
            p={6}
            boxShadow="0 10px 25px rgba(0,0,0,0.05)"
          >
            <Flex align="center" justify="space-between" mb={5}>
              <Heading size="md" color="#1E293B">
                Operations & Tracking
              </Heading>
              <Text fontSize="sm" color="gray.500">
                ดูรายการเอกสารและสถานะล่าสุด
              </Text>
            </Flex>
            <SimpleGrid columns={{ base: 1, md: 2, lg: 3 }} spacing={4}>
              {opsActions.map((action) => (
                <ActionCard key={action.title} action={action} onClick={() => navigate(action.path)} badge="OPS" />
              ))}
            </SimpleGrid>
          </Box>
        </Stack>
      </Box>
    </Box>
  );
};

export default ProgramWithdrawMenu;
