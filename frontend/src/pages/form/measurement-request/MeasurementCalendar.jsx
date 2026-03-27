import React, { useMemo, useState } from "react";
import {
  Badge,
  Box,
  Button,
  Card,
  CardBody,
  CardHeader,
  Container,
  Flex,
  FormControl,
  FormLabel,
  Grid,
  GridItem,
  Heading,
  HStack,
  Input,
  Select,
  Stack,
  Text,
  Textarea,
  useToast,
} from "@chakra-ui/react";

const HOURS = ["09:00", "10:00", "11:00", "13:00", "14:00", "15:00"];
const SLOT_STATUSES = {
  confirmed: { label: "Confirmed", color: "green" },
  pending: { label: "Pending", color: "orange" },
  blocked: { label: "Blocked", color: "red" },
};

const initialBookings = [
  {
    id: 1,
    date: "2025-11-03",
    time: "09:00",
    requester: "Vee",
    part: "Bracket housing",
    type: "Dimensional",
    status: "confirmed",
  },
  {
    id: 2,
    date: "2025-11-03",
    time: "13:00",
    requester: "QA Lab",
    part: "Calibration",
    type: "Lab maintenance",
    status: "blocked",
  },
  {
    id: 3,
    date: "2025-11-05",
    time: "11:00",
    requester: "QC",
    part: "Valve body",
    type: "Surface Roughness",
    status: "pending",
  },
];

