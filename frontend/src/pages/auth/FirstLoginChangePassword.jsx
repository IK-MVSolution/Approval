import { useEffect, useMemo, useState } from "react";
import { Box, Button, Flex, FormControl, FormLabel, Heading, Input, Text } from "@chakra-ui/react";
import { useNavigate } from "react-router-dom";
import { http } from "../../api/http";
import { getAuthItem, getAuthToken, setAuthSession } from "../../utils/authStorage";

export default function FirstLoginChangePassword() {
  const navigate = useNavigate();
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const hasToken = useMemo(() => !!getAuthToken(), []);

  useEffect(() => {
    if (!hasToken) {
      navigate("/");
    }
  }, [hasToken, navigate]);

  if (!hasToken) return null;

  const refreshSession = async () => {
    const response = await http.get("/auth/verify", { retryOnNetworkError: false });
    const storageType =
      typeof window !== "undefined" && window.localStorage.getItem("authStorage") === "local"
        ? "local"
        : "session";
    setAuthSession({ token: getAuthToken(), user: response?.user || {} }, { remember: storageType === "local" });
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");

    if (newPassword.length < 6) {
      setError("New password must be at least 6 characters");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Confirm password does not match");
      return;
    }

    setLoading(true);
    try {
      await http.put("/auth/change-password", {
        old_password: oldPassword,
        new_password: newPassword,
      });
      await refreshSession();
      navigate("/home");
    } catch (err) {
      setError(err?.message || "Cannot change password");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Flex minH="100vh" align="center" justify="center" bg="#f8fafc" px={4}>
      <Box bg="white" w="100%" maxW="520px" borderRadius="xl" boxShadow="lg" p={8}>
        <Heading size="lg" mb={2}>
          Change Password
        </Heading>
        <Text color="gray.600" mb={6}>
          First login requires password update.
        </Text>

        <form onSubmit={handleSubmit}>
          <FormControl mb={4} isRequired>
            <FormLabel>Current Password</FormLabel>
            <Input type="password" value={oldPassword} onChange={(e) => setOldPassword(e.target.value)} />
          </FormControl>

          <FormControl mb={4} isRequired>
            <FormLabel>New Password</FormLabel>
            <Input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
          </FormControl>

          <FormControl mb={6} isRequired>
            <FormLabel>Confirm New Password</FormLabel>
            <Input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
          </FormControl>

          {error ? (
            <Text color="red.500" mb={4}>
              {error}
            </Text>
          ) : null}

          <Button type="submit" colorScheme="blue" w="100%" isLoading={loading}>
            Update Password
          </Button>
        </form>
      </Box>
    </Flex>
  );
}
