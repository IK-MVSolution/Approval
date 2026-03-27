import React from "react";
import { Box, Button, Flex, FormControl, FormLabel, Grid, GridItem, Input, Select } from "@chakra-ui/react";

/**
 * Receive/deposit tab form section.
 */
export default function NozzleReceiveSection({
  CORPORATE_CARD_PROPS,
  SectionHeading,
  isEditing,
  handleSubmit,
  formState,
  handleFormChange,
  modelOptions,
  nozzleNameOptions,
  partNoOptions,
  sectionOptions,
  STATUS_ORDER,
  actionSummaryLabel,
  resetForm,
  isSubmitting,
}) {
  return (
    <Grid templateColumns="1fr" gap={6}>
      <GridItem>
        <Box
          className="nozzle-form-shell"
          {...CORPORATE_CARD_PROPS}
          p={{ base: 6, md: 8 }}
          display="flex"
          flexDirection="column"
          w="100%"
        >
          <SectionHeading
            stepLabel={isEditing ? "STEP 1 · EDIT RECORD" : "STEP 1 · DEPOSIT"}
            title={isEditing ? "Edit nozzle record" : "Deposit form"}
            description="ลงทะเบียนหัวฉีดใหม่เข้าระบบก่อนทำการ Withdraw โดยกรอกข้อมูลหลักให้ครบในบล็อกเดียว"
          />
          <Box as="form" onSubmit={handleSubmit} flex="1">
            <Grid templateColumns={{ base: "1fr", md: "repeat(2, 1fr)", xl: "repeat(4, 1fr)" }} gap={6}>
              <FormControl isRequired>
                <FormLabel>Receive date & Time</FormLabel>
                <Input type="datetime-local" value={formState.registerDate} onChange={handleFormChange("registerDate")} />
              </FormControl>
              <FormControl isRequired>
                <FormLabel>Requester ID</FormLabel>
                <Input placeholder="รหัสพนักงาน" value={formState.requesterId} onChange={handleFormChange("requesterId")} />
              </FormControl>
              <FormControl isRequired>
                <FormLabel>Request name</FormLabel>
                <Input placeholder="ชื่อผู้ขอ" value={formState.requestName} onChange={handleFormChange("requestName")} />
              </FormControl>
              <FormControl isRequired>
                <FormLabel>Model</FormLabel>
                <Select placeholder="เลือก Model" value={formState.model} onChange={handleFormChange("model")}>
                  {modelOptions.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </Select>
              </FormControl>
              <FormControl isRequired>
                <FormLabel>Nozzle name</FormLabel>
                <Select placeholder="เลือก Nozzle name (ลิงก์ตาม Model)" value={formState.nozzleName} onChange={handleFormChange("nozzleName")}>
                  {nozzleNameOptions.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </Select>
              </FormControl>
              <FormControl isRequired>
                <FormLabel>Nozzle Part no.</FormLabel>
                <Select placeholder="เลือก Nozzle Part no. (ลิงก์ตาม Nozzle name)" value={formState.nozzlePartNo || formState.tagNo} onChange={handleFormChange("nozzlePartNo")}>
                  {partNoOptions.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </Select>
              </FormControl>
              <FormControl isRequired>
                <FormLabel>Quantity (ตัวเลขเท่านั้น)</FormLabel>
                <Input type="number" min={1} placeholder="จำนวน" value={formState.qty} onChange={handleFormChange("qty")} />
              </FormControl>
              <FormControl>
                <FormLabel>Remark</FormLabel>
                <Input placeholder="หมายเหตุ (ถ้ามี)" value={formState.remarks} onChange={handleFormChange("remarks")} />
              </FormControl>
              {isEditing && (
                <>
                  <FormControl>
                    <FormLabel>แผนก</FormLabel>
                    <Select value={formState.section} onChange={handleFormChange("section")}>
                      {sectionOptions.map((section) => (
                        <option key={section} value={section}>{section}</option>
                      ))}
                    </Select>
                  </FormControl>
                  <FormControl>
                    <FormLabel>สถานะ</FormLabel>
                    <Select value={formState.status} onChange={handleFormChange("status")}>
                      {STATUS_ORDER.map((status) => (
                        <option key={status} value={status}>{actionSummaryLabel(status)}</option>
                      ))}
                    </Select>
                  </FormControl>
                </>
              )}
            </Grid>
            <Flex justify="space-between" mt={8}>
              {isEditing ? (
                <Button variant="ghost" onClick={resetForm}>ยกเลิกการแก้ไข</Button>
              ) : (
                <Box />
              )}
              <Button colorScheme="teal" type="submit" isLoading={isSubmitting}>Submit</Button>
            </Flex>
          </Box>
        </Box>
      </GridItem>
    </Grid>
  );
}
