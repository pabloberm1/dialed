// First-run onboarding: welcome → your watch → your current face (optional) → what matters →
// your picks. A full-screen layer over the editor; skippable at every step.

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Camera, Check, ChevronDown, ImageUp, Search, RotateCcw } from 'lucide-static';
import { DEVICES, getDevice, type Device } from '../../core/devices';
import { defaultSamples } from '../../core/fields';
import { render } from '../../core/render';
import { uuid, type Design } from '../../core/schema';
import { atlases, envAt, useAtlasTick, useImages } from '../preview';
import { Bezel, MiniWatch } from '../Stage';
import { TEMPLATES } from '../templates';
import { I, Logo, Segmented } from '../ui';
import { imageError } from '../images';
import { extractPalette, type ExtractedPalette } from './extract';
import { CHIPS, rankTemplates, type Chip } from './recommend';
import { describeRecolored, paletteApplies, recolorDesign } from './recolor';
import { gridKeys, setOnboarding } from './state';
import './onboarding.css';

export interface OnboardingResult {
  design?: Design;
  deviceId?: string;
  /** Open the Templates tab instead of loading a pick. */
  browse?: boolean;
}

const POPULAR = ['fr265', 'fr965', 'fr165', 'fr255', 'fenix7', 'epix2pro47mm', 'venu3', 'vivoactive5'];
const SHOWCASE = ['tempo', 'goals', 'classic', 'modular'];
const STEPS = ['Welcome', 'Your watch', 'Your current face', 'What matters', 'Your picks'];

const reducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

/** One face, drawn by the real renderer at the watch's real resolution. */
function FaceCanvas({ design, device, time, className }: { design: Design; device: Device; time: Date; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const tick = useAtlasTick();
  const images = useImages(design, device);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    if (c.width !== device.size) { c.width = device.size; c.height = device.size; }
    render(c.getContext('2d', { willReadFrequently: true })!, design, {
      device, env: envAt(time, design.settings.hour12 !== '12', design.settings.units !== 'statute'),
      samples: defaultSamples(), lowPower: false, atlases, images,
    });
  }, [design, device, time, tick, images]);
  return <canvas ref={ref} className={(className ?? '') + (device.display === 'mip' ? ' mip' : '')} aria-hidden />;
}

/** A watch: bezel drawing plus one or more stacked faces (for crossfades). */
function WatchView({ device, faces, label }: { device: Device; faces: { key: string; design: Design; on: boolean }[]; label: string }) {
  const time = useNow();
  return (
    <div className="ob-watch" role="img" aria-label={label}>
      <Bezel device={device} />
      <div className="ob-screen">
        {faces.map((f) => <FaceCanvas key={f.key} design={f.design} device={device} time={time} className={'ob-face' + (f.on ? ' on' : '')} />)}
      </div>
    </div>
  );
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]):not([hidden]), [tabindex]:not([tabindex="-1"])';

