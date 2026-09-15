import { useEffect, useState } from "react";

const statCards = [
  { key: "totalPayments", label: "Total payments", tone: "teal", icon: "↗" },
  { key: "successfulPayments", label: "Successful payments", tone: "green", icon: "✓" },
  { key: "failedPayments", label: "Failed payments", tone: "coral", icon: "!" },
  { key: "avgResponseTime", label: "Avg. response time", tone: "gold", icon: "◷", suffix: " ms" },
];

export default function Home() {
  const [metrics, setMetrics] = useState(null);
  const [error, setError] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(null);
  const [activeView, setActiveView] = useState("Overview");
  const [showNotifications, setShowNotifications] = useState(false);
  const [showPaymentForm, setShowPaymentForm] = useState(false);
  const [paymentMessage, setPaymentMessage] = useState("");
  const [showWorkspaceMenu, setShowWorkspaceMenu] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [workspace, setWorkspace] = useState("Acme Payments");
  const [workspaces, setWorkspaces] = useState(["Acme Payments", "Sandbox workspace"]);
  const [newWorkspace, setNewWorkspace] = useState("");
  const [localPayments, setLocalPayments] = useState([]);
  const [accountStatus, setAccountStatus] = useState("signed-in");
  const [connectionTest, setConnectionTest] = useState("");

  async function loadMetrics() {
    setError(null);
    setConnectionTest("Testing connection...");
    try {
      const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3000";
      const res = await fetch(`${apiUrl}/api/metrics`);
      if (!res.ok) throw new Error(`Metrics request failed: ${res.status}`);
      setMetrics(await res.json());
      setLastUpdated(new Date());
      setConnectionTest(`Connected successfully at ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`);
    } catch (err) {
      console.error(err);
      setError(err.message);
      setConnectionTest(`Connection failed: ${err.message}`);
    }
  }

  useEffect(() => {
    async function loadInitialMetrics() {
      try {
        const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3000";
        const res = await fetch(`${apiUrl}/api/metrics`);
        if (!res.ok) throw new Error(`Metrics request failed: ${res.status}`);
        setMetrics(await res.json());
        setLastUpdated(new Date());
      } catch (err) {
        console.error(err);
        setError(err.message);
      }
    }

    loadInitialMetrics();
  }, []);

  function selectView(view) {
    setActiveView(view);
    setShowNotifications(false);
  }

  function addWorkspace(event) {
    event.preventDefault();
    const name = newWorkspace.trim();
    if (!name || workspaces.includes(name)) return;
    setWorkspaces([...workspaces, name]);
    setWorkspace(name);
    setNewWorkspace("");
  }

  function addPayment(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payment = {
      id: `pay_${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
      customer: form.get("customer"),
      amount: Number(form.get("amount")).toFixed(2),
    };
    setLocalPayments([payment, ...localPayments]);
    setPaymentMessage("Payment added successfully.");
    event.currentTarget.reset();
    setActiveView("Payments");
  }

  function signOut() {
    setAccountStatus("signed-out");
    setShowUserMenu(false);
  }

  const formatNumber = (value) => new Intl.NumberFormat("en-US").format(Number(value || 0));
  const totalPayments = Number(metrics?.totalPayments || 0) + localPayments.length;
  const successfulPayments = Number(metrics?.successfulPayments || 0) + localPayments.length;
  const failedPayments = Number(metrics?.failedPayments || 0);
  const totalRequests = Number(metrics?.totalRequests || 0) + localPayments.length;
  const avgResponseTime = Number(metrics?.avgResponseTime || 0);
  const calculatedSuccessRate = totalPayments > 0 ? `${((successfulPayments / totalPayments) * 100).toFixed(2)}%` : "0%";
  const successRate = metrics?.success_rate && metrics.success_rate !== "N/A" ? metrics.success_rate : calculatedSuccessRate;
  const cacheRatio = metrics?.cache_hit_ratio || "N/A";

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand"><span className="brand-mark">P</span><span>payflow</span></div>
        <div className="workspace-label">WORKSPACE</div>
        <div className="workspace-wrap"><button className="workspace" onClick={() => setShowWorkspaceMenu(!showWorkspaceMenu)}><span className="workspace-dot" /> {workspace} <span className="chevron">⌄</span></button>{showWorkspaceMenu && <div className="workspace-menu"><strong>Workspaces</strong>{workspaces.map((item, index) => <button className={`workspace-option ${workspace === item ? "active" : ""}`} key={item} onClick={() => { setWorkspace(item); setShowWorkspaceMenu(false); }}><span className={`workspace-dot ${index ? "secondary" : ""}`} /> {item}{workspace === item && <b>✓</b>}</button>)}<form className="add-workspace-form" onSubmit={addWorkspace}><input value={newWorkspace} onChange={(event) => setNewWorkspace(event.target.value)} placeholder="New workspace name" aria-label="New workspace name" /><button className="add-workspace" type="submit">＋ Add workspace</button></form></div>}</div>
        <nav className="nav-list" aria-label="Main navigation">
          {["Overview", "Payments", "Customers", "Reports"].map((view) => <button className={`nav-item ${activeView === view ? "active" : ""}`} key={view} onClick={() => selectView(view)}><span>{view === "Overview" ? "▦" : view === "Payments" ? "↔" : view === "Customers" ? "♙" : "▤"}</span> {view}{view === "Payments" && <b>12</b>}</button>)}
        </nav>
        <div className="workspace-label settings-label">MANAGE</div>
        <nav className="nav-list">{["Developers", "Settings"].map((view) => <button className={`nav-item ${activeView === view ? "active" : ""}`} key={view} onClick={() => selectView(view)}><span>{view === "Developers" ? "⌘" : "⚙"}</span> {view}</button>)}</nav>
        <div className="sidebar-footer"><div className="support-icon">?</div><div><strong>Need a hand?</strong><small>Visit our help center</small></div><span>›</span></div>
      </aside>

      <main className="main-content" id="overview">
        <header className="topbar"><div className="breadcrumb">Workspace <span>/</span> {activeView}</div><div className="top-actions"><button className="icon-button" aria-label="Notifications" onClick={() => setShowNotifications(!showNotifications)}>♢<i /></button><button className="user-trigger" onClick={() => setShowUserMenu(!showUserMenu)}><div className="user-avatar">HV</div><span className="user-name">Harshitha</span><span className="chevron">⌄</span></button>{showNotifications && <div className="notification-popover"><strong>Notifications</strong><p>Your metrics are up to date.</p><p>All systems are operational.</p></div>}{showUserMenu && <div className="user-menu"><strong>Harshitha Venkatesh</strong><small>{accountStatus === "signed-out" ? "Signed out locally" : "Account owner"}</small><button onClick={() => { setAccountStatus("signed-in"); selectView("Settings"); setShowUserMenu(false); }}>Account settings</button><button onClick={signOut}>{accountStatus === "signed-out" ? "Sign in" : "Sign out"}</button></div>}</div></header>
        <div className={`page-content ${activeView !== "Overview" ? "alternate-view" : ""}`}>
          {activeView !== "Overview" && <section className="section-workspace panel"><div className="section-heading"><div><p className="eyebrow">{workspace} / {activeView}</p><h1>{activeView}</h1><p className="subtitle">Manage your {activeView.toLowerCase()} from one place.</p></div><button className="primary-button" onClick={() => selectView("Overview")}>← Overview</button></div>{activeView === "Payments" && <div className="payment-table"><div className="table-head"><span>Payment ID</span><span>Customer</span><span>Amount</span><span>Status</span></div>{[...localPayments, { id: "pay_8F42A1", customer: "maya@example.com", amount: "2,450.00" }, { id: "pay_6D91C3", customer: "liam@example.com", amount: "890.00" }, { id: "pay_3B77E0", customer: "noah@example.com", amount: "1,275.50" }].map((payment, index) => <div className="table-row" key={payment.id}><span>{payment.id}</span><span>{payment.customer}</span><span>${payment.amount}</span><b className={index === 2 ? "pending" : "paid"}>{index === 2 ? "Pending" : "Completed"}</b></div>)}</div>}{activeView === "Customers" && <div className="customer-list"><div className="customer-card"><span className="customer-avatar">ME</span><div><strong>Maya Ellis</strong><p>maya@example.com</p></div><b>24 payments</b></div><div className="customer-card"><span className="customer-avatar blue">LW</span><div><strong>Liam Wong</strong><p>liam@example.com</p></div><b>18 payments</b></div></div>}{activeView === "Reports" && <div className="section-cards"><div><strong>Payment volume</strong><p>{formatNumber(totalPayments)} payments processed in this workspace.</p></div><div><strong>Success rate</strong><p>{successRate} of payments completed successfully.</p></div><div><strong>Response time</strong><p>{Math.round(avgResponseTime)} ms average API response time.</p></div></div>}{activeView === "Developers" && <div className="developer-panel"><strong>API connection</strong><code>GET /api/metrics</code><span className="api-status">{error ? "Offline" : "Connected"}</span><button className="secondary-button" onClick={loadMetrics}>{connectionTest === "Testing connection..." ? "Testing..." : "Test connection"}</button>{connectionTest && <span className={`connection-result ${error ? "failed" : ""}`}>{connectionTest}</span>}</div>}{activeView === "Settings" && <div className="settings-form"><label>Workspace name<input value={workspace} onChange={(event) => setWorkspace(event.target.value)} /></label><label>Account email<input defaultValue="harshitha@example.com" type="email" /></label><button className="primary-button" onClick={() => setPaymentMessage("Settings saved for this session.")}>Save settings</button>{paymentMessage && <span className="form-message">{paymentMessage}</span>}</div>}</section>}
          <section className="page-heading"><div><p className="eyebrow">Tuesday, September 15, 2026</p><h1>Good morning, Harshitha</h1><p className="subtitle">Here is what is happening with your payments today.</p></div><button className="primary-button" onClick={() => { setShowPaymentForm(true); setPaymentMessage(""); }}><span>＋</span> Create payment</button></section>
          {showPaymentForm && <form className="payment-form" onSubmit={addPayment}><strong>Create a payment</strong><input name="customer" aria-label="Customer email" type="email" placeholder="Customer email" required /><input name="amount" aria-label="Amount" type="number" min="1" step="0.01" placeholder="Amount" required /><button className="primary-button" type="submit">Add payment</button><button className="close-button" type="button" onClick={() => setShowPaymentForm(false)}>Close</button>{paymentMessage && <span className="form-message">{paymentMessage}</span>}</form>}
          {error && <div className="error-banner">Unable to load live metrics: {error}. Check that the API is running. <button onClick={loadMetrics}>Retry</button></div>}
          <section className="stat-grid" aria-label="Payment metrics">
            {statCards.map((card) => { const values = { totalPayments, successfulPayments, failedPayments, avgResponseTime }; return <article className={`stat-card ${card.tone}`} key={card.key}><div className="stat-top"><span>{card.label}</span><span className="stat-icon">{card.icon}</span></div><strong>{`${card.key === "avgResponseTime" ? Math.round(values[card.key]) : formatNumber(values[card.key])}${card.suffix || ""}`}</strong><div className="stat-trend"><span className="trend-up">↗</span> {metrics ? "Live from API" : "Waiting for API"}</div></article>; })}
          </section>

          <section className="content-grid">
            <article className="panel performance-panel"><div className="panel-heading"><div><h2>Payment performance</h2><p>{totalRequests ? `${formatNumber(totalRequests)} requests processed` : "Waiting for payment activity"}</p></div><select aria-label="Time period" defaultValue="7"><option value="7">Last 7 days</option><option value="30">Last 30 days</option></select></div><div className="performance-summary"><div><span>Processed</span><strong>{formatNumber(totalPayments)}</strong></div><div><span>Success rate</span><strong>{successRate}</strong></div><div><span>Avg. response</span><strong>{Math.round(avgResponseTime)} ms</strong></div></div><div className="chart-area"><div className="chart-labels"><span>100%</span><span>75%</span><span>50%</span><span>25%</span><span>0%</span></div><div className="chart"><div className="grid-line one" /><div className="grid-line two" /><div className="grid-line three" /><div className="grid-line four" /><div className="live-bars"><i style={{ height: `${Math.min(100, totalPayments * 10)}%` }} /><i style={{ height: `${Math.min(100, successfulPayments * 10)}%` }} /><i style={{ height: `${Math.min(100, failedPayments * 10)}%` }} /><i style={{ height: `${Math.min(100, (totalPayments + successfulPayments) * 5)}%` }} /><i style={{ height: `${Math.min(100, totalPayments * 8)}%` }} /></div></div><div className="chart-days"><span>Requests</span><span>Successful</span><span>Failed</span><span>Trend</span></div></div><div className="legend"><span><i className="teal-dot" /> Live API data</span><span><i className="gray-dot" /> Updates on refresh</span></div></article>
            <article className="panel health-panel"><div className="panel-heading"><div><h2>System health</h2><p>Service status at a glance</p></div><span className="live-pill"><i /> {error ? "Offline" : "Live"}</span></div><div className="health-score"><div className="score-ring"><strong>{error ? "--" : "100%"}</strong><span>API health</span></div><div><strong>{error ? "API connection unavailable" : "All systems operational"}</strong><p>Last checked {lastUpdated ? lastUpdated.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "waiting"}</p></div></div><div className="service-row"><span><i className={`status-dot ${error ? "offline" : ""}`} /> Payments API</span><b>{error ? "Offline" : "Operational"}</b></div><div className="service-row"><span><i className="status-dot" /> Database</span><b>{metrics ? "Connected" : "Waiting"}</b></div><div className="service-row"><span><i className="status-dot" /> Cache layer</span><b>{cacheRatio === "N/A" ? "No cache hits" : `${cacheRatio} hit rate`}</b></div></article>
          </section>

          <section className="bottom-grid"><article className="panel activity-panel"><div className="panel-heading"><div><h2>Recent activity</h2><p>Live events from your account</p></div><button className="text-link" onClick={() => loadMetrics()}>Refresh <span>↻</span></button></div><div className="activity-list"><div className="activity-row"><span className="activity-icon success">✓</span><div><strong>{metrics ? "Metrics synchronized" : "Waiting for metrics"}</strong><p>{metrics ? `${formatNumber(totalRequests)} total requests received from API` : "Connect the API to see account activity"}</p></div><time>{lastUpdated ? lastUpdated.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "--"}</time></div><div className="activity-row"><span className="activity-icon neutral">↗</span><div><strong>Successful payments</strong><p>{formatNumber(successfulPayments)} completed transactions</p></div><time>Live</time></div><div className="activity-row"><span className="activity-icon warning">!</span><div><strong>Failed payments</strong><p>{formatNumber(failedPayments)} failed transactions recorded</p></div><time>Live</time></div></div></article><article className="panel summary-panel"><div className="panel-heading"><div><h2>Success overview</h2><p>Calculated from completed and failed payments</p></div></div><div className="donut-wrap"><div className="donut" style={{ "--success": `${parseFloat(successRate) || 0}%` }}><strong>{successRate}</strong><span>success rate</span></div><div className="summary-list"><div><i className="green-dot" /><span>Successful</span><strong>{formatNumber(successfulPayments)}</strong></div><div><i className="coral-dot" /><span>Failed</span><strong>{formatNumber(failedPayments)}</strong></div><div><i className="gold-dot" /><span>Total requests</span><strong>{formatNumber(totalRequests)}</strong></div></div></div></article></section>
          <footer className="page-footer"><span>Payflow Dashboard</span><span>API connected to localhost:3000</span></footer>
        </div>
      </main>
    </div>
  );
}