// Built-in widgets. Each is a small self-contained HTML page shown as a live card (sandboxed iframe).
// Settings such as the city are written into the page, because a sandboxed card can't save anything itself.
const BASE = `<style>
  html,body{margin:0;height:100%;font:14px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#1f2328;background:#fff}
  .w{box-sizing:border-box;height:100%;padding:14px 16px;display:flex;flex-direction:column;gap:6px}
  .muted{color:#656d76;font-size:12px} .big{font-size:40px;font-weight:600;line-height:1.1}
  table{border-collapse:collapse;width:100%} td,th{text-align:center;padding:3px 0;font-size:12px}
</style>`;
const js = v => JSON.stringify(v).replace(/</g, '\\u003c');

export function weatherWidget(city) {
  return `<!doctype html><meta charset="utf-8">${BASE}<div class="w"><div class="muted" id="place">${''}Loading weather…</div>
<div style="display:flex;align-items:center;gap:12px"><div class="big" id="now">–</div><div><div id="desc"></div><div class="muted" id="hilo"></div></div></div>
<table><tr id="days"></tr><tr id="icons"></tr><tr id="temps"></tr></table><div class="muted" id="err" style="color:#cf222e"></div>
<div class="muted" style="margin-top:auto">Open-Meteo · updates every 15 min</div></div>
<script>
const CITY = ${js(city)};
const CODES = {0:['Clear','☀️'],1:['Mostly clear','🌤'],2:['Partly cloudy','⛅'],3:['Cloudy','☁️'],45:['Fog','🌫'],48:['Fog','🌫'],51:['Drizzle','🌦'],53:['Drizzle','🌦'],55:['Drizzle','🌦'],61:['Rain','🌧'],63:['Rain','🌧'],65:['Heavy rain','🌧'],66:['Freezing rain','🌧'],67:['Freezing rain','🌧'],71:['Snow','🌨'],73:['Snow','🌨'],75:['Heavy snow','❄️'],77:['Snow','🌨'],80:['Showers','🌦'],81:['Showers','🌦'],82:['Heavy showers','⛈'],85:['Snow showers','🌨'],86:['Snow showers','🌨'],95:['Thunderstorm','⛈'],96:['Thunderstorm','⛈'],99:['Thunderstorm','⛈']};
const code = c => CODES[c] || ['', ''];
const $ = id => document.getElementById(id);
async function load() {
  try {
    const g = await (await fetch('https://geocoding-api.open-meteo.com/v1/search?count=1&name=' + encodeURIComponent(CITY))).json();
    const p = g.results && g.results[0];
    if (!p) throw new Error('City not found: ' + CITY);
    const u = 'https://api.open-meteo.com/v1/forecast?latitude=' + p.latitude + '&longitude=' + p.longitude + '&current=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=5';
    const w = await (await fetch(u)).json();
    const unit = (w.current_units && w.current_units.temperature_2m) || '°C';
    $('place').textContent = p.name + (p.country ? ', ' + p.country : '');
    $('now').textContent = Math.round(w.current.temperature_2m) + unit;
    $('desc').textContent = code(w.current.weather_code).join(' ');
    $('hilo').textContent = 'H ' + Math.round(w.daily.temperature_2m_max[0]) + '° · L ' + Math.round(w.daily.temperature_2m_min[0]) + '°';
    const d = w.daily;
    $('days').innerHTML = d.time.map((t, i) => '<th>' + (i ? new Date(t + 'T12:00').toLocaleDateString([], { weekday: 'short' }) : 'Today') + '</th>').join('');
    $('icons').innerHTML = d.weather_code.map(c => '<td title="' + code(c)[0] + '">' + code(c)[1] + '</td>').join('');
    $('temps').innerHTML = d.time.map((t, i) => '<td>' + Math.round(d.temperature_2m_max[i]) + '° / ' + Math.round(d.temperature_2m_min[i]) + '°</td>').join('');
    $('err').textContent = '';
  } catch (e) { $('err').textContent = 'Could not load the weather: ' + e.message; if ($('place').textContent.startsWith('Loading')) $('place').textContent = CITY; }
}
load(); setInterval(load, 15 * 60 * 1000);
</script>`;
}

export function clockWidget(zone) {
  return `<!doctype html><meta charset="utf-8">${BASE}<div class="w" style="justify-content:center;align-items:center;text-align:center">
<div class="big" id="t"></div><div id="d"></div><div class="muted" id="z"></div></div>
<script>
const ZONE = ${js(zone || '')};
const o = ZONE ? { timeZone: ZONE } : {};
function tick() {
  const n = new Date();
  try {
    document.getElementById('t').textContent = n.toLocaleTimeString([], { ...o, hour: '2-digit', minute: '2-digit', second: '2-digit' });
    document.getElementById('d').textContent = n.toLocaleDateString([], { ...o, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    document.getElementById('z').textContent = ZONE || Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch (e) { document.getElementById('t').textContent = 'Unknown time zone: ' + ZONE; }
}
tick(); setInterval(tick, 1000);
</script>`;
}

export function calendarWidget() {
  return `<!doctype html><meta charset="utf-8">${BASE}<style>td{padding:5px 0;font-size:13px}.today{background:#0969da;color:#fff;border-radius:50%}.out{color:#b6bcc3}button{border:1px solid #d0d7de;background:#f6f8fa;border-radius:6px;cursor:pointer;padding:2px 9px}</style>
<div class="w"><div style="display:flex;align-items:center;gap:6px"><button id="p" aria-label="Previous month">‹</button><b id="m" style="flex:1;text-align:center"></b><button id="n" aria-label="Next month">›</button></div><table><thead><tr id="h"></tr></thead><tbody id="b"></tbody></table></div>
<script>
let view = new Date(); view.setDate(1);
const loc = new Intl.Locale(navigator.language), fd = (loc.getWeekInfo ? loc.getWeekInfo() : loc.weekInfo)?.firstDay;
const first = fd ? fd % 7 : 1; // 0 = Sunday, 1 = Monday
function draw() {
  const y = view.getFullYear(), mo = view.getMonth(), now = new Date();
  document.getElementById('m').textContent = view.toLocaleDateString([], { month: 'long', year: 'numeric' });
  document.getElementById('h').innerHTML = [...Array(7)].map((_, i) => '<th>' + new Date(2024, 0, 7 + first + i).toLocaleDateString([], { weekday: 'narrow' }) + '</th>').join('');
  const start = new Date(y, mo, 1 - ((new Date(y, mo, 1).getDay() - first + 7) % 7));
  let rows = '';
  for (let r = 0; r < 6; r++) {
    rows += '<tr>';
    for (let c = 0; c < 7; c++) {
      const d = new Date(start); d.setDate(start.getDate() + r * 7 + c);
      const cls = d.toDateString() === now.toDateString() ? 'today' : d.getMonth() !== mo ? 'out' : '';
      rows += '<td><span class="' + cls + '" style="display:inline-block;width:24px;line-height:24px">' + d.getDate() + '</span></td>';
    }
    rows += '</tr>';
  }
  document.getElementById('b').innerHTML = rows;
}
document.getElementById('p').onclick = () => { view.setMonth(view.getMonth() - 1); draw(); };
document.getElementById('n').onclick = () => { view.setMonth(view.getMonth() + 1); draw(); };
draw(); setInterval(draw, 60000);
</script>`;
}
