import { formatTime } from '../game/tuning.js';
import type { MissionResultData } from '../types/game';

interface ResultModalProps {
  result: MissionResultData | null;
  visible: boolean;
  onNext: () => void;
  onReplay: () => void;
  onTitle: () => void;
}

export function ResultModal({ result, visible, onNext, onReplay, onTitle }: ResultModalProps) {
  if (!visible || !result) return null;
  return (
    <div id="resultScreen" className="screen">
      <div className="pauseCard resultCard">
        <div id="resKicker">
          {result.isLastMission
            ? '★ CAMPAIGN COMPLETE — EVERY ROAD OPEN ★'
            : 'MISSION COMPLETE'}
        </div>
        <h2 id="resTitleText">
          Mission {result.missionIndex + 1} — {result.title}
        </h2>
        <div id="resRank">{result.rank}</div>
        <div id="resStats">
          <div>
            <span>Time</span>
            <b>{formatTime(result.timeSec)}</b>
          </div>
          <div>
            <span>KOs</span>
            <b>{result.kills}</b>
          </div>
          <div>
            <span>Score</span>
            <b>{result.score.toLocaleString()}</b>
          </div>
          <div>
            <span>Accuracy</span>
            <b>{Math.round(result.accuracy * 100)}%</b>
          </div>
          <div>
            <span>Damage taken</span>
            <b>{Math.round(result.damageTaken)}</b>
          </div>
          <div>
            <span>Deaths</span>
            <b>{result.deaths}</b>
          </div>
        </div>
        <div id="resCredits">
          +{result.creditsEarned} ◈ SALVAGE CREDITS (incl. ●{result.rank} bonus{' '}
          {result.rankBonus})
        </div>
        {!result.isLastMission && (
          <button className="menuBtn primary" id="btnNextMission" onClick={onNext}>
            <b>▶</b>NEXT MISSION
          </button>
        )}
        <button className="menuBtn" id="btnReplay" onClick={onReplay}>
          <b>↺</b>REPLAY
        </button>
        <button className="menuBtn" id="btnResTitle" onClick={onTitle}>
          <b>◆</b>BACK TO TITLE
        </button>
      </div>
    </div>
  );
}
