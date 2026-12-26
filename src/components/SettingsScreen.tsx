import { useState } from 'react';
import type { GameSettings } from '../types/game';

interface SettingsScreenProps {
  settings: GameSettings;
  onUpdate: <K extends keyof GameSettings>(key: K, value: GameSettings[K]) => void;
  onErase: () => void;
  onBack: () => void;
}

export function SettingsScreen({ settings, onUpdate, onErase, onBack }: SettingsScreenProps) {
  const [confirmOpen, setConfirmOpen] = useState(false);

  const toggleRow = (
    id: string,
    label: string,
    key: 'invert' | 'shake' | 'shadows' | 'bloom' | 'grade' | 'ps2' | 'scan',
    sub?: string,
  ) => (
    <div className="setRow toggleRow">
      <label>
        {label} {sub && <small>{sub}</small>}
      </label>
      <button
        className={`toggle${settings[key] ? ' on' : ''}`}
        id={id}
        onClick={() => onUpdate(key, !settings[key])}
      >
        {settings[key] ? 'ON' : 'OFF'}
      </button>
    </div>
  );

  return (
    <div id="settingsPanel" className="screen panelScreen">
      <div className="panelHead">
        <h2>SETTINGS</h2>
        <button className="backBtn" id="btnSettingsBack" onClick={onBack}>
          ◂ BACK
        </button>
      </div>
      <div className="setList">
        <div className="setRow">
          <label>Master volume</label>
          <input
            type="range"
            id="setVolume"
            min={0}
            max={100}
            value={Math.round(settings.volume * 100)}
            onChange={(e) => onUpdate('volume', Number(e.target.value) / 100)}
          />
          <span id="volVal">{Math.round(settings.volume * 100)}</span>
        </div>
        <div className="setRow">
          <label>Music volume</label>
          <input
            type="range"
            id="setMusic"
            min={0}
            max={100}
            value={Math.round(settings.music * 100)}
            onChange={(e) => onUpdate('music', Number(e.target.value) / 100)}
          />
          <span id="musicVal">{Math.round(settings.music * 100)}</span>
        </div>
        <div className="setRow">
          <label>Camera sensitivity</label>
          <input
            type="range"
            id="setSens"
            min={40}
            max={220}
            value={Math.round(settings.sens * 100)}
            onChange={(e) => onUpdate('sens', Number(e.target.value) / 100)}
          />
          <span id="sensVal">{settings.sens.toFixed(1)}</span>
        </div>
        {toggleRow('setInvert', 'Invert camera Y', 'invert')}
        {toggleRow('setShake', 'Screen shake', 'shake')}
        {toggleRow('setShadows', 'Shadows', 'shadows')}
        {toggleRow('setBloom', 'HDR Bloom + speed blur', 'bloom')}
        {toggleRow('setGrade', 'Filmic color grade', 'grade')}
        {toggleRow('setPs2', 'PS2 MODE', 'ps2', '(soft textures, chunky pixels)')}
        {toggleRow('setScan', 'CRT scanlines', 'scan')}
      </div>
      <div id="saveDanger">
        <button className="dangerBtn" id="btnWipeSave" onClick={() => setConfirmOpen(true)}>
          ERASE PILOT RECORD
        </button>
      </div>

      {confirmOpen && (
        <div className="confirmOverlay" role="dialog" aria-modal="true">
          <div className="pauseCard">
            <h2 className="deathTitle">ERASE RECORD?</h2>
            <p id="deathText">Erase pilot record, credits, ranks and all upgrades?</p>
            <div className="confirmActions">
              <button
                className="dangerBtn"
                onClick={() => {
                  setConfirmOpen(false);
                  onErase();
                }}
              >
                ERASE
              </button>
              <button className="backBtn" onClick={() => setConfirmOpen(false)}>
                CANCEL
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
