import React from "react";

class SectionErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    if (typeof console !== "undefined") {
      console.error("[SectionErrorBoundary]", this.props.sectionName, error, errorInfo);
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          className="dashboard-panel"
          style={{ borderLeft: "4px solid #c62828", color: "#c62828" }}
        >
          <strong>{this.props.sectionName || "Section"} unavailable.</strong>{" "}
          กรุณารีเฟรชหรือแจ้งผู้ดูแลระบบ
        </div>
      );
    }

    return this.props.children;
  }
}

export default SectionErrorBoundary;