const MeasurementCalendar = () => {
  const toast = useToast();
  const today = useMemo(() => new Date(), []);
  const [currentWeekStart, setCurrentWeekStart] = useState(() => {
    const base = new Date();
    const day = base.getDay();
    const diff = base.getDate() - day;
    return new Date(base.setDate(diff));
  });
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [bookings, setBookings] = useState(initialBookings);
  const [form, setForm] = useState({
    requester: "",
    part: "",
    type: "",
    date: new Date().toISOString().slice(0, 10),
    time: HOURS[0],
    notes: "",
  });

  const weekDays = useMemo(() => {
    return Array.from({ length: 7 }, (_, index) => {
      const day = new Date(currentWeekStart);
      day.setDate(day.getDate() + index);
      return day;
    });
  }, [currentWeekStart]);

  const bookingsByDate = useMemo(() => {
    return bookings.reduce((acc, booking) => {
      if (!acc[booking.date]) acc[booking.date] = [];
      acc[booking.date].push(booking);
      return acc;
    }, {});
  }, [bookings]);

  const moveWeek = (direction) => {
    const next = new Date(currentWeekStart);
    next.setDate(next.getDate() + direction * 7);
    setCurrentWeekStart(next);
  };

  const handleSelectDay = (day) => {
    const iso = day.toISOString().slice(0, 10);
    setSelectedDate(iso);
    setForm((prev) => ({ ...prev, date: iso }));
  };

  const handleFormChange = (field) => (event) => {
    setForm((prev) => ({ ...prev, [field]: event.target.value }));
  };

  const handleBookingSubmit = (event) => {
    event.preventDefault();
    if (!form.requester.trim() || !form.part.trim()) {
      toast({
        status: "warning",
        title: "กรอกข้อมูลไม่ครบ",
        description: "กรุณาใส่ชื่อผู้จองและ Part ที่ต้องการวัด",
      });
      return;
    }

    const newBooking = {
      id: Date.now(),
      date: form.date,
      time: form.time,
      requester: form.requester.trim(),
      part: form.part.trim(),
      type: form.type || "Dimensional",
      status: "pending",
      notes: form.notes,
    };
    setBookings((prev) => [...prev, newBooking]);
    toast({
      status: "success",
      title: "จอง Slot สำเร็จ",
      description: `${newBooking.date} เวลา ${newBooking.time}`,
    });
    setForm((prev) => ({ ...prev, requester: "", part: "", notes: "" }));
  };

  return (
    <Box
      bgGradient="linear(to-br, #f5f9ff, #fcf5ff)"
      minH="100vh"
      py={{ base: 8, md: 12 }}
      px={{ base: 4, md: 6 }}
    >
      <Container maxW="1200px">
        <Stack spacing={8}>
          <Stack spacing={2}>
            <Heading size="lg">Measurement Booking Calendar</Heading>
            <Text color="gray.600">
              ตรวจสอบตารางเวลาและจอง Slot วัดก่อนส่ง Measurement Request
            </Text>
          </Stack>

          <Card borderRadius="24px" bg="rgba(255,255,255,0.96)" boxShadow="0 18px 45px rgba(15,23,42,0.12)">
            <CardHeader borderBottom="1px solid rgba(148,163,184,0.25)">
              <Flex justify="space-between" align="center">
                <Button variant="ghost" onClick={() => moveWeek(-1)}>
                  ← Previous
                </Button>
                <Stack spacing={0} textAlign="center">
                  <Text fontWeight="bold">
                    {currentWeekStart.toLocaleDateString("th-TH", {
                      timeZone: "Asia/Bangkok",
                      month: "long",
                      year: "numeric",
                    })}
                  </Text>
                  <Text fontSize="sm" color="gray.500">
                    Week of{" "}
                    {currentWeekStart.toLocaleDateString("th-TH", {
                      timeZone: "Asia/Bangkok",
                    })}
                  </Text>
                </Stack>
                <Button variant="ghost" onClick={() => moveWeek(1)}>
                  Next →
                </Button>
              </Flex>
            </CardHeader>

            <CardBody>
              <Grid templateColumns={{ base: "repeat(1, 1fr)", md: "repeat(7, 1fr)" }} gap={4}>
                {weekDays.map((day) => {
                  const dateKey = day.toISOString().slice(0, 10);
                  const items = bookingsByDate[dateKey] || [];
                  const isToday =
                    day.toDateString() === today.toDateString();
                  const isSelected = dateKey === selectedDate;

                  return (
                    <Box
                      key={dateKey}
                      borderRadius="18px"
                      border="1px solid"
                      borderColor={isSelected ? "nhk.green" : "rgba(148,163,184,0.4)"}
                      bg={isSelected ? "rgba(46,125,50,0.06)" : "white"}
                      p={4}
                      minH="180px"
                      cursor="pointer"
                      onClick={() => handleSelectDay(day)}
                    >
                      <Stack spacing={2}>
                        <Stack spacing={0}>
                          <Text fontSize="sm" color="gray.500">
                            {day.toLocaleDateString("th-TH", {
                              timeZone: "Asia/Bangkok",
                              weekday: "short",
                            })}
                          </Text>
                          <Text fontWeight="bold" fontSize="lg">
                            {day.getDate()}
                          </Text>
                          {isToday && (
                            <Badge colorScheme="purple" borderRadius="full" width="fit-content">
                              วันนี้
                            </Badge>
                          )}
                        </Stack>
                        <Stack spacing={2}>
                          {items.length === 0 ? (
                            <Text fontSize="sm" color="gray.400">
                              ว่างทั้งหมด
                            </Text>
                          ) : (
                            items
                              .sort((a, b) => a.time.localeCompare(b.time))
                              .map((booking) => (
                                <Box
                                  key={booking.id}
                                  borderRadius="14px"
                                  border="1px solid rgba(148,163,184,0.4)"
                                  bg="rgba(248,250,255,0.9)"
                                  p={2}
                                >
                                  <Text fontSize="sm" fontWeight="semibold">
                                    {booking.time}
                                  </Text>
                                  <Text fontSize="xs" color="gray.600">
                                    {booking.part}
                                  </Text>
                                  <Badge
                                    mt={1}
                                    colorScheme={SLOT_STATUSES[booking.status]?.color || "gray"}
                                  >
                                    {SLOT_STATUSES[booking.status]?.label || booking.status}
                                  </Badge>
                                </Box>
                              ))
                          )}
                        </Stack>
                      </Stack>
                    </Box>
                  );
                })}
              </Grid>
            </CardBody>
          </Card>

          <Grid templateColumns={{ base: "1fr", md: "2fr 1fr" }} gap={6}>
            <Card borderRadius="24px" bg="white" boxShadow="0 18px 45px rgba(15,23,42,0.08)">
              <CardHeader>
                <Stack spacing={1}>
                  <Text fontWeight="bold">รายละเอียดในสัปดาห์นี้</Text>
                  <Text fontSize="sm" color="gray.500">
                    เลือกวันที่ด้านซ้ายเพื่อดูรายการจอง
                  </Text>
                </Stack>
              </CardHeader>
              <CardBody>
                <Stack spacing={4}>
                  {(bookingsByDate[selectedDate] || [])
                    .sort((a, b) => a.time.localeCompare(b.time))
                    .map((booking) => (
                      <Box
                        key={booking.id}
                        border="1px solid rgba(148,163,184,0.35)"
                        borderRadius="18px"
                        p={4}
                      >
                        <HStack justify="space-between">
                          <Text fontWeight="semibold">
                            {booking.time} • {booking.part}
                          </Text>
                          <Badge colorScheme={SLOT_STATUSES[booking.status]?.color || "gray"}>
                            {SLOT_STATUSES[booking.status]?.label || booking.status}
                          </Badge>
                        </HStack>
                        <Text fontSize="sm" color="gray.600">
                          Requester: {booking.requester}
                        </Text>
                        <Text fontSize="sm" color="gray.600">
                          Measurement: {booking.type}
                        </Text>
                      </Box>
                    ))}
                  {!(bookingsByDate[selectedDate] || []).length && (
                    <Text color="gray.500">ยังไม่มีการจองสำหรับวันนี้</Text>
                  )}
                </Stack>
              </CardBody>
            </Card>

            <Card borderRadius="24px" bg="white" boxShadow="0 18px 45px rgba(15,23,42,0.08)">
              <CardHeader>
                <Stack spacing={1}>
                  <Text fontWeight="bold">จอง Slot ใหม่</Text>
                  <Text fontSize="sm" color="gray.500">
                    ระบุช่วงเวลาที่ต้องการก่อนส่ง Measurement Request
                  </Text>
                </Stack>
              </CardHeader>
              <CardBody>
                <Stack as="form" spacing={4} onSubmit={handleBookingSubmit}>
                  <FormControl isRequired>
                    <FormLabel>Requester</FormLabel>
                    <Input value={form.requester} onChange={handleFormChange("requester")} />
                  </FormControl>
                  <FormControl isRequired>
                    <FormLabel>Part / Lot</FormLabel>
                    <Input value={form.part} onChange={handleFormChange("part")} />
                  </FormControl>
                  <FormControl>
                    <FormLabel>Measurement Type</FormLabel>
                    <Select value={form.type} onChange={handleFormChange("type")}>
                      <option value="Dimensional">Dimensional</option>
                      <option value="Surface Roughness">Surface Roughness</option>
                      <option value="Hardness">Hardness</option>
                      <option value="Visual">Visual Inspection</option>
                    </Select>
                  </FormControl>
                  <Grid templateColumns="repeat(2, 1fr)" gap={3}>
                    <FormControl isRequired>
                      <FormLabel>Date</FormLabel>
                      <Input type="date" value={form.date} onChange={handleFormChange("date")} />
                    </FormControl>
                    <FormControl isRequired>
                      <FormLabel>Time</FormLabel>
                      <Select value={form.time} onChange={handleFormChange("time")}>
                        {HOURS.map((slot) => (
                          <option key={slot} value={slot}>
                            {slot}
                          </option>
                        ))}
                      </Select>
                    </FormControl>
                  </Grid>
                  <FormControl>
                    <FormLabel>Notes</FormLabel>
                    <Textarea
                      rows={3}
                      value={form.notes}
                      onChange={handleFormChange("notes")}
                      placeholder="ข้อมูลเพิ่มเติม เช่น จำนวน sample, ความเร่งด่วน"
                    />
                  </FormControl>
                  <Button type="submit" colorScheme="green" size="lg" borderRadius="full">
                    จอง Slot
                  </Button>
                </Stack>
              </CardBody>
            </Card>
          </Grid>
        </Stack>
      </Container>
    </Box>
  );
};

export default MeasurementCalendar;
