// Everything on screen for K2K that isn't the world: distance, clock, route line, city cards
// and the picture you are left with when it ends.
import { CITIES, TOTAL_KM, clockAt, placeAt } from './k2k.js';

const nf = (n) => Math.round(n).toLocaleString('en-IN');
const INK = '#17181a', PAPER = '#f2f2f2', RED = '#ff2e2e';

export function createK2KUI({ onAgain, onMenu }) {
  const css = document.createElement('style');
  css.textContent = `
    #k2k { position:fixed; inset:0; z-index:6; pointer-events:none; font-family:monospace; color:${INK}; transition:color 1.2s; padding:max(14px,env(safe-area-inset-top,0px)) 20px 0; }
    #k2k.night { color:${PAPER}; }
    #k2k .row { display:flex; justify-content:space-between; align-items:flex-start; gap:16px; }
    #k2k .km { font-size:clamp(30px,6.5vmin,46px); font-weight:700; line-height:1; letter-spacing:-0.01em; font-variant-numeric:tabular-nums; }
    #k2k .km small { font-size:0.42em; letter-spacing:0.08em; margin-left:0.35em; }
    #k2k .sub { font-size:13px; margin-top:7px; letter-spacing:0.03em; }
    #k2k .r { text-align:right; } #k2k .clock { font-size:22px; font-weight:700; font-variant-numeric:tabular-nums; }
    #k2k .line { position:relative; height:2px; background:currentColor; margin-top:16px; opacity:0.9; }
    #k2k .line i { position:absolute; top:-3px; width:2px; height:8px; margin-left:-1px; background:currentColor; }
    #k2k .line b { position:absolute; top:-5px; width:12px; height:12px; margin-left:-6px; background:${RED}; transform:rotate(45deg); }
    #k2k .line u { position:absolute; top:-7px; width:2px; height:16px; margin-left:-1px; background:${RED}; }
    #k2kCity { position:fixed; inset:0; z-index:12; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; background:#f3f3f2; color:${INK}; font-family:monospace; opacity:0; pointer-events:none; transition:opacity 0.22s; padding:0 24px; }
    #k2kCity.night { background:#0c0d0f; color:${PAPER}; } #k2kCity.on { opacity:1; }
    #k2kCity h2 { margin:0; font-size:clamp(38px,11vmin,92px); letter-spacing:0.02em; line-height:1; text-transform:uppercase; }
    #k2kCity p { margin:14px 0 0; font-size:16px; } #k2kCity p + p { margin-top:6px; }
    #k2kEnd { position:fixed; inset:0; z-index:14; display:none; align-items:center; justify-content:center; gap:28px; background:#0a0a0b; color:${PAPER}; font-family:monospace; padding:18px; overflow:auto; }
    #k2kEnd.on { display:flex; } #k2kEnd img { height:min(82vh,620px); max-width:46vw; object-fit:contain; display:block; }
    #k2kEnd .side { max-width:320px; } #k2kEnd .side p { font-size:15px; line-height:1.55; margin:0 0 18px; }
    #k2kEnd button { display:block; width:100%; min-height:48px; margin-top:10px; font:700 15px monospace; letter-spacing:0.06em; cursor:pointer; background:transparent; color:${PAPER}; border:1px solid #6d6f73; }
    #k2kEnd button.go { background:${RED}; border-color:${RED}; color:#0a0a0a; } #k2kEnd button:focus-visible { outline:2px solid ${PAPER}; outline-offset:2px; }
    #k2kEnd .hint { font-size:13px; color:#a5a7ab; margin:12px 0 0; }
    @media (orientation:portrait) { #k2kEnd { flex-direction:column; gap:14px; justify-content:flex-start; } #k2kEnd img { height:auto; max-height:54vh; max-width:100%; } #k2kEnd .side { width:100%; max-width:420px; display:grid; grid-template-columns:1fr 1fr; gap:10px; } #k2kEnd .side p, #k2kEnd .go, #k2kEnd .hint { grid-column:1/-1; margin:0; } #k2kEnd button { margin:0; } }
    @media (max-height:460px) { #k2kEnd button { min-height:42px; margin-top:7px; } }`;
  document.head.appendChild(css);
  const el = (id, html) => { const d = document.createElement('div'); d.id = id; d.innerHTML = html; document.body.appendChild(d); return d; };
  const hud = el('k2k', `<div class="row"><div><div class="km"><span id="kKm">0</span><small>km</small></div><div class="sub" id="kNear"></div></div><div class="r"><div class="clock" id="kClock">06:00</div><div class="sub" id="kBest"></div></div></div>
    <div class="line">${CITIES.filter((c) => ['Jammu', 'Delhi', 'Nagpur', 'Hyderabad', 'Bengaluru', 'Madurai'].includes(c.name)).map((c) => `<i style="left:${c.km / TOTAL_KM * 100}%"></i>`).join('')}<u id="kMark" style="display:none"></u><b id="kDot" style="left:0"></b></div>`);
  const city = el('k2kCity', '<h2></h2><p></p><p></p>'), end = el('k2kEnd', `<img alt=""><div class="side"><p></p><button class="go">RIDE AGAIN</button><button class="copy">COPY SCORE</button><button class="menu">MENU</button><div class="hint"></div></div>`);
  hud.style.display = 'none';
  const $ = (id) => document.getElementById(id);
  let last = -1, shareText = '';
  end.querySelector('.go').addEventListener('click', () => { end.classList.remove('on'); onAgain(); });
  end.querySelector('.menu').addEventListener('click', onMenu);
  end.querySelector('.copy').addEventListener('click', async (e) => {
    const b = e.currentTarget;
    try { await navigator.clipboard.writeText(shareText); b.textContent = 'COPIED'; } catch { b.textContent = shareText; b.style.textTransform = 'none'; }
  });

  // the picture: the frame in which the bike burst, with how far it got
  function poster(still, km, won) {
    const c = document.createElement('canvas'); c.width = 1080; c.height = 1350;
    const x = c.getContext('2d'), s = Math.max(1080 / still.width, 1350 / still.height), w = still.width * s, h = still.height * s;
    // keep the wreck in frame: the bike rides left of centre in landscape
    const fx = still.width > still.height ? 0.47 : 0.5;
    x.drawImage(still, Math.min(0, Math.max(1080 - w, 540 - w * fx)), (1350 - h) / 2, w, h);
    const g = x.createLinearGradient(0, 760, 0, 1350); g.addColorStop(0, 'rgba(10,10,11,0)'); g.addColorStop(0.55, 'rgba(10,10,11,0.88)'); g.addColorStop(1, 'rgba(10,10,11,1)');
    x.fillStyle = g; x.fillRect(0, 700, 1080, 650);
    x.fillStyle = PAPER; x.textBaseline = 'alphabetic';
    x.font = '700 190px monospace'; const t = nf(km); x.fillText(t, 60, 1110); const tw = x.measureText(t).width; x.font = '700 60px monospace'; x.fillText('km', 60 + tw + 24, 1110);
    x.font = '40px monospace'; x.fillText(won ? 'Kashmir to Kanyakumari. Sunrise.' : `Shattered near ${placeAt(km).name}, ${clockAt(km)}`, 62, 1180);
    x.fillStyle = PAPER; x.fillRect(62, 1236, 956, 4); x.fillStyle = RED; x.save(); x.translate(62 + 956 * Math.min(1, km / TOTAL_KM), 1238); x.rotate(Math.PI / 4); x.fillRect(-14, -14, 28, 28); x.restore();
    x.fillStyle = PAPER; x.font = '28px monospace'; x.fillText('Srinagar', 62, 1296); x.textAlign = 'right'; x.fillText('Kanyakumari', 1018, 1296);
    return c.toDataURL('image/jpeg', 0.88);
  }
  return {
    show(on) { hud.style.display = on ? '' : 'none'; if (!on) return; end.classList.remove('on'); last = -1; },
    update(km, best, night) {
      hud.classList.toggle('night', night); city.classList.toggle('night', night);
      const k = Math.floor(km); if (k === last) return; last = k;
      $('kKm').textContent = nf(k); $('kNear').textContent = `near ${placeAt(km).name}`; $('kClock').textContent = clockAt(km);
      $('kDot').style.left = `${Math.min(100, km / TOTAL_KM * 100)}%`;
      $('kBest').textContent = best ? `best ${nf(best)} km` : `${nf(TOTAL_KM - k)} km to go`;
      $('kMark').style.display = best ? '' : 'none'; if (best) $('kMark').style.left = `${best / TOTAL_KM * 100}%`;
    },
    card(title, a, b) { const [h, p, q] = city.children; h.textContent = title; p.textContent = a; q.textContent = b; city.classList.add('on'); },
    hideCard() { city.classList.remove('on'); },
    end(still, { km, best, isBest, won, tries }) {
      const place = placeAt(km).name, date = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
      shareText = won ? `Kashmir to Kanyakumari on one life. ${nf(TOTAL_KM)} km, sunrise at the cape. NX500 K2K, ${date}` : `I rode ${nf(km)} km from Srinagar and shattered near ${place}. ${nf(TOTAL_KM - km)} km short of Kanyakumari. NX500 K2K, ${date}`;
      end.querySelector('img').src = poster(still, km, won); end.querySelector('img').alt = shareText;
      end.querySelector('p').textContent = won ? 'You ran out of India.' : isBest ? `Your furthest yet. ${nf(TOTAL_KM - km)} km short of Kanyakumari.` : `${nf(best - km)} km short of your best, ${nf(best)} km.`;
      end.querySelector('.copy').textContent = 'COPY SCORE';
      end.querySelector('.hint').textContent = `Ride ${tries} today. Everyone gets the same road until midnight. Press and hold the picture to save it.`;
      end.classList.add('on'); hud.style.display = 'none'; end.querySelector('.go').focus({ preventScroll: true });
    },
  };
}
