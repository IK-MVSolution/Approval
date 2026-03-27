/* eslint-disable react-refresh/only-export-components */
import React, { Suspense } from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter, Routes, Route, Navigate, useParams } from "react-router-dom";
import { ChakraProvider, extendTheme, CSSReset, Spinner, Center } from "@chakra-ui/react";
import "./index.css";

import ProtectedRoute from "./components/ProtectedRoute.jsx";

const PageLoader = () => (
  <Center h="100vh"><Spinner size="xl" color="nhk.red" thickness="4px" /></Center>
);

const InternalChangeRedirectToEdit = () => {
  const { id } = useParams();
  return <Navigate to={`/forms/internal-change/${id}/edit`} replace />;
};

const Login = React.lazy(() => import("./pages/auth/Login.jsx"));
const FirstLoginChangePassword = React.lazy(() => import("./pages/auth/FirstLoginChangePassword.jsx"));
const ForgotPassword = React.lazy(() => import("./pages/auth/ForgotPassword.jsx"));
const ResetPassword = React.lazy(() => import("./pages/auth/ResetPassword.jsx"));
const SettingsPage = React.lazy(() => import("./pages/account/Settings.jsx"));
const FormHome = React.lazy(() => import("./pages/home/FormHome.jsx"));

const ImportCleanroomPortal = React.lazy(() => import("./pages/form/import-cleanroom/ImportCleanroomPortal.jsx"));
const ImportPartForm = React.lazy(() => import("./pages/form/import-cleanroom/ImportPartForm.jsx"));
const FormReview = React.lazy(() => import("./pages/form/import-cleanroom/FromReview.jsx"));
const ImportApprovalList = React.lazy(() => import("./pages/form/import-cleanroom/ImportApprovalList.jsx"));
const ImportMyRequests = React.lazy(() => import("./pages/form/import-cleanroom/ImportMyRequests.jsx"));
const QAReviewList = React.lazy(() => import("./pages/form/import-cleanroom/QAReviewList.jsx"));
const QAReviewForm = React.lazy(() => import("./pages/form/import-cleanroom/QAReviewForm.jsx"));

const AdhesivePortal = React.lazy(() => import("./pages/form/adhesive/AdhesivePortal.jsx"));

const ChangeRequestList = React.lazy(() => import("./pages/form/internal-change/ChangeRequestList.jsx"));
const InternalChangeRequesterForm = React.lazy(() => import("./pages/form/internal-change/RequesterForm.jsx"));
const InternalChangeApproverInbox = React.lazy(() => import("./pages/form/internal-change/ApproverInbox.jsx"));
const SummaryDashboard = React.lazy(() => import("./pages/form/internal-change/SummaryDashboard.jsx"));
const FollowupBoard = React.lazy(() => import("./pages/form/internal-change/FollowupBoard.jsx"));
const InternalChangeAdminConsole = React.lazy(() => import("./pages/form/internal-change/AdminConsole.jsx"));

const RequestForm = React.lazy(() => import("./pages/form/material-withdraw/RequestForm.tsx"));
const ReturnForm = React.lazy(() => import("./pages/form/material-withdraw/ReturnForm.tsx"));
const TransferForm = React.lazy(() => import("./pages/form/material-withdraw/TransferForm.tsx"));
const ProgramWithdrawMenu = React.lazy(() => import("./pages/form/material-withdraw/ProgramWithdrawMenu.jsx"));
const MaterialWithdrawPortal = React.lazy(() => import("./pages/form/material-withdraw/MaterialWithdrawPortal.jsx"));
const ProgramWithdrawReport = React.lazy(() => import("./pages/form/material-withdraw/ProgramWithdrawReport.tsx"));
const ProgramWithdrawList = React.lazy(() => import("./pages/form/material-withdraw/ProgramWithdrawList.tsx"));
const ProgramWithdrawStoreQueue = React.lazy(() => import("./pages/form/material-withdraw/ProgramWithdrawStoreQueue.tsx"));
const ProgramWithdrawNotifications = React.lazy(() => import("./pages/form/material-withdraw/ProgramWithdrawNotifications.tsx"));
const MeasurementPortal = React.lazy(() =>
  import("./pages/form/measurement-request/RequestMeasurementForm.jsx").then((module) => ({
    default: module.MeasurementPortal,
  }))
);
const RequestMeasurementForm = React.lazy(() => import("./pages/form/measurement-request/RequestMeasurementForm.jsx"));

