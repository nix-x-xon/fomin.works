// Weather is representative of a time zone, never a precise visitor location.
const places = {'Europe/Warsaw':[52.23,21.01],'Europe/London':[51.51,-0.13],'Europe/Paris':[48.86,2.35],'Europe/Berlin':[52.52,13.41],'Europe/Kyiv':[50.45,30.52],'America/New_York':[40.71,-74.01],'America/Chicago':[41.88,-87.63],'America/Denver':[39.74,-104.99],'America/Los_Angeles':[34.05,-118.24],'America/Toronto':[43.65,-79.38],'America/Sao_Paulo':[-23.55,-46.63],'Asia/Tokyo':[35.68,139.69],'Asia/Shanghai':[31.23,121.47],'Asia/Kolkata':[28.61,77.21],'Australia/Sydney':[-33.87,151.21],'Pacific/Auckland':[-36.85,174.76]};
const states=['clear','cloudy','rain','snow','fog'];
export async function localWeather(firstFrame) {
  const override=new URLSearchParams(location.search).get('weather');
  if(states.includes(override)) return {kind:override,source:'preview'};
  const fallback={kind:'rain',source:'fallback'};
  try {
    const cached=sessionStorage.getItem('city-weather');
    if(cached) {const value=JSON.parse(cached);return states.includes(value.kind)?value:fallback;}
    // Persist before requesting, including failures: never retry automatically this tab.
    sessionStorage.setItem('city-weather',JSON.stringify(fallback));
  } catch { return fallback; }
  const coord=places[Intl.DateTimeFormat().resolvedOptions().timeZone];
  if(!coord) return fallback;
  // Preview and cached values are ready for the first paint. Start a live
  // request's timeout only after the GPU has finished the expensive startup.
  if (firstFrame) await firstFrame;
  const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),2500);
  try {
    const response=await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${coord[0]}&longitude=${coord[1]}&current=weather_code`,{signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer'});
    // Bound the wait for a response, not the main thread's wait to read it.
    // A long WebGL draw can otherwise abort an already downloaded body.
    clearTimeout(timer);
    if(!response.ok) return fallback;
    const code=(await response.json()).current?.weather_code;
    if(![0,1,2,3,45,48,51,53,55,56,57,61,63,65,66,67,71,73,75,77,80,81,82,85,86,95,96,99].includes(code)) return fallback;
    const kind=code===0?'clear':code<=3?'cloudy':code<=48?'fog':[71,73,75,77,85,86].includes(code)?'snow':'rain';
    const value={kind,source:'Open-Meteo'};
    try {sessionStorage.setItem('city-weather',JSON.stringify(value));} catch {}
    return value;
  } catch {return fallback;} finally {clearTimeout(timer);}
}
