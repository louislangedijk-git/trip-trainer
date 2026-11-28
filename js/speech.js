// Web Speech API: text-to-speech (free, on-device voices) and optional speech recognition.
const synth = window.speechSynthesis;
let voices = [];

export const ttsSupported = () => !!synth;

export function initVoices() {
  if (!synth) return Promise.resolve([]);
  return new Promise(res => {
    let done = false;
    const load = () => {
      voices = synth.getVoices();
      if (voices.length && !done) { done = true; res(voices); }
    };
    load();
    synth.addEventListener?.('voiceschanged', load);
    setTimeout(() => { if (!done) { done = true; res(voices); } }, 2000);
  });
}

const tag = v => v.lang.replace('_', '-').toLowerCase();
export const langVoices = code => voices.filter(v => tag(v).split('-')[0] === code.toLowerCase());

function score(v, variant) {
  let s = 0;
  if (tag(v) === variant.toLowerCase()) s += 20;
  if (/premium|enhanced|natural|neural|wavenet|online/i.test(v.name)) s += 8;
  if (/google/i.test(v.name)) s += 4;
  if (v.localService) s += 2;
  if (/compact|eloquence|novelty|whisper|bad news|bells|bubbles/i.test(v.name)) s -= 15;
  return s;
}

export function rankedVoices(variant) {
  return langVoices(variant.split('-')[0]).sort((a, b) => score(b, variant) - score(a, variant));
}

export function bestVoice(variant, preferName) {
  const vs = rankedVoices(variant);
  return (preferName && vs.find(v => v.name === preferName)) || vs[0] || null;
}

let token = 0;
// Resolves true when finished, false if interrupted by another speak/stop.
export function speak(text, { lang = 'nl-NL', rate = 1, pitch = 1, voice = null } = {}) {
  return new Promise(res => {
    if (!synth || !text) return res(false);
    synth.cancel();
    const id = ++token;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = voice?.lang || lang;
    if (voice) u.voice = voice;
    u.rate = rate; u.pitch = pitch;
    // Safety net: some mobile browsers never fire onend.
    const t = setTimeout(done, 2500 + text.length * 140 / rate);
    function done() { clearTimeout(t); res(id === token); }
    u.onend = done; u.onerror = done;
    synth.speak(u);
  });
}

export function stop() { token++; synth?.cancel(); }

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
export const asrSupported = () => !!SR;

// Returns up to 5 transcript alternatives.
export function listen(lang) {
  return new Promise((res, rej) => {
    const r = new SR();
    r.lang = lang; r.interimResults = false; r.maxAlternatives = 5; r.continuous = false;
    let got = false;
    r.onresult = e => { got = true; res([...e.results[0]].map(a => a.transcript.trim()).filter(Boolean)); };
    r.onerror = e => {
      if (got) return;
      rej(new Error(e.error === 'not-allowed' ? 'Microphone blocked' : e.error === 'no-speech' ? 'Didn’t catch that' : 'Speech check unavailable'));
    };
    r.onend = () => { if (!got) rej(new Error('Didn’t catch that')); };
    stop();
    r.start();
  });
}