export function Onboarding({ initialDevice, onFinish }: {
  initialDevice: string | null;
  onFinish: (r: OnboardingResult, how: 'done' | 'skipped') => void;
}) {
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState<1 | -1>(1);
  const [deviceId, setDeviceId] = useState<string | null>(initialDevice);
  const [palette, setPalette] = useState<ExtractedPalette | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [chips, setChips] = useState<Chip[]>([]);
  const root = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();

  useEffect(() => setOnboarding('started'), []);

  const skip = () => onFinish({ deviceId: deviceId ?? undefined }, 'skipped');
  const go = (n: number) => { setDir(n > step ? 1 : -1); setStep(n); };
  const next = () => go(Math.min(STEPS.length - 1, step + 1));
  const back = () => go(Math.max(0, step - 1));

  // Focus the step's heading on each step (screen readers announce it; Tab starts from there).
  useEffect(() => {
    if (step === 0) root.current?.querySelector<HTMLElement>('.ob-primary')?.focus();
    else heading.current?.focus();
  }, [step]);

  // Focus trap and Escape = skip.
  const skipRef = useRef(skip);
  skipRef.current = skip;
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); skipRef.current(); return; }
      if (e.key !== 'Tab') return;
      const el = root.current;
      if (!el) return;
      const list = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.offsetParent !== null || x === document.activeElement);
      if (!list.length) return;
      const first = list[0], last = list[list.length - 1];
      if (e.shiftKey && (document.activeElement === first || !el.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (document.activeElement === last || !el.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', k, true);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', k, true); document.body.style.overflow = prev; };
  }, []);

  const device = getDevice(deviceId ?? 'fr265');
  const h = (text: string, sub?: string) => (
    <div className="ob-head">
      <h2 id={titleId} ref={heading} tabIndex={-1}>{text}</h2>
      {sub && <p>{sub}</p>}
    </div>
  );

  return (
    <div className="ob" ref={root} role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <header className="ob-top">
        <span className="ob-brand"><Logo size={22} /><span>Dialed</span></span>
        <ol className="ob-dots" aria-label={`Step ${step + 1} of ${STEPS.length}: ${STEPS[step]}`}>
          {STEPS.map((s, i) => <li key={s} className={i === step ? 'on' : i < step ? 'done' : ''} aria-hidden />)}
        </ol>
        <button className="ob-skip" onClick={skip} aria-label="Skip, take me to the editor"><span className="ob-skip-long">Skip, take me to the editor</span><span className="ob-skip-short">Skip</span></button>
      </header>

      <main className={'ob-body ob-step-' + step} key={step} data-dir={dir}>
        {step === 0 && <Welcome titleId={titleId} onStart={next} />}
        {step === 1 && (
          <>
            {h('Which watch is yours?', 'Faces are drawn at your screen’s real size and colors. You can change it any time.')}
            <WatchPicker value={deviceId} onPick={(id) => { setDeviceId(id); setTimeout(() => go(2), reducedMotion() ? 0 : 180); }} />
          </>
        )}
        {step === 2 && (
          <>
            {h('Show us your current face', 'We’ll match your picks to its colors. A screenshot from the Garmin Connect app works great. Your photo never leaves this device.')}
            <PhotoStep photo={photo} palette={palette} device={device}
              onResult={(url, p) => { setPhoto(url); setPalette(p); }}
              onClear={() => { setPhoto(null); setPalette(null); }}
              onNext={next} />
          </>
        )}
        {step === 3 && (
          <>
            {h('What matters to you?', 'Pick any. We’ll find faces to start from.')}
            <ChipStep value={chips} onChange={setChips} onNext={next} />
          </>
        )}
        {step === 4 && (
          <>
            {h('Your picks', `On your ${device.name}${paletteApplies(palette) ? ', in your colors' : ''}. Tap one to start; everything is editable.`)}
            <Picks device={device} palette={palette} chips={chips}
              onUse={(d) => onFinish({ design: d, deviceId: device.id }, 'done')} />
          </>
        )}
      </main>

      {step > 0 && (
        <footer className="ob-foot">
          <button className="ob-btn ghost" onClick={back}><I svg={ArrowLeft} /> Back</button>
          <span className="ob-count" aria-hidden>{step + 1} / {STEPS.length}</span>
          {step === 1 && <button className="ob-btn primary" disabled={!deviceId} onClick={next}>Continue <I svg={ArrowRight} /></button>}
          {step === 3 && <button className="ob-btn primary" onClick={next}>{chips.length ? 'Show my picks' : 'Surprise me'} <I svg={ArrowRight} /></button>}
          {(step === 2 || step === 4) && <span className="ob-foot-gap" />}
        </footer>
      )}
    </div>
  );
}

// ---------- 1. welcome ----------

function Welcome({ titleId, onStart }: { titleId: string; onStart: () => void }) {
  const designs = useMemo(() => SHOWCASE.map((s) => TEMPLATES.find((t) => t.slug === s)).filter(Boolean).map((t) => t!.design), []);
  const [i, setI] = useState(0);
  useEffect(() => {
    if (reducedMotion()) return; // no cycling for reduced motion: one still, ticking face
    const t = setInterval(() => setI((x) => (x + 1) % designs.length), 3200);
    return () => clearInterval(t);
  }, [designs.length]);
  const device = getDevice('fr265');
  return (
    <div className="ob-welcome">
      <div className="ob-hero-watch">
        <WatchView device={device} label={`A live ${designs[i].name} face on a Forerunner 265`}
          faces={designs.map((d, j) => ({ key: d.name, design: d, on: j === i }))} />
      </div>
      <div className="ob-welcome-copy">
        <h1 id={titleId}>Make your own Garmin watch face.</h1>
        <p className="ob-lede">Free, no code.</p>
        <button className="ob-btn primary big ob-primary" onClick={onStart}>Let’s make yours <I svg={ArrowRight} /></button>
        <p className="ob-fine">About a minute. Works in your browser; no account.</p>
      </div>
    </div>
  );
}

// ---------- 2. watch ----------

