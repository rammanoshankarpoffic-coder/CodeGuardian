const codeEl = document.getElementById("code");
const lineCountEl = document.getElementById("line-count");
const statusEl = document.getElementById("status-text");
const btn = document.getElementById("analyze-btn");
const btnLabel = btn.querySelector(".btn-label");
const resultsPanel = document.getElementById("results-panel");

let lastReport = null; // holds the most recent analysis result, for PDF export

const EXAMPLES = {
  sql: `import sqlite3

DB_PASSWORD = "sk_live_49fj2k3l4j2k3l4"

def get_user(user_id):
    conn = sqlite3.connect("app.db")
    query = "SELECT * FROM users WHERE id = " + user_id
    cursor = conn.execute(query)
    return cursor.fetchone()`,
  n1: `def get_orders_with_items(order_ids, db):
    orders = []
    for oid in order_ids:
        order = db.query("SELECT * FROM orders WHERE id = ?", oid)
        try:
            items = db.query("SELECT * FROM items WHERE order_id = ?", oid)
        except:
            items = []
        order["items"] = items
        orders.append(order)
    return orders`,
  crypto: `const crypto = require("crypto");

function hashPassword(password) {
  return crypto.createHash("md5").update(password).digest("hex");
}

function calculateDiscount(price) {
  if (price > 500) {
    return price * 0.85;
  }
  return price * 0.95;
}`,
};

document.querySelectorAll(".example-chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    const key = chip.dataset.example;
    if (EXAMPLES[key]) {
      codeEl.value = EXAMPLES[key];
      updateLineCount();
      codeEl.focus();
    }
  });
});

function updateLineCount() {
  const lines = codeEl.value.split("\n").length;
  lineCountEl.textContent = `${lines} lines`;
}
codeEl.addEventListener("input", updateLineCount);
updateLineCount();

const CATEGORY_META = {
  security: { label: "Security", cls: "sec" },
  performance: { label: "Performance", cls: "perf" },
  best_practices: { label: "Best Practices", cls: "best" },
};

/* ---------- Live agent pipeline animation ---------- */
const PIPELINE_STAGES = [
  { label: "Retrieving similar patterns from Qdrant", cls: "" },
  { label: "Security agent scanning", cls: "sec" },
  { label: "Performance agent scanning", cls: "perf" },
  { label: "Best-practices agent scanning", cls: "best" },
  { label: "Synthesizer merging findings", cls: "" },
];

function renderPipeline(activeIndex) {
  const rows = PIPELINE_STAGES.map((stage, i) => {
    let state = "pending";
    if (i < activeIndex) state = "done";
    else if (i === activeIndex) state = "active";
    const icon = state === "done" ? "&#10003;" : state === "active" ? "" : "";
    return `
      <div class="pipeline-row ${state} ${stage.cls}">
        <span class="pipeline-dot"><span class="pipeline-dot-inner">${icon}</span></span>
        <span class="pipeline-label">${stage.label}</span>
      </div>`;
  }).join("");

  resultsPanel.innerHTML = `<div class="pipeline">${rows}</div>`;
}

function runPipelineAnimation() {
  let i = 0;
  renderPipeline(i);
  const interval = setInterval(() => {
    i++;
    if (i >= PIPELINE_STAGES.length) {
      clearInterval(interval);
      renderPipeline(PIPELINE_STAGES.length);
      return;
    }
    renderPipeline(i);
  }, 550);
  return interval;
}

/* ---------- Severity dashboard ---------- */
function renderSeverityDashboard(findings) {
  const counts = { Critical: 0, Warning: 0, Suggestion: 0 };
  findings.forEach(f => { if (counts[f.severity] !== undefined) counts[f.severity]++; });

  return `
    <div class="severity-dashboard">
      <div class="sev-pill Critical"><span class="sev-count">${counts.Critical}</span><span class="sev-label">Critical</span></div>
      <div class="sev-pill Warning"><span class="sev-count">${counts.Warning}</span><span class="sev-label">Warning</span></div>
      <div class="sev-pill Suggestion"><span class="sev-count">${counts.Suggestion}</span><span class="sev-label">Suggestion</span></div>
    </div>
  `;
}

/* ---------- Findings ---------- */
function renderFindingCard(f) {
  const cat = CATEGORY_META[f.category] || { label: f.category || "General", cls: "" };
  const confidence = Number.isFinite(f.confidence) ? f.confidence : null;
  const lineHint = f.line_hint && f.line_hint !== "null" ? f.line_hint : null;

  return `
    <div class="finding ${f.severity}">
      <div class="finding-head">
        <span class="finding-title">${escapeHtml(f.title)}</span>
        <span class="badge ${f.severity}">${f.severity}</span>
      </div>
      <div class="finding-meta-row">
        <span class="specialist-badge ${cat.cls}">${cat.label}</span>
        ${lineHint ? `<span class="line-chip">Line: ${escapeHtml(lineHint)}</span>` : ""}
        ${confidence !== null ? `
          <span class="confidence-wrap" title="${confidence}% confidence">
            <span class="confidence-bar"><span class="confidence-fill" style="width:${confidence}%"></span></span>
            <span class="confidence-num">${confidence}%</span>
          </span>` : ""}
      </div>
      <div class="finding-explanation">${escapeHtml(f.explanation || "")}</div>
      <div class="finding-fix">${escapeHtml(f.fix || "")}</div>
    </div>
  `;
}

