import { useRef, type ReactNode } from 'react';
import {
  AlignCenterHorizontal, AlignCenterVertical, CopyPlus, Trash, TextAlignStart, TextAlignCenter, TextAlignEnd, Plus, X, Upload,
  Watch, CaseSensitive, Clock, Calendar, Circle, Spline, Square, Minus, ChartBarBig, Star, CircleDashed, Image as ImageIcon, Activity, Shapes,
} from 'lucide-static';
import { limitStatus } from './design';
import type { Device } from '../core/devices';
import { FIELD_BY_ID, FIELD_GROUPS, FIELDS, GOAL_FIELDS, SAMPLE_DEVICE_GOALS, type FieldId } from '../core/fields';
import { FONTS } from '../core/fonts';
import { ICON_IDS, iconLabel } from '../core/icons';
import {
  boundField, isGauge, isText, newId, ruleUnitHint, TYPE_LABELS,
  type ColorRule, type Design, type Element,
} from '../core/schema';
import { elementLabel } from './LeftPanel';
import { fileToImage, imageError } from './images';
import type { Editor } from './store';
import { ColorWell as ColorInput, Disclosure, Field, I, Num, RingGauge, Select, Segmented as Seg, Slider, Toggle, toast } from './ui';

const fieldOptions = (list = FIELDS) =>
  FIELD_GROUPS.flatMap((g) => list.filter((f) => f.group === g).map((f) => ({ value: f.id, label: f.label + (f.solarOnly ? ' (solar)' : ''), group: g })));

export function Inspector({ editor, device, lit }: { editor: Editor; device: Device; lit?: number }) {
  const { sel } = editor;
  return (
    <aside className="panel right" aria-label="Inspector">
      <div className="scroll">
        <div key={sel ? sel.id : 'face'} className="insp-anim">
          {sel ? <ElementInspector editor={editor} el={sel} device={device} /> : <FaceInspector editor={editor} device={device} lit={lit} />}
        </div>
      </div>
    </aside>
  );
}

function Section({ title, children, extra, closed }: { title: string; children: ReactNode; extra?: ReactNode; closed?: boolean }) {
  return <Disclosure title={title} extra={extra} id={'insp:' + title} defaultOpen={!closed}>{children}</Disclosure>;
}

const TYPE_ICON: Partial<Record<Element['type'], string>> = {
  time: Clock, date: Calendar, text: CaseSensitive, circle: Circle, arc: Spline, rect: Square, line: Minus, data: Activity,
  gaugeArc: Circle, gaugeBar: ChartBarBig, gaugeDots: Star, ticks: CircleDashed, hands: Watch, image: ImageIcon, icon: Shapes,
};

function Head({ icon, title, sub, children }: { icon: string; title: string; sub: string; children?: ReactNode }) {
  return (
    <div className="insp-head">
      <span className="insp-icon"><I svg={icon} /></span>
      <div className="insp-title"><div className="t">{title}</div><div className="s">{sub}</div></div>
      {children}
    </div>
  );
}

// ---------- face settings ----------

