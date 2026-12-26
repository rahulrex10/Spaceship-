import { MISSIONS } from '../game/story.js';
import { clamp } from '../game/tuning.js';
import type { SaveData } from '../types/game';

interface TitleScreenProps {
  save: SaveData;
  onContinue: () => void;
  onMissions: () => void;
  onShop: () => void;
  onSettings: () => void;
  onHelp: () => void;
}

export function TitleScreen({
  save,
  onContinue,
  onMissions,
  onShop,
  onSettings,
  onHelp,
}: TitleScreenProps) {
  const total = MISSIONS.length;
  const campaignDone = save.unlocked >= total && !!save.ranks[String(total - 1)];
  const progressText = campaignDone
    ? 'CAMPAIGN COMPLETE ★'
    : `MISSION ${clamp(save.unlocked, 1, total)} OF ${total}`;
  const continueLabel = save.started
    ? `CONTINUE — MISSION ${clamp(save.unlocked, 1, total)}`
    : 'NEW GAME';
  const saveNote = save.started
    ? `PILOT RECORD: ${Object.keys(save.ranks).length}/${total} MISSIONS RANKED`
    : 'NEW PILOT RECORD';

  return (
    <div id="titleScreen" className="screen">
      <div className="titleTop">
        <div className="logoKicker">A THIRD-PERSON ACTION CAMPAIGN · LOW-POLY 3D · EST. 2009 ENERGY</div>
        <h1 className="logo">
          ORBITAL
          <br />
          FRONTIER <span>3D</span>
        </h1>
        <div className="logoSub">— SHATTERED ORBIT —</div>
        <div className="titleMeta">
          <span id="titleProgress">{progressText}</span>
          <span id="titleCredits">◈ {save.credits} CREDITS</span>
        </div>
      </div>
      <nav className="menuList">
        <button className="menuBtn primary" id="btnContinue" onClick={onContinue}>
          <b>▶</b>
          <span id="continueLabel">{continueLabel}</span>
          <small>Start the campaign</small>
        </button>
        <button className="menuBtn" id="btnMissions" onClick={onMissions}>
          <b>◆</b>MISSION SELECT
          <small>{total} operations · Sunstone / Nocturne / Lumen Sky</small>
        </button>
        <button className="menuBtn" id="btnShop" onClick={onShop}>
          <b>⬢</b>HANGAR UPGRADES
          <small>Spend salvage credits on Verrin&apos;s gear</small>
        </button>
        <button className="menuBtn" id="btnSettings" onClick={onSettings}>
          <b>⚙</b>SETTINGS
          <small>Camera · sound · PS2 mode</small>
        </button>
        <button className="menuBtn" id="btnHelp" onClick={onHelp}>
          <b>?</b>HOW TO PLAY
          <small>Controls for keyboard, gamepad &amp; touch</small>
        </button>
      </nav>
      <div className="titleFoot">
        HEADPHONES RECOMMENDED · PROGRESS SAVES LOCALLY · <span id="saveNote">{saveNote}</span>
      </div>
    </div>
  );
}
