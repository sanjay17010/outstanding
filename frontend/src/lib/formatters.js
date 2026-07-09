// Indian rupee formatting (lakhs/crores comma style), rounded to nearest rupee.
export function formatINR(n) {
  if (n === null || n === undefined || Number.isNaN(n)) return "0";
  const isNeg = n < 0;
  const abs = Math.round(Math.abs(n));
  const s = abs.toString();
  // Indian numbering: last 3 digits, then groups of 2
  let result;
  if (s.length <= 3) {
    result = s;
  } else {
    const last3 = s.slice(-3);
    const rest = s.slice(0, -3);
    result = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",") + "," + last3;
  }
  return isNeg ? "-" + result : result;
}

// Build a WhatsApp-friendly text summary. Uses *bold* markers.
export function buildWhatsAppText({ asOn, groups, filters }) {
  const lines = [];
  lines.push("*OUTSTANDING REPORT*");
  if (asOn) lines.push(`As on: ${asOn}`);
  const parts = [];
  if (filters.minAge != null) parts.push(`Age > ${filters.minAge} days`);
  if (filters.minBalance) parts.push(`Bal ≥ ₹${formatINR(filters.minBalance)}`);
  if (filters.partyQuery) parts.push(`Party: "${filters.partyQuery}"`);
  if (filters.positiveOnly) parts.push(`Positive only`);
  if (parts.length) lines.push(`Filters: ${parts.join(" | ")}`);
  lines.push("");

  let grandTotal = 0;
  let billCount = 0;

  for (const g of groups) {
    lines.push(`*${g.party}*`);
    for (const b of g.items) {
      lines.push(
        `  ${b.docNo}  ${b.billDate}  ₹${formatINR(b.balance)}  (${b.age}d)`
      );
      billCount += 1;
    }
    lines.push(`  _Subtotal: ₹${formatINR(g.balance)}_`);
    lines.push("");
    grandTotal += g.balance;
  }

  lines.push("─────────────");
  lines.push(`*GRAND TOTAL: ₹${formatINR(grandTotal)}*`);
  lines.push(`Parties: ${groups.length}  |  Bills: ${billCount}`);
  return lines.join("\n");
}