function FaceInspector({ editor, device, lit }: { editor: Editor; device: Device; lit?: number }) {
  const d = editor.design;
  const mip = device.display === 'mip';
  const set = (patch: Partial<Design>, key?: string) => editor.update((x) => ({ ...x, ...patch }), key);
  const setS = (patch: Partial<Design['settings']>) => set({ settings: { ...d.settings, ...patch } });
  const file = useRef<HTMLInputElement>(null);
  return (
    <>
      <Head icon={Watch} title={d.name || 'Untitled face'} sub={`Face · ${d.elements.length} element${d.elements.length === 1 ? '' : 's'}`} />
      <Section title="Face">
        <Field label="Name"><input className="input" value={d.name} maxLength={40} onChange={(e) => set({ name: e.target.value }, 'name')} /></Field>
        <Field label="Author"><input className="input" value={d.author ?? ''} placeholder="Your name" maxLength={60} onChange={(e) => set({ author: e.target.value || undefined }, 'author')} /></Field>
      </Section>
      <Section title="Background">
        <Field label="Color"><ColorInput value={d.bg.color} mip={mip} onChange={(c) => set({ bg: { ...d.bg, color: c ?? '#000000' } }, 'bg')} /></Field>
        <Field label="Image">
          {d.bg.image ? (
            <>
              <img src={d.bg.image} alt="" style={{ width: 28, height: 28, borderRadius: 6, objectFit: 'cover' }} />
              <button className="btn small grow" onClick={() => file.current?.click()}>Replace</button>
              <button className="btn small" onClick={() => set({ bg: { color: d.bg.color } })}>Remove</button>
            </>
          ) : (
            <button className="btn small grow" onClick={() => file.current?.click()}><I svg={Upload} /> Upload photo or art</button>
          )}
          <input ref={file} type="file" accept="image/*" hidden onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            try {
              const { src } = await fileToImage(f, 454);
              set({ bg: { ...d.bg, image: src, imageDim: d.bg.imageDim ?? 0.25 } });
            } catch {
              toast(imageError(f));
            }
          }} />
        </Field>
        {d.bg.image && (
          <Field label="Darken">
            <Slider min={0} max={0.9} step={0.05} value={d.bg.imageDim ?? 0} label="Darken" display={`${Math.round((d.bg.imageDim ?? 0) * 100)}%`} onChange={(v) => set({ bg: { ...d.bg, imageDim: v } }, 'dim')} />
          </Field>
        )}
        {d.bg.image && <p className="note">Hidden in always-on mode. Dithered to 64 colors on MIP watches.</p>}
      </Section>
      <Section title="Time & units">
        <Field label="Clock"><Seg value={d.settings.hour12} onChange={(v) => setS({ hour12: v })} options={[{ value: 'system', label: 'Watch' }, { value: '12', label: '12h' }, { value: '24', label: '24h' }]} /></Field>
        <Field label="Units"><Seg value={d.settings.units} onChange={(v) => setS({ units: v })} options={[{ value: 'system', label: 'Watch' }, { value: 'metric', label: 'km' }, { value: 'statute', label: 'mi' }]} /></Field>
        <p className="note">“Watch” follows the settings on the watch.</p>
      </Section>
      <Section title="Always-on (AMOLED)">
        <AodMeter lit={lit} device={device} />
        <Toggle value={d.settings.aodShift} onChange={(v) => setS({ aodShift: v })} label="Shift every minute" sub="Moves by a few pixels to protect the screen" />
        <Toggle value={d.settings.aodGrid} onChange={(v) => setS({ aodGrid: v })} label="Pixel grid" sub="Lights every other pixel; halves the lit area" />
        <p className="note">Pick what shows in always-on mode per element (Show / Dim / Hide). Garmin blanks the screen if it averages more than 10% brightness.</p>
      </Section>
      <Section title="Low power (MIP)" closed>
        <Toggle value={d.settings.lowPowerSeconds} onChange={(v) => setS({ lowPowerSeconds: v })} label="Keep seconds ticking" sub="FR 255, fēnix 7: uses partial updates; a little more battery" />
      </Section>
    </>
  );
}

