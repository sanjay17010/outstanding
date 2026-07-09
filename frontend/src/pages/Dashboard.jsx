import { useMemo, useRef, useState, useCallback, useEffect } from "react";
import { toast } from "sonner";
import html2canvas from "html2canvas";
import {
  FileUp,
  Search,
  MessageCircle,
  Download,
  Printer,
  RefreshCcw,
  Filter,
  Copy,
  IndianRupee,
  ClipboardList,
  Image as ImageIcon,
} from "lucide-react";

const FILTERS_KEY = "outstanding_filters_v1";

function loadSavedFilters() {
  try {
    const raw = localStorage.getItem(FILTERS_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    return {
      minAge: p.minAge ?? 90,
      partyQuery: p.partyQuery ?? "",
      minBalance: p.minBalance ?? "",
      positiveOnly: p.positiveOnly ?? true,
    };
  } catch {
    return null;
  }
}
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { parseOutstandingCsv, groupByParty } from "@/lib/csvParser";
import { formatINR, buildWhatsAppText } from "@/lib/formatters";

export default function Dashboard() {
  const [rawRows, setRawRows] = useState([]);
  const [asOn, setAsOn] = useState(null);
  const [fileName, setFileName] = useState("");
  const [dragOver, setDragOver] = useState(false);

  // Filters (hydrated from localStorage on mount)
  const saved = loadSavedFilters();
  const [minAge, setMinAge] = useState(saved?.minAge ?? 90);
  const [partyQuery, setPartyQuery] = useState(saved?.partyQuery ?? "");
  const [minBalance, setMinBalance] = useState(saved?.minBalance ?? "");
  const [positiveOnly, setPositiveOnly] = useState(saved?.positiveOnly ?? true);

  // Persist filters
  useEffect(() => {
    try {
      localStorage.setItem(
        FILTERS_KEY,
        JSON.stringify({ minAge, partyQuery, minBalance, positiveOnly })
      );
    } catch {
      /* ignore quota errors */
    }
  }, [minAge, partyQuery, minBalance, positiveOnly]);

  const fileInputRef = useRef(null);
  const reportRef = useRef(null);
  const tableScrollRef = useRef(null);
  const partyExportRef = useRef(null);
  const [exportingParty, setExportingParty] = useState(null);

  const handleFile = useCallback((file) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".csv")) {
      toast.error("Please upload a .csv file");
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const { asOn, rows } = parseOutstandingCsv(e.target.result);
        setRawRows(rows);
        setAsOn(asOn);
        setFileName(file.name);
        toast.success(`Loaded ${rows.length} bills from ${file.name}`);
      } catch (err) {
        toast.error("Failed to parse CSV. Please check file format.");
      }
    };
    reader.readAsText(file);
  }, []);

  const onDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    const f = e.dataTransfer.files?.[0];
    handleFile(f);
  };

  const filteredGroups = useMemo(() => {
    const q = partyQuery.trim().toLowerCase();
    const minBal = Number(minBalance) || 0;
    const minAgeNum = Number(minAge) || 0;
    const filtered = rawRows.filter((r) => {
      if (r.age < minAgeNum) return false;
      if (positiveOnly && r.balance <= 0) return false;
      if (q && !r.party.toLowerCase().includes(q)) return false;
      return true;
    });
    let groups = groupByParty(filtered);
    if (minBal > 0) {
      groups = groups.filter((g) => Math.abs(g.balance) >= minBal);
    }
    return groups;
  }, [rawRows, minAge, partyQuery, minBalance, positiveOnly]);

  const stats = useMemo(() => {
    let total = 0;
    let bills = 0;
    let oldest = 0;
    for (const g of filteredGroups) {
      total += g.balance;
      bills += g.items.length;
      for (const b of g.items) if (b.age > oldest) oldest = b.age;
    }
    return { total, bills, parties: filteredGroups.length, oldest };
  }, [filteredGroups]);

  const resetFilters = () => {
    setMinAge(90);
    setPartyQuery("");
    setMinBalance("");
    setPositiveOnly(true);
  };

  const copyWhatsApp = async () => {
    const text = buildWhatsAppText({
      asOn,
      groups: filteredGroups,
      filters: {
        minAge: Number(minAge),
        minBalance: Number(minBalance) || 0,
        partyQuery,
        positiveOnly,
      },
    });
    try {
      await navigator.clipboard.writeText(text);
      toast.success("WhatsApp text copied to clipboard");
    } catch {
      toast.error("Clipboard blocked. Long-press the preview below to copy.");
    }
  };

  const downloadPng = async () => {
    if (!reportRef.current) return;
    // Temporarily remove horizontal scroll so full width (incl. Age col) is captured
    const scroller = tableScrollRef.current;
    const originalOverflow = scroller ? scroller.style.overflowX : null;
    if (scroller) scroller.style.overflowX = "visible";
    const el = reportRef.current;
    const width = el.scrollWidth;
    try {
      toast.info("Generating image...");
      const canvas = await html2canvas(el, {
        backgroundColor: "#ffffff",
        scale: 2,
        useCORS: true,
        width,
        windowWidth: width,
      });
      const link = document.createElement("a");
      link.download = `outstanding-report${asOn ? "-" + asOn : ""}.png`;
      link.href = canvas.toDataURL("image/png");
      link.click();
      toast.success("Image downloaded");
    } catch (err) {
      toast.error("Failed to generate image");
    } finally {
      if (scroller) scroller.style.overflowX = originalOverflow || "auto";
    }
  };

  const copyPartyImageToClipboard = async (group) => {
    // Build a Promise<Blob> synchronously inside the click handler and hand it to
    // ClipboardItem — Chrome/Edge/Safari preserve the user-activation this way
    // even though html2canvas rendering takes a few seconds.
    const blobPromise = (async () => {
      setExportingParty(group);
      // Wait for React to mount the hidden template
      await new Promise((r) => setTimeout(r, 80));
      const node = partyExportRef.current;
      if (!node) throw new Error("Export template not mounted");
      const canvas = await html2canvas(node, {
        backgroundColor: "#ffffff",
        scale: 2,
        useCORS: true,
        width: node.scrollWidth,
        windowWidth: node.scrollWidth,
      });
      const blob = await new Promise((resolve) =>
        canvas.toBlob(resolve, "image/png")
      );
      if (!blob) throw new Error("Blob creation failed");
      return blob;
    })();

    const canUseClipboardImage =
      typeof ClipboardItem !== "undefined" &&
      navigator.clipboard &&
      typeof navigator.clipboard.write === "function";

    try {
      toast.info(`Copying image for ${group.party}...`);
      if (canUseClipboardImage) {
        try {
          // Pass the Promise — this pattern is required for Chrome/Edge to
          // preserve transient activation across async work.
          await navigator.clipboard.write([
            new ClipboardItem({ "image/png": blobPromise }),
          ]);
          toast.success(
            `${group.party} image copied — paste (Ctrl+V) into WhatsApp Web`
          );
          return;
        } catch (clipErr) {
          // Clipboard blocked or promise-form unsupported — try again with
          // resolved blob (older Firefox path), otherwise fall through to download.
          try {
            const blob = await blobPromise;
            await navigator.clipboard.write([
              new ClipboardItem({ "image/png": blob }),
            ]);
            toast.success(
              `${group.party} image copied — paste (Ctrl+V) into WhatsApp Web`
            );
            return;
          } catch {
            /* fall through */
          }
        }
      }

      // Fallback: download the image if clipboard write is unavailable/denied
      const blob = await blobPromise;
      const link = document.createElement("a");
      const safe = group.party.replace(/[^a-z0-9]+/gi, "_").slice(0, 40);
      link.download = `${safe}-outstanding${asOn ? "-" + asOn : ""}.png`;
      link.href = URL.createObjectURL(blob);
      link.click();
      URL.revokeObjectURL(link.href);
      toast.info("Clipboard blocked — image downloaded instead");
    } catch (err) {
      toast.error("Failed to generate image");
    } finally {
      setExportingParty(null);
    }
  };

  const printReport = () => window.print();

  const whatsAppPreview = useMemo(
    () =>
      rawRows.length
        ? buildWhatsAppText({
            asOn,
            groups: filteredGroups,
            filters: {
              minAge: Number(minAge),
              minBalance: Number(minBalance) || 0,
              partyQuery,
              positiveOnly,
            },
          })
        : "",
    [rawRows, filteredGroups, asOn, minAge, minBalance, partyQuery, positiveOnly]
  );

  return (
    <div className="min-h-screen bg-stone-50">
      {/* Header */}
      <header className="bg-white border-b border-slate-200 no-print" data-testid="app-header">
        <div className="max-w-[1400px] mx-auto px-6 py-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-md bg-slate-900 flex items-center justify-center">
              <ClipboardList className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-slate-900">
                Outstanding Report Filter
              </h1>
              <p className="text-xs text-slate-500">Party-wise ageing analysis</p>
            </div>
          </div>
          {rawRows.length > 0 && (
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-500">{fileName}</span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
                data-testid="reupload-btn"
              >
                <RefreshCcw className="w-3.5 h-3.5 mr-2" />
                Re-upload
              </Button>
            </div>
          )}
        </div>
      </header>

      <main className="max-w-[1400px] mx-auto px-6 py-8">
        {/* Empty state / upload */}
        {rawRows.length === 0 ? (
          <div className="flex justify-center items-center min-h-[60vh]">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={onDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`cursor-pointer w-full max-w-2xl border-2 border-dashed rounded-lg p-14 text-center transition-colors bg-white ${
                dragOver ? "drop-zone-active" : "border-slate-300 hover:border-slate-400"
              }`}
              data-testid="csv-upload-zone"
            >
              <div className="w-14 h-14 rounded-full bg-slate-100 flex items-center justify-center mx-auto mb-5">
                <FileUp className="w-6 h-6 text-slate-700" />
              </div>
              <h2 className="text-2xl font-semibold text-slate-900 tracking-tight">
                Upload your outstanding report
              </h2>
              <p className="text-sm text-slate-500 mt-2 max-w-md mx-auto">
                Drag &amp; drop your <span className="font-mono">.csv</span> file here, or click to
                browse. Data is processed in your browser — nothing is uploaded to any server.
              </p>
              <Button className="mt-6" data-testid="browse-btn">
                <FileUp className="w-4 h-4 mr-2" />
                Browse file
              </Button>
              <p className="text-[11px] text-slate-400 mt-6 uppercase tracking-wider">
                Expected columns: Party, Ref.No, Doc.No, Bill Date, Payable, Adjusted, Balance, Age
              </p>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv"
              className="hidden"
              onChange={(e) => handleFile(e.target.files?.[0])}
              data-testid="file-input"
            />
          </div>
        ) : (
          <>
            {/* Filters */}
            <Card className="p-5 mb-6 no-print" data-testid="dashboard-filters">
              <div className="flex items-center gap-2 mb-4">
                <Filter className="w-4 h-4 text-slate-600" />
                <h3 className="text-sm font-semibold text-slate-900 uppercase tracking-wider">
                  Filters
                </h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div>
                  <Label className="text-xs uppercase tracking-wider text-slate-500 font-semibold">
                    Age &gt; (days)
                  </Label>
                  <Input
                    type="number"
                    min="0"
                    value={minAge}
                    onChange={(e) => setMinAge(e.target.value)}
                    className="mt-1.5"
                    data-testid="filter-age"
                  />
                </div>
                <div>
                  <Label className="text-xs uppercase tracking-wider text-slate-500 font-semibold">
                    Party name
                  </Label>
                  <div className="relative mt-1.5">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <Input
                      value={partyQuery}
                      onChange={(e) => setPartyQuery(e.target.value)}
                      placeholder="Search party..."
                      className="pl-9"
                      data-testid="filter-party"
                    />
                  </div>
                </div>
                <div>
                  <Label className="text-xs uppercase tracking-wider text-slate-500 font-semibold">
                    Min balance (₹)
                  </Label>
                  <Input
                    type="number"
                    min="0"
                    value={minBalance}
                    onChange={(e) => setMinBalance(e.target.value)}
                    placeholder="0"
                    className="mt-1.5"
                    data-testid="filter-min-balance"
                  />
                </div>
                <div className="flex flex-col justify-end">
                  <div className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-2 bg-slate-50">
                    <Label
                      htmlFor="positive-only"
                      className="text-xs font-medium text-slate-700 cursor-pointer"
                    >
                      Positive balances only
                    </Label>
                    <Switch
                      id="positive-only"
                      checked={positiveOnly}
                      onCheckedChange={setPositiveOnly}
                      data-testid="filter-positive-only"
                    />
                  </div>
                </div>
              </div>
              <div className="flex justify-end mt-4">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={resetFilters}
                  data-testid="reset-filters-btn"
                  className="text-slate-600"
                >
                  <RefreshCcw className="w-3.5 h-3.5 mr-2" />
                  Reset
                </Button>
              </div>
            </Card>

            {/* Actions */}
            <div className="flex flex-wrap gap-2 mb-6 no-print" data-testid="export-actions">
              <Button
                onClick={copyWhatsApp}
                className="bg-emerald-600 hover:bg-emerald-700 text-white"
                data-testid="whatsapp-copy-btn"
              >
                <MessageCircle className="w-4 h-4 mr-2" />
                Copy WhatsApp text
              </Button>
              <Button variant="outline" onClick={downloadPng} data-testid="download-png-btn">
                <Download className="w-4 h-4 mr-2" />
                Download PNG
              </Button>
              <Button variant="outline" onClick={printReport} data-testid="print-btn">
                <Printer className="w-4 h-4 mr-2" />
                Print
              </Button>
            </div>

            {/* Printable report */}
            <div
              id="printable-report"
              ref={reportRef}
              className="bg-white border border-slate-200 rounded-md"
              data-testid="printable-report"
            >
              {/* Report header */}
              <div className="p-6 border-b border-slate-200">
                <div className="flex items-start justify-between gap-4 flex-wrap">
                  <div>
                    <h2 className="text-2xl font-bold tracking-tight text-slate-900">
                      Customer Outstanding
                    </h2>
                    {asOn && (
                      <p className="text-sm text-slate-500 mt-1">As on: {asOn}</p>
                    )}
                    <p className="text-xs text-slate-500 mt-2">
                      Filters: Age &gt; {minAge} days
                      {minBalance ? ` · Balance ≥ ₹${formatINR(Number(minBalance))}` : ""}
                      {partyQuery ? ` · Party: "${partyQuery}"` : ""}
                      {positiveOnly ? " · Positive only" : ""}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-5">
                  <StatBox label="Parties" value={stats.parties} />
                  <StatBox label="Bills" value={stats.bills} />
                  <StatBox
                    label="Total Outstanding"
                    value={
                      <span className="flex items-baseline gap-0.5">
                        <IndianRupee className="w-4 h-4 self-center" />
                        <span>{formatINR(stats.total)}</span>
                      </span>
                    }
                    accent
                  />
                  <StatBox label="Oldest bill (days)" value={stats.oldest} />
                </div>
              </div>

              {/* Table */}
              <div className="overflow-x-auto" ref={tableScrollRef}>
                <table className="w-full text-sm tabular-nums" data-testid="outstanding-table">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-200 text-slate-600 text-xs uppercase tracking-wider">
                      <th className="text-left py-2.5 px-4 font-semibold w-[28%]">Party Name</th>
                      <th className="text-left py-2.5 px-3 font-semibold">Bill No</th>
                      <th className="text-center py-2.5 px-3 font-semibold">Bill Date</th>
                      <th className="text-right py-2.5 px-3 font-semibold">Bill Amt</th>
                      <th className="text-right py-2.5 px-3 font-semibold">Adjusted</th>
                      <th className="text-right py-2.5 px-3 font-semibold">Balance</th>
                      <th className="text-center py-2.5 px-3 font-semibold" style={{ minWidth: "80px" }}>Age</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredGroups.length === 0 && (
                      <tr>
                        <td colSpan={7} className="text-center py-12 text-slate-500">
                          No bills match the current filters.
                        </td>
                      </tr>
                    )}
                    {filteredGroups.map((g, gi) => (
                      <PartyBlock
                        key={g.party + gi}
                        group={g}
                        onShareImage={() => copyPartyImageToClipboard(g)}
                        asOn={asOn}
                      />
                    ))}
                    {filteredGroups.length > 0 && (
                      <tr className="bg-slate-900 text-white font-semibold print-break-inside-avoid">
                        <td className="py-3 px-4" colSpan={3}>
                          GRAND TOTAL
                        </td>
                        <td className="py-3 px-3 text-right">
                          {formatINR(
                            filteredGroups.reduce((s, g) => s + g.payable, 0)
                          )}
                        </td>
                        <td className="py-3 px-3 text-right">
                          {formatINR(
                            filteredGroups.reduce((s, g) => s + g.adjusted, 0)
                          )}
                        </td>
                        <td className="py-3 px-3 text-right">
                          ₹ {formatINR(stats.total)}
                        </td>
                        <td className="py-3 px-3"></td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="px-6 py-3 text-[11px] text-slate-400 border-t border-slate-100 flex justify-between">
                <span>Generated by Outstanding Report Filter</span>
                <span>{new Date().toLocaleString("en-IN")}</span>
              </div>
            </div>

            {/* WhatsApp preview */}
            <Card className="mt-6 p-5 no-print" data-testid="whatsapp-preview-card">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                  <MessageCircle className="w-4 h-4 text-emerald-600" />
                  WhatsApp Preview
                </h3>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={copyWhatsApp}
                  data-testid="whatsapp-copy-btn-2"
                >
                  <Copy className="w-3.5 h-3.5 mr-2" />
                  Copy
                </Button>
              </div>
              <pre
                className="bg-slate-50 border border-slate-200 rounded-md p-4 text-xs font-mono text-slate-800 whitespace-pre-wrap max-h-80 overflow-auto"
                data-testid="whatsapp-preview-text"
              >
                {whatsAppPreview || "No data to preview."}
              </pre>
            </Card>

            <input
              ref={fileInputRef}
              type="file"
              accept=".csv"
              className="hidden"
              onChange={(e) => handleFile(e.target.files?.[0])}
              data-testid="file-input"
            />

            {/* Hidden per-party export template (positioned off-screen, not display:none so html2canvas can render it) */}
            {exportingParty && (
              <div
                style={{
                  position: "fixed",
                  left: "-10000px",
                  top: 0,
                  width: "900px",
                  background: "#ffffff",
                }}
                aria-hidden="true"
              >
                <div
                  ref={partyExportRef}
                  className="bg-white p-6"
                  data-testid="party-export-template"
                  style={{ width: "900px", fontFamily: "'IBM Plex Sans', sans-serif" }}
                >
                  <div className="border-b border-slate-200 pb-4 mb-4">
                    <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
                      {exportingParty.party}
                    </h2>
                    <p className="text-sm text-slate-500 mt-1">
                      Outstanding Statement{asOn ? ` — As on ${asOn}` : ""}
                    </p>
                  </div>
                  <table className="w-full text-sm tabular-nums">
                    <thead>
                      <tr className="bg-slate-100 border-b border-slate-200 text-slate-600 text-xs uppercase tracking-wider">
                        <th className="text-left py-2 px-3 font-semibold">Bill No</th>
                        <th className="text-center py-2 px-3 font-semibold">Bill Date</th>
                        <th className="text-right py-2 px-3 font-semibold">Bill Amt</th>
                        <th className="text-right py-2 px-3 font-semibold">Adjusted</th>
                        <th className="text-right py-2 px-3 font-semibold">Balance</th>
                        <th className="text-center py-2 px-3 font-semibold" style={{ width: "90px", minWidth: "90px" }}>Age (days)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {exportingParty.items.map((b, i) => (
                        <tr key={b.docNo + i} className="border-t border-slate-100">
                          <td className="py-2 px-3 font-mono text-xs text-slate-700">{b.docNo}</td>
                          <td className="py-2 px-3 text-center text-slate-600">{b.billDate}</td>
                          <td className="py-2 px-3 text-right text-slate-700">{formatINR(b.payable)}</td>
                          <td className="py-2 px-3 text-right text-slate-500">{formatINR(b.adjusted)}</td>
                          <td className="py-2 px-3 text-right font-semibold text-slate-900">
                            {formatINR(b.balance)}
                          </td>
                          <td className="py-2 px-3 text-center" style={{ whiteSpace: "nowrap" }}>
                            <span
                              style={{
                                display: "inline-block",
                                padding: "2px 10px",
                                borderRadius: "999px",
                                fontSize: "11px",
                                fontWeight: 600,
                                border: "1px solid",
                                whiteSpace: "nowrap",
                                ...ageStyle(b.age),
                              }}
                            >
                              {b.age}d
                            </span>
                          </td>
                        </tr>
                      ))}
                      <tr className="bg-slate-900 text-white font-semibold">
                        <td className="py-3 px-3" colSpan={2}>
                          TOTAL
                        </td>
                        <td className="py-3 px-3 text-right">{formatINR(exportingParty.payable)}</td>
                        <td className="py-3 px-3 text-right">{formatINR(exportingParty.adjusted)}</td>
                        <td className="py-3 px-3 text-right">₹ {formatINR(exportingParty.balance)}</td>
                        <td></td>
                      </tr>
                    </tbody>
                  </table>
                  <p className="text-[11px] text-slate-400 mt-3 text-right">
                    Generated {new Date().toLocaleString("en-IN")}
                  </p>
                </div>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}

function StatBox({ label, value, accent }) {
  return (
    <div
      className={`rounded-md border p-3 ${
        accent ? "bg-slate-900 text-white border-slate-900" : "bg-white border-slate-200"
      }`}
    >
      <div
        className={`text-[10px] uppercase tracking-wider font-semibold ${
          accent ? "text-slate-300" : "text-slate-500"
        }`}
      >
        {label}
      </div>
      <div className={`text-xl font-bold mt-1 tabular-nums ${accent ? "text-white" : "text-slate-900"}`}>
        {value}
      </div>
    </div>
  );
}

function PartyBlock({ group, onShareImage }) {
  return (
    <>
      <tr className="bg-blue-50/60 border-t border-slate-200 print-break-inside-avoid">
        <td className="py-2 px-4 font-semibold text-slate-900" colSpan={6}>
          {group.party}{" "}
          <span className="text-xs text-slate-500 font-normal">
            ({group.items.length} bill{group.items.length !== 1 ? "s" : ""})
          </span>
        </td>
        <td className="py-2 px-3 text-right no-print" data-print="hide">
          <button
            type="button"
            onClick={onShareImage}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:text-emerald-900 hover:bg-emerald-50 px-2 py-1 rounded transition-colors"
            data-testid="party-share-image-btn"
            title={`Copy image of ${group.party} outstanding to clipboard`}
          >
            <ImageIcon className="w-3.5 h-3.5" />
            Copy image
          </button>
        </td>
      </tr>
      {group.items.map((b, i) => (
        <tr
          key={b.docNo + i}
          className="border-t border-slate-100 hover:bg-slate-50 transition-colors"
          data-testid="bill-row"
        >
          <td className="py-2 px-4 text-slate-500 pl-8 text-xs">↳</td>
          <td className="py-2 px-3 font-mono text-xs text-slate-700">{b.docNo}</td>
          <td className="py-2 px-3 text-center text-slate-600">{b.billDate}</td>
          <td className="py-2 px-3 text-right text-slate-700">{formatINR(b.payable)}</td>
          <td className="py-2 px-3 text-right text-slate-500">{formatINR(b.adjusted)}</td>
          <td className="py-2 px-3 text-right font-semibold text-slate-900">
            {formatINR(b.balance)}
          </td>
          <td className="py-2 px-3 text-center">
            <AgePill age={b.age} />
          </td>
        </tr>
      ))}
      <tr className="border-t border-slate-200 bg-slate-50 print-break-inside-avoid">
        <td className="py-2 px-4 text-xs uppercase tracking-wider text-slate-500 font-semibold" colSpan={3}>
          Subtotal — {group.party}
        </td>
        <td className="py-2 px-3 text-right font-semibold text-slate-800">
          {formatINR(group.payable)}
        </td>
        <td className="py-2 px-3 text-right font-semibold text-slate-800">
          {formatINR(group.adjusted)}
        </td>
        <td className="py-2 px-3 text-right font-bold text-slate-900">
          ₹ {formatINR(group.balance)}
        </td>
        <td></td>
      </tr>
    </>
  );
}

function AgePill({ age }) {
  let cls = "bg-emerald-50 text-emerald-700 border-emerald-200";
  if (age > 180) cls = "bg-red-50 text-red-700 border-red-200";
  else if (age > 90) cls = "bg-amber-50 text-amber-700 border-amber-200";
  else if (age > 60) cls = "bg-yellow-50 text-yellow-800 border-yellow-200";
  return (
    <span
      className={`inline-block text-[11px] font-semibold px-2.5 py-0.5 rounded-full border whitespace-nowrap ${cls}`}
    >
      {age}d
    </span>
  );
}

// Inline style version used for html2canvas exports (avoids tailwind class quirks in captures).
function ageStyle(age) {
  if (age > 180) return { background: "#fef2f2", color: "#b91c1c", borderColor: "#fecaca" };
  if (age > 90) return { background: "#fffbeb", color: "#b45309", borderColor: "#fde68a" };
  if (age > 60) return { background: "#fefce8", color: "#854d0e", borderColor: "#fef08a" };
  return { background: "#ecfdf5", color: "#047857", borderColor: "#a7f3d0" };
}
