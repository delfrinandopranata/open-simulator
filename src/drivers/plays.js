/** Runs in the page: whether its videos and sounds play, and for everybody. For the step `assertPlays`. */

/** At most this many are started, each for this long at most, in milliseconds. */
export const MOST_MEDIA = 20;
const START_TIME = 10_000;
export const HOW = { most: MOST_MEDIA, time: START_TIME };

/** Resolves to `{problems, played, skipped, more}`, each problem as `{name, why}`. */
export async function mediaProblems({ most, time }) {
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const isSeen = (el) => {
    const { width, height } = el.getBoundingClientRect();
    return width > 1 && height > 1 && (el.checkVisibility?.({ visibilityProperty: true }) ?? true);
  };
  const addressOf = (el) => el.currentSrc || el.src || [...el.querySelectorAll('source')].map((one) => one.src).find(Boolean) || '';
  const nameOf = (el) => {
    const words = el.getAttribute('aria-label') || el.title || (el.id && `#${el.id}`);
    const address = addressOf(el);
    const file = /^https?:/.test(address) ? address.split(/[?#]/)[0].split('/').pop() : '';
    return `${el.localName} ${words || file || 'without a name'}`;
  };
  /** What the server says about a file that the browser cannot use. */
  const ask = async (address) => {
    if (!/^https?:/.test(address)) return {};
    try {
      const stop = new AbortController();
      const answer = await fetch(address, { headers: { range: 'bytes=0-0' }, signal: stop.signal });
      const said = { status: answer.status, type: answer.headers.get('content-type') ?? '' };
      stop.abort();
      return said;
    } catch {
      return {}; // another site need not say
    }
  };
  /** Why it does not play, or `skip` if it is this browser that lacks the format. */
  const whyBroken = async (el) => {
    const address = addressOf(el);
    if (!address) return { why: 'it has no file' };
    const { status, type = '' } = await ask(address);
    if (status >= 400) return { why: `its file is not there: the server answers ${status}` };
    if (/^text\/html/.test(type)) return { why: 'the server sends a web page in place of its file' };
    const types = [...el.querySelectorAll('source[type]')].map((one) => one.type);
    const format = type && /^(video|audio)\//.test(type) ? type : types[0];
    // Chromium comes without the formats that cost a licence.
    if ((format && !el.canPlayType(format)) || /\.(mp4|m4v|m4a|mov|aac|m3u8)$/i.test(address.split(/[?#]/)[0])) return { skip: format || 'this format' };
    return { why: `the browser cannot use its file${el.error?.message ? `: ${el.error.message}` : ''}` };
  };
  const hasSound = (el) => (el.webkitAudioDecodedByteCount ?? 0) > 0 || el.mozHasAudio === true || (el.audioTracks?.length ?? 0) > 0;
  /** A button of the page's own beside it, or around it. */
  const hasButton = (el) => {
    for (let place = el, i = 0; place && i < 4 && place !== document.body; place = place.parentElement, i++) {
      if (place.matches('button, a[href], [role="button"]') || [...place.querySelectorAll('button, [role="button"], input[type="range"], [role="slider"]')].some(isSeen)) return true;
    }
    return Boolean(el.onclick) || getComputedStyle(el).cursor === 'pointer';
  };
  const captionsOf = async (el) => {
    const tracks = [...el.querySelectorAll('track')].filter((one) => !one.kind || ['subtitles', 'captions'].includes(one.kind));
    if (!tracks.length) return el.textTracks.length ? undefined : 'it has sound and no captions, so who cannot hear it misses what is said. Add <track kind="captions" srclang="en" src="...">';
    for (const one of tracks) {
      const before = one.track.mode;
      if (before === 'disabled') one.track.mode = 'hidden';
      for (const until = Date.now() + 5_000; one.readyState < 2 && Date.now() < until; ) await pause(50);
      const lines = one.track.cues?.length ?? 0;
      const state = one.readyState;
      one.track.mode = before;
      if (state === 3) return `its captions do not load: ${one.src.split(/[?#]/)[0] || 'the track has no src'}`;
      if (state === 2 && !lines) return `its captions hold no line: ${one.src.split(/[?#]/)[0]}`;
    }
    return undefined;
  };

  const all = [...document.querySelectorAll('video, audio')].filter((el) => el.localName === 'audio' || isSeen(el));
  const problems = [];
  const skipped = [];
  let played = 0;
  for (const el of all.slice(0, most)) {
    const name = nameOf(el);
    const tell = (why) => problems.push({ name, why });
    const startsItself = el.autoplay;
    const before = { paused: el.paused, muted: el.muted, at: el.currentTime };
    if (startsItself && el.localName === 'video' && !el.playsInline) tell('it starts by itself, and an iPhone does not play it within the page. Add playsinline');
    let isRunning = false;
    if (el.srcObject) continue; // a call or a camera
    el.muted = true;
    const start = el.currentTime;
    let refused;
    const begin = Date.now();
    el.play().catch((err) => (refused = err));
    while (Date.now() - begin < time) {
      if (el.currentTime > start + 0.05 || (el.ended && el.currentTime > 0)) {
        isRunning = true;
        break;
      }
      if (el.error || el.networkState === 3 || refused?.name === 'NotSupportedError') break;
      await pause(50);
    }
    if (isRunning) {
      played++;
      await pause(150); // the sound comes a moment later
      const sounds = hasSound(el);
      if (startsItself && !before.muted && sounds) tell('it is meant to start by itself, and browsers do not start anything with sound. Add muted, or let people start it');
      const captions = el.localName === 'video' && !(startsItself && before.muted) && sounds && (await captionsOf(el));
      if (captions) tell(captions);
      if (before.paused && !startsItself && !el.controls && !hasButton(el)) tell('nothing starts it: it has no controls, and there is no button beside it');
    } else if (el.error || el.networkState === 3 || refused?.name === 'NotSupportedError') {
      const { why, skip } = await whyBroken(el);
      if (skip) skipped.push({ name, format: skip });
      else tell(`it does not play, because ${why}`);
    } else tell(`it does not begin to play within ${time / 1000} seconds`);
    // One that starts by itself may not have begun yet.
    if (before.paused && !(startsItself && before.muted)) {
      el.pause();
      if (isRunning && Number.isFinite(before.at)) el.currentTime = before.at;
    }
    el.muted = before.muted;
  }
  return { problems, played, skipped, more: Math.max(0, all.length - most) };
}
