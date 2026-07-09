# Outstanding Report Filter App – PRD

## Original Problem Statement
> I have attached the outstanding report in csv file format. I want to design an app which would give filters where by it would give me party wise outstanding which are above certain days, that is filter for age of the bills. I would require just the Party name, Doc No, Bill Date, Payable, Adjusted, balance and Age. The result should be in a way that I could forward the same to my team or customer on whatsapp or take a print screen and send it.

## User Personas
- **Business owner (pharma distributor)** – uploads outstanding report CSV, filters by ageing, forwards summarised list on WhatsApp to team or customer.
- **Accounts / collections staff** – filters by party name or minimum balance to prep follow-up calls.

## Architecture
- **Frontend-only utility** (React + shadcn/ui). All parsing happens client-side via `papaparse`.
- **CSV data is never uploaded** to any server – privacy-friendly.
- **Screenshot generation** via `html2canvas`. Print via native `window.print()` with `@media print` CSS.
- **Backend** is untouched (default FastAPI stub) – no persistence needed for MVP.

## Core Requirements (Static)
- Show columns: Party Name, Doc No, Bill Date, Payable, Adjusted, Balance, Age.
- Party-wise grouping with subtotals + grand total.
- Filters: Age > N days (default 90), Party name search, Min balance, Positive-only toggle.
- Export as WhatsApp-formatted text (copy to clipboard).
- Export as PNG image (download).
- Print-friendly view.

## Implemented (2026-02-09)
- CSV drag-and-drop / browse upload with in-browser parsing.
- Party-wise grouped table with per-party subtotals and grand total row.
- Filters: Age (default >90), Party search, Min balance, Positive-only toggle (default on).
- Live summary stats: Parties / Bills / Total Outstanding / Oldest bill.
- Indian rupee formatting (e.g., ₹1,45,83,754).
- Age pills: green ≤60d, yellow >60d, amber >90d, red >180d.
- WhatsApp text builder with *bold* party names, subtotals, grand total.
- One-click "Copy WhatsApp text" to clipboard.
- "Download PNG" of the report (excludes filters/nav).
- Native Print with `@media print` styles hiding non-report chrome.
- IBM Plex Sans typography, Swiss/finance aesthetic.
- Full `data-testid` coverage.

## What's Deferred (P1 backlog)
- P1: Ageing buckets summary card (0-30 / 31-60 / 61-90 / 91-180 / >180).
- P1: Column sort toggles inside table.
- P1: PDF export (currently PNG + Print achieves the goal).
- P2: Per-party direct "Copy this party" WhatsApp text.
- P2: Multi-file / historical comparison ("vs previous week outstanding").
- P2: Remember last-used filter values in localStorage.

## Files
- `/app/frontend/src/App.js` – routing + toaster
- `/app/frontend/src/pages/Dashboard.jsx` – main dashboard UI
- `/app/frontend/src/lib/csvParser.js` – CSV → rows/groups
- `/app/frontend/src/lib/formatters.js` – INR + WhatsApp text
- `/app/frontend/src/index.css`, `App.css` – fonts + print CSS
