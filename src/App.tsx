import { useCallback, useEffect, useRef, useState } from 'react';
import { mountGame } from './game/game.js';
import { MISSIONS } from './game/story.js';
import { sanitizeSaveData } from './game/tuning.js';
import { LoadingScreen } from './components/LoadingScreen';
import { TitleScreen } from './components/TitleScreen';
import { MissionSelectScreen } from './components/MissionSelectScreen';
import { BriefingScreen } from './components/BriefingScreen';
import { ShopScreen } from './components/ShopScreen';
import { SettingsScreen } from './components/SettingsScreen';
import { HelpScreen } from './components/HelpScreen';
import { PauseModal } from './components/PauseModal';
import { DeadModal } from './components/DeadModal';
import { ResultModal } from './components/ResultModal';
import { CutsceneOverlay } from './components/CutsceneOverlay';
import { GameHud } from './components/GameHud';
import type {
  GameEngineHandle,
  LoadProgress,
  MissionResultData,
  SaveData,
  ScreenName,
} from './types/game';

const SAVE_KEY = 'orbital-frontier-shattered-orbit-v1';

function createDefaultSave(): SaveData {
  return {
    unlocked: 1,
    credits: 0,
    upgrades: { dmg: 0, hp: 0, jet: 0, heavy: 0, speed: 0, magnet: 0 },
    ranks: {},
    best: {},
    settings: {
      volume: 0.8,
      music: 0.5,
      sens: 1,
      invert: false,
      shake: true,
      shadows: true,
      ps2: false,
      scan: true,
      bloom: true,
      grade: true,
    },
    started: false,
  };
}

function loadInitialSave(): SaveData {
  const defaults = createDefaultSave();
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) return sanitizeSaveData(JSON.parse(raw), defaults, MISSIONS.length);
  } catch {
    /* corrupt or unavailable localStorage */
  }
  return defaults;
}

export function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngineHandle | null>(null);

  const [screen, setScreen] = useState<ScreenName>('loading');
  const [save, setSave] = useState<SaveData>(loadInitialSave);
  const [missionIndex, setMissionIndex] = useState(0);
  const [loadProgress, setLoadProgress] = useState<LoadProgress>({
    percent: 10,
    text: 'ASSEMBLING THE FLEET…',
  });
  const [result, setResult] = useState<MissionResultData | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const handle = mountGame(canvas, {
      onScreenChange: setScreen,
      onSaveChange: setSave,
      onMissionChange: setMissionIndex,
      onLoadProgress: setLoadProgress,
      onResult: setResult,
      onSettingsReturnChange: () => {
        /* tracked inside engine */
      },
      onCutsceneReturnResults: () => {
        /* tracked inside engine */
      },
    });
    engineRef.current = handle;
    return () => {
      handle.destroy();
      engineRef.current = null;
    };
  }, []);

  const handlePauseTouch = useCallback(() => engineRef.current?.openPause(), []);

  return (
    <div id="app">
      <canvas id="world" ref={canvasRef} />
      <div id="scanlines" style={{ display: save.settings.scan ? '' : 'none' }} />
      <div id="dmgVignette" />

      <LoadingScreen visible={screen === 'loading'} progress={loadProgress} />

      <GameHud onPauseTouch={handlePauseTouch} />

      <CutsceneOverlay
        visible={screen === 'cutscene'}
        onAdvance={() => engineRef.current?.advanceCutscene()}
        onSkip={() => engineRef.current?.skipCutscene()}
      />

      {screen === 'title' && (
        <TitleScreen
          save={save}
          onContinue={() => engineRef.current?.continueCampaign()}
          onMissions={() => engineRef.current?.openMissionSelect()}
          onShop={() => engineRef.current?.openShop()}
          onSettings={() => engineRef.current?.openSettings('title')}
          onHelp={() => engineRef.current?.openHelp()}
        />
      )}

      {screen === 'missions' && (
        <MissionSelectScreen
          save={save}
          onSelect={(idx) => engineRef.current?.openBrief(idx)}
          onBack={() => engineRef.current?.backToTitle(false)}
        />
      )}

      {screen === 'brief' && (
        <BriefingScreen
          missionIndex={missionIndex}
          save={save}
          onStart={() => engineRef.current?.startMission(missionIndex)}
          onBack={() => engineRef.current?.backToTitle(true)}
        />
      )}

      {screen === 'shop' && (
        <ShopScreen
          save={save}
          onBuy={(key) => engineRef.current?.buyUpgrade(key)}
          onBack={() => engineRef.current?.backToTitle(false)}
        />
      )}

      {screen === 'settings' && (
        <SettingsScreen
          settings={save.settings}
          onUpdate={(key, value) => engineRef.current?.updateSetting(key, value)}
          onErase={() => engineRef.current?.eraseSave()}
          onBack={() => engineRef.current?.closeSettings()}
        />
      )}

      {screen === 'help' && <HelpScreen onBack={() => engineRef.current?.backToTitle(false)} />}

      {screen === 'paused' && (
        <PauseModal
          missionIndex={missionIndex}
          onResume={() => engineRef.current?.resumeGame()}
          onRestart={() => engineRef.current?.restartMission()}
          onSettings={() => engineRef.current?.openSettings('pause')}
          onQuit={() => engineRef.current?.abandonMission()}
        />
      )}

      {screen === 'dead' && (
        <DeadModal
          onRespawn={() => engineRef.current?.respawnAtCheckpoint()}
          onQuit={() => engineRef.current?.abandonMission()}
        />
      )}

      <ResultModal
        result={result}
        visible={screen === 'results'}
        onNext={() => engineRef.current?.nextMission()}
        onReplay={() => engineRef.current?.replayMission()}
        onTitle={() => engineRef.current?.abandonMission()}
      />

      <div id="toast" className="hidden" />
    </div>
  );
}

export default App;
