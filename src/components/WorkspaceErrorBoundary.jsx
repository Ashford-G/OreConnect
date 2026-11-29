import React from "react";

/**
 * Keeps a workspace rendering failure local and gives the user a useful
 * recovery path instead of allowing the whole application view to go blank.
 */
export default class WorkspaceErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, errorInfo) {
    console.error(`[OreConnect] ${this.props.section || "Workspace"} render failed`, error, errorInfo);
  }

  render() {
    if (!this.state.error) return this.props.children;

    const section = this.props.section || "This section";
    const message = this.state.error?.message || "An unexpected rendering error occurred.";

    return (
      <section className="page" aria-live="polite">
        <div className="panel" role="alert" style={{ border: "1px solid #d9a441", padding: "24px", margin: "20px 0" }}>
          <span className="eyebrow">WORKSPACE ERROR</span>
          <h2 style={{ marginTop: "8px" }}>{section} could not be displayed</h2>
          <p style={{ marginTop: "8px" }}>
            OreConnect encountered an error while loading this section. Your saved company information has not been changed by this error.
          </p>
          <details style={{ marginTop: "14px" }}>
            <summary style={{ cursor: "pointer", fontWeight: 600 }}>Technical details</summary>
            <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", marginTop: "8px", fontSize: "12px" }}>{message}</pre>
          </details>
          <button className="btn btn-primary" type="button" onClick={() => window.location.reload()} style={{ marginTop: "16px" }}>
            Reload OreConnect
          </button>
        </div>
      </section>
    );
  }
}
