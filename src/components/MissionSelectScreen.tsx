import { DISTRICTS, MISSIONS } from '../game/story.js';
import type { SaveData } from '../types/game';

interface MissionSelectScreenProps {
  save: SaveData;
  onSelect: (index: number) => void;
  onBack: () => void;
}

export function MissionSelectScreen({ save, onSelect, onBack }: MissionSelectScreenProps) {
  return (
    <div id="missionScreen" className="screen panelScreen">
      <div className="panelHead">
        <h2>MISSION SELECT</h2>
        <button className="backBtn" id="btnMissionBack" onClick={onBack}>
          ◂ BACK
        </button>
      </div>
      <div id="missionGrid">
        {MISSIONS.map((m, i) => {
          const locked = i >= save.unlocked;
          const rank = save.ranks[String(i)];
          const dist = DISTRICTS[m.district];
          return (
            <button
              key={i}
              className={`mCard d${m.district}`}
              disabled={locked}
              onClick={() => onSelect(i)}
            >
              <div className="mNum">MISSION {String(i + 1).padStart(2, '0')}</div>
              <div className="mTitle">{m.title}</div>
              <div className="mDist">
                {dist.name} — {dist.sub}
              </div>
              {rank && <div className="mRank">{rank}</div>}
              {locked && <div className="mLock">🔒</div>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