export function AodMeter({ lit, device }: { lit?: number; device: Device }) {
  if (device.display !== 'amoled') return <p className="note">Switch to an AMOLED watch to check always-on mode.</p>;
  if (lit === undefined) return <p className="note">Turn on the always-on preview (the moon in the toolbar, or A) to measure it.</p>;
  const pct = Math.round(lit * 1000) / 10;
  const st = limitStatus(lit, 0.1);
  const color = st === 'good' ? 'var(--good)' : st === 'warn' ? 'var(--warn)' : 'var(--bad)';
  return (
    <div className="meter" role="status">
      <RingGauge value={lit / 0.1} size={46} width={5} color={color} label={`${pct}% of the screen lit, limit 10%`}>
        <span style={{ fontSize: 11, color: 'var(--label-3)' }}>10%</span>
      </RingGauge>
      <div>
        <div className="big data" style={{ color }}>{pct}%<span className="sm" style={{ fontFamily: 'var(--font)', fontWeight: 400, marginLeft: 6 }}>lit</span></div>
        <div className="sm">{st === 'over' ? 'Over the 10% limit: dim or hide more' : st === 'warn' ? 'Close to the 10% limit' : 'Under the 10% limit'}</div>
      </div>
    </div>
  );
}

// ---------- element ----------

