import type { RankLetter, SaveData, UpgradeDef, UpgradeKey } from '../types/game';
export const UPGRADES: Record<UpgradeKey, UpgradeDef>;
export function upgradeCost(track: UpgradeKey, level: number): number;
export function formatTime(sec: number): string;
export function clamp(v: number, a: number, b: number): number;
export function sanitizeSaveData(raw: unknown, dflt: SaveData, maxUnlocked?: number): SaveData;
export const RANK_BONUS: Record<RankLetter, number>;
