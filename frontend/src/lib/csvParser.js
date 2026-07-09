import Papa from "papaparse";

// Parse the raw CSV text and return { asOn, rows }
// Rows are the individual bill rows (party subtotal rows and blank separators removed).
// Each row includes the propagated Party Name.
export function parseOutstandingCsv(text) {
  const result = Papa.parse(text, { skipEmptyLines: false });
  const data = result.data;

  let asOn = null;
  const rows = [];
  let currentParty = null;

  for (let i = 0; i < data.length; i++) {
    const r = data[i] || [];
    const first = (r[0] || "").trim();

    // Detect the "Customer Outstanding - As on : DD-MM-YYYY" header
    if (!asOn && /Customer Outstanding/i.test(first)) {
      const m = first.match(/As\s+on\s*:\s*([0-9\-\/]+)/i);
      if (m) asOn = m[1];
      continue;
    }

    // Skip header row
    if (/Party Name/i.test(first) && /Ref/i.test((r[1] || ""))) continue;

    // Skip fully blank row
    const allBlank = r.every((c) => (c || "").trim() === "");
    if (allBlank) continue;

    // Skip TOTAL grand total row
    if (/^TOTAL$/i.test(first)) continue;

    // If first column has value, this starts a new party group
    if (first && first !== "") {
      currentParty = first;
    }

    // Determine if this is a bill row (has doc no, bill date) or party subtotal (blank ref/doc)
    const refNo = (r[1] || "").trim();
    const docNo = (r[2] || "").trim();
    const billDate = (r[3] || "").trim();

    if (!refNo && !docNo && !billDate) {
      // Party subtotal row (has totals only). Skip it - we'll compute subtotals ourselves.
      continue;
    }

    if (!currentParty) continue;

    const payable = parseNumber(r[4]);
    const adjusted = parseNumber(r[5]);
    const balance = parseNumber(r[6]);
    const age = parseNumber(r[7]);

    rows.push({
      party: currentParty,
      refNo,
      docNo,
      billDate, // DD/MM/YYYY string
      payable,
      adjusted,
      balance,
      age,
    });
  }

  return { asOn, rows };
}

function parseNumber(v) {
  if (v === null || v === undefined) return 0;
  const s = String(v).replace(/,/g, "").trim();
  if (s === "") return 0;
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

// Group filtered rows by party, computing subtotals.
export function groupByParty(rows) {
  const map = new Map();
  for (const r of rows) {
    if (!map.has(r.party)) map.set(r.party, { party: r.party, items: [], payable: 0, adjusted: 0, balance: 0 });
    const g = map.get(r.party);
    g.items.push(r);
    g.payable += r.payable;
    g.adjusted += r.adjusted;
    g.balance += r.balance;
  }
  // Sort parties by descending balance
  return Array.from(map.values()).sort((a, b) => b.balance - a.balance);
}
