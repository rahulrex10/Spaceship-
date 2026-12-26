interface CutsceneOverlayProps {
  visible: boolean;
  onAdvance: () => void;
  onSkip: () => void;
}

export function CutsceneOverlay({ visible, onAdvance, onSkip }: CutsceneOverlayProps) {
  return (
    <div id="cutscene" className={visible ? '' : 'hidden'} onClick={onAdvance}>
      <div className="csBar top" />
      <div className="csBar bot" />
      <div id="csBox">
        <div id="csPortrait">V</div>
        <div id="csMain">
          <div id="csName">VERRIN</div>
          <div id="csText" />
          <div id="csPips" />
          <div id="csHint">CLICK / ENTER ▸</div>
        </div>
      </div>
      <button
        id="btnSkipCut"
        onClick={(e) => {
          e.stopPropagation();
          onSkip();
        }}
      >
        SKIP ▸▸
      </button>
    </div>
  );
}
