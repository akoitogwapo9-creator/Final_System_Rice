import React from 'react';
export const baseLogos = ['/assets/da_logo.svg','/assets/silago_seal.png','/assets/bag_ong_silago.svg'];
export function publicImage(src:string) {
  return baseLogos.includes(src) || /^data:image\/(png|jpeg|webp);base64,/.test(src) || /^https:\/\//.test(src);
}

export function registryMarks(input?:string[],limit=5) {
  return [...new Set((Array.isArray(input)?input:baseLogos).filter(src=>typeof src==='string' && publicImage(src)))].slice(0,limit);
}
export function LogoRow({logos,size,className='',limit=5}:{logos?:string[];limit?:number;size?:number;className?:string}){
  const list=registryMarks(logos,limit);
  if(!list.length)return null;
  return <div className={'flex flex-wrap items-center gap-1 '+className}>
    {list.map((src,i)=><span key={src} className={'grid shrink-0 place-items-center bg-white overflow-hidden rounded-full p-0.5 '+(size?'':'w-8 h-8 sm:w-10 sm:h-10')}
      style={size?{width:size,height:size}:undefined}>
      <img src={src} referrerPolicy="no-referrer" alt={src===baseLogos[1]?'Silago':'Logo '+(i+1)}
        className="block h-full w-full min-h-0 min-w-0 object-contain" style={{borderRadius:'50%',clipPath:'circle(50%)',aspectRatio:'1 / 1',objectFit:'contain'}}/>
    </span>)}
  </div>;
}
