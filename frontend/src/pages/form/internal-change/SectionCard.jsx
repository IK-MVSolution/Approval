import React from "react";
import { Box, Heading, Text } from "@chakra-ui/react";

const SectionCard = ({ title, description, children }) => (
  <Box
    data-print-section-card="internal-change"
    p={{ base: 0, md: 0 }}
    bg="#CFCFCF"
    border="1px solid"
    borderColor="gray.400"
  >
    <Box
      data-print-section-header="internal-change"
      bg="#E7A6DE"
      px={{ base: 4, md: 5 }}
      py={2}
      borderBottom="1px solid"
      borderColor="gray.400"
    >
      <Heading size="sm" color="#111827">
        {title}
      </Heading>
    </Box>
    <Box data-print-section-body="internal-change" px={{ base: 4, md: 5 }} py={{ base: 4, md: 5 }}>
      {description && (
        <Text color="gray.700" fontSize="sm" mb={4}>
          {description}
        </Text>
      )}
      {children}
    </Box>
  </Box>
);

export default SectionCard;