function ElementInspector({ editor, el, device }: { editor: Editor; el: Element; device: Device }) {
  const mip = device.display === 'mip';
  const up = (patch: Record<string, unknown>, key?: string) => editor.updateEl(el.id, patch as Partial<Element>, key);
  const n = (k: string, label: string, opts: { step?: number; min?: number; max?: number; tag?: string; unit?: string } = {}) => (
    <Field label={label}><Num stepper value={(el as any)[k]} onChange={(v) => up({ [k]: v }, `${el.id}:${k}`)} {...opts} /></Field>
  );
  const dup = () => {
    const copy = { ...structuredClone(el), id: newId(el.type), x: el.x + 20, y: el.y + 20 };
    editor.update((d) => {
      const i = d.elements.findIndex((e) => e.id === el.id);
      const els = [...d.elements];
      els.splice(i + 1, 0, copy as Element);
      return { ...d, elements: els };
    });
    editor.select(copy.id);
  };
  const del = () => {
    editor.update((d) => ({ ...d, elements: d.elements.filter((e) => e.id !== el.id) }));
    editor.select(null);
  };

  return (
    <>
      <Head icon={TYPE_ICON[el.type] ?? Shapes} title={elementLabel(el)} sub={TYPE_LABELS[el.type]}>
        <button className="btn icon small ghost tool" title="Duplicate (⌘D)" aria-label="Duplicate" onClick={dup}><I svg={CopyPlus} /></button>
        <button className="btn icon small ghost tool danger" title="Delete (⌫)" aria-label="Delete" onClick={del}><I svg={Trash} /></button>
      </Head>
      <Section title="Arrange">
          <Field label="Name"><input className="input" value={el.name ?? ''} placeholder={elementLabel({ ...el, name: undefined })} onChange={(e) => up({ name: e.target.value || undefined }, `${el.id}:name`)} /></Field>
          <Field label="Position">
            <Num tag="X" value={el.x} onChange={(v) => up({ x: v }, `${el.id}:x`)} />
            <Num tag="Y" value={el.y} onChange={(v) => up({ y: v }, `${el.id}:y`)} />
            <button className="btn icon small" title="Center horizontally" aria-label="Center horizontally" onClick={() => up({ x: 500 })}><I svg={AlignCenterVertical} /></button>
            <button className="btn icon small" title="Center vertically" aria-label="Center vertically" onClick={() => up({ y: 500 })}><I svg={AlignCenterHorizontal} /></button>
          </Field>
      </Section>

      {el.type === 'data' && (
        <Section title="Data">
          <Field label="Shows"><Select value={el.field} onChange={(v) => up({ field: v })} options={fieldOptions()} /></Field>
          {FIELD_BY_ID[el.field].note && <p className="note">{FIELD_BY_ID[el.field].note}</p>}
          {FIELD_BY_ID[el.field].kind === 'count' && (
            <Field label="Format"><Seg value={el.fmt} onChange={(v) => up({ fmt: v })} options={[{ value: 'plain', label: '8432' }, { value: 'commas', label: '8,432' }, { value: 'short', label: '8.4k' }]} /></Field>
          )}
          {FIELD_BY_ID[el.field].unit && <Toggle value={el.unit} onChange={(v) => up({ unit: v })} label="Show unit" sub={FIELD_BY_ID[el.field].unitImperial ? `${FIELD_BY_ID[el.field].unit} or ${FIELD_BY_ID[el.field].unitImperial}` : FIELD_BY_ID[el.field].unit} />}
          <Field label="Before"><input className="input" value={el.prefix} maxLength={12} placeholder="e.g. HR " onChange={(e) => up({ prefix: e.target.value }, `${el.id}:prefix`)} /></Field>
          <Field label="After"><input className="input" value={el.suffix} maxLength={12} placeholder="e.g. %" onChange={(e) => up({ suffix: e.target.value }, `${el.id}:suffix`)} /></Field>
        </Section>
      )}

      {el.type === 'text' && (
        <Section title="Text">
          <input className="input" aria-label="Text" style={{ fontSize: 15, height: 34 }} value={el.text} maxLength={60} onChange={(e) => up({ text: e.target.value }, `${el.id}:text`)} />
        </Section>
      )}

      {el.type === 'time' && (
        <Section title="Time">
          <Field label="Shows">
            <Select value={el.part} onChange={(v) => up({ part: v })} options={[
              { value: 'hm', label: 'Hours and minutes' }, { value: 'h', label: 'Hours' }, { value: 'm', label: 'Minutes' },
              { value: 's', label: 'Seconds' }, { value: 'ampm', label: 'AM / PM' },
            ]} />
          </Field>
          {el.part === 'hm' && <Field label="Separator"><Seg value={el.sep} onChange={(v) => up({ sep: v })} options={[{ value: ':', label: '10:08' }, { value: '.', label: '10.08' }, { value: ' ', label: '10 08' }, { value: '', label: '1008' }]} /></Field>}
          {(el.part === 'hm' || el.part === 'h') && <Toggle value={el.lead} onChange={(v) => up({ lead: v })} label="Leading zero" sub="09:41 instead of 9:41" />}
          {el.part === 's' && <p className="note">Seconds show while the watch is awake. On MIP watches they keep ticking in low power if you turn that on in face settings.</p>}
        </Section>
      )}

      {el.type === 'date' && (
        <Section title="Date">
          <Field label="Format">
            <Select value={['ddd d', 'ddd d mmm', 'd mmm', 'mmm d', 'dddd', 'dddd d', 'mm/dd', 'dd.mm', 'd mmmm yyyy', 'ddd'].includes(el.format) ? el.format : 'custom'}
              onChange={(v) => v !== 'custom' && up({ format: v })}
              options={[
                { value: 'ddd d', label: 'Tue 29' }, { value: 'ddd d mmm', label: 'Tue 29 Dec' }, { value: 'd mmm', label: '29 Dec' },
                { value: 'mmm d', label: 'Dec 29' }, { value: 'dddd', label: 'Tuesday' }, { value: 'dddd d', label: 'Tuesday 29' },
                { value: 'mm/dd', label: '12/29' }, { value: 'dd.mm', label: '29.12' }, { value: 'd mmmm yyyy', label: '29 December 2026' },
                { value: 'ddd', label: 'Tue' }, { value: 'custom', label: 'Custom…' },
              ]} />
          </Field>
          <Field label="Custom"><input className="input" value={el.format} maxLength={30} onChange={(e) => up({ format: e.target.value }, `${el.id}:format`)} /></Field>
          <p className="note">d dd ddd dddd · m mm mmm mmmm · yy yyyy. English names.</p>
        </Section>
      )}

      {isText(el) && (
        <Section title="Type">
          <Field label="Font">
            <Select value={el.font} onChange={(v) => up({ font: v })} options={FONTS.map((f) => ({ value: f.id, label: f.name, group: f.style }))} />
          </Field>
          {n('size', 'Size', { min: 8, max: 600 })}
          <Field label="Align">
            <Seg value={el.align} onChange={(v) => up({ align: v })} options={[
              { value: 'left', label: <I svg={TextAlignStart} />, title: 'Left (x is the start)' },
              { value: 'center', label: <I svg={TextAlignCenter} />, title: 'Center' },
              { value: 'right', label: <I svg={TextAlignEnd} />, title: 'Right (x is the end)' },
            ]} />
          </Field>
          <Field label="Case"><Seg value={el.case} onChange={(v) => up({ case: v })} options={[{ value: 'none', label: 'As typed' }, { value: 'upper', label: 'AA' }, { value: 'lower', label: 'aa' }]} /></Field>
          {n('tracking', 'Spacing', { min: -40, max: 200 })}
          {FONTS.find((f) => f.id === el.font)?.caps && el.case !== 'upper' && <p className="note">This font has capitals only.</p>}
        </Section>
      )}

      {el.type === 'icon' && (
        <Section title="Icon">
          <Field label="Icon">
            <Select value={el.icon} onChange={(v) => up({ icon: v })} options={[{ value: 'weather', label: 'Weather (live)' }, ...ICON_IDS.map((i) => ({ value: i, label: iconLabel(i) }))]} />
          </Field>
          {n('size', 'Size', { min: 8, max: 600 })}
          <Field label="Stroke"><Num stepper value={el.weight} step={0.25} min={0.5} max={4} onChange={(v) => up({ weight: v }, `${el.id}:weight`)} /></Field>
          <Toggle value={el.solid} onChange={(v) => up({ solid: v })} label="Filled" />
        </Section>
      )}

      {isGauge(el) && <GaugeSection editor={editor} el={el} />}

      {el.type === 'gaugeArc' && (
        <Section title="Ring">
          {n('r', 'Radius', { min: 10, max: 520 })}
          {n('width', 'Thickness', { min: 1, max: 200 })}
          <Field label="From / to"><Num tag="°" value={el.start} onChange={(v) => up({ start: v }, `${el.id}:start`)} /><Num tag="°" value={el.end} onChange={(v) => up({ end: v }, `${el.id}:end`)} /></Field>
          <Field label="Ends"><Seg value={el.cap} onChange={(v) => up({ cap: v })} options={[{ value: 'round', label: 'Round' }, { value: 'butt', label: 'Square' }]} /></Field>
          {el.segments > 1 && <Field label="Gap"><Num tag="°" value={el.gap} step={0.5} min={0} max={30} onChange={(v) => up({ gap: v }, `${el.id}:gap`)} /></Field>}
          <p className="note">Angles go clockwise from 12 o’clock: −150 to 150 leaves a gap at the bottom.</p>
        </Section>
      )}
      {el.type === 'gaugeBar' && (
        <Section title="Bar">
          <Field label="Size"><Num tag="W" value={el.w} min={2} onChange={(v) => up({ w: v }, `${el.id}:w`)} /><Num tag="H" value={el.h} min={2} onChange={(v) => up({ h: v }, `${el.id}:h`)} /></Field>
          {n('radius', 'Rounding', { min: 0, max: 200 })}
          {el.segments > 1 && n('gap', 'Gap', { min: 0, max: 100 })}
          <Toggle value={el.vertical} onChange={(v) => up({ vertical: v })} label="Vertical" sub="Fills from the bottom up" />
        </Section>
      )}
      {el.type === 'gaugeDots' && (
        <Section title="Dots">
          <Field label="Shape"><Seg value={el.shape} onChange={(v) => up({ shape: v })} options={[{ value: 'star', label: 'Stars' }, { value: 'dot', label: 'Dots' }, { value: 'square', label: 'Squares' }]} /></Field>
          {n('dot', 'Size', { min: 2, max: 200 })}
          {n('spacing', 'Spacing', { min: 4, max: 400 })}
        </Section>
      )}

      {el.type === 'circle' && (
        <Section title="Circle">
          {n('r', 'Radius', { min: 1, max: 520 })}
          {n('stroke', 'Outline', { min: 0, max: 200 })}
          <p className="note">Outline 0 fills the circle.</p>
        </Section>
      )}
      {el.type === 'arc' && (
        <Section title="Arc">
          {n('r', 'Radius', { min: 1, max: 520 })}
          {n('width', 'Thickness', { min: 1, max: 200 })}
          <Field label="From / to"><Num tag="°" value={el.start} onChange={(v) => up({ start: v }, `${el.id}:start`)} /><Num tag="°" value={el.end} onChange={(v) => up({ end: v }, `${el.id}:end`)} /></Field>
          <Field label="Ends"><Seg value={el.cap} onChange={(v) => up({ cap: v })} options={[{ value: 'round', label: 'Round' }, { value: 'butt', label: 'Square' }]} /></Field>
        </Section>
      )}
      {el.type === 'rect' && (
        <Section title="Rectangle">
          <Field label="Size"><Num tag="W" value={el.w} min={1} onChange={(v) => up({ w: v }, `${el.id}:w`)} /><Num tag="H" value={el.h} min={1} onChange={(v) => up({ h: v }, `${el.id}:h`)} /></Field>
          {n('radius', 'Rounding', { min: 0, max: 500 })}
          {n('stroke', 'Outline', { min: 0, max: 200 })}
        </Section>
      )}
      {el.type === 'line' && (
        <Section title="Line">
          <Field label="End"><Num tag="X" value={el.x2} onChange={(v) => up({ x2: v }, `${el.id}:x2`)} /><Num tag="Y" value={el.y2} onChange={(v) => up({ y2: v }, `${el.id}:y2`)} /></Field>
          {n('width', 'Thickness', { min: 1, max: 200 })}
          <Field label="Ends"><Seg value={el.cap} onChange={(v) => up({ cap: v })} options={[{ value: 'round', label: 'Round' }, { value: 'butt', label: 'Square' }]} /></Field>
        </Section>
      )}
      {el.type === 'ticks' && (
        <Section title="Ticks">
          {n('count', 'Count', { min: 1, max: 120 })}
          {n('r', 'Radius', { min: 10, max: 520 })}
          <Field label="Minor"><Num tag="L" value={el.length} min={1} onChange={(v) => up({ length: v }, `${el.id}:length`)} /><Num tag="W" value={el.width} min={1} onChange={(v) => up({ width: v }, `${el.id}:width`)} /></Field>
          {n('major', 'Major every', { min: 0, max: 60 })}
          <Field label="Major"><Num tag="L" value={el.majorLength} min={1} onChange={(v) => up({ majorLength: v }, `${el.id}:ml`)} /><Num tag="W" value={el.majorWidth} min={1} onChange={(v) => up({ majorWidth: v }, `${el.id}:mw`)} /></Field>
          <Field label="Major color"><ColorInput value={el.majorColor} mip={mip} swatches={false} onChange={(c) => up({ majorColor: c ?? '#ffffff' }, `${el.id}:mc`)} /></Field>
        </Section>
      )}
      {el.type === 'hands' && (
        <Section title="Hands">
          <Field label="Style"><Seg value={el.style} onChange={(v) => up({ style: v })} options={[{ value: 'baton', label: 'Baton' }, { value: 'stick', label: 'Stick' }, { value: 'needle', label: 'Needle' }]} /></Field>
          <Field label="Hour"><Num tag="L" value={el.hourLength} min={10} onChange={(v) => up({ hourLength: v }, `${el.id}:hl`)} /><Num tag="W" value={el.hourWidth} min={1} onChange={(v) => up({ hourWidth: v }, `${el.id}:hw`)} /></Field>
          <Field label="Minute"><Num tag="L" value={el.minuteLength} min={10} onChange={(v) => up({ minuteLength: v }, `${el.id}:ml`)} /><Num tag="W" value={el.minuteWidth} min={1} onChange={(v) => up({ minuteWidth: v }, `${el.id}:mw`)} /></Field>
          <Field label="Minute color"><ColorInput value={el.minuteColor} mip={mip} swatches={false} onChange={(c) => up({ minuteColor: c ?? '#ffffff' }, `${el.id}:mc`)} /></Field>
          <Toggle value={el.seconds} onChange={(v) => up({ seconds: v })} label="Second hand" sub="Hidden in always-on mode" />
          {el.seconds && (
            <>
              <Field label="Second"><Num tag="L" value={el.secondLength} min={10} onChange={(v) => up({ secondLength: v }, `${el.id}:sl`)} /><Num tag="W" value={el.secondWidth} min={1} onChange={(v) => up({ secondWidth: v }, `${el.id}:sw`)} /></Field>
              <Field label="Second color"><ColorInput value={el.secondColor} mip={mip} swatches={false} onChange={(c) => up({ secondColor: c ?? '#ff5a4e' }, `${el.id}:sc`)} /></Field>
            </>
          )}
          {n('center', 'Center cap', { min: 0, max: 100 })}
          <Field label="Cap color"><ColorInput value={el.centerColor} mip={mip} swatches={false} onChange={(c) => up({ centerColor: c ?? '#ffffff' }, `${el.id}:cc`)} /></Field>
        </Section>
      )}
      {el.type === 'image' && (
        <Section title="Image">
          {el.src && <img src={el.src} alt="" style={{ maxWidth: '100%', maxHeight: 120, objectFit: 'contain', background: '#000', borderRadius: 8 }} />}
          <Field label="Size">
            <Num tag="W" value={el.w} min={4} onChange={(v) => up({ w: v, h: Math.round((el.h * v) / el.w) }, `${el.id}:wh`)} />
            <Num tag="H" value={el.h} min={4} onChange={(v) => up({ h: v, w: Math.round((el.w * v) / el.h) }, `${el.id}:wh`)} />
          </Field>
          <p className="note">Shown in full color on AMOLED, dithered to 64 colors on MIP. Images aren’t tinted, so the color setting doesn’t apply.</p>
        </Section>
      )}

      {el.type !== 'image' && (
        <Section title="Color">
          <Field label={el.type === 'hands' ? 'Hour hand' : 'Color'}><ColorInput value={el.color} mip={mip} onChange={(c) => up({ color: c ?? '#ffffff' }, `${el.id}:color`)} /></Field>
        </Section>
      )}
      {el.type !== 'image' && <RulesSection editor={editor} el={el} mip={mip} />}

      <Section title="Always-on">
        <Seg label="In always-on mode" value={el.aod} onChange={(v) => up({ aod: v })} options={[{ value: 'show', label: 'Show' }, { value: 'dim', label: 'Dim' }, { value: 'hide', label: 'Hide' }]} />
        <p className="note">AMOLED watches (FR 265, 965, Venu) show only these when your wrist is down. MIP watches always show everything.</p>
      </Section>
    </>
  );
}

