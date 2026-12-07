// DigiMuziek AI Spotter for LastWave
// LastWave runs this file as a function body: `LastWave` and `pluginId` already
// exist, import/export is not allowed, and the return at the end is the cleanup.

const PROXY_URL = 'https://www.digimuziek.nl/deezer-proxy.php';
const WAIT_MS = 1500;      // short wait, so skipping quickly costs no requests
const TIMEOUT_MS = 20000;  // the proxy sometimes runs several Deezer searches
const MAX_CACHE = 500;
const CARD_MS = 10000;     // how long a card stays that is not an AI hit on the current track

const cache = new Map();   // key -> Promise of the result
let stopped = false;
let timer = 0;
let lastTrackId = null;
let errorShown = false;
let autoRun = 0;           // sequence number: only the latest automatic check may show something
let checkedAlbum = null;   // album used to check the current track
let dismissedId = null;    // track whose notification was dismissed

// Switching a snippet off in LastWave removes its CSS right away, but its script
// keeps running until a restart. So the script looks for a marker in snippet.css
// and sends nothing when that is gone.
function isEnabled() {
  return getComputedStyle(document.documentElement).getPropertyValue('--dm-ai-spotter').trim() !== '';
}

// ── Remember albums ────────────────────────────────────────────────────────
// The player sometimes passes a track without its album, while the context menu
// does know it. An exact match needs the album, so we remember every album we
// come across per track (also after a restart).
const store = LastWave.storage(pluginId);
const albums = new Map(store.get('albums', []));

function learnAlbums(tracks) {
  let changed = false;
  for (const t of tracks) {
    const album = String((t && t.album) || '').trim();
    if (!album || !t.id || albums.get(t.id) === album) continue;
    albums.delete(t.id);
    albums.set(t.id, album);
    changed = true;
  }
  if (!changed) return;
  while (albums.size > MAX_CACHE) albums.delete(albums.keys().next().value);
  store.set('albums', [...albums]);
}

function albumOf(track) {
  return String(track.album || '').trim() || albums.get(track.id) || '';
}

// ── Clean up names ─────────────────────────────────────────────────────────
function cleanArtist(name) {
  return String(name || '').replace(/\s+-\s+Topic$/i, '').trim();
}

function cleanTitle(title, artist) {
  let t = String(title || '').trim();
  const prefix = artist.toLowerCase() + ' - ';
  if (t.toLowerCase().startsWith(prefix)) t = t.slice(prefix.length);
  // Only strip video terms; (Live) and (Remix) really are different recordings.
  const stripped = t.replace(
    /\s*[([](?:official\s+)?(?:(?:music|lyrics?|hd|4k)\s+)?(?:video|audio|visuali[sz]er|lyrics?)[)\]]/gi, '');
  return stripped.trim() || t;
}

// ── Ask Deezer through the proxy ──────────────────────────────────────────────
async function askProxy(artist, album, track) {
  const params = new URLSearchParams({ artist });
  if (album) params.set('album', album);
  if (track) params.set('track', track);
  const ctrl = new AbortController();
  const kill = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(PROXY_URL + '?' + params, { credentials: 'omit', signal: ctrl.signal });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    if (!data || data.error || !('ai' in data)) throw new Error('Unexpected response');
    return data;
  } finally {
    clearTimeout(kill);
  }
}

async function lookup(artist, album, title) {
  const result = await askProxy(artist, album, title);
  if (result.ai !== null || !album) return result;

  // Collaboration ("A & B", "A, B", "A feat. B")? Try the first name, but only
  // trust it if the album matches exactly too. Otherwise "Earth, Wind & Fire"
  // would turn into an artist called "Earth".
  const first = artist.split(/\s*,\s*|\s+(?:&|x|feat\.?|ft\.?)\s+/i)[0].trim();
  if (first && first !== artist) {
    const second = await askProxy(first, album, '');
    if (second.source === 'exact' && second.ai !== null) return second;
  }
  return result;
}

function check(track) {
  const artist = cleanArtist(track.artist);
  if (!artist || artist === 'Unknown Artist' || track.isPodcast) {
    return Promise.resolve({ ai: null });
  }
  const album = albumOf(track);
  const title = cleanTitle(track.title, artist);
  const key = JSON.stringify([artist, album, title]).toLowerCase();
  if (!cache.has(key)) {
    if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value);
    const job = lookup(artist, album, title);
    cache.set(key, job);
    job.catch(() => cache.delete(key)); // don't remember errors
  }
  return cache.get(key);
}

// ── Notifications ───────────────────────────────────────────────────────────────
// Our own card instead of LastWave.ui.showToast: the toast disappears too soon
// and plugins can't set its duration. Styling is in snippet.css.
let card = null;
let cardTimer = 0;

function hideCard() {
  clearTimeout(cardTimer);
  if (card) card.remove();
  card = null;
}

