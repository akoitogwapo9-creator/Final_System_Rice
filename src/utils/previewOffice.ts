import JSZip from 'jszip';
import { Document as WordDocument, Packer, ImageRun, Paragraph, PageOrientation,
  HorizontalPositionRelativeFrom, VerticalPositionRelativeFrom, TextWrappingType } from 'docx';
import * as XLSX from 'xlsx';
import type { Paper } from './reportPages';

export type OfficeFormat = 'docx' | 'xlsx';
const inches = (size:string) => parseFloat(size) / (size.endsWith('mm') ? 25.4 : 1);
const twips = (n:number) => Math.round(n * 1440);

async function inlineLogo(url:string) {
  // Decode once, including SVG seals. Avoid copying multi-megabyte source
  // images into each page when the printed mark is only 40 CSS pixels wide.
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.referrerPolicy = 'no-referrer';
  image.src = url;
  try { await image.decode(); }
  catch { throw new Error('A report logo could not be embedded. Replace it with an uploaded image.'); }
  const canvas = document.createElement('canvas');
  const ratio = Math.min(1, 320 / Math.max(image.naturalWidth,image.naturalHeight));
  canvas.width = Math.max(1,Math.round(image.naturalWidth * ratio));
  canvas.height = Math.max(1,Math.round(image.naturalHeight * ratio));
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image,0,0,canvas.width,canvas.height);
  return canvas.toDataURL('image/png');
}

// Use the preview's own styles and paper-sized viewport. Outer UI zoom never
// enters the SVG. All image resources must be embedded before rasterization.
async function renderPage(page:HTMLElement, css:string, width:number, height:number,
  logos:Map<string,Promise<string>>) {
  const root=document.createElement('div');
  root.id='printable-report-canvas';
  const style=document.createElement('style');
  style.textContent=css+' #printable-report-canvas {font-family:Arial,sans-serif;color:black;line-height:1.5;}';
  root.append(style,page);
  await Promise.all(Array.from(page.querySelectorAll('img'),async img=>{
    const url=img.src;
    if (!logos.has(url)) logos.set(url,inlineLogo(url));
    img.removeAttribute('srcset');
    img.src=await logos.get(url)!;
    await img.decode();
  }));
  const markup=new XMLSerializer().serializeToString(root);
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'"><foreignObject width="100%" height="100%">'+markup+'</foreignObject></svg>';
  const raster=new Image();
  raster.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
  await raster.decode();
  const canvas=document.createElement('canvas');
  canvas.width=Math.round(width*3);
  canvas.height=Math.round(height*3);
  const context=canvas.getContext('2d')!;
  context.fillStyle='#fff';
  context.fillRect(0,0,canvas.width,canvas.height);
  context.drawImage(raster,0,0,canvas.width,canvas.height);
  const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('Unable to encode page.')),'image/png'));
  canvas.width=canvas.height=0;
  return new Uint8Array(await blob.arrayBuffer());
}

function word(pages:Uint8Array[], width:number, height:number, margin:number) {
  const landscape=width>height;
  const size={width:twips(Math.min(width,height)),height:twips(Math.max(width,height)),
    orientation:landscape?PageOrientation.LANDSCAPE:PageOrientation.PORTRAIT};
  const m=twips(margin);
  const children=pages.map((data,index)=>new Paragraph({
    pageBreakBefore:index>0,spacing:{before:0,after:0},
    children:[new ImageRun({type:'png',data,
      transformation:{width:width*96,height:height*96},
      altText:{title:'Report page '+(index+1),description:'Official report print layout',name:'Page '+(index+1)},
      floating:{
        horizontalPosition:{relative:HorizontalPositionRelativeFrom.PAGE,offset:0},
        verticalPosition:{relative:VerticalPositionRelativeFrom.PAGE,offset:0},
        wrap:{type:TextWrappingType.NONE},allowOverlap:true,
      }})]
  }));
  return Packer.toBlob(new WordDocument({sections:[{properties:{page:{size,margin:{top:m,left:m,bottom:m,right:m,header:0,footer:0}}},children}]}));
}

const relNS='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const relationships=(items:string)=>'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+items+'</Relationships>';
const relation=(id:number,type:string,target:string)=>'<Relationship Id="rId'+id+'" Type="'+relNS+'/'+type+'" Target="'+target+'"/>';
const marker=(row:number,col:number)=>'<xdr:col>'+col+'</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>'+row+'</xdr:row><xdr:rowOff>0</xdr:rowOff>';

