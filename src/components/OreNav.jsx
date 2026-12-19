import { useEffect, useRef, useState } from "react";
import { ChevronDown, House, Moon, Sun } from "lucide-react";

/**
 * OreNav — floating navigation bar shared by the public home page and the
 * signed-in workspace. The bar shows only the essentials; every feature sits
 * behind the "Features" button and the account options behind the avatar.
 */
export default function OreNav({
  theme = "light",
  onToggleTheme,
  onHome = () => {},
  homeActive = false,
  features = [],
  featuresNote = null,
  secondaryAction = null,
  primaryAction = null,
  account = null,
}) {
  const [open, setOpen] = useState(null); // "features" | "account" | null
  const rootRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => { if (event.key === "Escape") setOpen(null); };
    const onPointer = (event) => {
      if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(null);
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  const toggle = (name) => setOpen((current) => (current === name ? null : name));
  const run = (fn) => () => { setOpen(null); fn?.(); };
  const featureActive = features.some((item) => item.active);
  const initial = (account?.name || account?.email || "?").trim().charAt(0).toUpperCase();

  return (
    <div className="ocn-wrap" data-theme={theme} ref={rootRef}>
      <header className="ocn-bar">
        <a className="ocn-brand" href="#" onClick={(e) => { e.preventDefault(); run(onHome)(); }} aria-label="OreConnect home">
          <img src="/oreconnect-logo.png" alt="" />
          <span>Ore<b>Connect</b></span>
        </a>

        <nav className="ocn-links" aria-label="Primary navigation">
          <button type="button" className={`ocn-link ocn-link-home ${homeActive ? "is-active" : ""}`} onClick={run(onHome)}>
            Home
          </button>
          <button
            type="button"
            className={`ocn-link ${featureActive || open === "features" ? "is-active" : ""}`}
            onClick={() => toggle("features")}
            aria-expanded={open === "features"}
            aria-controls="ocn-features-panel"
          >
            Features <ChevronDown size={15} className={open === "features" ? "is-flipped" : ""} aria-hidden="true" />
          </button>
        </nav>

        <div className="ocn-right">
          {onToggleTheme && (
            <button
              type="button"
              className="ocn-icon"
              onClick={onToggleTheme}
              aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            >
              {theme === "dark" ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />}
            </button>
          )}
          {secondaryAction && (
            <button type="button" className="ocn-link ocn-secondary" onClick={run(secondaryAction.onClick)}>
              {secondaryAction.label}
            </button>
          )}
          {primaryAction && (
            <button type="button" className="ocn-cta" onClick={run(primaryAction.onClick)}>
              <span className="ocn-cta-full">{primaryAction.label}</span>
              <span className="ocn-cta-short">{primaryAction.shortLabel || primaryAction.label}</span>
            </button>
          )}
          {account && (
            <button
              type="button"
              className="ocn-account"
              onClick={() => toggle("account")}
              aria-expanded={open === "account"}
              aria-controls="ocn-account-panel"
              aria-label="Account menu"
            >
              <span className="ocn-avatar" aria-hidden="true">{initial}</span>
              <span className="ocn-account-name">{account.companyName || account.name}</span>
              <ChevronDown size={14} className={open === "account" ? "is-flipped" : ""} aria-hidden="true" />
            </button>
          )}
        </div>
      </header>

      {open === "features" && (
        <div className="ocn-panel ocn-features" id="ocn-features-panel">
          <p className="ocn-panel-label">Features</p>
          <div className="ocn-feature-grid">
            <button type="button" className={`ocn-feature ocn-mobile-only ${homeActive ? "is-active" : ""}`} onClick={run(onHome)}>
              <span className="ocn-feature-icon"><House size={18} aria-hidden="true" /></span>
              <span className="ocn-feature-copy"><strong>Home</strong><small>Back to the main page</small></span>
            </button>
            {features.map(({ id, label, description, Icon, active, badge, onSelect }) => (
              <button key={id} type="button" className={`ocn-feature ${active ? "is-active" : ""}`} onClick={run(onSelect)}>
                <span className="ocn-feature-icon">{Icon && <Icon size={18} aria-hidden="true" />}</span>
                <span className="ocn-feature-copy">
                  <strong>{label}{badge ? <em>{badge}</em> : null}</strong>
                  {description && <small>{description}</small>}
                </span>
              </button>
            ))}
          </div>
          {featuresNote}
        </div>
      )}

      {open === "account" && account && (
        <div className="ocn-panel ocn-account-panel" id="ocn-account-panel">
          <div className="ocn-account-head">
            <span className="ocn-avatar" aria-hidden="true">{initial}</span>
            <span><strong>{account.name}</strong>{account.email && account.email !== account.name && <small>{account.email}</small>}</span>
          </div>
          {account.companies?.length > 0 && (
            <label className="ocn-company">
              <span>Active company</span>
              <select value={account.activeCompanyId} onChange={(e) => account.onCompanyChange?.(e.target.value)} aria-label="Active company">
                {account.companies.map((company) => (
                  <option key={company.id} value={company.id}>{company.label}</option>
                ))}
              </select>
            </label>
          )}
          <div className="ocn-menu">
            {(account.actions || []).map(({ label, Icon, onClick, danger }) => (
              <button key={label} type="button" className={danger ? "is-danger" : ""} onClick={run(onClick)}>
                {Icon && <Icon size={17} aria-hidden="true" />} {label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
