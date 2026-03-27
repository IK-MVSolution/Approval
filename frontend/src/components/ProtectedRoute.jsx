import React, { useEffect, useRef, useState } from "react";
import { Navigate } from "react-router-dom";
import { useToast } from "@chakra-ui/react";
import { getAuthItem, getAuthToken } from "../utils/authStorage";
import { checkFlowAccess } from "../api/access";
import { getStoredImportPartRoleTokens } from "../utils/importPartRoles";

const ProtectedRoute = ({
  allowedRoles = [],
  flowKey = null,
  requiredFlowAction = "view",
  allowDerivedRoles = false,
  children,
}) => {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [authorized, setAuthorized] = useState(false);
  const [redirect, setRedirect] = useState(null);
  const hasNotifiedRef = useRef(false);

  useEffect(() => {
    let cancelled = false;

    const run = async () => {
      const token = getAuthToken();
      const rawRole = getAuthItem("role") || "";
      const role = rawRole.toLowerCase().trim().replace(/\s+/g, "_");
      const roleTokens = allowDerivedRoles ? new Set(getStoredImportPartRoleTokens()) : new Set([role]);
      let mustChangePassword = false;
      try {
        const rawUser = getAuthItem("user");
        if (rawUser) {
          const parsedUser = JSON.parse(rawUser);
          mustChangePassword = Boolean(parsedUser?.must_change_password);
        }
      } catch {
        mustChangePassword = false;
      }

      const notify = (options) => {
        if (hasNotifiedRef.current) return;
        toast(options);
        hasNotifiedRef.current = true;
      };

      if (!token) {
        try {
          const currentPath = window.location.pathname + window.location.search + window.location.hash;
          if (currentPath && currentPath !== "/") {
            localStorage.setItem("redirectAfterLogin", currentPath);
          }
        } catch (error) {
          console.warn("Cannot store redirect path", error);
        }
        notify({
          title: "Please sign in",
          description: "We could not find an active session. Please log in again.",
          status: "warning",
          duration: 4000,
          isClosable: true,
        });
        setRedirect("/");
        setLoading(false);
        return;
      }

      const currentPath = window.location.pathname || "";
      if (mustChangePassword && currentPath !== "/change-password") {
        setRedirect("/change-password");
        setLoading(false);
        return;
      }

      const matchesAllowedRole =
        allowedRoles.length === 0 ||
        allowedRoles.some((allowedRole) => roleTokens.has(String(allowedRole || "").toLowerCase().trim().replace(/\s+/g, "_")));

      if (matchesAllowedRole) {
        setAuthorized(true);
        setLoading(false);
        return;
      }

      if (flowKey) {
        try {
          const res = await checkFlowAccess(flowKey);
          if (cancelled) return;
          const canAccessByFlow =
            requiredFlowAction === "request"
              ? Boolean(res?.canRequest)
              : requiredFlowAction === "approve"
                ? Boolean(res?.canApprove)
                : Boolean(res?.canView || res?.canRequest || res?.canApprove);
          if (canAccessByFlow) {
            setAuthorized(true);
            setLoading(false);
            return;
          }
        } catch (err) {
          if (cancelled) return;
          console.warn("Flow access check failed", err);
        }
      }

      notify({
        title: "Access denied",
        description: "Your role does not have permission to use this page.",
        status: "error",
        duration: 4000,
        isClosable: true,
      });
      setRedirect("/home");
      setLoading(false);
    };

    run();
    return () => { cancelled = true; };
  }, [allowDerivedRoles, allowedRoles, flowKey, requiredFlowAction, toast]);

  if (loading) return null;
  if (redirect) return <Navigate to={redirect} replace />;
  return authorized ? children : null;
};

export default ProtectedRoute;