function GaugeSection({ editor, el }: { editor: Editor; el: Extract<Element, { type: 'gaugeArc' | 'gaugeBar' | 'gaugeDots' }> }) {
  const f = FIELD_BY_ID[el.field];
  const up = (patch: Record<string, unknown>, key?: string) => editor.updateEl(el.id, patch as Partial<Element>, key);
  const metric = editor.design.settings.units !== 'statute';
  const toDisp = (v: number) => (f.kind === 'distance' ? Math.round((v / (metric ? 1000 : 1609.344)) * 10) / 10 : f.kind === 'hours' ? Math.round(v / 60) : v);
  const fromDisp = (v: number) => (f.kind === 'distance' ? Math.round(v * (metric ? 1000 : 1609.344)) : f.kind === 'hours' ? v * 60 : v);
  const unitLabel = f.kind === 'distance' ? (metric ? 'km' : 'mi') : f.kind === 'hours' ? 'h' : f.unit ?? '';
  const def = f.goal === 'device' ? SAMPLE_DEVICE_GOALS[el.field] : f.goal;
  return (
    <Section title="Goal">
      <Field label="Tracks"><Select value={el.field} onChange={(v) => up({ field: v as FieldId, goal: undefined })} options={fieldOptions(GOAL_FIELDS)} /></Field>
      <Field label="Goal">
        <Num value={toDisp(el.goal ?? def ?? 100)} min={0} onChange={(v) => up({ goal: fromDisp(v) }, `${el.id}:goal`)} />
        <span className="note" style={{ minWidth: 24 }}>{unitLabel}</span>
        {el.goal !== undefined && f.goal === 'device' && <button className="btn small" onClick={() => up({ goal: undefined })}>Use watch</button>}
      </Field>
      {f.goal === 'device' && el.goal === undefined && <p className="note">{f.goalLabel}. The preview assumes {def?.toLocaleString()}.</p>}
      <Field label="Segments"><Num stepper value={el.segments} min={1} max={60} onChange={(v) => up({ segments: Math.round(v) }, `${el.id}:seg`)} /></Field>
      <Field label="Track"><ColorInput value={el.track} allowNone mip={false} swatches={false} onChange={(c) => up({ track: c })} /></Field>
    </Section>
  );
}

