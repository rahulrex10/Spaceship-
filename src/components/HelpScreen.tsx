interface HelpScreenProps {
  onBack: () => void;
}

export function HelpScreen({ onBack }: HelpScreenProps) {
  return (
    <div id="helpScreen" className="screen panelScreen">
      <div className="panelHead">
        <h2>HOW TO PLAY</h2>
        <button className="backBtn" id="btnHelpBack" onClick={onBack}>
          ◂ BACK
        </button>
      </div>
      <div className="helpGrid">
        <div className="helpCol">
          <h4>KEYBOARD + MOUSE</h4>
          <div>
            <b>W A S D</b> Move rel. to camera
          </div>
          <div>
            <b>MOUSE</b> Camera (click to lock)
          </div>
          <div>
            <b>LMB</b> Fire blaster · <b>RMB</b> Aim
          </div>
          <div>
            <b>SPACE ×2</b> Jump → jetpack boost
          </div>
          <div>
            <b>SHIFT</b> Dash (invincible frames)
          </div>
          <div>
            <b>Q / TAB / MMB</b> Lock-on toggle
          </div>
          <div>
            <b>E</b> Melee strike · <b>F hold/release</b> Pulse cannon
          </div>
          <div>
            <b>ESC / P</b> Pause
          </div>
        </div>
        <div className="helpCol">
          <h4>COMBAT TIPS</h4>
          <div>◆ Lock-on keeps the reticle glued — shots home in.</div>
          <div>
            ◆ Aim for glowing cores (walkers/brutes): <b>2× damage</b>.
          </div>
          <div>
            ◆ Dash <i>through</i> enemy fire — you&apos;re untouchable mid-dash.
          </div>
          <div>◆ Red barrels explode. Crates drop loot. Don&apos;t stand close.</div>
          <div>◆ Heat maxed? Vent for a second or switch to pulse/melee.</div>
        </div>
        <div className="helpCol">
          <h4>TOUCH &amp; GAMEPAD</h4>
          <div>Left stick moves · drag right side to look.</div>
          <div>On-screen buttons: FIRE / AIM / JUMP / DASH / MELEE / PULSE / LOCK.</div>
          <div>
            Gamepad: sticks move/look, RT fire, LT aim, A jump, B dash, X melee, Y pulse, LB lock,
            Start pause.
          </div>
        </div>
      </div>
    </div>
  );
}
