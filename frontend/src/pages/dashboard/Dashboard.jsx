import React, { useEffect, useMemo, useState } from "react";
import "../../styles/formhome.css";
import nhkLogo from "../../assets/login-illustration.png";
import { Link, useNavigate } from "react-router-dom";
import NotificationBell from "../../components/NotificationBell";
import { FLOW_TABS, quickCardsByFlow } from "./dashboardConstants";
import CleanroomSection from "./components/CleanroomSection";
import SectionErrorBoundary from "./components/SectionErrorBoundary";
import PrototypeSection from "./components/PrototypeSection";
import MaterialSection from "./components/MaterialSection";
import NozzleSection from "./components/NozzleSection";
import AdhesiveSection from "./components/AdhesiveSection";
import InternalChangeSection from "./components/InternalChangeSection";
import MeasurementSection from "./components/MeasurementSection";
import { getAuthItem } from "../../utils/authStorage";
import { fetchMyFlowAccess } from "../../api/access";

const DEFAULT_FLOW_KEY = "dashboard:activeFlow";
const TAB_TO_FLOW_KEY = {
  cleanroom: "import-cleanroom",
  material: "material-withdraw",
  adhesive: "adhesive",
  prototype: "prototype",
  measurement: "measurement",
  internalChange: "internal-change",
  nozzle: "nozzle",
};

