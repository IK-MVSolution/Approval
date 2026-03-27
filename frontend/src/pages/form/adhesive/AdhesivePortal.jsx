import React, { useMemo } from "react";
import "../../../styles/formhome.css";
import nhkLogo from "../../../assets/login-illustration.png";
import { Link, useSearchParams } from "react-router-dom";
import NotificationBell from "../../../components/NotificationBell";
import { getAuthItem } from "../../../utils/authStorage";
import { quickCardsByFlow } from "../../dashboard/dashboardConstants";
import AdhesiveSection from "../../dashboard/components/AdhesiveSection";
import SectionErrorBoundary from "../../dashboard/components/SectionErrorBoundary";
import AdhesiveFlow from "./AdhesiveFlow.jsx";

const FLOW_TAB_KEYS = new Set(["deposit", "withdraw", "update"]);

const AdhesivePortal = () => {
  const [searchParams] = useSearchParams();
  const activeTab = String(searchParams.get("tab") || "").trim().toLowerCase();

  const userEmail = useMemo(() => {
    const storedUser = getAuthItem("user");
    if (storedUser) {
      try {
        const parsed = JSON.parse(storedUser);
        if (parsed?.email) return parsed.email;
      } catch {
        // ignore parse issues
      }
    }
    return getAuthItem("email") || getAuthItem("userEmail") || "";
  }, []);

  const displayName = useMemo(() => {
    const explicitName = getAuthItem("name");
    if (explicitName) return explicitName;
    const storedUser = getAuthItem("user");
    if (storedUser) {
      try {
        const parsed = JSON.parse(storedUser);
        if (parsed?.name) return parsed.name;
      } catch {
        // ignore parse issues
      }
    }
    return userEmail ? userEmail.split("@")[0] : "ผู้ใช้งาน";
  }, [userEmail]);

  if (FLOW_TAB_KEYS.has(activeTab)) {
    return <AdhesiveFlow initialTab={activeTab} />;
  }

  const quickCards = quickCardsByFlow.adhesive || [];

  return (
    <div className="formhome-container">
      <header className="formhome-header">
        <div className="header-left">
          <img src={nhkLogo} alt="NHK Logo" className="nhk-logo" />
          <h1>ADHESIVE FLOW DASHBOARD</h1>
        </div>
        <div className="header-buttons">
          <div className="welcome-bubble">
            <div className="welcome-text">
              <p className="welcome-title">สวัสดีครับ</p>
              <p className="welcome-name">{displayName || "เพื่อน NHK"}</p>
            </div>
          </div>
          <NotificationBell userEmail={userEmail} />
          <Link className="dashboard-btn" to="/home">
            Back to Home
          </Link>
        </div>
      </header>

      <div className="form-grid" style={{ marginBottom: "28px" }}>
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
                  if (!card.scrollToId) return;
                  window.setTimeout(() => {
                    const target = document.getElementById(card.scrollToId);
                    target?.scrollIntoView({ behavior: "smooth", block: "start" });
                  }, 50);
                }}
              >
                {card.cta}
              </button>
            )}
          </div>
        ))}
      </div>

      <SectionErrorBoundary sectionName="Adhesive Flow Dashboard">
        <AdhesiveSection isActive />
      </SectionErrorBoundary>
    </div>
  );
};

export default AdhesivePortal;
