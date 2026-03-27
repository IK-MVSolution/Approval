import { useState } from "react";
import loginImg from "../../assets/login-illustration.png";
import { useNavigate } from "react-router-dom";
import "../../styles/auth.css"; // ✅ ใช้ auth.css
import { API_BASE_URL } from "../../api/http";

function ForgotPassword() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState({ message: "", error: "", sent: false });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setStatus({ message: "", error: "", sent: false });

    try {
      const res = await fetch(`${API_BASE_URL}/auth/forgot-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Something went wrong");

      const successMessage = data.email_sent
        ? "We've sent a password reset link to your email. Please check your inbox."
        : "Reset link created. Please contact administrator if you didn't receive the email.";

      setStatus({
        message: successMessage,
        error: "",
        sent: true,
      });
    } catch (err) {
      setStatus({ message: "", error: err.message, sent: false });
    }
  };

  return (
    <div className="auth-container">
      <div className="auth-card">
        {/* Left */}
        <div className="auth-left">
          <h2 className="auth-title">Reset Your Password</h2>
          <p className="auth-subtitle" style={{ textAlign: "left" }}>
            Enter your registered email to receive reset instructions.
          </p>

          <form onSubmit={handleSubmit}>
            <div className="form-group">
              <label>Email</label>
              <input
                type="email"
                placeholder="Enter your email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <button type="submit" className="auth-btn">
              Send Reset Link
            </button>
          </form>

          {status.sent && (
            <div className="auth-success">
              <strong>✅ {status.message}</strong>
            </div>
          )}

          {status.error && (
            <div className="auth-error">
              ⚠️ {status.error}
            </div>
          )}

          <p className="auth-link" onClick={() => navigate("/")}>
            ← Back to Login
          </p>
        </div>

        {/* Right */}
        <div className="auth-right">
          <img src={loginImg} alt="Forgot illustration" />
          <h3>NHK Spring (Thailand)</h3>
          <p>
            Secure portal for managing internal workflows and approvals.
          </p>
        </div>
      </div>
    </div>
  );
}

export default ForgotPassword;