function RulesSection({ editor, el, mip }: { editor: Editor; el: Element; mip: boolean }) {
  const field = boundField(el);
  const rules = el.rules ?? [];
  const set = (r: ColorRule[]) => editor.updateEl(el.id, { rules: r.length ? r : undefined } as Partial<Element>, `${el.id}:rules`);
  const own = el.type === 'data' || isGauge(el) || (el.type === 'icon' && el.icon === 'weather');
  return (
    <Section title="Color by data" closed={!rules.length} extra={<button className="btn small ghost" aria-label="Add color rule" onClick={() => {
      if (!field) editor.updateEl(el.id, { ruleField: 'battery' } as Partial<Element>);
      set([...rules, { when: 'below', value: 20, color: '#ff5555' }]);
    }}><I svg={Plus} /> Rule</button>}>
      {!own && rules.length > 0 && (
        <Field label="Based on"><Select value={field ?? 'battery'} onChange={(v) => editor.updateEl(el.id, { ruleField: v } as Partial<Element>)} options={fieldOptions()} /></Field>
      )}
      {rules.map((r, i) => (
        <div className="rule" key={i}>
          <Select value={r.when} onChange={(w) => set(rules.map((x, j) => (j === i ? { ...x, when: w, ...(w === 'goal' ? { value: undefined } : { value: x.value ?? 0 }) } : x)))}
            options={[{ value: 'below', label: 'Below' }, { value: 'above', label: 'Above' }, { value: 'goal', label: 'Goal hit' }]} />
          {r.when === 'goal' ? <span className="note">value ≥ goal</span> : <Num value={r.value ?? 0} onChange={(v) => set(rules.map((x, j) => (j === i ? { ...x, value: v } : x)))} />}
          <ColorInput compact mip={mip} label={`Rule ${i + 1} color`} value={r.color} onChange={(c) => set(rules.map((x, j) => (j === i ? { ...x, color: c ?? r.color } : x)))} />
          <button className="btn icon small ghost" onClick={() => set(rules.filter((_, j) => j !== i))} aria-label="Remove rule"><I svg={X} /></button>
        </div>
      ))}
      {rules.length > 0 && field && <p className="note">Values in {ruleUnitHint(field)}. First match wins; otherwise the normal color.{mip ? '' : ''}</p>}
      {!rules.length && <p className="note">e.g. battery red below 20, heart rate orange above 150, ring gold when the goal is hit.</p>}
    </Section>
  );
}
