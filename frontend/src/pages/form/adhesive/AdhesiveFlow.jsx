import React, { useMemo } from "react";
import {
  Badge,
  Box,
  Button,
  Flex,
  Heading,
  HStack,
  Image,
  Tab,
  TabList,
  TabPanel,
  TabPanels,
  Tabs,
  Text,
} from "@chakra-ui/react";
import { FiGrid, FiHome } from "react-icons/fi";
import { useNavigate, useSearchParams } from "react-router-dom";
import AdhesiveForm from "./AdhesiveForm.jsx";
import AdhesiveDepositForm from "./AdhesiveDepositForm.jsx";
import AdhesiveLifecycleUpdatePanel from "./AdhesiveLifecycleUpdatePanel.jsx";
import { getAuthItem } from "../../../utils/authStorage";

const AdhesiveFlow = ({ initialTab = "deposit" }) => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = (searchParams.get("tab") || initialTab || "deposit").toLowerCase();
  const tabOrder = ["deposit", "withdraw", "update"];
  const tabIndex = Math.max(0, tabOrder.indexOf(tabParam));

  const roleLabel = useMemo(() => {
    if (typeof window === "undefined") return "GUEST";
    const raw = getAuthItem("role") || "";
    const normalized = raw.trim().replace(/_/g, " ");
    return (normalized || "guest").toUpperCase();
  }, []);

  const handleTabChange = (index) => {
    const nextTab = tabOrder[index] || "deposit";
    const next = new URLSearchParams(searchParams);
    next.set("tab", nextTab);
    setSearchParams(next, { replace: true });
  };

  return (
    <Box bg="gray.50" minH="100vh" pb={12} fontFamily="system-ui, -apple-system, sans-serif">
      {/* Header — corporate style */}
      <Flex
        align="center"
        justify="space-between"
        px={{ base: 4, md: 6, xl: 8 }}
        py={4}
        bg="white"
        position="sticky"
        top={0}
        zIndex={20}
        borderBottom="1px solid"
        borderColor="gray.200"
        boxShadow="0 1px 3px rgba(0,0,0,0.04)"
      >
        <Flex align="center" flex="1">
          <Image src="/nhk_logo.png" alt="NHK Logo" h={{ base: "36px", md: "42px" }} />
        </Flex>
        <Box textAlign="center" px={4}>
          <Text fontSize="xs" letterSpacing="0.1em" textTransform="uppercase" color="gray.500" fontWeight="600">
            MFG2 Adhesive Control
          </Text>
          <Heading color="gray.800" fontWeight="600" fontSize={{ base: "md", md: "lg" }} mt={0.5}>
            Deposit / Withdraw / Using & Dispose
          </Heading>
        </Box>
        <Flex flex="1" justify="flex-end">
          <HStack spacing={3}>
            <Badge bg="gray.100" color="gray.700" borderRadius="md" px={3} py={1.5} fontWeight="500">
              {roleLabel}
            </Badge>
            <Button
              size="sm"
              leftIcon={<FiGrid />}
              variant="outline"
              borderColor="gray.300"
              color="gray.700"
              borderRadius="md"
              _hover={{ bg: "gray.50" }}
              onClick={() => navigate("/forms/adhesive")}
            >
              Dashboard
            </Button>
            <Button
              size="sm"
              leftIcon={<FiHome />}
              variant="outline"
              borderColor="gray.300"
              color="gray.700"
              borderRadius="md"
              _hover={{ bg: "gray.50" }}
              onClick={() => navigate("/home")}
            >
              Home
            </Button>
          </HStack>
        </Flex>
      </Flex>

      {/* Full-width content area */}
      <Box w="100%" maxW="1600px" mx="auto" mt={6} px={{ base: 4, md: 6, xl: 8 }}>
        {/* Tabs + content in one corporate card */}
        <Box
          bg="white"
          borderRadius="xl"
          boxShadow="0 1px 3px rgba(0,0,0,0.06)"
          borderWidth="1px"
          borderColor="gray.200"
          overflow="hidden"
        >
          <Tabs index={tabIndex} onChange={handleTabChange} variant="unstyled" size="md">
            <TabList
              bg="gray.50"
              px={{ base: 2, md: 6 }}
              py={1}
              borderBottom="1px solid"
              borderColor="gray.200"
              gap={0}
              justifyContent="center"
            >
              <Tab
                borderRadius="md"
                fontWeight="600"
                fontSize="sm"
                px={{ base: 4, md: 6 }}
                py={3}
                color="gray.600"
                _selected={{ color: "#1D4ED8", bg: "white", boxShadow: "sm" }}
                _hover={{ color: "#1D4ED8" }}
              >
                Deposit
              </Tab>
              <Tab
                borderRadius="md"
                fontWeight="600"
                fontSize="sm"
                px={{ base: 4, md: 6 }}
                py={3}
                color="gray.600"
                _selected={{ color: "#C2410C", bg: "white", boxShadow: "sm" }}
                _hover={{ color: "#C2410C" }}
              >
                Withdraw
              </Tab>
              <Tab
                borderRadius="md"
                fontWeight="600"
                fontSize="sm"
                px={{ base: 4, md: 6 }}
                py={3}
                color="gray.600"
                _selected={{ color: "#047857", bg: "white", boxShadow: "sm" }}
                _hover={{ color: "#047857" }}
              >
                Update Using / Dispose
              </Tab>
            </TabList>
            <TabPanels>
              <TabPanel px={{ base: 4, md: 8 }} pt={6} pb={8}>
                <AdhesiveDepositForm embedded />
              </TabPanel>
              <TabPanel px={{ base: 4, md: 8 }} pt={6} pb={8}>
                <AdhesiveForm embedded allowedSteps={["ready"]} initialStep="ready" isActive={tabIndex === 1} />
              </TabPanel>
              <TabPanel px={{ base: 4, md: 8 }} pt={6} pb={8}>
                <AdhesiveLifecycleUpdatePanel embedded />
              </TabPanel>
            </TabPanels>
          </Tabs>
        </Box>
      </Box>
    </Box>
  );
};

export default AdhesiveFlow;