const Dashboard = () => {
  const navigate = useNavigate();
  const [activeFlow, setActiveFlow] = useState(() => {
    if (typeof window === "undefined") return FLOW_TABS[0].id;
    const cached = window.localStorage.getItem(DEFAULT_FLOW_KEY);
    if (cached && FLOW_TABS.some((tab) => tab.id === cached)) {
      return cached;
    }
    return FLOW_TABS[0].id;
  });
  const [userEmail, setUserEmail] = useState("");
  const [userRole, setUserRole] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [flowAccessMap, setFlowAccessMap] = useState({});

  useEffect(() => {
    if (typeof window === "undefined") return;

    let resolvedEmail = "";
    let resolvedRole = "";

    const storedUser = getAuthItem("user");
    if (storedUser) {
      try {
        const parsed = JSON.parse(storedUser);
        if (parsed) {
          if (parsed?.must_change_password) {
            navigate("/change-password");
            return;
          }
          if (typeof parsed.email === "string" && parsed.email) {
            resolvedEmail = parsed.email;
          }
          if (typeof parsed.role === "string" && parsed.role) {
            resolvedRole = parsed.role;
          }
        }
      } catch (error) {
        console.warn("Failed to parse stored user", error);
      }
    }

    if (!resolvedEmail) {
      const fallbackEmail =
        getAuthItem("email") ||
        getAuthItem("userEmail");
      if (fallbackEmail && typeof fallbackEmail === "string") {
        resolvedEmail = fallbackEmail;
      }
    }

    if (!resolvedRole) {
      const legacyRole = getAuthItem("role");
      if (legacyRole && typeof legacyRole === "string") {
        resolvedRole = legacyRole;
      }
    }

    setUserEmail(resolvedEmail);
    setUserRole(resolvedRole);

    const storedName =
      getAuthItem("name") ||
      (() => {
        try {
          const rawUser = getAuthItem("user");
          if (rawUser) {
            const parsed = JSON.parse(rawUser);
            if (parsed?.name) {
              return parsed.name;
            }
          }
        } catch {
          return "";
        }
        return "";
      })() ||
      "";
    setDisplayName(
      storedName || (resolvedEmail ? resolvedEmail.split("@")[0] : "ผู้ใช้งาน")
    );
  }, [navigate]);

  useEffect(() => {
    fetchMyFlowAccess()
      .then((rows) => {
        const next = {};
        rows.forEach((row) => {
          if (row?.flowKey) next[row.flowKey] = !!row.canView;
        });
        setFlowAccessMap(next);
      })
      .catch(() => {
        setFlowAccessMap({});
      });
  }, []);

  const visibleTabs = useMemo(
    () =>
      FLOW_TABS.filter((tab) => {
        const flowKey = TAB_TO_FLOW_KEY[tab.id];
        if (!flowKey) return true;
        return flowAccessMap[flowKey] !== false;
      }),
    [flowAccessMap]
  );

  useEffect(() => {
    if (!visibleTabs.some((tab) => tab.id === activeFlow)) {
      const fallback = visibleTabs[0]?.id;
      if (fallback) {
        setActiveFlow(fallback);
        if (typeof window !== "undefined") {
          window.localStorage.setItem(DEFAULT_FLOW_KEY, fallback);
        }
      }
    }
  }, [activeFlow, visibleTabs]);

  const normalizedRole = useMemo(
    () => (userRole || "").toLowerCase().trim().replace(/\s+/g, "_"),
    [userRole]
  );

  const quickCards = useMemo(() => {
    const cards = quickCardsByFlow[activeFlow] || [];
    return cards.filter((card) => {
      if (!card.allowedRoles || card.allowedRoles.length === 0) {
        return true;
      }
      if (normalizedRole === "admin") {
        return true;
      }
      return card.allowedRoles.includes(normalizedRole);
    });
  }, [activeFlow, normalizedRole]);

  return (
    <div className="formhome-container">
      <header className="formhome-header">
        <div className="header-left">
          <img src={nhkLogo} alt="NHK Logo" className="nhk-logo" />
          <h1>NHK SPRING DASHBOARD</h1>
        </div>
        <div className="header-right">
          <div className="welcome-bubble">
            <div className="welcome-text">
              <p className="welcome-title">สวัสดีครับ</p>
              <p className="welcome-name">{displayName || "เพื่อน NHK"}</p>
            </div>
          </div>
          <NotificationBell userEmail={userEmail} />
          <Link className="settings-icon-btn" to="/settings" aria-label="Settings" title="Settings">
            ⚙️
          </Link>
          <Link className="dashboard-btn" to="/home">
            Back to Home
          </Link>
        </div>
      </header>

      <div className="flow-tabs">
        {visibleTabs.map((tab) => (
          <button
            key={tab.id}
            className={`flow-tab ${activeFlow === tab.id ? "active" : ""}`}
            onClick={() => {
              setActiveFlow(tab.id);
              if (typeof window !== "undefined") {
                window.localStorage.setItem(DEFAULT_FLOW_KEY, tab.id);
              }
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {quickCards.length > 0 && (
        <div className="form-grid">
          {quickCards.map((card) => (
            <div key={card.title} className="form-card">
              <div className="stat-icon">
                {card.iconImage ? (
                  <img src={card.iconImage} alt="" />
                ) : (
                  <span role="img" aria-hidden="true">
                    {card.icon}
                  </span>
                )}
              </div>
              <h3>{card.title}</h3>
              <p>{card.description}</p>
              {typeof card.path === "string" && card.path.trim() ? (
                <Link className="open-btn" to={card.path}>
                  {card.cta}
                </Link>
              ) : (
                <button
                  className="open-btn"
                  type="button"
                  onClick={() => {
                    if (card.scrollToId) {
                      window.setTimeout(() => {
                        const target = document.getElementById(card.scrollToId);
                        if (target) {
                          target.scrollIntoView({ behavior: "smooth", block: "start" });
                        }
                      }, 50);
                    }
                  }}
                >
                  {card.cta}
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      <SectionErrorBoundary sectionName="Clean Room Flow">
        <CleanroomSection isActive={activeFlow === "cleanroom"} />
      </SectionErrorBoundary>
      <SectionErrorBoundary sectionName="Prototype Flow">
        <PrototypeSection isActive={activeFlow === "prototype"} />
      </SectionErrorBoundary>
      <SectionErrorBoundary sectionName="Material Withdraw Flow">
        <MaterialSection isActive={activeFlow === "material"} />
      </SectionErrorBoundary>
      <SectionErrorBoundary sectionName="Nozzle Flow">
        <NozzleSection isActive={activeFlow === "nozzle"} />
      </SectionErrorBoundary>
      <SectionErrorBoundary sectionName="Adhesive Flow">
        <AdhesiveSection isActive={activeFlow === "adhesive"} />
      </SectionErrorBoundary>
      <SectionErrorBoundary sectionName="Internal Change Flow">
        <InternalChangeSection isActive={activeFlow === "internalChange"} />
      </SectionErrorBoundary>
      <SectionErrorBoundary sectionName="Measurement Flow">
        <MeasurementSection
          isActive={activeFlow === "measurement"}
          userRole={userRole}
        />
      </SectionErrorBoundary>
    </div>
  );
};

export default Dashboard;
