import React, { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import loginImg from "../../assets/login-illustration.png";
import "../../styles/auth.css"; // ✅ ใช้ auth.css
import { API_BASE_URL } from "../../api/http";

function ResetPassword() {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const navigate = useNavigate();

  const token = useMemo(
    () => new URLSearchParams(window.location.search).get("token") || "",
    []
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (!token) {
      setError("Missing or invalid reset token. Please request a new link.");
      return;
    }

    if (password !== confirm) {
      setError("Passwords do not match");
      return;
    }

    if (password.length < 6) {
      setError("Password must be at least 6 characters");
      return;
    }

    try {
      const res = await fetch(`${API_BASE_URL}/auth/reset-password/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          new_password: password,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Something went wrong");

      setSuccess(true);
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="auth-container">
      <div className="auth-card">
        {!success ? (
          <>
            {/* Left */}
            <div className="auth-left">
              <h2 className="auth-title">Reset Password</h2>
              <p className="auth-subtitle">
                Enter your new password below and confirm to reset your account.
              </p>

              <form onSubmit={handleSubmit}>
                <div className="form-group">
                  <label>New Password</label>
                  <input
                    type="password"
                    placeholder="Enter new password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                </div>

                <div className="form-group">
                  <label>Confirm Password</label>
                  <input
                    type="password"
                    placeholder="Confirm new password"
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    required
                  />
                </div>

                <button type="submit" className="auth-btn">
                  Confirm Reset
                </button>
              </form>

              {error && <div className="auth-error">⚠️ {error}</div>}

              <p className="auth-link" onClick={() => navigate("/")}>
                ← Back to Login
              </p>
            </div>

            {/* Right */}
            <div className="auth-right">
              <img src={loginImg} alt="Reset illustration" />
              <h3>NHK Spring (Thailand)</h3>
              <p>
                Secure portal for managing internal workflows and approvals.
              </p>
            </div>
          </>
        ) : (
          <>
            {/* Success State */}
            <div className="auth-left">
              <h2 className="auth-title">Password Updated!</h2>
              <p className="auth-subtitle">
                Your password has been successfully reset. You can now log in with your new password.
              </p>

              <button className="auth-btn" onClick={() => navigate("/")}>
                Go to Login
              </button>
            </div>

            {/* Right */}
            <div className="auth-right">
              <img src={loginImg} alt="Success illustration" />
              <h3>NHK Spring (Thailand)</h3>
              <p>
                Secure portal for managing internal workflows and approvals.
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default ResetPassword;
