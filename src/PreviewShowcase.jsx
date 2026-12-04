import { useState } from "react";
import { LogIn } from "lucide-react";
import PublicMarketplaceHome from "./components/PublicMarketplaceHome";
import "./app.css";
import "./oreconnect-home.css";
import "./oreconnect-design.css";
import "./oreconnect-shipx.css";
import "./oreconnect-typography.css";

// Display-only sample content so the layout can be previewed without a data connection.
const companies = [
  { id: "c1", trading_name: "Great Dyke Chrome Ltd", business_type: "mine_operator", city: "Gweru", province: "Midlands", country_code: "ZW", verification_status: "verified", description: "Permitted chrome claims with weekly lumpy ore output." },
  { id: "c2", trading_name: "Kopje Heavy Equipment", business_type: "equipment_supplier", city: "Harare", province: "Harare", country_code: "ZW", verification_status: "verified", description: "Crushers, ball mills and haul trucks with service plans." },
  { id: "c3", trading_name: "Limpopo Haulage Co.", business_type: "logistics_provider", city: "Beitbridge", province: "Matabeleland South", country_code: "ZW", verification_status: "pending", description: "Cross-border bulk ore transport to Durban and Beira." },
  { id: "c4", trading_name: "Bulawayo Assay Labs", business_type: "assay_lab", city: "Bulawayo", province: "Bulawayo", country_code: "ZW", verification_status: "verified", description: "Accredited fire assay and XRF testing in 48 hours." },
];
const listings = [
  { id: "l1", title: "Jaw crusher PE-600x900", category: "equipment", price: 48500, currency: "USD", location: "Harare", description: "Refurbished, 90 t/h, inspected.", companies: companies[1] },
  { id: "l2", title: "PPE kit bundle (50 units)", category: "supplies", price: 2150, currency: "USD", location: "Gweru", description: "Hard hats, boots, reflective vests.", companies: companies[0] },
  { id: "l3", title: "30t tipper hire — weekly", category: "rentals", price: 3200, currency: "USD", location: "Beitbridge", description: "Driver and fuel included.", companies: companies[2] },
];
const rfqs = [
  { id: "r1", title: "Supply of 200t ball mill media", category: "supplies", quantity: 200, unit: "t", delivery_location: "Shurugwi", required_by: "2027-01-20", description: "Forged steel balls, 60–80mm.", companies: companies[0] },
  { id: "r2", title: "Ore transport Gweru → Durban", category: "logistics", quantity: 600, unit: "t", delivery_location: "Durban", required_by: "2027-02-05", description: "Monthly contract, bulk chrome.", companies: companies[3] },
];

export default function PreviewShowcase() {
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const q = query.toLowerCase();
  const match = (t) => t.toLowerCase().includes(q);
  return (
    <div className="app-shell public-mode">
      <header className="topbar">
        <a className="brand" href="#" onClick={(e) => e.preventDefault()}>
          <img className="brand-logo" src="/oreconnect-logo.png" alt="" />
          <span>Ore<span>Connect</span></span>
        </a>
        <div className="topbar-right">
          <button className="btn btn-primary" type="button">Sign in <LogIn size={16} /></button>
        </div>
      </header>
      <div className="app-body">
        <main className="main-content">
          <PublicMarketplaceHome
            companies={companies.filter((c) => match(`${c.trading_name} ${c.description}`))}
            listings={listings.filter((l) => match(l.title) && (!categoryFilter || l.category === categoryFilter))}
            rfqs={rfqs.filter((r) => match(r.title) && (!categoryFilter || r.category === categoryFilter))}
            query={query}
            setQuery={setQuery}
            categoryFilter={categoryFilter}
            setCategoryFilter={setCategoryFilter}
            onSignIn={() => {}}
            onSignUp={() => {}}
            onRefresh={() => {}}
          />
        </main>
      </div>
    </div>
  );
}
