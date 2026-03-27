import "../../styles/auth.css";
import loginImg from "../../assets/login-illustration.png";
import microsoftIcon from "../../assets/microsoft.svg";
import { useNavigate } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import { API_BASE_URL } from "../../api/http";
import { msalInstance, loginRequest, ssoEnabled } from "../../auth/msalClient";
import { setAuthSession } from "../../utils/authStorage";

/** เปิดเป็น true เมื่อลูกค้าพร้อมใช้ Microsoft SSO */
const ENABLE_MICROSOFT_SSO = false;

function Login() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSsoLoading, setIsSsoLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [passwordDisplay, setPasswordDisplay] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const passwordRevealTimer = useRef(null);
  const passwordRevealDelayMs = 600;

  useEffect(() => {
    return () => {
      if (passwordRevealTimer.current) {
        clearTimeout(passwordRevealTimer.current);
      }
    };
  }, []);

  const maskPassword = (value) => "•".repeat(value.length);

  const maskPasswordRevealLast = (value) => {
    if (!value) return "";
    if (value.length === 1) return value;
    return `${"•".repeat(value.length - 1)}${value.slice(-1)}`;
  };

  const schedulePasswordMask = (value) => {
    if (passwordRevealTimer.current) {
      clearTimeout(passwordRevealTimer.current);
    }

    if (!value) {
      setPasswordDisplay("");
      return;
    }

    setPasswordDisplay(maskPasswordRevealLast(value));
    passwordRevealTimer.current = setTimeout(() => {
      setPasswordDisplay(maskPassword(value));
    }, passwordRevealDelayMs);
  };

  const handlePasswordBlur = () => {
    if (passwordRevealTimer.current) {
      clearTimeout(passwordRevealTimer.current);
    }
    setPasswordDisplay(maskPassword(password));
  };

  const handlePasswordChange = (event) => {
    const nativeEvent = event.nativeEvent || {};
    const inputType = nativeEvent.inputType || "";
    const data = nativeEvent.data ?? "";
    const nextDisplayLength = event.target.value.length;
    const prevLength = password.length;
    let nextPassword = password;

    if (inputType.startsWith("insert")) {
      const insertText = data;
      const insertedLength = insertText.length;
      const selectionStart = event.target.selectionStart ?? nextDisplayLength;
      const replacedLength = Math.max(
        0,
        prevLength + insertedLength - nextDisplayLength
      );
      const insertStart = Math.max(0, selectionStart - insertedLength);
      nextPassword =
        password.slice(0, insertStart) +
        insertText +
        password.slice(insertStart + replacedLength);
    } else if (inputType.startsWith("delete")) {
      const deletedLength = Math.max(0, prevLength - nextDisplayLength);
      const selectionStart = event.target.selectionStart ?? nextDisplayLength;
      const deleteStart = Math.max(0, selectionStart);
      nextPassword =
        password.slice(0, deleteStart) +
        password.slice(deleteStart + deletedLength);
    } else {
      const rawValue = event.target.value;
      if (rawValue && !rawValue.includes("•")) {
        nextPassword = rawValue;
      } else if (nextDisplayLength < prevLength) {
        nextPassword = password.slice(0, nextDisplayLength);
      } else if (nextDisplayLength > prevLength && data) {
        nextPassword = password + data;
      } else if (nextDisplayLength === 0) {
        nextPassword = "";
      }
    }

    setPassword(nextPassword);
    schedulePasswordMask(nextPassword);
  };

  const persistSession = (payload) => {
    setAuthSession(payload, { remember: rememberMe });
  };

  const navigateAfterLogin = (payload) => {
    const mustChangePassword = Boolean(payload?.user?.must_change_password);
    if (mustChangePassword) {
      navigate("/change-password");
      return;
    }
    const pending = localStorage.getItem("redirectAfterLogin");
    if (pending) {
      localStorage.removeItem("redirectAfterLogin");
      navigate(pending);
    } else {
      navigate("/home");
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setErrorMessage("");
    setIsSubmitting(true);
    try {
      const response = await fetch(`${API_BASE_URL}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      const data = await response.json();
      if (!response.ok || !data.token) {
        throw new Error(data.error || "Invalid email or password");
      }

      persistSession(data);
      navigateAfterLogin(data);
    } catch (error) {
      console.error("Login error:", error);
      setErrorMessage(error?.message || "Cannot connect to server");
    } finally {
      setIsSubmitting(false);
    }
  };

  const exchangeSsoToken = async (idToken) => {
    const response = await fetch(`${API_BASE_URL}/auth/sso/exchange`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id_token: idToken }),
    });
    const data = await response.json();
    if (!response.ok || !data.token) {
      throw new Error(data.error || "Cannot sign in with Microsoft");
    }
    persistSession(data);
    navigateAfterLogin(data);
  };

  const handleMicrosoftLogin = async () => {
    if (!msalInstance) return;
    setErrorMessage("");
    setIsSsoLoading(true);
    try {
      const loginResult = await msalInstance.loginPopup(loginRequest);
      if (!loginResult.idToken) {
        throw new Error("Microsoft login did not return an id_token");
      }
      await exchangeSsoToken(loginResult.idToken);
    } catch (error) {
      console.error("Microsoft SSO error:", error);
      setErrorMessage(error?.message || "Cannot sign in with Microsoft");
    } finally {
      setIsSsoLoading(false);
    }
  };

  return (
    <div className="auth-container">
      <div className="auth-card">
        <div className="auth-left">
          <h2 className="auth-title">NHK Approval System</h2>

          <form onSubmit={handleSubmit}>
            <div className="form-group">
              <label>Email</label>
              <input
                type="email"
                placeholder="Enter your email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label>Password</label>
              <input
                type="text"
                placeholder="Enter your password"
                value={passwordDisplay}
                onChange={handlePasswordChange}
                onBlur={handlePasswordBlur}
                autoComplete="current-password"
                spellCheck={false}
                required
              />
            </div>

            <div className="login-options">
              <label>
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(event) => setRememberMe(event.target.checked)}
                  style={{ marginRight: "6px" }}
                />
                Remember me
              </label>
              <span
                className="auth-link"
                onClick={() => navigate("/forgot-password")}
              >
                Forgot password?
              </span>
            </div>

            {errorMessage && <div className="auth-error">{errorMessage}</div>}

            <button type="submit" className="auth-btn" disabled={isSubmitting}>
              {isSubmitting ? "Signing in..." : "Sign In"}
            </button>
          </form>

          {ENABLE_MICROSOFT_SSO && (
            <>
              <div className="sso-divider">
                <span>or</span>
              </div>
              <button
                type="button"
                className="auth-btn auth-btn-microsoft"
                onClick={() => {
                  if (!ssoEnabled) {
                    setErrorMessage(
                      "SSO ยังไม่ตั้งค่า Tenant/Client ID (front/back). รอเปิดใช้งาน"
                    );
                    return;
                  }
                  handleMicrosoftLogin();
                }}
                disabled={isSsoLoading}
                title={
                  ssoEnabled
                    ? "Sign in with Microsoft"
                    : "SSO will be available after Azure AD config is applied"
                }
              >
                <img src={microsoftIcon} alt="" width={18} height={18} />
                {isSsoLoading ? "Connecting..." : "Sign in with Microsoft"}
              </button>
            </>
          )}
        </div>

        <div className="auth-right">
          <img src={loginImg} alt="Login illustration" />
          <h3>NHK Spring (Thailand)</h3>
          <p>
            Centralized portal for managing internal workflows, approvals, and
            project data.
          </p>
        </div>
      </div>
    </div>
  );
}

export default Login;
