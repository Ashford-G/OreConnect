import App from "./App.jsx";
import PreviewShowcase from "./PreviewShowcase.jsx";
import IndustrialBackground from "./IndustrialBackground.jsx";
import { hasSupabaseConfig } from "./lib/supabase";
import "./oreconnect-brand.css";
import "./oreconnect-3d.css";
import "./oreconnect-auth-dark.css";
import "./oreconnect-light.css";
import "./oreconnect-mobile-header-fix.css";
import "./oreconnect-modern.css";

export default function OreConnectApp() {
  return (
    <div className="oc3d-root antialiased">
      <IndustrialBackground />
      {hasSupabaseConfig ? <App /> : <PreviewShowcase />}
    </div>
  );
}
