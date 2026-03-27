import React from "react";
import {
  Box,
  Button,
  Flex,
  FormControl,
  FormLabel,
  HStack,
  Input,
  Modal,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
  ModalOverlay,
  Stack,
  Text,
  Textarea,
} from "@chakra-ui/react";
import { DeleteIcon } from "@chakra-ui/icons";

/**
 * Centralized modal group used by nozzle flow tabs.
 */
export default function NozzleFlowModals({
  isBalanceOpen,
  onBalanceClose,
  balanceTarget,
  balanceForm,
  setBalanceForm,
  handleBalanceSubmit,
  actionLoadingKey,
  canManageMasterOptions,
  isManageOptionsOpen,
  onManageOptionsClose,
  masterOptions,
  manageNewValues,
  setManageNewValues,
  handleAddOption,
  handleRemoveOption,
  manageOptionsLoading,
  isDisposeOpen,
  onDisposeClose,
  disposeActionKey,
  disposeTarget,
  disposeReason,
  setDisposeReason,
  handleDisposeSubmit,
}) {
  return (
    <>
      <Modal isOpen={isBalanceOpen} onClose={onBalanceClose} size="md">
        <ModalOverlay />
        <ModalContent>
          <ModalHeader>Balance the nozzle stock</ModalHeader>
          <ModalCloseButton />
          <ModalBody>
            {balanceTarget && (
              <Stack spacing={4}>
                <Text fontSize="sm" color="gray.600">
                  Nozzle: {balanceTarget.nozzleName || balanceTarget.nozzlePartNo || balanceTarget.tagNo || "-"}
                </Text>
                <FormControl>
                  <FormLabel>Current qty</FormLabel>
                  <Input value={balanceTarget.qty != null ? balanceTarget.qty : 1} isReadOnly bg="gray.50" />
                </FormControl>
                <FormControl isRequired>
                  <FormLabel>Balanced qty</FormLabel>
                  <Input
                    type="number"
                    min={1}
                    value={balanceForm.balancedQty}
                    onChange={(e) => setBalanceForm((p) => ({ ...p, balancedQty: e.target.value }))}
                  />
                </FormControl>
                <FormControl isRequired>
                  <FormLabel>Balance note</FormLabel>
                  <Textarea
                    value={balanceForm.note}
                    onChange={(e) => setBalanceForm((p) => ({ ...p, note: e.target.value }))}
                    placeholder="ระบุเหตุผลการปรับยอด stock"
                    rows={3}
                  />
                </FormControl>
              </Stack>
            )}
          </ModalBody>
          <ModalFooter>
            <Button variant="ghost" mr={3} onClick={onBalanceClose}>ยกเลิก</Button>
            <Button colorScheme="yellow" onClick={handleBalanceSubmit} isLoading={actionLoadingKey != null}>
              Update stock balance
            </Button>
          </ModalFooter>
        </ModalContent>
      </Modal>

      {canManageMasterOptions && (
        <Modal isOpen={isManageOptionsOpen} onClose={onManageOptionsClose} size="lg">
          <ModalOverlay />
          <ModalContent>
            <ModalHeader>จัดการรายการ (เพิ่ม/ลด ได้ภายหลัง)</ModalHeader>
            <ModalCloseButton />
            <ModalBody>
              <Stack spacing={6}>
                {[
                  { key: "model", label: "Model" },
                  { key: "nozzle_name", label: "Nozzle name" },
                  { key: "part_no", label: "Nozzle Part no." },
                  { key: "reason", label: "Reason" },
                ].map(({ key, label }) => {
                  const options = masterOptions[key] || [];
                  const newVal = manageNewValues[key] || "";
                  return (
                    <Box key={key}>
                      <FormLabel fontWeight="600">{label}</FormLabel>
                      <Stack spacing={2} mt={2}>
                        {options.map((o) => (
                          <Flex key={o.id || o.value} align="center" justify="space-between" py={1} px={2} bg="gray.50" borderRadius="md">
                            <Text>{o.label || o.value}</Text>
                            {o.id ? (
                              <Button size="xs" leftIcon={<DeleteIcon />} colorScheme="red" variant="outline" onClick={() => handleRemoveOption(key, o.id)} isDisabled={manageOptionsLoading}>
                                ลบออก
                              </Button>
                            ) : (
                              <Text fontSize="xs" color="gray.400">(ค่าเริ่มต้น — ลบไม่ได้)</Text>
                            )}
                          </Flex>
                        ))}
                        <HStack>
                          <Input size="sm" placeholder={`เพิ่ม ${label}`} value={newVal} onChange={(e) => setManageNewValues((p) => ({ ...p, [key]: e.target.value }))} onKeyDown={(e) => e.key === "Enter" && handleAddOption(key, newVal)} />
                          <Button size="sm" colorScheme="teal" onClick={() => handleAddOption(key, newVal)} isLoading={manageOptionsLoading} isDisabled={!newVal.trim()}>เพิ่ม</Button>
                        </HStack>
                      </Stack>
                    </Box>
                  );
                })}
              </Stack>
            </ModalBody>
            <ModalFooter>
              <Button onClick={onManageOptionsClose}>ปิด</Button>
            </ModalFooter>
          </ModalContent>
        </Modal>
      )}

      <Modal isOpen={isDisposeOpen} onClose={onDisposeClose} size="md">
        <ModalOverlay />
        <ModalContent>
          <ModalHeader>{disposeActionKey === "wash_ng" ? "Cleaning NG — Reason of dispose" : "Dispose — Reason of dispose"}</ModalHeader>
          <ModalCloseButton />
          <ModalBody>
            {disposeTarget && (
              <Stack spacing={4}>
                <Text fontSize="sm" color="gray.600">
                  Nozzle: {disposeTarget.nozzleName || disposeTarget.tagNo || "-"}
                </Text>
                <FormControl isRequired>
                  <FormLabel>Reason of dispose</FormLabel>
                  <Textarea
                    value={disposeReason}
                    onChange={(e) => setDisposeReason(e.target.value)}
                    placeholder="ระบุเหตุผลการทิ้ง"
                    rows={3}
                  />
                </FormControl>
              </Stack>
            )}
          </ModalBody>
          <ModalFooter>
            <Button variant="ghost" mr={3} onClick={onDisposeClose}>ยกเลิก</Button>
            <Button colorScheme="red" onClick={handleDisposeSubmit} isLoading={actionLoadingKey != null} isDisabled={!disposeReason?.trim()}>
              {disposeActionKey === "wash_ng" ? "Cleaning NG → Status = Dispose" : "Stamp date & time → Status = Dispose"}
            </Button>
          </ModalFooter>
        </ModalContent>
      </Modal>
    </>
  );
}
