import { useEffect, useState } from "react";
import {
  Alert,
  AlertDescription,
  AlertIcon,
  Box,
  Button,
  Flex,
  FormControl,
  FormLabel,
  Heading,
  Input,
  Skeleton,
  Tab,
  TabList,
  TabPanel,
  TabPanels,
  Tabs,
  Text,
  useToast,
} from "@chakra-ui/react";
import { Link as RouterLink } from "react-router-dom";
import { http } from "../../api/http";
import { updateStoredUser } from "../../utils/authStorage";

export default function SettingsPage() {
  const toast = useToast();
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  const [name, setName] = useState("");

  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  useEffect(() => {
    const loadProfile = async () => {
      setLoading(true);
      setLoadError("");
      try {
        const response = await http.get("/auth/me", { retryOnNetworkError: false });
        const user = response?.user || {};
        setName(user.name || "");
      } catch (error) {
        setLoadError(error?.message || "ไม่สามารถโหลดข้อมูลผู้ใช้");
        toast({
          title: "โหลดข้อมูลไม่สำเร็จ",
          description: error?.message || "ไม่สามารถโหลดข้อมูลผู้ใช้",
          status: "error",
          duration: 4000,
          isClosable: true,
        });
      } finally {
        setLoading(false);
      }
    };
    void loadProfile();
  }, [toast]);

  const saveProfile = async () => {
    if (!name.trim()) {
      toast({
        title: "กรอกชื่อก่อน",
        status: "warning",
        duration: 3000,
        isClosable: true,
      });
      return;
    }

    setSavingProfile(true);
    try {
      const response = await http.put("/auth/me", { name: name.trim() });
      const user = response?.user || {};
      updateStoredUser(user);
      toast({
        title: "บันทึกสำเร็จ",
        description: "อัปเดตชื่อที่แสดงแล้ว",
        status: "success",
        duration: 3000,
        isClosable: true,
      });
    } catch (error) {
      toast({
        title: "บันทึกไม่สำเร็จ",
        description: error?.message || "ไม่สามารถอัปเดตชื่อ",
        status: "error",
        duration: 4000,
        isClosable: true,
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const savePassword = async () => {
    if (newPassword.length < 6) {
      toast({
        title: "รหัสผ่านใหม่สั้นเกินไป",
        description: "ต้องมีอย่างน้อย 6 ตัวอักษร",
        status: "warning",
        duration: 3500,
        isClosable: true,
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      toast({
        title: "ยืนยันรหัสผ่านไม่ตรงกัน",
        status: "warning",
        duration: 3500,
        isClosable: true,
      });
      return;
    }

    setSavingPassword(true);
    try {
      await http.put("/auth/change-password", {
        old_password: oldPassword,
        new_password: newPassword,
      });
      setOldPassword("");
      setNewPassword("");
      setConfirmPassword("");
      updateStoredUser({ must_change_password: false });
      toast({
        title: "เปลี่ยนรหัสผ่านสำเร็จ",
        status: "success",
        duration: 3000,
        isClosable: true,
      });
    } catch (error) {
      toast({
        title: "เปลี่ยนรหัสผ่านไม่สำเร็จ",
        description: error?.message || "ตรวจสอบรหัสผ่านเดิมอีกครั้ง",
        status: "error",
        duration: 4000,
        isClosable: true,
      });
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <Box px={8} py={10} maxW="980px" mx="auto">
      <Flex justify="space-between" align="center" mb={6}>
        <Box>
          <Heading size="lg">Settings</Heading>
          <Text color="gray.600">ตั้งค่าบัญชีผู้ใช้งาน</Text>
        </Box>
        <Button as={RouterLink} to="/home" variant="outline">
          กลับหน้า Home
        </Button>
      </Flex>

      {loadError ? (
        <Alert status="error" borderRadius="md" mb={4}>
          <AlertIcon />
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      ) : null}

      <Box bg="white" borderRadius="xl" boxShadow="md" overflow="hidden">
        <Tabs variant="enclosed" colorScheme="blue" isLazy>
          <TabList px={4} pt={4}>
            <Tab>Profile</Tab>
            <Tab>Password</Tab>
          </TabList>

          <TabPanels>
            <TabPanel p={6}>
              <Text color="gray.600" mb={4} fontSize="sm">
                แก้ไขได้เฉพาะชื่อที่แสดงเท่านั้น
              </Text>
              <FormControl mb={4}>
                <FormLabel>ชื่อที่แสดง</FormLabel>
                {loading ? (
                  <Skeleton height="40px" borderRadius="md" />
                ) : (
                  <Input value={name} onChange={(e) => setName(e.target.value)} />
                )}
              </FormControl>
              <Box mb={6} />
              <Button colorScheme="blue" onClick={saveProfile} isLoading={savingProfile} isDisabled={loading}>
                บันทึกชื่อ
              </Button>
            </TabPanel>

            <TabPanel p={6}>
              <Text color="gray.600" mb={4} fontSize="sm">
                เปลี่ยนรหัสผ่านเฉพาะบัญชีของคุณ
              </Text>
              <FormControl mb={4}>
                <FormLabel>รหัสผ่านเดิม</FormLabel>
                <Input
                  type="password"
                  value={oldPassword}
                  onChange={(e) => setOldPassword(e.target.value)}
                />
              </FormControl>
              <FormControl mb={4}>
                <FormLabel>รหัสผ่านใหม่</FormLabel>
                <Input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </FormControl>
              <FormControl mb={6}>
                <FormLabel>ยืนยันรหัสผ่านใหม่</FormLabel>
                <Input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
              </FormControl>
              <Button colorScheme="green" onClick={savePassword} isLoading={savingPassword}>
                เปลี่ยนรหัสผ่าน
              </Button>
            </TabPanel>
          </TabPanels>
        </Tabs>
      </Box>
    </Box>
  );
}
