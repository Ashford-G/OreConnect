import { useEffect } from "react";

const TILT = ".panel,.table-panel,.welcome-panel,.metric-card,.action-card,.listing-card,.rfq-card,.company-card,.company-row,.sx-card,.sx-feature-card,.sx-company-card,.oc-request-card,.oc-listing-card,.oc-company-card,.sidebar-card,.config-card,.modal-card,.empty-state,.ore-chat-item";

function Gear({ size, teeth = 12, className, style }) {
  const r = 40, inner = 30, pts = [];
  for (let i = 0; i < teeth * 2; i++) {
    const a = (Math.PI * i) / teeth;
    const rad = i % 2 ? inner + 4 : r + 6;
    pts.push(`${50 + rad * Math.cos(a)},${50 + rad * Math.sin(a)}`);
  }
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className={className} style={style}>
      <polygon points={pts.join(" ")} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      <circle cx="50" cy="50" r="22" fill="none" stroke="currentColor" strokeWidth="2" />
      <circle cx="50" cy="50" r="7" fill="currentColor" />
    </svg>
  );
}

export default function IndustrialBackground() {
  useEffect(() => {
    let current = null;
    const move = (e) => {
      const el = e.target?.closest?.(TILT);
      if (current && current !== el) {
        current.style.removeProperty("--rx");
        current.style.removeProperty("--ry");
        current.classList.remove("oc3d-active");
      }
      current = el || null;
      if (!el) return;
      const b = el.getBoundingClientRect();
      const x = (e.clientX - b.left) / b.width - 0.5;
      const y = (e.clientY - b.top) / b.height - 0.5;
      const k = b.width > 600 ? 3 : 8;
      el.classList.add("oc3d-active");
      el.style.setProperty("--rx", `${(-y * k).toFixed(2)}deg`);
      el.style.setProperty("--ry", `${(x * k).toFixed(2)}deg`);
      el.style.setProperty("--mx", `${((x + 0.5) * 100).toFixed(1)}%`);
      el.style.setProperty("--my", `${((y + 0.5) * 100).toFixed(1)}%`);
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, []);

  return (
    <div className="oc3d-bg" aria-hidden="true">
      <div className="oc3d-floor" />
      <div className="oc3d-glow oc3d-glow-a" />
      <div className="oc3d-glow oc3d-glow-b" />
      <Gear size={340} teeth={16} className="oc3d-gear oc3d-spin" style={{ top: "-90px", right: "-110px" }} />
      <Gear size={190} teeth={10} className="oc3d-gear oc3d-spin-rev" style={{ top: "175px", right: "180px" }} />
      <Gear size={260} teeth={14} className="oc3d-gear oc3d-spin-slow" style={{ bottom: "-80px", left: "-80px" }} />
      <svg className="oc3d-network" viewBox="0 0 1200 800" preserveAspectRatio="none">
        {[[120,180,420,90],[420,90,760,260],[760,260,1080,140],[420,90,520,460],[520,460,900,560],[760,260,900,560],[120,180,240,600],[240,600,520,460]].map(([a,b,c,d],i)=>(
          <line key={i} x1={a} y1={b} x2={c} y2={d} className="oc3d-link" style={{ animationDelay: `${i * 0.6}s` }} />
        ))}
        {[[120,180],[420,90],[760,260],[1080,140],[520,460],[900,560],[240,600]].map(([x,y],i)=>(
          <g key={i}><circle cx={x} cy={y} r="14" className="oc3d-node-ring" style={{ animationDelay: `${i * 0.4}s` }} /><circle cx={x} cy={y} r="4" className="oc3d-node" /></g>
        ))}
      </svg>
      <div className="oc3d-belt oc3d-belt-1" />
      <div className="oc3d-belt oc3d-belt-2" />
      {Array.from({ length: 18 }).map((_, i) => (
        <span key={i} className="oc3d-ore" style={{ left: `${(i * 53) % 100}%`, animationDelay: `${(i * 1.3) % 14}s`, animationDuration: `${12 + (i % 6) * 2}s`, width: `${6 + (i % 4) * 3}px`, height: `${6 + (i % 4) * 3}px` }} />
      ))}
    </div>
  );
}
