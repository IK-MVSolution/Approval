import React, { useEffect, useState } from "react";
import "../../styles/formhome.css";
import nhkLogo from "../../assets/login-illustration.png";
import cleanroomIcon from "../../assets/icon-cleanroom.svg";
import internalChangeIcon from "../../assets/icon-internal-change.svg";
import prototypeIcon from "../../assets/icon-prototype.svg";
import measurementIcon from "../../assets/icon-measurement.svg";
import adhesiveIcon from "../../assets/icon-adhesive.svg";
import nozzleIcon from "../../assets/icon-nozzle.svg";
import materialIcon from "../../assets/icon-material.svg";
import adminUserIcon from "../../assets/icon-user-admin.svg";
import { Link, useNavigate } from "react-router-dom";
import NotificationBell from "../../components/NotificationBell";
import { clearAuthSession, getAuthItem, getAuthToken } from "../../utils/authStorage";
import { fetchMyFlowAccess } from "../../api/access";

const FORM_CARDS = [
  {
    key: "import-cleanroom",
    iconImage: cleanroomIcon,
    title: "Import Clean Room Flow",
    description: "ฟอร์มขออนุมัติการนำสินค้าเข้า Clean Room",
    path: "/forms/import-cleanroom",
  },
  {
    key: "internal-change",
    iconImage: internalChangeIcon,
    title: "Internal Change Approval",
    description: "ฟอร์มขออนุมัติการเปลี่ยนแปลงภายในองค์กร (ICR)",
    path: "/forms/internal-change",
  },
  {
    key: "prototype",
    iconImage: prototypeIcon,
    title: "New Prototype Flow",
    description: "ฟอร์มทดลองและสร้างต้นแบบใหม่ (Prototype Development)",
    path: "/forms/new-prototype",
  },
  {
    key: "measurement",
    iconImage: measurementIcon,
    title: "Request Measurement Data",
    description: "ฟอร์มขอข้อมูลการวัดผลหรือผลตรวจสอบจาก QA",
    path: "/forms/measurement-request",
  },
  {
    key: "adhesive",
    iconImage: adhesiveIcon,
    title: "Adhesive Flow (MFG2)",
    description: "ฟอร์มเดียวสำหรับฝากกาวเข้า Freezer และเบิกใช้งาน",
    path: "/forms/adhesive",
  },
  {
    key: "nozzle",
    iconImage: nozzleIcon,
    title: "Nozzle Flow",
    description: "Dashboard และฟอร์มรับเข้า/เบิกใช้หัวฉีดในกระบวนการผลิต",
    path: "/forms/nozzle",
  },
  {
    key: "material-withdraw",
    iconImage: materialIcon,
    title: "Program Withdraw Material Flow",
    description: "ฟอร์มเบิกวัสดุสำหรับโปรแกรมการผลิต (Material Flow)",
    path: "/forms/material-withdraw",
  },
];