function renderFixedCodeSection(fixedCode) {
  if (!fixedCode) return "";
  const id = "fixed-code-block";
  return `
    <div class="fixed-code-section">
      <div class="fixed-code-head">
        <span>AI-Suggested Fixed Code</span>
        <button class="copy-btn" id="copy-fixed-code">Copy</button>
      </div>
      <pre class="fixed-code-block"><code id="${id}" class="hljs"></code></pre>
    </div>
  `;
}

function highlightFixedCode(fixedCode) {
  const el = document.getElementById("fixed-code-block");
  if (!el || !fixedCode) return;
  if (window.hljs) {
    const result = window.hljs.highlightAuto(fixedCode);
    el.innerHTML = result.value;
  } else {
    el.textContent = fixedCode; // fallback if CDN failed to load
  }
}

function renderFindings(data) {
  const { summary, findings, fixed_code } = data;
  lastReport = data;

  if (!findings || findings.length === 0) {
    resultsPanel.innerHTML = `
      <div class="summary-line">${escapeHtml(summary || "No issues found.")}</div>
      <div class="empty-state">
        <div class="empty-icon">&#9989;</div>
        <p>No issues detected across security, performance, or best practices.</p>
      </div>
    `;
    return;
  }

  const order = { Critical: 0, Warning: 1, Suggestion: 2 };
  findings.sort((a, b) => (order[a.severity] ?? 3) - (order[b.severity] ?? 3));

  const findingsHtml = findings.map(renderFindingCard).join("");

  resultsPanel.innerHTML = `
    <div class="results-toolbar">
      <div class="summary-line">${escapeHtml(summary || "")}</div>
      <button class="export-btn" id="export-pdf-btn">Export PDF</button>
    </div>
    ${renderSeverityDashboard(findings)}
    ${findingsHtml}
    ${renderFixedCodeSection(fixed_code)}
  `;

  const copyBtn = document.getElementById("copy-fixed-code");
  if (copyBtn) {
    copyBtn.addEventListener("click", () => {
      navigator.clipboard.writeText(fixed_code || "").then(() => {
        copyBtn.textContent = "Copied!";
        setTimeout(() => (copyBtn.textContent = "Copy"), 1500);
      });
    });
  }
  highlightFixedCode(fixed_code);

  const exportBtn = document.getElementById("export-pdf-btn");
  if (exportBtn) {
    exportBtn.addEventListener("click", () => exportPdf(data));
  }
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str ?? "";
  return div.innerHTML;
}

/* ---------- PDF export ---------- */
function exportPdf(data) {
  const { jsPDF } = window.jspdf || {};
  if (!jsPDF) {
    alert("PDF library failed to load. Check your internet connection and try again.");
    return;
  }
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const marginX = 40;
  let y = 50;
  const pageHeight = doc.internal.pageSize.getHeight();
  const maxWidth = 515;

  function addLines(text, fontSize, styleFn) {
    doc.setFontSize(fontSize);
    if (styleFn) styleFn();
    const lines = doc.splitTextToSize(text, maxWidth);
    lines.forEach((line) => {
      if (y > pageHeight - 50) { doc.addPage(); y = 50; }
      doc.text(line, marginX, y);
      y += fontSize * 1.35;
    });
  }

  doc.setFont("helvetica", "bold");
  addLines("CodeGuardian — Analysis Report", 18);
  doc.setFont("helvetica", "normal");
  addLines(new Date().toLocaleString(), 9);
  y += 8;

  addLines("Summary", 13, () => doc.setFont("helvetica", "bold"));
  doc.setFont("helvetica", "normal");
  addLines(data.summary || "No summary.", 10.5);
  y += 6;

  (data.findings || []).forEach((f, idx) => {
    if (y > pageHeight - 100) { doc.addPage(); y = 50; }
    doc.setFont("helvetica", "bold");
    addLines(`${idx + 1}. [${f.severity}] ${f.title}`, 12);
    doc.setFont("helvetica", "normal");
    addLines(`Category: ${f.category || "-"}   Confidence: ${f.confidence ?? "-"}%   Line: ${f.line_hint || "-"}`, 9.5);
    addLines(`Explanation: ${f.explanation || ""}`, 10);
    addLines(`Fix: ${f.fix || ""}`, 10);
    y += 8;
  });

  if (data.fixed_code) {
    if (y > pageHeight - 100) { doc.addPage(); y = 50; }
    doc.setFont("helvetica", "bold");
    addLines("AI-Suggested Fixed Code", 13);
    doc.setFont("courier", "normal");
    addLines(data.fixed_code, 8.5);
  }

  doc.save("codeguardian-report.pdf");
}

/* ---------- Analyze flow ---------- */
async function analyze() {
  const code = codeEl.value.trim();
  if (!code) return;

  btn.disabled = true;
  btnLabel.textContent = "Analyzing...";
  statusEl.textContent = "";

  const pipelineInterval = runPipelineAnimation();

  try {
    const res = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
    });

    clearInterval(pipelineInterval);

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      resultsPanel.innerHTML = `<div class="error-box">${escapeHtml(err.detail || "Request failed.")}</div>`;
      return;
    }

    const data = await res.json();
    renderPipeline(PIPELINE_STAGES.length);
    setTimeout(() => {
      renderFindings(data);
      statusEl.textContent = `${data.findings ? data.findings.length : 0} findings`;
    }, 300);
  } catch (e) {
    clearInterval(pipelineInterval);
    resultsPanel.innerHTML = `<div class="error-box">Network error: ${escapeHtml(e.message)}</div>`;
  } finally {
    btn.disabled = false;
    btnLabel.textContent = "Analyze";
  }
}

btn.addEventListener("click", analyze);