// Separate print areas keep page boundaries intact in Excel. The Records tab
// contains editable values, outside the printable image layout.
async function excel(pages:Uint8Array[],width:number,height:number,rows:string[][]) {
  const workbook=XLSX.utils.book_new();
  const print=XLSX.utils.aoa_to_sheet(pages.flatMap(()=>[[''],[''],[''],[''],['']]));
  const areas:string[]=[];
  print['!cols']=[{width:Math.ceil(width*12)}];
  print['!rows']=pages.flatMap((_,i)=>{
    const start=i*5+1;
    areas.push('Report!$A$'+start+':$A$'+(start+3));
    return [...Array.from({length:4},()=>({hpt:height*72/4})),{hpt:6}];
  });
  XLSX.utils.book_append_sheet(workbook,print,'Report');
  const data=XLSX.utils.aoa_to_sheet(rows);
  data['!cols']=Array.from({length:rows.reduce((n,r)=>Math.max(n,r.length),0)},(_,j)=>({
    wch:rows.reduce((w,r)=>Math.min(65,Math.max(w,(r[j]||'').length+3)),14)
  }));
  XLSX.utils.book_append_sheet(workbook,data,'Records');
  workbook.Workbook={Names:[{Name:'_xlnm.Print_Area',Sheet:0,Ref:areas.join(',')}]};
  const zip=await JSZip.loadAsync(XLSX.write(workbook,{type:'array',bookType:'xlsx'}));
  const sheet='xl/worksheets/sheet1.xml';
  const code=Math.max(width,height)>12?14:Math.max(width,height)>11.1?9:1;
  const orientation=width>height?'landscape':'portrait';
  const xml=await zip.file(sheet)!.async('string');
  zip.file(sheet,xml.replace(/<sheetPr[^>]*\/>/,'')
    .replace('<dimension ', '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ')
    .replace('<sheetView ', '<sheetView showGridLines="0" zoomScale="75" ')
    .replace('</worksheet>','<printOptions horizontalCentered="1" verticalCentered="1"/><pageMargins left="0" right="0" top="0" bottom="0" header="0" footer="0"/>'+
      '<pageSetup paperSize="'+code+'" orientation="'+orientation+'" fitToWidth="1" fitToHeight="1"/>'+
      '<drawing r:id="rId1"/></worksheet>'));
  zip.file('xl/worksheets/_rels/sheet1.xml.rels',relationships(relation(1,'drawing','../drawings/drawing1.xml')));
  const images=pages.map((png,i)=>{
    zip.file('xl/media/page'+(i+1)+'.png',png);
    return '<xdr:oneCellAnchor><xdr:from>'+marker(5*i,0)+'</xdr:from><xdr:ext cx="'+Math.round(width*914400)+'" cy="'+Math.round(height*914400)+'"/>'+
      '<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="'+(i+1)+'" name="Page '+(i+1)+'"/><xdr:cNvPicPr/></xdr:nvPicPr>'+
      '<xdr:blipFill><a:blip r:embed="rId'+(i+1)+'"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>'+
      '<xdr:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>';
  });
  zip.file('xl/drawings/drawing1.xml','<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="'+relNS+'">'+images.join('')+'</xdr:wsDr>');
  zip.file('xl/drawings/_rels/drawing1.xml.rels',relationships(images.map((_,i)=>relation(i+1,'image','../media/page'+(i+1)+'.png')).join('')));
  const ct='[Content_Types].xml';
  zip.file(ct,(await zip.file(ct)!.async('string')).replace('</Types>','<Default Extension="png" ContentType="image/png"/><Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/></Types>'));
  return zip.generateAsync({type:'blob',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}

export async function previewFile(doc:Document,paper:Paper,format:OfficeFormat) {
  const pages=Array.from(doc.querySelectorAll<HTMLElement>('.physical-sheet:not([hidden])'));
  if(!pages.length) throw new Error('Wait for the preview to finish loading.');
  const width=inches(paper.width),height=inches(paper.height);
  const css=doc.head.querySelector('style')!.textContent!;
  const rows:string[][]=[];
  const snapshots=pages.map(page=>{
    if(format==='xlsx') {
      rows.push([page.querySelector('.page-count')?.textContent||'']);
      const text=page.querySelector<HTMLElement>('.report-body')?.innerText ?? '';
      for(const line of text.split('\n')) if(line.trim()) rows.push(line.split('\t'));
    }
    rows.push([]);
    return page.cloneNode(true) as HTMLElement;
  });
  const logos=new Map<string,Promise<string>>();
  const images:Uint8Array[]=[];
  for(const snapshot of snapshots) images.push(await renderPage(snapshot,css,width*96,height*96,logos));
  return format==='docx'?word(images,width,height,inches(paper.padding)):excel(images,width,height,rows);
}

