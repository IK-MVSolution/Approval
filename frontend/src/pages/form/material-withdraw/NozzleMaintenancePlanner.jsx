import React, { useEffect, useMemo, useState } from "react";
import {
  Badge,
  Box,
  Button,
  Card,
  CardBody,
  CardHeader,
  Container,
  Divider,
  Flex,
  FormControl,
  FormLabel,
  Grid,
  GridItem,
  Heading,
  HStack,
  Icon,
  IconButton,
  Input,
  Select,
  Stack,
  Text,
  Textarea,
  useToast,
} from "@chakra-ui/react";
import { FiCheckCircle, FiClock, FiFilter, FiPlus, FiExternalLink } from "react-icons/fi";
import { useNavigate } from "react-router-dom";
import http from "../../../api/http";

const statusMeta = {
  on_track: { label: "On Track", color: "green" },
  overdue: { label: "Overdue", color: "red" },
  scheduled: { label: "Scheduled", color: "purple" },
  active: { label: "Active", color: "green" },
  paused: { label: "Paused", color: "gray" },
};

const priorityMeta = {
  high: { label: "High", color: "#ef4444" },
  medium: { label: "Medium", color: "#f97316" },
  low: { label: "Low", color: "#22c55e" },
};

const NozzleMaintenancePlanner = () => {
  const navigate = useNavigate();
  const toast = useToast();
  const [plans, setPlans] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [nozzles, setNozzles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState("all");
  const [filterLine, setFilterLine] = useState("all");
  const [planForm, setPlanForm] = useState({
    nozzleId: "",
    frequency: "every_n_days",
    everyNDays: 7,
    nextDueDate: "",
    responsible: "",
    priority: "medium",
    notes: "",
  });
  const [taskForm, setTaskForm] = useState({
    nozzleId: "",
    action: "",
    dueDate: "",
    assignedTo: "",
    notes: "",
  });

  const openNozzleFlow = (tag = "") => {
    const params = new URLSearchParams();
    params.set("tab", "update");
    if (tag) {
      params.set("nozzle", tag);
    }
    navigate(`/forms/nozzle?${params.toString()}`);
  };

  const fetchAll = async () => {
    try {
      setLoading(true);
      const [plansRes, tasksRes, nozzleRes] = await Promise.all([
        http.get("/nozzles/maintenance/plans"),
        http.get("/nozzles/maintenance/tasks"),
        http.get("/nozzles"),
      ]);
      setPlans(plansRes || []);
      setTasks(tasksRes || []);
      setNozzles(nozzleRes || []);
    } catch (error) {
      toast({
        status: "error",
        title: "โหลดข้อมูลไม่ได้",
        description: error?.message || "ไม่สามารถดึงข้อมูล Nozzle/Planner",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAll();
  }, []);

  const lines = useMemo(() => {
    return Array.from(new Set(plans.map((plan) => plan.line).filter(Boolean))).sort();
  }, [plans]);

  const filteredPlans = useMemo(() => {
    return plans.filter((plan) => {
      if (filterStatus !== "all" && plan.status && plan.status !== filterStatus) return false;
      if (filterLine !== "all" && plan.line !== filterLine) return false;
      return true;
    });
  }, [filterLine, filterStatus, plans]);

  const summary = useMemo(() => {
    const total = plans.length;
    const overdue = plans.filter((plan) => plan.status === "overdue").length;
    const highPriority = plans.filter((plan) => plan.priority === "high").length;
    const dueSoon = plans.filter((plan) => plan.status === "scheduled").length;
    return { total, overdue, highPriority, dueSoon };
  }, [plans]);

  const handleTaskChange = (field) => (event) => {
    setTaskForm((prev) => ({ ...prev, [field]: event.target.value }));
  };

  const handlePlanChange = (field) => (event) => {
    setPlanForm((prev) => ({ ...prev, [field]: event.target.value }));
  };

  const handleTaskSubmit = (event) => {
    event.preventDefault();
    if (!taskForm.nozzleId || !taskForm.action || !taskForm.dueDate) {
      toast({
        status: "warning",
        title: "กรอกข้อมูลไม่ครบ",
        description: "กรุณาระบุ Nozzle, งานที่ต้องทำ และวันที่ครบกำหนด",
      });
      return;
    }
    const payload = {
      nozzleId: taskForm.nozzleId,
      action: taskForm.action,
      dueDate: taskForm.dueDate,
      assignedTo: taskForm.assignedTo || "Unassigned",
      notes: taskForm.notes,
    };
    http
      .post("/nozzles/maintenance/tasks", payload)
      .then((created) => {
        setTasks((prev) => [...prev, created]);
        toast({
          status: "success",
          title: "สร้างงานบำรุงเรียบร้อย",
          description: `${created.nozzleTag || created.nozzleId} • ${created.action}`,
        });
        setTaskForm({
          nozzleId: "",
          action: "",
          dueDate: "",
          assignedTo: "",
          notes: "",
        });
      })
      .catch((error) => {
        toast({
          status: "error",
          title: "สร้างงานไม่สำเร็จ",
          description: error?.message || "ไม่สามารถบันทึกงานบำรุง",
        });
      });
  };

  const handlePlanSubmit = (event) => {
    event.preventDefault();
    if (!planForm.nozzleId || !planForm.frequency) {
      toast({
        status: "warning",
        title: "กรอกข้อมูลไม่ครบ",
        description: "กรุณาเลือก Nozzle และระบุความถี่",
      });
      return;
    }
    http
      .post("/nozzles/maintenance/plans", planForm)
      .then((created) => {
        setPlans((prev) => [created, ...prev]);
        toast({
          status: "success",
          title: "สร้างแผนบำรุงแล้ว",
          description: `${created.nozzleTag || created.nozzleId} • ${created.frequency || "custom"}`,
        });
        setPlanForm({
          nozzleId: "",
          frequency: "every_n_days",
          everyNDays: 7,
          nextDueDate: "",
          responsible: "",
          priority: "medium",
          notes: "",
        });
      })
      .catch((error) => {
        toast({
          status: "error",
          title: "สร้างแผนไม่สำเร็จ",
          description: error?.message || "ไม่สามารถบันทึกแผนบำรุง",
        });
      });
  };

  const handleCompleteTask = (taskId, result = "ok") => {
    http
      .patch(`/nozzles/maintenance/tasks/${taskId}`, {
        status: "done",
        result,
      })
      .then((updated) => {
        setTasks((prev) => prev.map((t) => (t.id === taskId ? updated : t)));
        toast({
          status: "success",
          title: "ปิดงานบำรุงแล้ว",
          description: `${updated.nozzleTag || updated.nozzleId} • ${updated.action} (${updated.result || "ok"})`,
        });
        fetchAll();
      })
      .catch((error) => {
        toast({
          status: "error",
          title: "ปิดงานไม่สำเร็จ",
          description: error?.message || "ไม่สามารถอัปเดตงาน",
        });
      });
  };

  return (
    <Box bg="#f5f7fb" minH="100vh" py={{ base: 8, md: 12 }} px={{ base: 4, md: 6 }}>
      <Container maxW="1280px">
        <Stack spacing={8}>
          <Stack spacing={2}>
            <Heading size="lg">Nozzle Maintenance Planner</Heading>
            <Text color="gray.600">
              วางแผนการทำความสะอาดหัวและอุปกรณ์, กำหนดความถี่ และติดตามสถานะงานบำรุง
            </Text>
          </Stack>

          <Grid templateColumns={{ base: "repeat(1, 1fr)", md: "repeat(4, 1fr)" }} gap={4}>
            <SummaryCard
              icon={FiCheckCircle}
              label="Active Plans"
              value={summary.total}
              description="จำนวนหัวที่อยู่ในตารางบำรุง"
            />
            <SummaryCard
              icon={FiClock}
              label="Overdue"
              value={summary.overdue}
              accent="#f87171"
              description="ถึงกำหนดแล้วแต่ยังไม่ทำ"
            />
            <SummaryCard
              icon={FiFilter}
              label="High Priority"
              value={summary.highPriority}
              accent="#f97316"
              description="หัวที่ต้องเฝ้าระวังพิเศษ"
            />
            <SummaryCard
              icon={FiPlus}
              label="Scheduled"
              value={summary.dueSoon}
              accent="#22c55e"
              description="งานที่ต้องทำภายใน 7 วัน"
            />
          </Grid>

          <Card borderRadius="26px" boxShadow="0 18px 55px rgba(15,23,42,0.08)">
            <CardHeader borderBottom="1px solid rgba(148,163,184,0.3)">
              <Flex justify="space-between" align="center">
                <Text fontWeight="bold">Maintenance Plans</Text>
                <HStack spacing={3}>
                  <Select
                    width="160px"
                    value={filterStatus}
                    onChange={(event) => setFilterStatus(event.target.value)}
                  >
                    <option value="all">All status</option>
                    <option value="on_track">On track</option>
                    <option value="overdue">Overdue</option>
                    <option value="scheduled">Scheduled</option>
                    <option value="active">Active</option>
                    <option value="paused">Paused</option>
                  </Select>
                  <Select
                    width="160px"
                    value={filterLine}
                    onChange={(event) => setFilterLine(event.target.value)}
                  >
                    <option value="all">All lines</option>
                    {lines.map((line) => (
                      <option key={line} value={line}>
                        {line}
                      </option>
                    ))}
                  </Select>
                </HStack>
              </Flex>
              <form onSubmit={handlePlanSubmit}>
                <Grid templateColumns={{ base: "1fr", md: "repeat(4, 1fr)" }} gap={3} mt={4}>
                  <Select
                    placeholder="เลือก Nozzle"
                    value={planForm.nozzleId}
                    onChange={handlePlanChange("nozzleId")}
                    required
                  >
                    {nozzles.map((nozzle) => (
                      <option key={nozzle.id} value={nozzle.id}>
                        {nozzle.tagNo} • {nozzle.line || "-"}
                      </option>
                    ))}
                  </Select>
                  <HStack>
                    <Select value={planForm.frequency} onChange={handlePlanChange("frequency")}>
                      <option value="every_n_days">ทุก n วัน</option>
                      <option value="weekly">รายสัปดาห์</option>
                      <option value="custom">กำหนดเอง</option>
                    </Select>
                    <Input
                      type="number"
                      min={1}
                      width="90px"
                      value={planForm.everyNDays}
                      onChange={handlePlanChange("everyNDays")}
                      placeholder="n วัน"
                    />
                  </HStack>
                  <Input
                    type="date"
                    value={planForm.nextDueDate}
                    onChange={handlePlanChange("nextDueDate")}
                  />
                  <Button colorScheme="green" type="submit">
                    เพิ่มแผน
                  </Button>
                </Grid>
              </form>
            </CardHeader>
            <CardBody>
              <Grid templateColumns={{ base: "1fr", md: "repeat(3, 1fr)" }} gap={5}>
                {!loading &&
                  filteredPlans.map((plan) => (
                    <Box
                      key={plan.id}
                      border="1px solid rgba(148,163,184,0.35)"
                      borderRadius="20px"
                      p={4}
                      bg="white"
                    >
                      <Flex justify="space-between" align="center">
                        <Stack spacing={0}>
                          <Text fontWeight="bold">{plan.nozzleTag || plan.nozzleId}</Text>
                          <Text color="gray.500">{plan.line || "-"}</Text>
                        </Stack>
                        <Badge colorScheme={statusMeta[plan.status]?.color || "gray"}>
                          {statusMeta[plan.status]?.label || plan.status || "Active"}
                        </Badge>
                      </Flex>

                      <Divider my={3} />
                      <Stack spacing={2}>
                        <Flex justify="space-between">
                          <Text color="gray.600">Schedule</Text>
                          <Text fontWeight="bold">
                            {plan.frequency === "every_n_days"
                              ? `ทุก ${plan.everyNDays || "-"} วัน`
                              : plan.frequency || "กำหนดเอง"}
                          </Text>
                        </Flex>
                        <Flex justify="space-between">
                          <Text color="gray.600">Next due</Text>
                          <Text fontWeight="bold">
                            {plan.nextDueDate ? plan.nextDueDate.slice(0, 10) : "-"}
                          </Text>
                        </Flex>
                        <Flex justify="space-between">
                          <Text color="gray.600">Responsible</Text>
                          <Text fontWeight="bold">{plan.responsible || "-"}</Text>
                        </Flex>
                        <Flex justify="space-between" align="center">
                          <Text color="gray.600">Priority</Text>
                          <Badge bg={priorityMeta[plan.priority]?.color || "#cbd5e1"} color="white">
                            {priorityMeta[plan.priority]?.label || plan.priority || "-"}
                          </Badge>
                        </Flex>
                      </Stack>

                      <Button
                        mt={3}
                        size="sm"
                        variant="outline"
                        rightIcon={<Icon as={FiExternalLink} />}
                        onClick={() => openNozzleFlow(plan.nozzleTag)}
                      >
                        เปิด Nozzle Flow
                      </Button>
                    </Box>
                  ))}
              </Grid>
            </CardBody>
          </Card>

          <Card borderRadius="26px" boxShadow="0 18px 55px rgba(15,23,42,0.08)">
            <CardHeader borderBottom="1px solid rgba(148,163,184,0.3)">
              <Flex justify="space-between" align="center">
                <Text fontWeight="bold">สร้างงานบำรุง</Text>
                <IconButton
                  aria-label="Open Nozzle Flow"
                  icon={<FiExternalLink />}
                  variant="ghost"
                  size="sm"
                  onClick={() => openNozzleFlow()}
                />
              </Flex>
            </CardHeader>
            <CardBody>
              <form onSubmit={handleTaskSubmit}>
                <Grid templateColumns={{ base: "repeat(1, 1fr)", md: "repeat(2, 1fr)" }} gap={4}>
                  <GridItem>
                    <FormControl>
                      <FormLabel>Nozzle</FormLabel>
                      <Select
                        placeholder="เลือก Nozzle"
                        value={taskForm.nozzleId}
                        onChange={(event) => setTaskForm((prev) => ({ ...prev, nozzleId: event.target.value }))}
                      >
                        {plans.map((plan) => (
                          <option key={plan.id} value={plan.nozzleId}>
                            {plan.nozzleTag || plan.nozzleId} • {plan.line || "-"}
                          </option>
                        ))}
                        {nozzles.map((nozzle) => (
                          <option key={`nz-${nozzle.id}`} value={nozzle.id}>
                            {nozzle.tagNo} • {nozzle.line || "-"}
                          </option>
                        ))}
                      </Select>
                    </FormControl>
                  </GridItem>
                  <GridItem>
                    <FormControl>
                      <FormLabel>งานที่ต้องทำ</FormLabel>
                      <Input
                        placeholder="เช่น Washing + Inspection"
                        value={taskForm.action}
                        onChange={handleTaskChange("action")}
                        required
                      />
                    </FormControl>
                  </GridItem>
                  <GridItem>
                    <FormControl>
                      <FormLabel>ครบกำหนด</FormLabel>
                      <Input type="date" value={taskForm.dueDate} onChange={handleTaskChange("dueDate")} required />
                    </FormControl>
                  </GridItem>
                  <GridItem>
                    <FormControl>
                      <FormLabel>ผู้รับผิดชอบ</FormLabel>
                      <Input placeholder="ชื่อ/แผนก" value={taskForm.assignedTo} onChange={handleTaskChange("assignedTo")} />
                    </FormControl>
                  </GridItem>
                  <GridItem colSpan={2}>
                    <FormControl>
                      <FormLabel>หมายเหตุ</FormLabel>
                      <Textarea placeholder="รายละเอียดเพิ่ม" value={taskForm.notes} onChange={handleTaskChange("notes")} />
                    </FormControl>
                  </GridItem>
                </Grid>
                <Button mt={4} colorScheme="green" type="submit">
                  บันทึกงานบำรุง
                </Button>
              </form>
            </CardBody>
          </Card>

          <Card borderRadius="26px" boxShadow="0 18px 55px rgba(15,23,42,0.08)">
            <CardHeader borderBottom="1px solid rgba(148,163,184,0.3)">
              <Flex justify="space-between" align="center">
                <Text fontWeight="bold">Maintenance Tasks</Text>
                <IconButton
                  aria-label="Refresh"
                  icon={<FiClock />}
                  variant="ghost"
                  size="sm"
                  onClick={fetchAll}
                />
              </Flex>
            </CardHeader>
            <CardBody>
              <Grid templateColumns={{ base: "repeat(1, 1fr)", md: "repeat(2, 1fr)" }} gap={4}>
                {tasks.map((task) => (
                  <Box key={task.id} p={4} border="1px solid #e2e8f0" borderRadius="18px" bg="white">
                    <Flex justify="space-between" align="center">
                      <Stack spacing={0}>
                        <Text fontWeight="bold">{task.nozzleTag || task.nozzleId}</Text>
                        <Text color="gray.500">{task.action}</Text>
                      </Stack>
                      <Badge colorScheme={task.status === "pending" ? "orange" : "green"}>{task.status}</Badge>
                    </Flex>
                    <Stack mt={3} spacing={1} color="gray.600">
                      <Text>Due: {task.dueDate ? task.dueDate.slice(0, 10) : "-"}</Text>
                      <Text>Assigned: {task.assignedTo || "-"}</Text>
                    </Stack>
                    <HStack mt={3} spacing={2}>
                      <Button
                        size="sm"
                        variant="outline"
                        rightIcon={<Icon as={FiExternalLink} />}
                        onClick={() => openNozzleFlow(task.nozzleTag)}
                      >
                        ไปที่ Nozzle Flow
                      </Button>
                      {task.status !== "done" && (
                        <>
                          <Button size="sm" colorScheme="green" onClick={() => handleCompleteTask(task.id, "ok")}>
                            ปิดงาน (ผ่าน)
                          </Button>
                          <Button
                            size="sm"
                            colorScheme="red"
                            variant="outline"
                            onClick={() => handleCompleteTask(task.id, "ng")}
                          >
                            ไม่ผ่าน
                          </Button>
                        </>
                      )}
                    </HStack>
                  </Box>
                ))}
              </Grid>
            </CardBody>
          </Card>
        </Stack>
      </Container>
    </Box>
  );
};

const SummaryCard = ({ icon, label, value, description, accent }) => {
  return (
    <Card borderRadius="20px" boxShadow="0 12px 35px rgba(15,23,42,0.08)" bg="white">
      <CardBody>
        <Flex align="center" gap={3}>
          <IconButton aria-label={label} icon={<Icon as={icon} />} size="sm" colorScheme="gray" variant="ghost" />
          <Box>
            <Text fontSize="sm" color="gray.600">
              {label}
            </Text>
            <Text fontSize="2xl" fontWeight="700" color={accent || "#0f172a"}>
              {value}
            </Text>
            <Text fontSize="sm" color="gray.500">
              {description}
            </Text>
          </Box>
        </Flex>
      </CardBody>
    </Card>
  );
};

export default NozzleMaintenancePlanner;