// sticky = stays until the next track or until dismissed
// badge = short text for the mini player, where the full card doesn't fit
function showCard(kind, badge, heading, lines, sticky) {
  hideCard();
  card = document.createElement('div');
  card.className = 'dm-ai-card dm-ai-' + kind;
  card.setAttribute('role', 'status');
  card.style.display = 'none'; // snippet.css overrides this, so switching off hides the card

  const text = document.createElement('div');
  text.className = 'dm-ai-text';
  [heading, ...lines].forEach((line, i) => {
    const el = document.createElement('div');
    el.className = i === 0 ? 'dm-ai-heading' : 'dm-ai-line';
    el.textContent = line; // never innerHTML: titles are untrusted text
    text.appendChild(el);
  });

  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'dm-ai-close';
  close.setAttribute('aria-label', 'Close notification');
  close.textContent = '×';

  const mini = document.createElement('button');
  mini.type = 'button';
  mini.className = 'dm-ai-badge';
  mini.textContent = badge;
  mini.title = [heading, ...lines, '(click to hide)'].join('\n');
  mini.setAttribute('aria-label', heading + '. Click to hide');

  for (const button of [close, mini]) {
    button.addEventListener('click', () => {
      if (sticky) dismissedId = lastTrackId;
      hideCard();
    });
  }

  card.append(text, close, mini);
  document.body.appendChild(card);
  if (!sticky) cardTimer = setTimeout(hideCard, CARD_MS);
}

function trackName(track) {
  return cleanArtist(track.artist) + ' – ' + track.title;
}

function showAi(track, result) {
  // Only an exact artist+album match is solid; anything else could be a namesake
  // or another album by the same artist.
  const exact = result.source === 'exact';
  const heading = exact ? 'AI music according to Deezer' : 'Possibly AI music (Deezer)';
  const lines = [trackName(track)];
  if (result.matchedAlbum) lines.push('Flagged album: ' + result.matchedAlbum);
  showCard('ai', exact ? 'AI' : 'AI?', heading, lines, track.id === lastTrackId);
}

function showError(err) {
  console.warn('[AI Spotter]', err);
  showCard('error', '!', 'AI Spotter: check failed', ['No usable response from digimuziek.nl'], false);
}

// ── Automatic: only notify on an AI flag ──────────────────────────────
async function autoCheck(track) {
  if (!isEnabled()) return;
  const run = ++autoRun;
  checkedAlbum = albumOf(track);
  try {
    const result = await check(track);
    errorShown = false;
    if (stopped || run !== autoRun || dismissedId === track.id) return;
    if (result.ai === true) showAi(track, result);
    else hideCard(); // an earlier, less certain notification no longer holds
  } catch (err) {
    // One error per outage, not one per track.
    if (!stopped && run === autoRun && !errorShown) { errorShown = true; showError(err); }
  }
}

function onTrack(track) {
  const id = track ? track.id : null;
  if (id === lastTrackId) return;
  lastTrackId = id;
  dismissedId = null;
  checkedAlbum = null;
  autoRun++;
  clearTimeout(timer);
  hideCard();
  if (!track) return;
  learnAlbums([track]);
  timer = setTimeout(() => autoCheck(track), WAIT_MS);
}

// Queue details sometimes arrive later. If we only now learn the album of the
// current track, check again.
function onQueue(queue) {
  learnAlbums(queue || []);
  const track = LastWave.player.getCurrentTrack();
  if (track && track.id === lastTrackId && checkedAlbum === '' && albumOf(track)) autoCheck(track);
}

// ── Manual: always show a result ───────────────────────────────────────────
async function onMenu(track) {
  if (!isEnabled()) return; // the menu item stays visible until LastWave restarts
  learnAlbums([track]);
  if (track.id === lastTrackId) {
    // This result takes priority over an automatic check still running.
    clearTimeout(timer);
    autoRun++;
    checkedAlbum = albumOf(track);
  }
  try {
    const result = await check(track);
    if (stopped) return;
    if (result.ai === true) showAi(track, result);
    else if (result.ai === false) showCard('clean', 'OK', 'No AI flag on Deezer', [trackName(track)], false);
    else showCard('unknown', '?', 'Unknown: no reliable match on Deezer', [trackName(track)], false);
  } catch (err) {
    if (!stopped) showError(err);
  }
}

const offMenu = LastWave.ui.registerTrackMenuItem(
  { id: 'digimuziek-ai-check', label: 'Check for AI (Deezer)', onClick: onMenu }, pluginId);
const offTrack = LastWave.events.on('trackChange', onTrack);
const offQueue = LastWave.events.on('queueUpdate', onQueue);
learnAlbums(LastWave.player.getQueue());
onTrack(LastWave.player.getCurrentTrack());

return () => {
  stopped = true;
  clearTimeout(timer);
  hideCard();
  if (typeof offTrack === 'function') offTrack();
  if (typeof offQueue === 'function') offQueue();
  offMenu();
};
