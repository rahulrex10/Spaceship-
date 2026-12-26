import { MISSIONS } from '../game/story.js';

interface PauseModalProps {
  missionIndex: number;
  onResume: () => void;
  onRestart: () => void;
  onSettings: () => void;
  onQuit: () => void;
}

export function PauseModal({
  missionIndex,
  onResume,
  onRestart,
  onSettings,
  onQuit,
}: PauseModalProps) {
  const m = MISSIONS[missionIndex] ?? MISSIONS[0];
  return (
    <div id="pauseMenu" className="screen">
      <div className="pauseCard">
        <h2>PAUSED</h2>
        <div id="pauseMission">
          MISSION {missionIndex + 1} — {m.title.toUpperCase()}
        </div>
        <button className="menuBtn primary" id="btnResume" onClick={onResume}>
          <b>▶</b>RESUME
        </button>
        <button className="menuBtn" id="btnRestart" onClick={onRestart}>
          <b>↺</b>RESTART MISSION
        </button>
        <button className="menuBtn" id="btnPauseSettings" onClick={onSettings}>
          <b>⚙</b>SETTINGS
        </button>
        <button className="menuBtn" id="btnQuitTitle" onClick={onQuit}>
          <b>✕</b>ABANDON TO TITLE
        </button>
      </div>
    </div>
  );
}