const PrototypeFormPage = React.lazy(() => import("./pages/form/new-prototype/PrototypeFormPage.jsx"));
const PrototypePortal = React.lazy(() =>
  import("./pages/form/new-prototype/PrototypeDashboard.jsx").then((module) => ({
    default: module.PrototypePortal,
  }))
);
const PrototypeReviewPage = React.lazy(() => import("./pages/form/new-prototype/PrototypeReviewPage.jsx"));

const NozzleFlowPage = React.lazy(() => import("./pages/form/nozzle-request/NozzleFlowPage.jsx"));
const AdminAuditLog = React.lazy(() => import("./pages/admin/AdminAuditLog.jsx"));
const FlowAccessImport = React.lazy(() => import("./pages/admin/FlowAccessImport.jsx"));
const ManualUserAccessCreate = React.lazy(() => import("./pages/admin/ManualUserAccessCreate.jsx"));

const nozzleAllowedRoles = ["admin", "operator", "line_leader", "requester", "store", "tp_line"];

const prototypeAllowedRoles = [
  "admin",
  "requester",
  "ifc_manager",
  "ifc_coordinator",
  "mfg1_manager",
  "mfg1_coordinator",
  "mfg2_manager",
  "mfg2_coordinator",
  "eng1_manager",
  "eng1_coordinator",
  "eng2_manager",
  "eng2_coordinator",
  "qa_manager",
  "qa_coordinator",
  "qa_section_manager",
  "qa_section_coordinator",
  "qa_mgr",
  "qe_manager",
  "qe_coordinator",
  "dev_manager",
  "dev_coordinator",
  "mca_manager",
  "mca_coordinator",
  "pos_manager",
  "pos_coordinator",
  "she_manager",
  "she_coordinator",
];

const measurementAllowedRoles = [
  "admin",
  "requester",
  "qa",
  "qa_staff",
  "qa_head",
  "qa_manager",
  "qa_mgr",
  "tp_line",
  "store",
];

