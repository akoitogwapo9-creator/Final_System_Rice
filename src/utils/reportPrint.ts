export const reportLayout = `
  #printable-report-canvas {
    display:block !important; width:100% !important; max-width:100% !important;
    margin:0 !important; padding:0 !important; transform:none !important;
    overflow:visible !important; height:auto !important;
  }
  #printable-report-canvas .word-paper-sheet,
  #printable-report-canvas .report-body,
  #printable-report-canvas .report-body > div {
    display:block !important; position:static !important; box-sizing:border-box !important;
    width:100% !important; max-width:100% !important;
    height:auto !important; min-height:0 !important; max-height:none !important;
    margin:0 !important; padding:0 !important; overflow:visible !important;
    break-inside:auto !important; box-shadow:none !important; border:none !important;
    transition:none !important; overflow-wrap:anywhere;
  }
  #printable-report-canvas .word-paper-sheet { break-after:page !important; }
  #printable-report-canvas .word-paper-sheet:last-child { break-after:auto !important; }
  #printable-report-canvas :is(.word-sheet-header,.word-sheet-footer,.print-page-number,.no-print,[class~="print:hidden"]) {display:none !important}
  #printable-report-canvas [class~="print:flex"] {display:flex !important;flex-wrap:wrap;gap:4pt;break-inside:avoid}
  #printable-report-canvas .report-body * {min-width:0; box-sizing:border-box;transition:none !important;}
  #printable-report-canvas .report-body :is(.overflow-x-auto,.overflow-hidden,.truncate) {
    overflow:visible !important;white-space:normal !important;max-height:none !important;
  }
  #printable-report-canvas .report-body :is(p,span,li,.whitespace-nowrap) {
    white-space:normal;overflow-wrap:anywhere;orphans:2;widows:2;
  }
  #printable-report-canvas .report-body :is(.break-inside-avoid,.signatories-block,[class~="group/assoc"],tr,thead) {
    break-inside:avoid !important;
  }
  #printable-report-canvas .report-body :is(h2,h3,h4,thead) {break-after:avoid}
  #printable-report-canvas .report-body .break-inside-avoid {padding-top:10pt !important;margin-top:6pt !important;}
  #printable-report-canvas .report-body > div:not(.registry-masterlist) > div {margin-block:0 6pt !important;}
  #printable-report-canvas .report-body > div:not(.registry-masterlist) table {
    width:100% !important;max-width:100% !important;border-collapse:collapse !important;
    table-layout:fixed !important;break-inside:auto !important;
  }
  #printable-report-canvas .report-body thead {display:table-header-group !important}
  #printable-report-canvas .report-body :is(tbody,tfoot) {display:table-row-group !important}
  #printable-report-canvas .report-body tfoot {break-inside:avoid;break-before:avoid}
  #printable-report-canvas .report-body > div:not(.registry-masterlist) :is(td,th) {
    width:auto !important;white-space:normal !important;overflow-wrap:anywhere !important;
    word-break:normal !important;letter-spacing:normal !important;
    padding:2pt 2.5pt !important;font-size:8pt !important;line-height:1.18 !important;
    border:0.6pt solid #000 !important;vertical-align:middle !important;
  }
  #printable-report-canvas .report-body > div:not(.registry-masterlist) :is(th,td) * {
    font-size:inherit !important;line-height:inherit !important;white-space:normal !important;
  }
  #printable-report-canvas .report-body > div:not(.registry-masterlist) :is(th,tfoot td) {font-weight:bold !important}
  #printable-report-canvas .report-body > div:not(.registry-masterlist) thead tr:first-child th:first-child:not([colspan]) {width:23% !important}
  #printable-report-canvas .report-body .printed-field {white-space:pre-wrap !important;overflow-wrap:anywhere}
`;

