// Only these fields (plus optional muted) may reach the public history.
// Units on the wire are tenths of a cm. Firmware thresholds use integer mm.
export const int=(n,a,b)=>Number.isInteger(n)&&n>=a&&n<=b;
const cm=(n,a,b)=>typeof n==='number'&&int(n*10,a,b);
export const keys='seq height_cm distance_cm water_level_cm rain_adc rain_intensity is_raining drain_blocked alarm status'.split(' ');
export function valid(s) {
  if(!s||typeof s!=='object'||Array.isArray(s)||Object.keys(s).length!==keys.length+Number(Object.hasOwn(s,"muted"))||keys.some(k=>!Object.hasOwn(s,k))) return false;
  const {seq,height_cm:h,distance_cm:d,water_level_cm:l,rain_adc:adc,rain_intensity:r,
    is_raining:wet,drain_blocked:b,alarm,status}=s;
  if(!int(seq,0,4294967295)||!cm(h,100,3500)||!int(adc,0,1024)||!int(r,0,100)||
     wet!==(r>=15)||typeof b!=='boolean'||typeof alarm!=='boolean') return false;
  if(Object.hasOwn(s,'muted')&&(typeof s.muted!=='boolean'||(s.muted&&!alarm)))return false;
  if(d===null) return l===null&&status==='SENSOR_FAULT';
  if(!cm(d,20,h*10+20)||!cm(l,0,h*10)||l*10!==Math.max(0,h*10-d*10)) return false;
  if(alarm ? l*10*100<h*10*64 : l*10*100>=h*10*70) return false;
  return status===(alarm?'FLOOD_CRITICAL':l*10*100>=h*10*40||(wet&&b)?'WARNING':wet||b?'WATCH':'NORMAL');
}

// A wet, obstructed inlet is an extra cue only BELOW the fixed depth warning.
// Count observations, not independent floods, time in state or people protected.
export function early(s) {
  return s.status==='WARNING' && s.is_raining && s.drain_blocked &&
         s.water_level_cm!==null && s.water_level_cm*10*100 < s.height_cm*10*40;
}
export function summarise(rows) {
  let peak_cm=null, faults=0, early_samples=0, critical_samples=0, muted_samples=0;
  for(const s of rows){
    if(s.water_level_cm===null) faults++;
    else if(peak_cm===null || s.water_level_cm>peak_cm) peak_cm=s.water_level_cm;
    if(early(s)) early_samples++;
    if(s.status==='FLOOD_CRITICAL') critical_samples++;
    if(s.muted===true) muted_samples++;
  }
  return {peak_cm,faults,early_samples,critical_samples,muted_samples};
}
