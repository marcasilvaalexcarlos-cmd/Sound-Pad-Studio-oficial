import { useEffect, useRef, useState } from 'react';

type Pad = { name: string; detail: string; color: string; key: string };
type Mix = { volume: number; low: number; mid: number; high: number };
type Voice = { gain: GainNode; filters: BiquadFilterNode[] };
type MidiInput = { onmidimessage: ((event: { data: Uint8Array }) => void) | null };
const pads: Pad[] = [
  { name: 'Kick solo', detail: 'KICK · DEEP', color: '#bd85ff', key: 'Q' },
  { name: 'Stick & fill', detail: 'PERCUSSION · DRY', color: '#a493ff', key: 'W' },
  { name: 'Clap', detail: 'CLAP · CLASSIC', color: '#df88ed', key: 'E' },
  { name: 'Closed hat', detail: 'HI-HAT · TIGHT', color: '#80b0fa', key: 'R' },
  { name: 'Snare', detail: 'SNARE · ANALOG', color: '#bd85ff', key: 'A' },
  { name: 'Clap FX', detail: 'CLAP · REVERB', color: '#e39bce', key: 'S' },
  { name: 'Open hat', detail: 'HI-HAT · OPEN', color: '#86ccc8', key: 'D' },
  { name: '808 bass', detail: 'BASS · SUB', color: '#e6b782', key: 'F' },
];
const backgrounds = ['Deep space', 'Rain texture', 'Warm drone', 'Night air', 'Ocean floor', 'Soft noise', 'Analog haze', 'Low atmosphere'];
const defaults = Array.from({ length: 16 }, () => ({ volume: 80, low: 0, mid: 0, high: 0 }));
function Icon({ name, className = '' }: { name: string; className?: string }) {
  const paths: Record<string, React.ReactNode> = {
    menu: <><path d="M5 8h14M5 16h14" /></>,
    pads: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></>,
    wave: <path d="M3 10v4m4-8v12m5-16v20m5-16v12m4-8v4" />,
    mix: <><path d="M5 3v18M12 3v18M19 3v18" /><path d="M2 8h6m1 8h6m1-8h6" /></>,
    upload: <><path d="M12 16V3m-5 5 5-5 5 5M4 16v5h16v-5" /></>,
    play: <path d="m8 5 11 7-11 7z" />,
    stop: <rect x="6" y="6" width="12" height="12" rx="1" />,
    download: <><path d="M12 3v13m-5-5 5 5 5-5M4 17v4h16v-4" /></>,
    midi: <><rect x="3" y="5" width="18" height="14" rx="3" /><path d="M7 9v3m5-3v3m5-3v3M8 16h8" /></>,
    expand: <path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5" />,
    volume: <><path d="m11 4-6 5H2v6h3l6 5zM16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14" /></>,
  };
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className={`h-5 w-5 shrink-0 ${className}`} aria-hidden="true">{paths[name] || paths.wave}</svg>;
}
const button = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 disabled:cursor-not-allowed disabled:opacity-50';

