import { UPGRADES, upgradeCost } from '../game/tuning.js';
import type { SaveData, UpgradeKey } from '../types/game';

interface ShopScreenProps {
  save: SaveData;
  onBuy: (key: UpgradeKey) => void;
  onBack: () => void;
}

const UPGRADE_KEYS: UpgradeKey[] = ['dmg', 'hp', 'jet', 'heavy', 'speed', 'magnet'];

export function ShopScreen({ save, onBuy, onBack }: ShopScreenProps) {
  return (
    <div id="shopScreen" className="screen panelScreen">
      <div className="panelHead">
        <h2>HANGAR — UPGRADES</h2>
        <div className="shopRight">
          <span id="shopCredits">◈ {save.credits}</span>
          <button className="backBtn" id="btnShopBack" onClick={onBack}>
            ◂ BACK
          </button>
        </div>
      </div>
      <p className="panelNote">
        Earn credits from KOs, smashed crates and mission ranks. Every upgrade is permanent.
      </p>
      <div id="shopGrid">
        {UPGRADE_KEYS.map((key) => {
          const u = UPGRADES[key];
          const lvl = save.upgrades[key] || 0;
          const cost = upgradeCost(key, lvl);
          const maxed = lvl >= u.max;
          const canAfford = save.credits >= cost;
          return (
            <div key={key} className="uCard">
              <h4>{u.name}</h4>
              <p>{u.desc}</p>
              <div className="uPips">
                {Array.from({ length: u.max }, (_, i) => (
                  <i key={i} className={i < lvl ? 'on' : ''} />
                ))}
              </div>
              <button
                className="uBuy"
                disabled={maxed || !canAfford}
                onClick={() => onBuy(key)}
              >
                {maxed ? 'MAXED OUT ★' : `UPGRADE — ◈ ${cost}`}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
