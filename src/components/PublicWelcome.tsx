import React from 'react';
import { LockKeyhole, Sprout, MapPinned, Wheat } from 'lucide-react';

function RiceFields() {
  return <svg viewBox="0 0 600 460" className="w-full" role="img" aria-label="Illustration of rice fields at sunrise in Silago">
    <defs>
      <linearGradient id="dawn" x2="0" y2="1"><stop stopColor="#83c9bd"/><stop offset=".62" stopColor="#ffe3a0"/></linearGradient>
      <clipPath id="frame"><rect width="600" height="460" rx="30"/></clipPath>
    </defs>
    <g clipPath="url(#frame)">
      <rect width="600" height="460" fill="url(#dawn)"/>
      <circle cx="404" cy="138" r="78" fill="#fff3c4"/>
      <path d="M0 200Q70 172 140 114T310 164L355 183Q470 140 600 78V315H0" fill="#77a98a"/>
      <path d="M0 92Q80 103 192 189T448 182Q525 115 600 136V298H0" fill="#317765"/>
      <path d="M0 190Q85 184 185 222T432 222L600 167V350H0" fill="#125744"/>
      <path d="M0 244Q239 271 600 214V460H0" fill="#e6c555"/>
      {['#97b64d','#659947','#357643','#14543e'].map((fill,i)=><g key={fill} transform={`translate(0 ${i*42})`}>
        <path d="M0 249 Q190 292 356 257T600 245 V470H0" fill={fill}/>
        <path d="M0 258 Q190 301 356 266T600 254" stroke="#fbe695" strokeWidth="3" fill="none" opacity=".75"/>
      </g>)}
      <path d="M339 245Q190 264 340 284T329 329Q198 346 52 460H166Q205 385 360 344T348 277Q217 267 339 245" fill="#f5dc8b"/>
      <g fill="#103f34"><path d="M107 252l6-94 4 94M149 253l-5-67 12 67"/>
      {[0,1].map(i=><g key={i} transform={i?'translate(145 187) scale(.7)':'translate(113 159)'}>{[0,45,100,165,210,285].map(a=><path key={a} transform={`rotate(${a})`} d="M0 0Q26 -30 57 1Q30 -8 0 0"/>)}</g>)}</g>
      <path d="M198 80q12-6 22 5q6-12 22-11M254 59q8-4 16 4q6-9 15-8" stroke="#285b50" fill="none" strokeWidth="3"/>
      {Array.from({length:15},(_,i)=><g key={i} transform={`translate(${336+i*20} 470) rotate(${i%3*12-20}) scale(${.7+i%4*.19})`} fill="#eac359">
        <path d="M0 0Q-4-75 21-100M0-12L-19-63L0-30L22-66" stroke="#caac48" strokeWidth="2"/>
        {[0,1,2,3,4].map(j=><ellipse key={j} cx={6+j*4} cy={-72-j*7} rx="4" ry="7"/>)}
      </g>)}
    </g>
  </svg>;
}

export function PublicWelcome({open}:{open:()=>void}) {
  return <main className="min-h-dvh bg-[#f7f7ef] text-[#103c32]">
    <header className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 py-5 sm:px-10">
      <div className="flex items-center gap-3">
        <img src="/assets/silago_seal.png" alt="" className="h-11 w-11"/>
        <div><b className="block font-serif text-base sm:text-xl">Municipality of Silago</b><span className="text-xs">Southern Leyte</span></div>
      </div>
      <button type="button" onClick={open} className="flex shrink-0 items-center gap-2 rounded-full bg-[#124d3e] px-4 py-3 text-xs font-bold text-white hover:bg-[#206751]"><LockKeyhole size={15}/>Staff Login</button>
    </header>
    <section className="bg-[#073e34] text-white">
      <div className="mx-auto grid max-w-7xl items-center gap-9 px-6 py-12 sm:px-10 lg:grid-cols-2 lg:py-16">
        <div>
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-[#f8d785]"><Sprout size={20}/>Municipal Agriculture Office</p>
          <h1 className="my-6 font-serif text-5xl font-bold leading-tight sm:text-6xl lg:text-7xl">Silago Rice<br/>Farm Registry</h1>
          <p className="max-w-md text-lg leading-relaxed text-emerald-50">From the coast to the uplands, the Municipal Agriculture Office helps rice farmers register their land and access agricultural support.</p>
          <a href="#services" className="mt-7 inline-block rounded-full bg-[#f8d785] px-6 py-3 text-sm font-bold text-[#103c32] hover:bg-amber-100">Explore our services ↓</a>
        </div>
        <RiceFields/>
      </div>
    </section>
    <section id="services" aria-label="Municipal services" className="mx-auto grid max-w-7xl gap-8 px-6 py-12 sm:px-10 md:grid-cols-3">
      {([
        [Wheat,'Farm registration','Staff help farmers register their farms and keep parcel details up to date.'],
        [MapPinned,'Field mapping','Field technicians help identify rice fields and document farm boundaries.'],
        [Sprout,'Planting support','The agriculture office coordinates planting activities and seed distribution.']
      ] as const).map(([Icon,title,body])=><article key={title}><Icon size={26} className="text-emerald-700"/><h2 className="mb-2 mt-3 font-serif text-2xl font-bold">{title}</h2><p className="leading-relaxed text-slate-600">{body}</p></article>)}
    </section>
    <footer className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 border-t border-emerald-900/15 px-6 py-6 text-sm sm:px-10"><img src="/assets/da_logo.svg" className="w-10" alt="Department of Agriculture"/><img src="/assets/bag_ong_silago.svg" className="w-10" alt="Bag-ong Silago"/><span>Municipal Agriculture Office · Silago, Southern Leyte</span></footer>
  </main>;
}