function FormHome() {
  const navigate = useNavigate();
  const [userEmail, setUserEmail] = useState("");
  const [userRole, setUserRole] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [normalizedRole, setNormalizedRole] = useState("");
  const [flowAccess, setFlowAccess] = useState({});
  const [flowAccessLoaded, setFlowAccessLoaded] = useState(false);

  useEffect(() => {
    const token = getAuthToken();
    if (!token) {
      navigate("/");
      return;
    }
    const storedEmail =
      getAuthItem("email") ||
      getAuthItem("userEmail") ||
      "";
    setUserEmail(storedEmail || "");

    const storedRole =
      getAuthItem("role") ||
      (() => {
        try {
          const rawUser = getAuthItem("user");
          if (rawUser) {
            const parsed = JSON.parse(rawUser);
            if (parsed?.role) {
              return parsed.role;
            }
          }
        } catch {
          return "";
        }
        return "";
      })() ||
      "";
    setUserRole(storedRole || "");
    setNormalizedRole(
      (storedRole || "").toLowerCase().trim().replace(/\s+/g, "_")
    );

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
      storedName || (storedEmail ? storedEmail.split("@")[0] : "ผู้ใช้งาน")
    );

    try {
      const rawUser = getAuthItem("user");
      if (rawUser) {
        const parsed = JSON.parse(rawUser);
        if (parsed?.must_change_password) {
          navigate("/change-password");
          return;
        }
      }
    } catch {
      // ignore parse issues
    }

    fetchMyFlowAccess()
      .then((rows) => {
        const next = {};
        rows.forEach((row) => {
          if (row?.flowKey) {
            next[row.flowKey] = {
              canView: !!row.canView,
              canRequest: !!row.canRequest,
              canApprove: !!row.canApprove,
            };
          }
        });
        setFlowAccess(next);
        setFlowAccessLoaded(true);
      })
      .catch(() => {
        // Keep legacy behavior when backend access API is unavailable.
        setFlowAccess({});
        setFlowAccessLoaded(true);
      });
  }, [navigate]);

  const handleLogout = () => {
    clearAuthSession();
    navigate("/");
  };

  const isAdmin = userRole.toLowerCase() === "admin";
  const adminCards = isAdmin
    ? [
        {
          key: "admin-users",
          iconImage: adminUserIcon,
          title: "User Account Management",
          description: "จัดการบัญชีผู้ใช้งานและสิทธิ์ในระบบ",
          path: "/admin/flow-access-import",
          actionLabel: "Import User",
        },
      ]
    : [];
  const visibleCards = [
    ...FORM_CARDS.filter((card) => {
      const access = flowAccess[card.key];
      if (!flowAccessLoaded || !access) return true;
      return Boolean(access.canView || access.canRequest || access.canApprove);
    }),
    ...adminCards,
  ];

  return (
    <div className="formhome-container">
      <header className="formhome-header">
        <div className="header-left">
          <img src={nhkLogo} alt="NHK Logo" className="nhk-logo" />
          <h1>NHK SPRING APPROVAL SYSTEM</h1>
        </div>
        <div className="header-buttons">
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
          {userRole.toLowerCase() === "admin" && (
            <>
              <Link className="dashboard-btn secondary" to="/admin/logs">
                Audit Logs
              </Link>
            </>
          )}
          <button className="logout-btn" onClick={handleLogout}>
            Logout
          </button>
        </div>
      </header>

      <div className="form-grid">
        {visibleCards.length > 0 ? (
          visibleCards.map((card) => (
            <div key={card.key} className="form-card">
              <div className="form-icon" aria-hidden="true">
                <img src={card.iconImage} alt="" />
              </div>
              <h3>{card.title}</h3>
              <p>{card.description}</p>
              {card.externalUrl ? (
                <a className="open-btn" href={card.externalUrl}>
                  {card.actionLabel || "Open"}
                </a>
              ) : (
                <Link
                  className="open-btn"
                  to={
                    card.key === "internal-change"
                      ? resolveInternalChangePath(normalizedRole, flowAccess[card.key])
                      : card.path
                  }
                >
                  {card.actionLabel || "Open Form"}
                </Link>
              )}
            </div>
          ))
        ) : (
          <div className="formhome-empty-state">
            <h3>ยังไม่มีสิทธิ์เข้าใช้งานฟอร์ม</h3>
            <p>
              บัญชีของคุณยังไม่ได้รับสิทธิ์ใน Flow Matrix
              กรุณาติดต่อผู้ดูแลระบบเพื่อเพิ่มสิทธิ์การเข้าถึง
            </p>
            {!flowAccessLoaded && <p className="formhome-empty-hint">กำลังโหลดข้อมูลสิทธิ์...</p>}
          </div>
        )}
      </div>
    </div>
  );
}

export default FormHome;

function resolveInternalChangePath(role, access) {
  if (access) {
    if (access.canApprove && !access.canRequest) {
      return "/forms/internal-change/tasks";
    }
    if (access.canRequest) {
      return "/forms/internal-change";
    }
    if (access.canApprove) {
      return "/forms/internal-change/tasks";
    }
    if (access.canView) {
      return "/forms/internal-change";
    }
  }

  const requesterRoles = ["admin", "requester", "qa", "qa_mgr"];
  if (requesterRoles.includes(role)) {
    return "/forms/internal-change";
  }
  return "/forms/internal-change/tasks";
}
