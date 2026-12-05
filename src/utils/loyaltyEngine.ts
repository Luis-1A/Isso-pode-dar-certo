import type { LoyaltyAccount, LoyaltySettings } from '../types/domain';

export const DEFAULT_LOYALTY_SETTINGS: LoyaltySettings = {
  id: 'default',
  enabled: true,
  pointsPerReal: 1,
  minRedeemPoints: 50,
  pointValueInReais: 0.1,
  expirationDays: 180,
  rewards: [
    {
      id: 'rew-desc-10',
      title: 'R$ 10,00 de desconto',
      description: 'Troque 100 pontos por R$ 10 de desconto no pedido.',
      pointsCost: 100,
      discountValue: 10,
      active: true,
    },
    {
      id: 'rew-desc-25',
      title: 'R$ 25,00 de desconto',
      description: 'Troque 250 pontos por R$ 25 de desconto em pizzas ou combos.',
      pointsCost: 250,
      discountValue: 25,
      active: true,
    },
  ],
};

export function calculatePointsEarned(orderTotal: number, settings: LoyaltySettings): number {
  if (!settings.enabled || orderTotal <= 0 || settings.pointsPerReal <= 0) return 0;
  return Math.max(0, Math.floor(orderTotal * settings.pointsPerReal));
}

export function calculatePointsRedemptionDiscount(
  pointsToRedeem: number,
  currentBalance: number,
  subtotalAfterDiscounts: number,
  settings: LoyaltySettings
): { valid: boolean; pointsUsed: number; discount: number; reason?: string } {
  const cleanPoints = Math.floor(Number(pointsToRedeem) || 0);
  if (cleanPoints <= 0) return { valid: true, pointsUsed: 0, discount: 0 };

  if (!settings.enabled) {
    return { valid: false, pointsUsed: 0, discount: 0, reason: 'Programa de fidelidade desativado.' };
  }
  if (cleanPoints > currentBalance) {
    return { valid: false, pointsUsed: 0, discount: 0, reason: 'Saldo de pontos insuficiente.' };
  }
  if (cleanPoints < settings.minRedeemPoints) {
    return {
      valid: false,
      pointsUsed: 0,
      discount: 0,
      reason: `Mínimo de ${settings.minRedeemPoints} pontos para resgate.`,
    };
  }

  const rawDiscount = Number((cleanPoints * settings.pointValueInReais).toFixed(2));
  const cappedDiscount = Number(Math.min(Math.max(0, subtotalAfterDiscounts), rawDiscount).toFixed(2));
  return { valid: true, pointsUsed: cleanPoints, discount: cappedDiscount };
}

export function applyLoyaltyDeltaSafe(
  account: Pick<LoyaltyAccount, 'pointsBalance' | 'totalEarned' | 'totalRedeemed'>,
  delta: number,
  mode: 'earn' | 'redeem' | 'reverse' | 'adjust'
): { pointsBalance: number; totalEarned: number; totalRedeemed: number } {
  if (mode === 'redeem') {
    const abs = Math.abs(Math.floor(delta));
    if (abs > account.pointsBalance) {
      throw new Error('Saldo de pontos não pode ficar negativo.');
    }
    return {
      pointsBalance: account.pointsBalance - abs,
      totalEarned: account.totalEarned,
      totalRedeemed: account.totalRedeemed + abs,
    };
  }

  if (mode === 'earn') {
    const abs = Math.max(0, Math.floor(delta));
    return {
      pointsBalance: account.pointsBalance + abs,
      totalEarned: account.totalEarned + abs,
      totalRedeemed: account.totalRedeemed,
    };
  }

  if (mode === 'reverse') {
    const abs = Math.max(0, Math.floor(delta));
    const nextBalance = Math.max(0, account.pointsBalance - abs);
    return {
      pointsBalance: nextBalance,
      totalEarned: Math.max(0, account.totalEarned - abs),
      totalRedeemed: account.totalRedeemed,
    };
  }

  const nextBalance = Math.max(0, account.pointsBalance + Math.floor(delta));
  return {
    pointsBalance: nextBalance,
    totalEarned: delta > 0 ? account.totalEarned + Math.floor(delta) : account.totalEarned,
    totalRedeemed: account.totalRedeemed,
  };
}