const nhkTheme = extendTheme({
  styles: {
    global: {
      "html, body": {
        bg: "#F8FAFC",
        color: "#1E293B",
        fontFamily: "Poppins, sans-serif",
        lineHeight: "1.6",
        margin: 0,
        padding: 0,
      },
      a: {
        color: "#E53935",
        _hover: { color: "#C62828" },
      },
      button: {
        borderRadius: "10px",
      },
    },
  },
  colors: {
    nhk: {
      red: "#E53935",
      green: "#007A53",
      lightgreen: "#E8F5E9",
      gray: "#CBD5E1",
      blue: "#004080",
    },
  },
});

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <ChakraProvider theme={nhkTheme}>
      <CSSReset />
      <BrowserRouter>
        <Suspense fallback={<PageLoader />}>
        <Routes>
          {/* Authentication */}
          <Route path="/" element={<Login />} />
          <Route path="/change-password" element={<FirstLoginChangePassword />} />
          <Route
            path="/settings"
            element={
              <ProtectedRoute>
                <SettingsPage />
              </ProtectedRoute>
            }
          />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />

          {/* Dashboard */}
          <Route path="/home" element={<FormHome />} />
          <Route path="/dashboard" element={<Navigate to="/home" replace />} />

          {/* Cleanroom Import Form */}
          <Route path="/forms/import-cleanroom" element={<ImportCleanroomPortal />} />
          <Route path="/forms/import-cleanroom/request" element={<ImportPartForm />} />
          <Route
            path="/forms/import-cleanroom/from-review/:id"
            element={
              <ProtectedRoute
                allowedRoles={["chief", "manager", "qa", "qa_staff", "qa_head", "qa_section_manager", "qa_mgr", "qa_manager", "admin", "requester"]}
                allowDerivedRoles
              >
                <FormReview />
              </ProtectedRoute>
            }
          />
          <Route
            path="/forms/import-cleanroom/my-requests"
            element={
              <ProtectedRoute
                allowedRoles={["admin", "requester", "chief", "manager", "qa", "qa_staff", "qa_head", "qa_section_manager", "qa_mgr", "qa_manager"]}
                allowDerivedRoles
              >
                <ImportMyRequests />
              </ProtectedRoute>
            }
          />
          <Route
            path="/forms/import-cleanroom/approval-list"
            element={
              <ProtectedRoute
                allowedRoles={["admin", "chief", "manager", "qa", "qa_staff", "qa_head", "qa_section_manager", "qa_mgr", "qa_manager"]}
                allowDerivedRoles
              >
                <ImportApprovalList />
              </ProtectedRoute>
            }
          />

          {/* Internal Change Request */}
          <Route
            path="/forms/internal-change"
            element={
              <ProtectedRoute allowedRoles={["admin"]} flowKey="internal-change" requiredFlowAction="view">
                <ChangeRequestList />
              </ProtectedRoute>
            }
          />
          <Route
            path="/forms/internal-change/new"
            element={
              <ProtectedRoute allowedRoles={["admin"]} flowKey="internal-change" requiredFlowAction="request">
                <InternalChangeRequesterForm />
              </ProtectedRoute>
            }
          />
          <Route
            path="/forms/internal-change/:id/edit"
            element={
              <ProtectedRoute allowedRoles={["admin"]} flowKey="internal-change" requiredFlowAction="view">
                <InternalChangeRequesterForm />
              </ProtectedRoute>
            }
          />
          <Route
            path="/forms/internal-change/:id"
            element={
              <ProtectedRoute allowedRoles={["admin"]} flowKey="internal-change" requiredFlowAction="view">
                <InternalChangeRedirectToEdit />
              </ProtectedRoute>
            }
          />
          <Route
            path="/forms/internal-change/tasks"
            element={
              <ProtectedRoute
                allowedRoles={["admin"]}
                flowKey="internal-change"
                requiredFlowAction="approve"
              >
                <InternalChangeApproverInbox />
              </ProtectedRoute>
            }
          />
          <Route
            path="/forms/internal-change/summary"
            element={
              <ProtectedRoute allowedRoles={["admin"]} flowKey="internal-change" requiredFlowAction="view">
                <SummaryDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/forms/internal-change/followups"
            element={
              <ProtectedRoute allowedRoles={["admin"]} flowKey="internal-change" requiredFlowAction="view">
                <FollowupBoard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/forms/internal-change/admin"
            element={
              <ProtectedRoute allowedRoles={["admin"]}>
                <InternalChangeAdminConsole />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/logs"
            element={
              <ProtectedRoute allowedRoles={["admin"]}>
                <AdminAuditLog />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/flow-access-import"
            element={
              <ProtectedRoute allowedRoles={["admin"]}>
                <FlowAccessImport />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/flow-access-user-new"
            element={
              <ProtectedRoute allowedRoles={["admin"]}>
                <ManualUserAccessCreate />
              </ProtectedRoute>
            }
          />

          {/* QA Review */}
          <Route
            path="/qa-review"
            element={
              <ProtectedRoute
                allowedRoles={[
                  "chief",
                  "manager",
                  "qa",
                  "qa_staff",
                  "qa_head",
                  "qa_section_manager",
                  "qa_mgr",
                  "qa_manager",
                  "adm_manager",
                  "pqs_manager",
                  "mfg1_manager",
                  "mfg2_manager",
                  "eng1_manager",
                  "eng2_manager",
                  "qe_manager",
                  "dev_manager",
                  "mca_manager",
                  "pos_manager",
                  "she_manager",
                  "admin",
                  "requester",
                ]}
                allowDerivedRoles
              >
                <QAReviewList />
              </ProtectedRoute>
            }
          />
          <Route
            path="/qa-review/:id"
            element={
              <ProtectedRoute
                allowedRoles={[
                  "chief",
                  "manager",
                  "qa",
                  "qa_staff",
                  "qa_head",
                  "qa_section_manager",
                  "qa_mgr",
                  "qa_manager",
                  "adm_manager",
                  "pqs_manager",
                  "mfg1_manager",
                  "mfg2_manager",
                  "eng1_manager",
                  "eng2_manager",
                  "qe_manager",
                  "dev_manager",
                  "mca_manager",
                  "pos_manager",
                  "she_manager",
                  "admin",
                  "requester",
                ]}
                allowDerivedRoles
              >
                <QAReviewForm />
              </ProtectedRoute>
            }
          />

          {/* Adhesive Usage Form */}
          <Route
            path="/forms/adhesive-usage"
            element={
              <ProtectedRoute allowedRoles={["operator", "line_leader", "admin", "requester", "store"]} flowKey="adhesive">
                <Navigate to="/forms/adhesive?tab=withdraw" replace />
              </ProtectedRoute>
            }
          />
          <Route
            path="/forms/adhesive-deposit"
            element={
              <ProtectedRoute allowedRoles={["operator", "line_leader", "admin", "requester", "store"]} flowKey="adhesive">
                <Navigate to="/forms/adhesive?tab=deposit" replace />
              </ProtectedRoute>
            }
          />
          <Route
            path="/forms/adhesive"
            element={
              <ProtectedRoute allowedRoles={["operator", "line_leader", "admin", "requester", "store"]} flowKey="adhesive">
                <AdhesivePortal />
              </ProtectedRoute>
            }
          />
          {/* Nozzle Flow */}
          <Route
            path="/forms/nozzle"
            element={
              <ProtectedRoute allowedRoles={nozzleAllowedRoles}>
                <NozzleFlowPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/forms/nozzle-flow"
            element={
              <ProtectedRoute allowedRoles={nozzleAllowedRoles}>
                <Navigate to="/forms/nozzle?tab=receive" replace />
              </ProtectedRoute>
            }
          />

          {/* New Prototype Flow */}
          <Route
            path="/forms/new-prototype"
            element={
              <ProtectedRoute allowedRoles={prototypeAllowedRoles} flowKey="prototype">
                <PrototypePortal />
              </ProtectedRoute>
            }
          />
          <Route
            path="/forms/new-prototype/new"
            element={
              <ProtectedRoute allowedRoles={prototypeAllowedRoles} flowKey="prototype">
                <PrototypeFormPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/forms/new-prototype/:id"
            element={
              <ProtectedRoute allowedRoles={prototypeAllowedRoles} flowKey="prototype">
                <PrototypeFormPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/forms/new-prototype/dashboard"
            element={
              <ProtectedRoute allowedRoles={prototypeAllowedRoles} flowKey="prototype">
                <Navigate to="/forms/new-prototype" replace />
              </ProtectedRoute>
            }
          />
          <Route
            path="/forms/new-prototype/review/:id"
            element={
              <ProtectedRoute allowedRoles={prototypeAllowedRoles} flowKey="prototype">
                <PrototypeReviewPage />
              </ProtectedRoute>
            }
          />

          {/* Program Withdraw Material Flow */}
          <Route
            path="/form/request"
            element={
              <ProtectedRoute allowedRoles={["admin", "operator", "line_leader", "requester", "store"]}>
                <RequestForm />
              </ProtectedRoute>
            }
          />
          <Route
            path="/forms/measurement-request"
            element={
              <ProtectedRoute allowedRoles={measurementAllowedRoles}>
                <MeasurementPortal />
              </ProtectedRoute>
            }
          />
          <Route
            path="/forms/measurement-request/form"
            element={
              <ProtectedRoute allowedRoles={measurementAllowedRoles}>
                <RequestMeasurementForm />
              </ProtectedRoute>
            }
          />
          <Route
            path="/forms/measurement-request/calendar"
            element={
              <ProtectedRoute allowedRoles={measurementAllowedRoles}>
                <Navigate to="/forms/measurement-request" replace />
              </ProtectedRoute>
            }
          />
          <Route
            path="/form/return"
            element={
              <ProtectedRoute allowedRoles={["admin", "operator", "line_leader", "requester", "store"]}>
                <ReturnForm />
              </ProtectedRoute>
            }
          />
          <Route
            path="/form/transfer"
            element={
              <ProtectedRoute allowedRoles={["admin", "operator", "line_leader", "requester", "store"]}>
                <TransferForm />
              </ProtectedRoute>
            }
          />
          <Route
            path="/forms/material-withdraw"
            element={
              <ProtectedRoute allowedRoles={["admin", "operator", "line_leader", "requester", "store"]} flowKey="material-withdraw">
                <MaterialWithdrawPortal />
              </ProtectedRoute>
            }
          />
          <Route
            path="/forms/material-withdraw/menu"
            element={
              <ProtectedRoute allowedRoles={["admin", "operator", "line_leader", "requester", "store"]} flowKey="material-withdraw">
                <ProgramWithdrawMenu />
              </ProtectedRoute>
            }
          />
          <Route
            path="/forms/material-withdraw/report"
            element={
              <ProtectedRoute allowedRoles={["admin", "operator", "line_leader", "requester", "store"]} flowKey="material-withdraw">
                <ProgramWithdrawReport />
              </ProtectedRoute>
            }
          />
          <Route
            path="/forms/material-withdraw/list"
            element={
              <ProtectedRoute allowedRoles={["admin", "operator", "line_leader", "requester", "store"]} flowKey="material-withdraw">
                <ProgramWithdrawList />
              </ProtectedRoute>
            }
          />
          <Route
            path="/forms/material-withdraw/store"
            element={
              <ProtectedRoute allowedRoles={["admin", "store"]}>
                <ProgramWithdrawStoreQueue />
              </ProtectedRoute>
            }
          />
          <Route
            path="/forms/material-withdraw/notifications"
            element={
              <ProtectedRoute allowedRoles={["admin", "operator", "line_leader", "requester", "store"]} flowKey="material-withdraw">
                <ProgramWithdrawNotifications />
              </ProtectedRoute>
            }
          />
        </Routes>
        </Suspense>
      </BrowserRouter>
    </ChakraProvider>
  </React.StrictMode>
);
