import React, { useLayoutEffect, useRef, useState } from 'react';
import { layoutReport, prepareFrame, type Paper } from '../utils/reportPages';

export type ReportPrinter = {
  print: (title:string)=>void;
  exportFile: (title:string, format:'docx'|'xlsx')=>Promise<void>;
};

type Props = {
  source: React.RefObject<HTMLDivElement | null>;
  printer: React.RefObject<ReportPrinter | null>;
  paper: Paper;
  single: boolean;
  index: number;
  zoom: number;
  editing: boolean;
  onCount: (count:number)=>void;
};

export function ReportPreview({source,printer,paper,single,index,zoom,editing,onCount}:Props) {
  const frame=useRef<HTMLIFrameElement>(null);
  const [height,setHeight]=useState(0);
  const [ready,setReady]=useState(false);
  const [failed,setFailed]=useState(false);
  const selection=useRef({single,index});
  const {width,height:pageHeight,padding}=paper;

  function showPages() {
    const doc=frame.current?.contentDocument;
    if (!doc) return;
    const pages=doc.querySelectorAll<HTMLElement>('.physical-sheet');
    const {single,index}=selection.current;
    pages.forEach((page,i)=>page.hidden=single && i!==Math.min(index,pages.length)-1);
    const canvas=doc.getElementById('printable-report-canvas');
    if (canvas) setHeight(Math.ceil(canvas.getBoundingClientRect().height));
  }

  useLayoutEffect(()=>{
    selection.current={single,index};
    showPages();
  },[single,index]);

  useLayoutEffect(()=>{
    const element=source.current;
    const iframe=frame.current;
    const doc=iframe?.contentDocument;
    if (!element || !iframe || !doc) return;
    doc.open();
    doc.write('<!doctype html><html><head></head><body></body></html>');
    doc.close();
    prepareFrame(doc,{width,height:pageHeight,padding});
    let revision=0;
    let waiting='';
    let timer=0;
    let valid=false;
    const print=(title:string)=>{
      if (!valid) { waiting=title;return; }
      doc.title=title;
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    };
    async function exportFile(title:string,format:'docx'|'xlsx') {
      const {previewFile}=await import('../utils/previewOffice');
      if(!valid || !doc) throw new Error('Preview is updating. Please try again when the pages appear.');
      const blob=await previewFile(doc,paper,format);
      const link=document.createElement('a');
      link.href=URL.createObjectURL(blob);
      link.download=title.replace(/[^a-zA-Z0-9_-]+/g,'_')+'.'+format;
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),60000);
    }
    printer.current={print,exportFile};
    const update=()=>{
      const current=++revision;
      valid=false;
      setReady(false);
      window.clearTimeout(timer);
      timer=window.setTimeout(async()=>{
        try {
          const count=await layoutReport(doc,element,()=>revision===current);
          if (current!==revision || !count) return;
          onCount(count);
          showPages();
          setFailed(false);
          valid=true;
          setReady(true);
          if (waiting) {const title=waiting; waiting='';print(title);}
        } catch(error) {
          if (current!==revision) return;
          console.error('Report layout failed',error);
          setFailed(true);
        }
      },editing?150:20);
    };
    const observer=new MutationObserver(update);
    observer.observe(element,{childList:true,subtree:true,attributes:true,characterData:true});
    element.addEventListener('input',update);
    update();
    return ()=>{
      revision++;
      window.clearTimeout(timer);
      observer.disconnect();
      element.removeEventListener('input',update);
      printer.current=null;
    };
  },[source,printer,width,pageHeight,padding,onCount,editing]);

  return <>
    {failed && <p role="alert">Unable to prepare the report. Reopen Reports to retry.</p>}
    {!editing && !ready && !failed && <p role="status">Preparing print preview...</p>}
    <div style={{position:editing?'absolute':'relative',left:editing?'-100000px':undefined,
      width:'calc('+width+' * '+zoom+')',height:height*zoom,flexShrink:0,
      visibility:editing||!ready?'hidden':'visible',marginInline:'auto'}}>
      <iframe title="Official report print preview" ref={frame}
        style={{display:'block',border:0,width,height:height||pageHeight,transformOrigin:'top left',
          transform:'scale('+zoom+')',pointerEvents:editing?'none':'auto'}}/>
    </div>
  </>;
}
