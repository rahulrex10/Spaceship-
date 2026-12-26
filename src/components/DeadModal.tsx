interface DeadModalProps {
  onRespawn: () => void;
  onQuit: () => void;
}

export function DeadModal({ onRespawn, onQuit }: DeadModalProps) {
  return (
    <div id="deadScreen" className="screen">
      <div className="pauseCard">
        <h2 className="deathTitle">VERRIN DOWN</h2>
        <p id="deathText">Signal lost… suit auto-recovery engaged.</p>
        <button className="menuBtn primary" id="btnRespawn" onClick={onRespawn}>
          <b>▶</b>RESPAWN AT CHECKPOINT
        </button>
        <button className="menuBtn" id="btnDeadQuit" onClick={onQuit}>
          <b>✕</b>ABANDON MISSION
        </button>
      </div>
    </div>
  );
}