function WatchPicker({ value, onPick }: { value: string | null; onPick: (id: string) => void }) {
  const [q, setQ] = useState('');
  const [more, setMore] = useState(() => !!value && !POPULAR.includes(value));
  const norm = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const query = norm(q.trim());
  const popular = POPULAR.map(getDevice);
  const rest = DEVICES.filter((d) => !POPULAR.includes(d.id));
  const list = query
    ? DEVICES.filter((d) => norm(`${d.name} ${d.short} ${d.id} ${d.family}`).includes(query) || norm(d.short.replace(/\s/g, '')).includes(query.replace(/\s/g, '')))
    : more ? [...popular, ...rest] : popular;
  return (
    <div className="ob-watches">
      <label className="ob-search">
        <I svg={Search} />
        <input type="search" placeholder="Search, e.g. 955 or fenix" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search watches" />
      </label>
      <div className="ob-grid" role="listbox" aria-label="Watches" onKeyDown={gridKeys}>
        {list.map((d) => (
          <button key={d.id} data-nav role="option" aria-selected={value === d.id} className={'ob-card ob-dev' + (value === d.id ? ' on' : '')} onClick={() => onPick(d.id)}>
            <span className="ob-mini"><MiniWatch device={d} /></span>
            <span className="ob-dev-name">{d.short}</span>
            <span className="ob-dev-spec"><span className="data">{d.size}</span> <span className={'ob-tag ' + d.display}>{d.display === 'amoled' ? 'AMOLED' : 'MIP'}</span></span>
            {value === d.id && <span className="ob-check"><I svg={Check} /></span>}
          </button>
        ))}
        {!list.length && <p className="ob-empty">No watch matches “{q}”. Dialed supports these {DEVICES.length} models today.</p>}
      </div>
      {!query && !more && <button className="ob-btn ghost ob-more" onClick={() => setMore(true)}>More watches ({rest.length}) <I svg={ChevronDown} /></button>}
      <p className="ob-fine">AMOLED screens show millions of colors; MIP screens (always on, great in sun) show 64.</p>
    </div>
  );
}

// ---------- 3. photo ----------

async function readPhoto(f: File): Promise<{ url: string; palette: ExtractedPalette }> {
  const bmp = await createImageBitmap(f);
  const s = Math.min(1, 720 / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * s)), h = Math.max(1, Math.round(bmp.height * s));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(bmp, 0, 0, w, h);
  bmp.close?.();
  const d = x.getImageData(0, 0, w, h);
  const palette = extractPalette({ data: d.data, width: w, height: h });
  return { url: c.toDataURL('image/jpeg', 0.85), palette };
}

function PhotoPreview({ url, palette }: { url: string; palette: ExtractedPalette }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      const c = ref.current;
      if (!c) return;
      c.width = img.width;
      c.height = img.height;
      const x = c.getContext('2d')!;
      x.drawImage(img, 0, 0);
      const m = Math.min(img.width, img.height);
      const cx = palette.circle.cx * img.width, cy = palette.circle.cy * img.height, r = palette.circle.r * m;
      // Dim everything but the face, ring it in the accent.
      x.fillStyle = 'rgba(0,0,0,0.55)';
      x.beginPath();
      x.rect(0, 0, img.width, img.height);
      x.arc(cx, cy, r, 0, Math.PI * 2, true);
      x.fill('evenodd');
      x.strokeStyle = getComputedStyle(c).getPropertyValue('--accent').trim() || 'white';
      x.lineWidth = Math.max(2, m / 160);
      x.setLineDash([m / 60, m / 90]);
      x.beginPath();
      x.arc(cx, cy, r, 0, Math.PI * 2);
      x.stroke();
    };
    img.src = url;
  }, [url, palette]);
  return <canvas ref={ref} className="ob-photo" role="img" aria-label="Your photo, with the watch face we found circled" />;
}

