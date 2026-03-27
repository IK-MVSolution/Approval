import React, { useEffect, useRef } from "react";

/**
 * SignaturePad Component
 * ----------------------
 * ใช้สำหรับเซ็นลายมือในฟอร์มต่าง ๆ
 * - รองรับทั้ง mouse และ touch screen
 * - คืนค่าเป็น base64 (image/png)
 * - มีปุ่ม Clear เพื่อล้างลายเซ็น
 */
export default function SignaturePad({ value, onChange, height = 140 }) {
  const canvasRef = useRef(null);
  const drawing = useRef(false);
  const last = useRef({ x: 0, y: 0 });

  // ตั้งค่าขนาดและสไตล์ของ canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();

    canvas.width = rect.width * dpr;
    canvas.height = height * dpr;

    const ctx = canvas.getContext("2d");
    ctx.scale(dpr, dpr);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.strokeStyle = "#0b5"; // สีเส้น
    ctx.lineWidth = 2;
  }, [height]);

  // ฟังก์ชันหาตำแหน่งเมาส์/นิ้วบน canvas
  const getPos = (e) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const pt = e.touches ? e.touches[0] : e;
    return { x: pt.clientX - rect.left, y: pt.clientY - rect.top };
  };

  const start = (e) => {
    drawing.current = true;
    last.current = getPos(e);
  };

  const move = (e) => {
    if (!drawing.current) return;
    const ctx = canvasRef.current.getContext("2d");
    const p = getPos(e);
    ctx.beginPath();
    ctx.moveTo(last.current.x, last.current.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    last.current = p;
  };

  const end = () => {
    drawing.current = false;
    const data = canvasRef.current.toDataURL("image/png");
    onChange?.(data);
  };

  const clear = () => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    onChange?.("");
  };

  return (
    <div className="sig-box" style={{ textAlign: "center" }}>
      <canvas
        className="sig-canvas"
        ref={canvasRef}
        style={{
          width: "100%",
          height,
          border: "1px solid #ccc",
          borderRadius: "8px",
          background: "#fff",
        }}
        onMouseDown={start}
        onMouseMove={move}
        onMouseUp={end}
        onMouseLeave={end}
        onTouchStart={start}
        onTouchMove={move}
        onTouchEnd={end}
      />
      <div style={{ marginTop: "8px" }}>
        <button
          type="button"
          className="btn ghost"
          style={{
            background: "transparent",
            border: "1px solid #0b5",
            color: "#0b5",
            padding: "4px 12px",
            borderRadius: "6px",
            cursor: "pointer",
          }}
          onClick={clear}
        >
          Clear
        </button>
        {value ? (
          <span
            style={{
              marginLeft: "10px",
              color: "green",
              fontWeight: "bold",
            }}
          >
            ✔ Signed
          </span>
        ) : (
          <span
            style={{
              marginLeft: "10px",
              color: "gray",
              fontStyle: "italic",
            }}
          >
            No sign yet
          </span>
        )}
      </div>
    </div>
  );
}
