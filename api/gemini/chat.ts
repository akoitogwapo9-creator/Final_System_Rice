// The registry assistant now answers locally. Retire the old open-ended provider route.
export default function chat(_req:any,res:any){
  res.setHeader('Cache-Control','no-store');
  return res.status(410).json({blocked:true});
}