function PhotoStep({ photo, palette, device, onResult, onClear, onNext }: {
  photo: string | null; palette: ExtractedPalette | null; device: Device;
  onResult: (url: string, p: ExtractedPalette) => void; onClear: () => void; onNext: () => void;
}) {
  const cam = useRef<HTMLInputElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [over, setOver] = useState(false);
  const take = async (f: File | undefined) => {
    if (!f) return;
    if (f.type && !f.type.startsWith('image/')) { setErr(imageError(f)); return; }
    setBusy(true);
    setErr('');
    try {
      const r = await readPhoto(f);
      onResult(r.url, r.palette);
    } catch {
      setErr(imageError(f));
    }
    setBusy(false);
    if (cam.current) cam.current.value = '';
    if (file.current) file.current.value = '';
  };
  const mip = device.display === 'mip';
  const swatches = palette ? [palette.bg, ...palette.accents] : [];

  if (photo && palette) {
    const found = palette.accents.length > 0;
    return (
      <div className="ob-photo-result">
        <div className="ob-photo-wrap">
          <PhotoPreview url={photo} palette={palette} />
          <div className="ob-swatches" aria-label="Colors we found">
            {swatches.map((c, i) => (
              <span key={c + i} className="ob-swatch" style={{ background: c }} title={i === 0 ? `Background ${c}` : `Accent ${c}`}>
                <span className="sr-only">{i === 0 ? 'Background' : 'Accent'} {c}</span>
              </span>
            ))}
          </div>
        </div>
        <p className="ob-status" role="status">
          {found
            ? `Found ${palette.accents.length} accent color${palette.accents.length > 1 ? 's' : ''} on a ${palette.dark ? 'dark' : 'light'} background.${mip ? ' We’ll match them to your watch’s 64 colors.' : ''}${!palette.dark ? ' Your picks keep a dark background: it’s easier to read and kinder to the battery.' : ''}`
            : 'No strong colors in this one, so your picks keep their own. You can change any color in the editor.'}
        </p>
        <div className="ob-actions">
          <button className="ob-btn primary big" onClick={onNext}>{found ? 'Use these colors' : 'Continue'} <I svg={ArrowRight} /></button>
          <button className="ob-btn big" onClick={onClear}><I svg={RotateCcw} /> Try another photo</button>
        </div>
      </div>
    );
  }

  return (
    <div className={'ob-drop' + (over ? ' over' : '')}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files[0]); }}>
      <div className="ob-actions three">
        <button className="ob-btn big ob-only-touch" disabled={busy} onClick={() => cam.current?.click()}><I svg={Camera} /> Take a photo</button>
        <button className="ob-btn big" disabled={busy} onClick={() => file.current?.click()}><I svg={ImageUp} /> {busy ? 'Reading colors…' : 'Upload a screenshot'}</button>
        <button className="ob-btn big" onClick={onNext}>Skip this step <I svg={ArrowRight} /></button>
      </div>
      <p className="ob-fine ob-only-pointer">Or drop a picture anywhere here.</p>
      {err && <p className="ob-error" role="alert">{err}</p>}
      <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => take(e.target.files?.[0])} />
      <input ref={file} type="file" accept="image/*" hidden onChange={(e) => take(e.target.files?.[0])} />
    </div>
  );
}

// ---------- 4. chips ----------

function ChipStep({ value, onChange }: { value: Chip[]; onChange: (c: Chip[]) => void; onNext: () => void }) {
  return (
    <div className="ob-chips" role="group" aria-label="What matters to you" onKeyDown={gridKeys}>
      {CHIPS.map((c) => {
        const on = value.includes(c.id);
        return (
          <button key={c.id} data-nav className={'ob-card ob-chip' + (on ? ' on' : '')} aria-pressed={on}
            onClick={() => onChange(on ? value.filter((x) => x !== c.id) : [...value, c.id])}>
            <span className="ob-chip-text"><span className="ob-chip-label">{c.label}</span><span className="ob-chip-sub">{c.sub}</span></span>
            <span className="ob-tick" aria-hidden>{on && <I svg={Check} />}</span>
          </button>
        );
      })}
    </div>
  );
}

// ---------- 5. picks ----------

function Picks({ device, palette, chips, onUse }: {
  device: Device; palette: ExtractedPalette | null; chips: Chip[]; onUse: (d: Design) => void;
}) {
  const recolor = paletteApplies(palette);
  const [mine, setMine] = useState(true);
  const picks = useMemo(() => {
    const slugs = rankTemplates(TEMPLATES.map((t) => t.slug), chips);
    return slugs.map((s) => {
      const t = TEMPLATES.find((x) => x.slug === s)!;
      const yours = recolor ? recolorDesign(t.design, palette!, device) : t.design;
      return { slug: s, original: t.design, yours };
    });
  }, [chips, palette, device, recolor]);
  return (
    <div className="ob-picks-wrap">
      {recolor && (
        <Segmented label="Colors" size="lg" className="ob-colors" value={mine ? 'mine' : 'orig'} onChange={(v) => setMine(v === 'mine')}
          options={[{ value: 'mine', label: 'Your colors' }, { value: 'orig', label: 'Original' }]} />
      )}
      <div className="ob-picks" onKeyDown={gridKeys}>
        {picks.map((p, i) => {
          const d = mine ? p.yours : p.original;
          const desc = mine && recolor ? describeRecolored(p.original.description, p.yours) : p.original.description;
          return (
            <button key={p.slug} data-nav className="ob-card ob-pick" onClick={() => onUse({ ...structuredClone(d), id: uuid() })}
              aria-label={`Use ${d.name}: ${desc ?? ''}`}>
              {i === 0 && <span className="ob-best">Best match</span>}
              <WatchView device={device} label={`${d.name} on ${device.name}`} faces={[{ key: 'f', design: d, on: true }]} />
              <span className="ob-pick-name">{d.name}</span>
              <span className="ob-pick-desc">{desc}</span>
              <span className="ob-btn primary ob-use" aria-hidden>Use this <I svg={ArrowRight} /></span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
