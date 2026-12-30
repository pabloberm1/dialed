// "Put it on your watch": the Export dialog's install stepper, Mac and Windows.

import { useState, type ReactNode } from 'react';
import { Cable, Usb } from 'lucide-static';
import { appName, slug } from '../../core/codegen';
import { getDevice } from '../../core/devices';
import { Code, I, Segmented } from '../ui';
import './onboarding.css';

type OS = 'mac' | 'win';
const guessOS = (): OS => (typeof navigator !== 'undefined' && /win/i.test(navigator.platform || navigator.userAgent) ? 'win' : 'mac');
const SDK = 'https://developer.garmin.com/connect-iq/sdk/';

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="ob-istep">
      <span className="ob-inum" aria-hidden>{n}</span>
      <div className="ob-ibody">
        <strong>{title}</strong>
        <div className="ob-idetail">{children}</div>
      </div>
    </li>
  );
}

export function InstallSteps({ name, deviceId, download }: { name: string; deviceId: string; download: ReactNode }) {
  const [os, setOs] = useState<OS>(guessOS);
  const folder = slug(name);
  const prg = `${appName(name)}-${deviceId}.prg`;
  const watch = getDevice(deviceId);
  const link = (href: string, text: string) => <a href={href} target="_blank" rel="noreferrer">{text}</a>;
  return (
    <section className="ob-install" aria-labelledby="ob-install-title">
      <div className="ob-install-head">
        <h3 id="ob-install-title">Put it on your watch</h3>
        <Segmented tabs label="Your computer" className="ob-os" value={os} onChange={setOs}
          options={[{ value: 'mac', label: 'Mac' }, { value: 'win', label: 'Windows' }]} />
      </div>
      <p className="ob-callout">
        <I svg={Usb} />
        <span>Designing doesn’t need your watch. <strong>Installing does, over a USB cable:</strong> Garmin doesn’t allow sideloading faces over Bluetooth or the Connect app.</span>
      </p>
      <p className="ob-callout ob-on-phone">
        <span><strong>On your phone?</strong> Installing happens on a Mac or PC. Your face is saved here; use Share › Copy link and open it on your computer, or download the zip and move it over.</span>
      </p>
      <ol className="ob-isteps" role="tabpanel">
        <Step n={1} title="Download">
          <div className="ob-irow">{download}</div>
          <span>Then unzip it{os === 'mac' ? ' (double-click)' : ' (right-click › Extract All)'} in Downloads.</span>
        </Step>
        <Step n={2} title="One-time setup, about 10 minutes">
          {os === 'mac' ? (
            <>
              <span>Install Java and the USB helper with <a href="https://brew.sh" target="_blank" rel="noreferrer">Homebrew</a>:</span>
              <Code>brew install openjdk libmtp</Code>
            </>
          ) : (
            <span>Install Java from {link('https://adoptium.net', 'adoptium.net')} (Temurin, the default download).</span>
          )}
          <span>Get Garmin’s free {link(SDK, 'Connect IQ SDK Manager')}, open it, sign in, download the latest SDK, then your {watch.short} under Devices. Garmin’s license doesn’t let us bundle it.</span>
        </Step>
        <Step n={3} title="Plug in your watch and unlock it">
          <span><I svg={Cable} className="ob-inline" /> Use the USB <em>data</em> cable that came with it (a charge-only cable won’t show up).{os === 'mac' ? ' Quit Garmin Express if it’s open.' : ''}</span>
        </Step>
        <Step n={4} title="Run one command">
          {os === 'mac' ? (
            <>
              <span>In Terminal:</span>
              <Code>{`cd ~/Downloads/${folder}\n./build.sh ${deviceId} --install`}</Code>
              <span>It builds the face and copies it to the watch. If something’s missing, it says exactly what.</span>
            </>
          ) : (
            <>
              <span>In PowerShell:</span>
              <Code>{`cd $HOME\\Downloads\\${folder}\n.\\build.ps1 ${deviceId}`}</Code>
              <span>Then in File Explorer, copy <code>bin\{prg}</code> to This PC › your watch › Internal Storage › GARMIN › APPS.</span>
            </>
          )}
        </Step>
        <Step n={5} title="On the watch">
          <span>Unplug it, then hold UP (or touch and hold the screen) › Watch Face › pick it.</span>
        </Step>
      </ol>
      <p className="ob-fine">INSTALL.md in the zip has every step, plus Linux and a drag-and-drop way with {link('https://openmtp.ganeshrvel.com', 'OpenMTP')}.</p>
    </section>
  );
}
