import {
  ArrowRight,
  Building2,
  ClipboardList,
  FileSpreadsheet,
  Mail,
  MessageCircle,
  MessageSquare,
  Package,
  Phone,
} from "lucide-react";
import "./about-page.css";

/**
 * AboutPage — who OreConnect is and how to reach the team.
 * Shown from the Features menu and the page footer, signed in or not.
 * No office address is shown on purpose: add one here when it is available.
 */
export const ORECONNECT_CONTACT = {
  email: "oreconnectapp@gmail.com",
  phoneLocal: "078 623 1767",
  phoneInternational: "+263 78 623 1767",
  phoneDigits: "263786231767",
};

const FEATURES = [
  [Building2, "Company directory", "Find mining businesses by what they do and where they work."],
  [Package, "Marketplace", "List equipment, supplies and services, or browse what others are selling."],
  [ClipboardList, "Procurement", "Post a buying request and receive quotations from suppliers."],
  [MessageSquare, "Messages", "Talk directly with the companies you want to work with."],
  [FileSpreadsheet, "Dealbook", "Keep your deals, invoices, payments and documents in one record."],
];

const AUDIENCE = [
  "Mine operators",
  "Mining contractors",
  "Equipment suppliers",
  "Consumables suppliers",
  "Transport and logistics",
  "Assay laboratories",
  "Equipment rental",
  "Professional services",
  "Buyers and offtakers",
];

export default function AboutPage({ theme = "light", nav = null, onGetStarted = null }) {
  const { email, phoneLocal, phoneInternational, phoneDigits } = ORECONNECT_CONTACT;
  const whatsappUrl = `https://wa.me/${phoneDigits}?text=${encodeURIComponent("Hello OreConnect, ")}`;

  return (
    <div className={`oab-page ${nav ? "oab-standalone" : ""}`} data-theme={theme}>
      {nav}
      <div className="oab-inner">
        <section className="oab-hero">
          <span className="oab-eyebrow">About OreConnect</span>
          <h1>One place for mining businesses to find each other and trade.</h1>
          <p>
            OreConnect is a Zimbabwe-first business network for the mining industry. Mines,
            contractors, suppliers, transporters and service providers use it to find one
            another, list what they sell, answer buying requests and keep track of their deals.
          </p>
          {onGetStarted && (
            <button type="button" className="oab-cta" onClick={onGetStarted}>
              Create a free account <ArrowRight size={16} aria-hidden="true" />
            </button>
          )}
        </section>

        <section className="oab-section" aria-labelledby="oab-what">
          <h2 id="oab-what">What you can do here</h2>
          <div className="oab-grid">
            {FEATURES.map(([Icon, title, text]) => (
              <article className="oab-card" key={title}>
                <span className="oab-card-icon"><Icon size={19} aria-hidden="true" /></span>
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="oab-section" aria-labelledby="oab-who">
          <h2 id="oab-who">Who it is for</h2>
          <ul className="oab-chips">
            {AUDIENCE.map((item) => <li key={item}>{item}</li>)}
          </ul>
          <p className="oab-note">
            Company verification is subject to review. Payments and escrow are not currently
            processed on OreConnect.
          </p>
        </section>

        <section className="oab-section oab-contact" id="contact" aria-labelledby="oab-contact-title">
          <div className="oab-contact-copy">
            <span className="oab-eyebrow">Get in touch</span>
            <h2 id="oab-contact-title">Feedback, questions or a problem? Talk to us.</h2>
            <p>
              Tell us what is working, what is not, and what you would like to see next.
              Send an email, message us on WhatsApp or give us a call.
            </p>
          </div>
          <div className="oab-contact-list">
            <a className="oab-contact-item oab-email" href={`mailto:${email}?subject=${encodeURIComponent("OreConnect feedback")}`}>
              <span className="oab-contact-icon"><Mail size={20} aria-hidden="true" /></span>
              <span className="oab-contact-text"><small>Email</small><strong>{email}</strong></span>
              <ArrowRight size={16} aria-hidden="true" />
            </a>
            <a className="oab-contact-item oab-whatsapp" href={whatsappUrl} target="_blank" rel="noopener noreferrer">
              <span className="oab-contact-icon"><MessageCircle size={20} aria-hidden="true" /></span>
              <span className="oab-contact-text"><small>WhatsApp</small><strong>{phoneLocal}</strong></span>
              <ArrowRight size={16} aria-hidden="true" />
            </a>
            <a className="oab-contact-item oab-call" href={`tel:${phoneInternational.replaceAll(" ", "")}`}>
              <span className="oab-contact-icon"><Phone size={20} aria-hidden="true" /></span>
              <span className="oab-contact-text"><small>Call</small><strong>{phoneLocal}</strong></span>
              <ArrowRight size={16} aria-hidden="true" />
            </a>
            <p className="oab-intl">Calling from outside Zimbabwe? Dial {phoneInternational}.</p>
          </div>
        </section>
      </div>
    </div>
  );
}
