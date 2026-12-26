import { DISTRICTS, MISSIONS } from '../game/story.js';
import type { SaveData } from '../types/game';

interface BriefingScreenProps {
  missionIndex: number;
  save: SaveData;
  onStart: () => void;
  onBack: () => void;
}

export function BriefingScreen({ missionIndex, save, onStart, onBack }: BriefingScreenProps) {
  const m = MISSIONS[missionIndex] ?? MISSIONS[0];
  const dist = DISTRICTS[m.district];
  const hasBoss = m.phases.some((p) => p.type === 'boss');
  const bestRank = save.ranks[String(missionIndex)] || '—';

  return (
    <div id="briefScreen" className="screen panelScreen">
      <div className="panelHead">
        <h2 id="briefKicker">MISSION {String(missionIndex + 1).padStart(2, '0')}</h2>
        <button className="backBtn" id="btnBriefBack" onClick={onBack}>
          ◂ BACK
        </button>
      </div>
      <div className="briefCard">
        <h3 id="briefTitle">{m.title}</h3>
        <div id="briefDistrict">
          {dist.name} — {dist.sub}
        </div>
        <p id="briefText">{m.brief}</p>
        <div id="briefMeta">
          <span>◈ REWARD {m.reward}</span>
          <span>◆ {m.phases.length} OBJECTIVES</span>
          <span>★ BEST RANK: {bestRank}</span>
          {hasBoss && <span>⚔ BOSS FIGHT</span>}
        </div>
        <button className="menuBtn primary wide" id="btnStartMission" onClick={onStart}>
          <b>▶</b>START MISSION
          <small>Cutscene · then your controls, pilot</small>
        </button>
      </div>
    </div>
  );
}
