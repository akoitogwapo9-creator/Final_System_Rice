import { reportLayout } from './reportPrint';

export type Paper = {width:string; height:string; padding:string};

// Resolve the application's print media once. The isolated frame uses these
// same rules on screen and on paper, independent of the outer preview zoom.
function printStyles() {
  const result: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    if (sheet.disabled || sheet.ownerNode instanceof HTMLElement && sheet.ownerNode.hasAttribute('data-report-fallback')) continue;
    try {
      for (const rule of Array.from(sheet.cssRules)) {
        if (rule.type === CSSRule.PAGE_RULE || rule.type === CSSRule.IMPORT_RULE) continue;
        result.push(rule.cssText.replace(/@media print\s*\{/g, '@media all {'));
      }
    } catch {
      // Browser policy can restrict third-party stylesheets, e.g. web fonts.
      // Application styles and the report fonts are local.
    }
  }
  return result.join('\n');
}

export function prepareFrame(doc: Document, paper: Paper) {
  const {width,height,padding} = paper;
  const style = doc.createElement('style');
  style.textContent = printStyles() + reportLayout + `
    @page { size:${width} ${height}; margin:0; }
    html,body { width:${width} !important; height:auto !important; margin:0 !important;
      padding:0 !important; background:#eef2ec !important; overflow:visible !important;
      font-family:Arial,sans-serif; print-color-adjust:exact; -webkit-print-color-adjust:exact; }
    #printable-report-canvas, #printable-report-canvas * { visibility:visible !important; }
    #printable-report-canvas .physical-sheet {
      position:relative; display:flow-root; width:${width}; height:calc(${height} - 1px);
      margin:0; padding:${padding}; box-sizing:border-box; background:white;
      break-inside:avoid; color:black;
    }
    #printable-report-canvas .physical-sheet + .physical-sheet {break-before:page}
    #printable-report-canvas .physical-sheet[hidden] {display:none !important}
    #printable-report-canvas .physical-sheet .word-paper-sheet {break-after:auto !important}
    #printable-report-canvas .page-count {
      position:absolute;right:${padding};bottom:calc(${padding} / 2);
      transform:translateY(50%);font:8pt Arial,sans-serif;
    }
    #printable-report-canvas .report-body {display:flow-root !important}
    #printable-report-canvas .report-body > div {display:flow-root !important}
    #printable-report-canvas table {border-collapse:collapse !important;line-height:1.15}
    #printable-report-canvas td,#printable-report-canvas th {color:black !important}
    #printable-report-canvas [contenteditable] {outline:none !important;background:transparent !important}
    @media screen { .physical-sheet:not([hidden]) + .physical-sheet:not([hidden]) {margin-top:18px !important} }
    @media print {html,body {background:white !important}}
  `;
  doc.head.replaceChildren(style);
}

function copyReport(source: HTMLElement) {
  const canvas = source.cloneNode(true) as HTMLElement;
  canvas.id='printable-report-canvas';
  canvas.removeAttribute('style');
  canvas.removeAttribute('hidden');
  canvas.className = '';
  canvas.querySelectorAll('button,.no-print,input[type=file],input[type=hidden],input[type=checkbox],input[type=radio]').forEach(el=>el.remove());
  canvas.querySelectorAll<HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement>('input,textarea,select').forEach(el=>{
    const value = document.createElement('span');
    value.className = 'printed-field';
    value.textContent = el instanceof HTMLSelectElement ? el.selectedOptions[0]?.text : el.value;
    el.replaceWith(value);
  });
  canvas.querySelectorAll('[contenteditable]').forEach(el=>el.removeAttribute('contenteditable'));
  canvas.querySelectorAll('img').forEach(img=>img.loading='eager');
  return canvas;
}

// Move complete rows to the following sheet and repeat their column headings.
// Range preserves the nested table structure and moves totals/signatures only once.
function splitBody(body: HTMLElement, bottom: number) {
  const doc = body.ownerDocument;
  const rows = Array.from(body.querySelectorAll<HTMLElement>('tbody > tr, [class~="group/assoc"]'));
  const blocks = Array.from(body.querySelectorAll<HTMLElement>(':scope > div > *'));
  const firstOverflow = (nodes: HTMLElement[]) => nodes.find(el=>el.getBoundingClientRect().bottom>bottom);
  const row = firstOverflow(rows);
  const point = row && row.previousElementSibling && row.getBoundingClientRect().top <= bottom + 1
    ? row : firstOverflow(blocks);
  if (!point || point.getBoundingClientRect().top <= body.getBoundingClientRect().top + 2) return;
  const table = point.closest('table');
  const heading = table?.tHead?.cloneNode(true);
  const range = doc.createRange();
  range.setStartBefore(point);
  range.setEnd(body, body.childNodes.length);
  const next = body.cloneNode(false) as HTMLElement;
  next.append(range.extractContents());
  if (heading) next.querySelector('table')?.prepend(heading);
  return next;
}

export async function layoutReport(doc: Document, source: HTMLElement, current:()=>boolean) {
  const canvas = copyReport(source);
  doc.body.replaceChildren(canvas);
  const sheets = Array.from(canvas.querySelectorAll<HTMLElement>('.word-paper-sheet'));
  for (const sheet of sheets) {
    const page = doc.createElement('section');
    page.className='physical-sheet';
    sheet.replaceWith(page);
    page.append(sheet);
  }
  await Promise.all(Array.from(doc.images, img=>img.decode().catch(()=>undefined)));
  void canvas.offsetHeight;
  await doc.fonts.ready;
  if (!current()) return 0;
  for (let i=0;i<sheets.length;i++) {
    const sheet = sheets[i];
    const page = sheet.parentElement!;
    const body = sheet.querySelector<HTMLElement>('.report-body')!;
    const rect = page.getBoundingClientRect();
    const room = rect.height - 2 * (body.getBoundingClientRect().top-rect.top) - 5;
    const fits = () => body.getBoundingClientRect().height <= room && body.scrollWidth <= body.clientWidth + 1;
    if (!fits()) {
      for (const scale of [0.96,0.92,0.88,0.84,0.8]) {
        body.style.zoom=String(scale);
        if (fits()) break;
      }
    }
    if (!fits()) {
      body.style.removeProperty('zoom');
      const tail = splitBody(body,body.getBoundingClientRect().top+room);
      if (tail) {
        const continuation = sheet.cloneNode(false) as HTMLElement;
        const wrapper = page.cloneNode(false) as HTMLElement;
        continuation.append(tail);
        wrapper.append(continuation);
        page.after(wrapper);
        sheets.splice(i+1,0,continuation);
      }
      // A single indivisible block or an unusually wide table.
      for (let retry=0;retry<4 && !fits();retry++) {
        const factor=Math.min(room/body.getBoundingClientRect().height,body.clientWidth/body.scrollWidth);
        body.style.zoom=String(Number(body.style.zoom || 1)*factor*0.99);
      }
    }
  }
  sheets.forEach((sheet,i)=>{
    const number=doc.createElement('span');
    number.className='page-count';
    number.textContent='Page '+(i+1)+' of '+sheets.length;
    sheet.parentElement!.append(number);
  });
  return sheets.length;
}