export default function App() {
  const [tab, setTab] = useState('Pads');
  const [selected, setSelected] = useState(0);
  const [active, setActive] = useState<number[]>([]);
  const [names, setNames] = useState<Record<number, string>>({});
  const [mix, setMix] = useState<Mix[]>(() => { try { return JSON.parse(localStorage.getItem('pulse-mix') || 'null') || defaults; } catch { return defaults; } });
  const [master, setMaster] = useState(80);
  const [recording, setRecording] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [recordUrl, setRecordUrl] = useState('');
  const [midi, setMidi] = useState(false);
  const [notice, setNotice] = useState('');
  const ctx = useRef<AudioContext | null>(null);
  const output = useRef<GainNode | null>(null);
  const destination = useRef<MediaStreamAudioDestinationNode | null>(null);
  const buffers = useRef<Record<number, AudioBuffer>>({});
  const voices = useRef<Record<number, Voice>>({});
  const loops = useRef<Record<number, AudioBufferSourceNode>>({});
  const fileInput = useRef<HTMLInputElement>(null);
  const importTarget = useRef(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const playback = useRef<HTMLAudioElement | null>(null);
  const mixRef = useRef(mix);
  const triggerRef = useRef<(index: number) => void>(() => {});
  const midiAccess = useRef<{ inputs: Map<string, MidiInput>; onstatechange?: (() => void) | null } | null>(null);

  useEffect(() => {
    mixRef.current = mix;
    try { localStorage.setItem('pulse-mix', JSON.stringify(mix)); } catch { /* Storage may be unavailable. */ }
    Object.entries(voices.current).forEach(([id, voice]) => {
      const settings = mix[Number(id)] || defaults[0];
      voice.gain.gain.value = settings.volume / 100;
      voice.filters.forEach((filter, index) => { filter.gain.value = [settings.low, settings.mid, settings.high][index]; });
    });
  }, [mix]);
  useEffect(() => { if (output.current) output.current.gain.value = master / 100; }, [master]);
  useEffect(() => {
    if (!recording) return;
    const start = Date.now();
    const timer = window.setInterval(() => setDuration((Date.now() - start) / 1000), 100);
    return () => clearInterval(timer);
  }, [recording]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.metaKey || (event.target as HTMLElement).matches('input,button,select')) return;
      const index = pads.findIndex(pad => pad.key === event.key.toUpperCase());
      if (index >= 0) { event.preventDefault(); triggerRef.current(index); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => () => { midiAccess.current?.inputs.forEach(input => { input.onmidimessage = null; }); }, []);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 6500);
    return () => clearTimeout(timer);
  }, [notice]);

  function audio() {
    if (!ctx.current) {
      ctx.current = new AudioContext();
      output.current = ctx.current.createGain();
      output.current.gain.value = master / 100;
      destination.current = ctx.current.createMediaStreamDestination();
      output.current.connect(ctx.current.destination);
      output.current.connect(destination.current);
    }
    void ctx.current.resume();
    return ctx.current;
  }
  function makeSound(index: number, context: AudioContext) {
    const background = index >= 8;
    const length = background ? 4 : [0.6, 0.16, 0.23, 0.09, 0.28, 0.5, 0.5, 0.9][index];
    const buffer = context.createBuffer(1, Math.floor(context.sampleRate * length), context.sampleRate);
    const data = buffer.getChannelData(0);
    let phase = 0, smooth = 0;
    for (let i = 0; i < data.length; i++) {
      const t = i / context.sampleRate;
      const noise = Math.random() * 2 - 1;
      if (background) {
        smooth = (smooth + noise * 0.025) / 1.025;
        data[i] = (Math.sin(2 * Math.PI * (40 + (index - 8) * 15) * t) * 0.15 + smooth * 0.6) * Math.min(1, t * 4, (length - t) * 4);
      } else if (index === 0 || index === 7) {
        phase += 2 * Math.PI * (index === 0 ? 45 + 130 * Math.exp(-t * 35) : 49 + 20 * Math.exp(-t * 12)) / context.sampleRate;
        data[i] = Math.sin(phase) * Math.exp(-t * (index === 0 ? 9 : 5)) * 0.9;
      } else {
        data[i] = (noise * 0.7 + Math.sin(t * (index === 1 ? 2800 : 1100)) * 0.2) * Math.exp(-t * (index === 3 ? 65 : index === 1 ? 35 : 13));
      }
    }
    return buffer;
  }
  function trigger(index: number) {
    const context = audio();
    setSelected(index);
    if (loops.current[index]) {
      loops.current[index].stop(); delete loops.current[index];
      setActive(previous => previous.filter(id => id !== index)); return;
    }
    if (!voices.current[index]) {
      const settings = mixRef.current[index] || defaults[0];
      const filters = [100, 1000, 6000].map((frequency, i) => {
        const filter = context.createBiquadFilter();
        filter.type = (['lowshelf', 'peaking', 'highshelf'] as BiquadFilterType[])[i];
        filter.frequency.value = frequency;
        filter.gain.value = [settings.low, settings.mid, settings.high][i];
        return filter;
      });
      const gain = context.createGain(); gain.gain.value = settings.volume / 100;
      filters[0].connect(filters[1]); filters[1].connect(filters[2]); filters[2].connect(gain); gain.connect(output.current!);
      voices.current[index] = { gain, filters };
    }
    const source = context.createBufferSource();
    source.buffer = buffers.current[index] || (buffers.current[index] = makeSound(index, context));
    source.connect(voices.current[index].filters[0]);
    source.loop = index >= 8; source.start();
    setActive(previous => [...previous.filter(id => id !== index), index]);
    if (index >= 8) loops.current[index] = source;
    else setTimeout(() => setActive(previous => previous.filter(id => id !== index)), 180);
  }
  triggerRef.current = trigger;
  async function importSound(file?: File) {
    if (!file) return;
    const index = importTarget.current;
    try {
      const buffer = await audio().decodeAudioData(await file.arrayBuffer());
      if (loops.current[index]) { loops.current[index].stop(); delete loops.current[index]; setActive(old => old.filter(id => id !== index)); }
      buffers.current[index] = buffer;
      setNames(previous => ({ ...previous, [index]: file.name.replace(/\.[^.]+$/, '') }));
      setNotice(`«${file.name}» listo. El archivo permanece en esta sesión.`);
    } catch { setNotice('No se pudo decodificar este archivo. Prueba WAV, MP3, OGG, M4A o FLAC compatibles con tu navegador.'); }
  }
  function chooseFile(index: number) { importTarget.current = index; fileInput.current?.click(); }
  function record() {
    audio();
    if (recording) { recorder.current?.stop(); setRecording(false); return; }
    if (!window.MediaRecorder) { setNotice('Este navegador no admite grabación de audio.'); return; }
    playback.current?.pause(); setPlaying(false);
    const chunks: BlobPart[] = [];
    try {
      const instance = new MediaRecorder(destination.current!.stream);
      instance.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      instance.onstop = () => { if (recordUrl) URL.revokeObjectURL(recordUrl); setRecordUrl(URL.createObjectURL(new Blob(chunks, { type: instance.mimeType }))); };
      recorder.current = instance; instance.start(); setDuration(0); setRecording(true);
    } catch { setNotice('La grabación no está disponible en este navegador.'); }
  }
  function stop() {
    if (recording) { recorder.current?.stop(); setRecording(false); }
    playback.current?.pause(); setPlaying(false);
    Object.values(loops.current).forEach(source => source.stop()); loops.current = {}; setActive([]);
  }
  async function connectMidi() {
    try {
      const navigatorMidi = navigator as unknown as { requestMIDIAccess?: () => Promise<{ inputs: Map<string, MidiInput>; onstatechange?: (() => void) | null }> };
      if (!navigatorMidi.requestMIDIAccess) { setNotice('Web MIDI no está disponible. Usa Chrome o Edge y conecta tu controlador.'); return; }
      const access = await navigatorMidi.requestMIDIAccess(); midiAccess.current = access;
      const bind = () => {
        access.inputs.forEach(input => { input.onmidimessage = event => { const [status, note, velocity] = event.data; if ((status & 240) === 144 && velocity > 0) triggerRef.current(((note - 36) % 8 + 8) % 8); }; });
        setMidi(access.inputs.size > 0);
      };
      bind(); access.onstatechange = bind;
      setNotice(access.inputs.size ? 'MIDI conectado. Notas 36–43 asignadas a los ocho pads.' : 'MIDI habilitado. Conecta un controlador para empezar.');
    } catch { setNotice('No se pudo acceder a MIDI. Revisa los permisos del navegador.'); }
  }
  const isBackground = tab === 'Fondos';
  const time = `${Math.floor(duration / 60).toString().padStart(2, '0')}:${Math.floor(duration % 60).toString().padStart(2, '0')}`;

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#101114] font-sans text-[#eeeeF4] selection:bg-violet-500/40">
      <header className="flex min-h-20 flex-wrap items-center justify-between gap-4 border-b border-white/10 px-5 py-3 md:px-8">
        <div className="flex items-center gap-5">
          <button className={`${button} border border-white/10 bg-white/3 text-slate-300 hover:bg-white/10`} aria-label="Abrir mezclador" onClick={() => setTab(tab === 'Mezclador' ? 'Pads' : 'Mezclador')}><Icon name="menu" /></button>
          <a href="#" onClick={event => { event.preventDefault(); setTab('Pads'); }} className="flex min-h-11 items-center gap-2 text-2xl font-black tracking-[-1.5px]"><span className="text-[#bd91ff]"><Icon name="wave" className="h-7 w-7" /></span>pulse<span className="mb-2 h-1.5 w-1.5 rounded-full bg-[#b888ff]" /></a>
          <span className="hidden border-l border-white/15 pl-5 text-xs tracking-[0.18em] text-slate-300 lg:block">TU ESPACIO. TU SONIDO.</span>
        </div>
        <div className="flex items-center gap-3">
          <button onClick={connectMidi} className={`${button} border border-white/10 text-slate-300 hover:bg-white/5`}><span className={`h-1.5 w-1.5 rounded-full ${midi ? 'bg-emerald-400' : 'bg-slate-500'}`} /><Icon name="midi" /> MIDI <span className="hidden md:inline">{midi ? 'conectado' : 'sin conectar'}</span></button>
          <button className={`${button} text-slate-300 hover:bg-white/5`} aria-label="Pantalla completa horizontal" onClick={async () => { try { await document.documentElement.requestFullscreen(); const orientation = screen.orientation as ScreenOrientation & { lock?: (value: string) => Promise<void> }; await orientation.lock?.('landscape'); } catch { setNotice('Gira tu dispositivo para trabajar en horizontal. La pantalla completa depende de tu navegador.'); } }}><Icon name="expand" /></button>
        </div>
      </header>

      <main className="mx-auto max-w-[1800px] px-4 pb-5 pt-6 md:px-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <nav className="flex gap-1 rounded-xl border border-white/8 bg-[#18191e] p-1" role="tablist" aria-label="Estaciones">
            {['Pads', 'Fondos', 'Mezclador'].map((item, i) => <button key={item} role="tab" aria-selected={tab === item} onClick={() => setTab(item)} className={`${button} px-4 md:px-6 ${tab === item ? 'bg-[#303035] text-white shadow-sm' : 'text-slate-300 hover:bg-white/5'}`}><Icon name={['pads', 'wave', 'mix'][i]} />{item}{item === 'Fondos' && <span className="ml-1 text-base text-violet-300">∞</span>}</button>)}
          </nav>
          <button onClick={() => chooseFile(selected)} className={`${button} border border-[#ad81ed]/35 bg-[#a977e9]/10 px-5 text-[#d8b9ff] hover:bg-violet-500/20`}><Icon name="upload" />Importar sonido</button>
        </div>

        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div><div className="mb-1 flex items-center gap-3"><h1 className="text-xl font-semibold tracking-tight">{tab === 'Mezclador' ? 'Dale forma a tu sonido' : isBackground ? 'Atmósferas sin límites' : 'Haz que suene a ti'}</h1><span className="rounded border border-white/10 bg-white/3 px-2 py-1 text-xs text-slate-300">{isBackground ? 'LOOP STATION' : tab === 'Mezclador' ? 'CHANNEL STRIP' : 'DRUM PADS'}</span></div><p className="text-sm text-slate-300">{tab === 'Mezclador' ? 'Ajusta cada canal. Los cambios se guardan en este dispositivo.' : isBackground ? 'Toca para iniciar un fondo en bucle. Vuelve a tocar para detenerlo.' : 'Ocho pads, infinitas posibilidades. Toca, importa y crea.'}</p></div>
          <span className="flex items-center gap-2 text-xs text-slate-300"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />{tab === 'Mezclador' ? 'ECUALIZACIÓN EN TIEMPO REAL' : 'BANCO 01'}<span className="ml-3 text-slate-500">/</span><span className="ml-3">{isBackground ? '8 FONDOS' : '8 PADS'}</span></span>
        </div>

        {tab === 'Mezclador' ? <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Mezclador de canales">
          {Array.from({ length: 8 }, (_, i) => selected >= 8 ? i + 8 : i).map(index => <div key={index} className="rounded-xl border border-white/10 bg-[#1a1b20] p-5">
            <div className="mb-5 flex items-center justify-between gap-2"><h2 className="truncate font-medium">{names[index] || (index >= 8 ? backgrounds[index - 8] : pads[index].name)}</h2><button className={`${button} text-violet-300`} onClick={() => chooseFile(index)} aria-label={`Importar sonido al canal ${index + 1}`}><Icon name="upload" /></button></div>
            {(['volume', 'low', 'mid', 'high'] as const).map((key, j) => <label key={key} className="mb-4 block text-sm text-slate-300"><span className="mb-2 flex justify-between"><span>{['Volumen', 'Bajos', 'Medios', 'Agudos'][j]}</span><span className="font-mono text-violet-200">{mix[index][key]}{j === 0 ? '%' : ' dB'}</span></span><input aria-label={`${key} canal ${index + 1}`} type="range" min={j === 0 ? 0 : -12} max={j === 0 ? 100 : 12} value={mix[index][key]} onChange={event => setMix(old => old.map((value, id) => id === index ? { ...value, [key]: Number(event.target.value) } : value))} className="min-h-6 w-full accent-[#b88aef]" /></label>)}
          </div>)}
        </section> : <section className="grid grid-cols-4 gap-2 md:gap-4" aria-label={isBackground ? 'Pads de fondos' : 'Pads de percusión'}>
          {pads.map((pad, i) => {
            const index = i + (isBackground ? 8 : 0), lit = active.includes(index);
            return <div key={index} style={{ borderColor: lit ? pad.color : selected === index ? '#7d5ca0' : '#34343e', boxShadow: lit ? `inset 0 0 65px ${pad.color}24, 0 0 22px ${pad.color}16` : '0 4px 10px #00000020', background: lit ? '#29232f' : 'linear-gradient(145deg,#222329,#1a1b20)' }} className="relative min-w-0 overflow-hidden rounded-xl border transition-[background,box-shadow] duration-75">
              <div className="absolute left-5 right-5 top-0 h-[3px] rounded-b-full md:left-7 md:right-7" style={{ background: pad.color, boxShadow: `0 1px 16px ${pad.color}55` }} />
              <button onPointerDown={event => { if (event.button === 0) { event.preventDefault(); trigger(index); } }} onClick={event => { if (event.detail === 0) trigger(index); }} aria-label={`Tocar ${names[index] || (isBackground ? backgrounds[i] : pad.name)}`} aria-pressed={lit} className="flex h-[clamp(170px,25vh,300px)] w-full touch-none flex-col justify-between p-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-violet-300 md:p-6">
                <span className="flex w-full items-center justify-between"><span className="font-mono text-xs text-slate-300">{String(i + 1).padStart(2, '0')}</span><span className="rounded border border-white/10 px-2 py-0.5 font-mono text-xs text-slate-300">{isBackground ? '∞' : pad.key}</span></span>
                <svg viewBox="0 0 240 40" className="my-4 h-10 w-full" aria-hidden="true"><path d={Array.from({ length: 61 }, (_, n) => `${n ? 'L' : 'M'}${n * 4},${20 + Math.sin(n * (i + 3) * 1.7) * Math.sin(n / 60 * Math.PI) * (i === 0 || i === 7 ? 15 * Math.exp(-n / 25) : 12)}`).join(' ')} fill="none" stroke={pad.color} strokeWidth="1.3" opacity={lit ? 1 : 0.45} /></svg>
                <span className="w-full pr-5"><span className="block truncate text-base font-semibold tracking-tight md:text-xl">{names[index] || (isBackground ? backgrounds[i] : pad.name)}</span><span className="mt-1.5 block truncate text-xs tracking-[0.08em] text-slate-300">{names[index] ? 'SONIDO IMPORTADO' : isBackground ? 'AMBIENT · LOOP' : pad.detail}</span></span>
              </button>
              <button aria-label={`Cambiar sonido ${i + 1}`} onClick={() => chooseFile(index)} className={`${button} absolute bottom-2 right-1 text-slate-300 hover:text-white md:bottom-4 md:right-3`}><Icon name="upload" className="h-4 w-4" /></button>
            </div>;
          })}
        </section>}

        <section className="mt-6 overflow-hidden rounded-xl border border-white/10 bg-[#191a1f]" aria-label="Grabadora">
          <div className="flex flex-wrap items-center gap-4 px-4 py-5 md:gap-6 md:px-6">
            <div className="mr-1 min-w-24"><h2 className="text-sm font-medium">Grabadora</h2><span className="mt-1 flex items-center gap-1.5 text-xs text-slate-300"><span className={`h-1.5 w-1.5 rounded-full ${recording ? 'animate-pulse bg-red-400' : 'bg-slate-500'}`} />{recording ? 'Grabando audio' : recordUrl ? 'Toma lista' : 'Lista para crear'}</span></div>
            <div className="flex gap-2">
              <button onClick={record} aria-label={recording ? 'Finalizar grabación' : 'Grabar'} aria-pressed={recording} className={`${button} h-12 w-12 border ${recording ? 'border-red-400 bg-red-500/20' : 'border-white/10 bg-[#25262d] hover:bg-white/10'}`}><span className="h-3.5 w-3.5 rounded-full bg-[#ef7c88]" /></button>
              <button disabled={!recordUrl || recording} aria-label="Reproducir grabación" onClick={() => { playback.current?.pause(); const player = new Audio(recordUrl); playback.current = player; player.onended = () => setPlaying(false); void player.play().then(() => setPlaying(true)).catch(() => setNotice('No se pudo reproducir la toma.')); }} className={`${button} h-12 w-12 border border-white/10 ${playing ? 'bg-violet-500/25 text-violet-200' : 'bg-[#25262d] text-slate-300'}`}><Icon name="play" /></button>
              <button aria-label="Detener todo" onClick={stop} className={`${button} h-12 w-12 border border-white/10 bg-[#25262d] text-slate-300 hover:bg-white/10`}><Icon name="stop" /></button>
            </div>
            <div className="font-mono text-2xl tracking-wider">{time}<span className="text-base text-slate-300">.{Math.floor(duration % 1 * 10)}</span></div>
            <div className="hidden h-10 min-w-0 flex-1 items-center gap-[3px] overflow-hidden md:flex" aria-hidden="true">{Array.from({ length: 80 }, (_, i) => <span key={i} className={`w-0.5 shrink-0 rounded-full ${recording || playing ? 'bg-violet-300' : 'bg-[#49424f]'}`} style={{ height: recording || playing || recordUrl ? `${5 + Math.abs(Math.sin(i * 4.3) * Math.cos(i * 0.7)) * 28}px` : '3px' }} />)}</div>
            {recordUrl ? <a href={recordUrl} download={`pulse-take.${recorder.current?.mimeType.includes('mp4') ? 'm4a' : 'webm'}`} className={`${button} border border-white/10 text-slate-300`}><Icon name="download" /><span className="hidden lg:inline">Descargar</span></a> : <button disabled className={`${button} text-slate-300`} aria-label="Descargar grabación"><Icon name="download" /></button>}
            <div className="flex items-center gap-3 border-l border-white/10 pl-4"><Icon name="volume" className="text-slate-300" /><label className="flex flex-col gap-1 text-xs text-slate-300">MASTER<input aria-label="Volumen principal" type="range" min="0" max="100" value={master} onChange={e => setMaster(Number(e.target.value))} className="h-5 w-20 accent-[#c39af7] lg:w-28" /></label><span className="font-mono text-xs text-slate-300">{master}%</span></div>
          </div>
          <div className="flex flex-wrap justify-between gap-2 border-t border-white/5 bg-[#15161a] px-5 py-2.5 text-xs text-slate-300"><span>Graba tu sesión, encuentra tu ritmo.</span><span>Audio interno · sin micrófono</span></div>
        </section>
        <footer className="mt-5 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-300"><span className="flex items-center gap-2"><Icon name="midi" className="h-4 w-4" />Toca los pads o usa <span className="font-mono">Q W E R · A S D F</span></span><span>Sin anuncios. Solo tu música.<span className="mx-3 text-slate-500">/</span><span className="text-violet-200">Hecho para fluir.</span></span></footer>
        <p className="mt-4 text-xs leading-relaxed text-slate-300">Los archivos y las tomas duran esta sesión. Formatos y reproducción en segundo plano sujetos al navegador; no es posible silenciar otras aplicaciones desde esta web.</p>
      </main>
      <input ref={fileInput} type="file" className="hidden" aria-label="Importar archivo de sonido" onChange={event => { void importSound(event.target.files?.[0]); event.target.value = ''; }} />
      {notice && <div role="status" className="fixed bottom-6 left-1/2 z-50 flex w-[min(92vw,600px)] -translate-x-1/2 items-center gap-4 rounded-xl border border-violet-400/40 bg-[#2a2335] p-4 text-sm text-white shadow-2xl"><span className="flex-1">{notice}</span><button className={`${button} text-violet-200`} onClick={() => setNotice('')}>Cerrar</button></div>}
    </div>
  );
}
