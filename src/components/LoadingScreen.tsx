import type { LoadProgress } from '../types/game';

interface LoadingScreenProps {
  visible: boolean;
  progress: LoadProgress;
}

export function LoadingScreen({ visible, progress }: LoadingScreenProps) {
  if (!visible) return null;
  return (
    <div id="loading">
      <div className="loadInner">
        <div className="loadLogo">
          ORBITAL FRONTIER <span>3D</span>
        </div>
        <div className="loadBar">
          <i id="loadFill" style={{ width: `${Math.min(100, Math.max(10, progress.percent))}%` }} />
        </div>
        <div id="loadText">{progress.text}</div>
      </div>
    </div>
  );
}
