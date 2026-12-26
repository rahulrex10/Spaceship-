interface GameHudProps {
  onPauseTouch: () => void;
}

/**
 * Persistent HUD + touch overlay whose high-frequency gauges (health, heat,
 * energy, radar canvas, lock reticle, objective arrow, floating damage numbers)
 * are driven imperatively by the Three.js loop to stay at 60fps without React
 * re-renders on every frame.
 */
export function GameHud({ onPauseTouch }: GameHudProps) {
  return (
    <>
      <div id="hud" className="hidden">
        <div id="topLeft">
          <div id="missionTag">MISSION 01</div>
          <div id="objTitle">Objective</div>
          <div id="objText">—</div>
          <div id="objSub" />
        </div>
        <div id="topRight">
          <canvas id="radar" width={132} height={132} />
          <div id="scoreBox">
            <div id="creditsText">◈ 0</div>
            <div id="scoreText">SCORE 0</div>
            <div id="comboText" />
          </div>
        </div>
        <div id="bossWrap" className="hidden">
          <div id="bossName">WARDEN</div>
          <div className="barWrap bossBar">
            <i id="bossBarFill" />
            <b className="tick" style={{ left: '25%' }} />
            <b className="tick" style={{ left: '50%' }} />
            <b className="tick" style={{ left: '75%' }} />
          </div>
        </div>
        <div id="targetWrap" className="hidden">
          <div id="targetName">Enemy</div>
          <div className="barWrap miniBar">
            <i id="targetBarFill" />
          </div>
        </div>
        <div id="bottomLeft">
          <div id="heroName">
            VERRIN <span>◆ SCOUT PILOT</span>
          </div>
          <div className="barRow">
            <label>HULL</label>
            <div className="barWrap hpBar">
              <i id="hpBarFill" />
              <b className="ghost" id="hpGhost" />
            </div>
            <span id="hpText">100</span>
          </div>
          <div className="barRow">
            <label>ENERGY</label>
            <div className="barWrap enBar">
              <i id="enBarFill" />
            </div>
            <span id="enText">100</span>
          </div>
          <div className="barRow">
            <label>HEAT</label>
            <div className="barWrap heatBar" id="heatWrap">
              <i id="heatBarFill" />
            </div>
            <span id="heatText" />
          </div>
          <div id="dashRow">
            <span className="pipLabel">DASH</span>
            <div id="dashPips" />
            <span className="pipLabel" id="heavyLabel">
              PULSE
            </span>
            <div id="heavyPips" />
          </div>
        </div>
        <div id="bottomRight">
          <div id="weaponName">MK-7 BLASTER</div>
          <div id="weaponHint">LMB FIRE · RMB AIM · F PULSE</div>
        </div>
        <div id="crosshair">
          <i className="ch t" />
          <i className="ch b" />
          <i className="ch l" />
          <i className="ch r" />
          <i className="ch dot" />
        </div>
        <div id="hitmarker">
          <i />
          <i />
          <i />
          <i />
        </div>
        <div id="lockReticle">
          <span className="lrShape" />
          <span className="lrDist" />
        </div>
        <div id="objArrowWrap">
          <div id="objArrow">◆</div>
          <div id="objDist" />
        </div>
        <div id="dmgLayer" />
        <div id="banner" className="hidden">
          <div id="bannerTitle">MISSION START</div>
          <div id="bannerSub" />
        </div>
        <div id="radioBox" className="hidden">
          <div id="radioPortrait">V</div>
          <div id="radioBody">
            <div id="radioName">VERRIN</div>
            <div id="radioText" />
          </div>
        </div>
        <div id="prompt" />
        <button
          id="btnPauseTouch"
          data-btn="pauseBtn"
          aria-label="Pause game"
          onPointerDown={(e) => {
            e.preventDefault();
            onPauseTouch();
          }}
        >
          ❚❚
        </button>
      </div>

      <div id="touchUI" className="hidden">
        <div id="stickBase" aria-label="Movement joystick">
          <div id="stickKnob" />
        </div>
        <div id="touchBtns">
          <button className="tbtn small" data-btn="lock" aria-label="Lock target">
            LOCK
          </button>
          <button className="tbtn small" data-btn="melee" aria-label="Melee attack">
            MELEE
          </button>
          <button className="tbtn small" data-btn="heavy" aria-label="Pulse shot">
            PULSE
          </button>
          <button className="tbtn aim" data-btn="aim" aria-label="Toggle aim">
            AIM
          </button>
          <button className="tbtn jump" data-btn="jump" aria-label="Jump or hold to fly">
            <span>JUMP</span>
            <small>HOLD FLY</small>
          </button>
          <button className="tbtn dash" data-btn="dash" aria-label="Dash">
            DASH
          </button>
          <button className="tbtn fire" data-btn="fire" aria-label="Fire blaster">
            FIRE
          </button>
        </div>
      </div>
    </>
  );
}
