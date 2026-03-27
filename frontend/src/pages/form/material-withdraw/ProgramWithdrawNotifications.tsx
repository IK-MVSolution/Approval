import {
  Badge,
  Box,
  Button,
  Flex,
  Heading,
  Image,
  Spinner,
  Table,
  Tbody,
  Td,
  Text,
  Th,
  Thead,
  Tr,
  useToast,
} from "@chakra-ui/react";
import { useCallback, useEffect, useState } from "react";
import { FiHome } from "react-icons/fi";
import { useNavigate } from "react-router-dom";
import { http } from "../../../api/http";
import { getAuthItem } from "../../../utils/authStorage";

type NotificationRecord = {
  id: number;
  email: string;
  title: string;
  message: string;
  is_read: boolean;
  created_at: string;
};

const ProgramWithdrawNotifications = () => {
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();

  const email = getAuthItem("email") || "";
  const roleLabel = (getAuthItem("role") || "guest").trim().replace(/_/g, " ").toUpperCase();

  const fetchNotifications = useCallback(async () => {
    if (!email) {
      setLoading(false);
      setNotifications([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ email });
      const response = await http.get<NotificationRecord[]>(`/material/notifications?${params.toString()}`);
      setNotifications(response ?? []);
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || "ไม่สามารถโหลดการแจ้งเตือนได้");
    } finally {
      setLoading(false);
    }
  }, [email]);

  useEffect(() => {
    void fetchNotifications();
  }, [fetchNotifications]);

  const handleMarkRead = async (id: number) => {
    try {
      await http.patch(`/material/notifications/${id}/read`);
      await fetchNotifications();
    } catch (err: any) {
      toast({
        status: "error",
        title: "ไม่สามารถอัปเดตสถานะการอ่านได้",
        description: err?.response?.data?.message || err?.message,
      });
    }
  };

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
            ROLE: {roleLabel}
          </Badge>
          <Button size="sm" variant="outline" onClick={() => navigate("/forms/material-withdraw/menu")}>
            Menu
          </Button>
          <Button size="sm" leftIcon={<FiHome />} onClick={() => navigate("/home")}>
            Home
          </Button>
        </Flex>
      </Flex>

      <Box mt={8} px={{ base: 4, md: 8 }}>
        <Box bg="white" p={6} rounded="xl" shadow="sm">
          <Heading size="lg" mb={4} color="teal.600">
            Notification Center
          </Heading>
          {!email && (
            <Text color="gray.500" mb={4}>
              ไม่พบบัญชีผู้ใช้ในระบบ กรุณาเข้าสู่ระบบใหม่
            </Text>
          )}

          <Button size="sm" onClick={() => void fetchNotifications()} isLoading={loading} mb={4}>
            Refresh
          </Button>

          {error && (
            <Text color="red.500" mb={4}>
              {error}
            </Text>
          )}

          {loading ? (
            <Box py={16} textAlign="center">
              <Spinner size="xl" color="teal.500" />
            </Box>
          ) : notifications.length === 0 ? (
            <Text color="gray.500">ยังไม่มีการแจ้งเตือน</Text>
          ) : (
            <Box overflowX="auto">
              <Table size="sm" variant="simple">
                <Thead>
                  <Tr>
                    <Th>Title</Th>
                    <Th>Message</Th>
                    <Th>Status</Th>
                    <Th>Created</Th>
                    <Th></Th>
                  </Tr>
                </Thead>
                <Tbody>
                  {notifications.map((note) => (
                    <Tr key={note.id}>
                      <Td fontWeight="medium">{note.title}</Td>
                      <Td>{note.message}</Td>
                      <Td>
                        <Badge colorScheme={note.is_read ? "gray" : "blue"} textTransform="none">
                          {note.is_read ? "Read" : "Unread"}
                        </Badge>
                      </Td>
                      <Td>{note.created_at}</Td>
                      <Td>
                        {!note.is_read && (
                          <Button size="xs" colorScheme="teal" onClick={() => handleMarkRead(note.id)}>
                            Mark as read
                          </Button>
                        )}
                      </Td>
                    </Tr>
                  ))}
                </Tbody>
              </Table>
            </Box>
          )}
        </Box>
      </Box>
    </Box>
  );
};

export default ProgramWithdrawNotifications;
