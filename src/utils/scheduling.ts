import { DEFAULT_SCHEDULING_CONFIG } from '../config/siteCustomization.js';
import type { Order, SchedulingConfig, StoreSettings } from '../types/domain';

export interface ScheduleSlotOption {
  iso: string;
  dateKey: string;
  dateLabel: string;
  timeLabel: string;
  bookedCount: number;
  maxCapacity: number;
  remainingCapacity: number;
  available: boolean;
}

function parseHHMM(hhmm: string): { h: number; m: number } {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  return {
    h: Number.isFinite(h) ? h : 18,
    m: Number.isFinite(m) ? m : 0,
  };
}

export function normalizeSlotIso(date: Date): string {
  const copy = new Date(date.getTime());
  copy.setSeconds(0, 0);
  return copy.toISOString();
}

export function toSlotKey(isoOrDate: string | Date): string {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${day}T${hh}:${mm}`;
}

export function buildScheduledCountsBySlot(
  orders: ReadonlyArray<Pick<Order, 'scheduledFor' | 'status'>>
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const order of orders) {
    if (!order.scheduledFor) continue;
    if (order.status === 'cancelled' || order.status === 'refused') continue;
    const key = toSlotKey(order.scheduledFor);
    if (!key) continue;
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

export function getEffectiveSchedulingConfig(settings: StoreSettings): SchedulingConfig {
  return {
    enabled: settings.schedulingConfig?.enabled ?? DEFAULT_SCHEDULING_CONFIG.enabled,
    slotIntervalMinutes:
      settings.schedulingConfig?.slotIntervalMinutes ?? DEFAULT_SCHEDULING_CONFIG.slotIntervalMinutes,
    minLeadMinutes:
      settings.schedulingConfig?.minLeadMinutes ?? DEFAULT_SCHEDULING_CONFIG.minLeadMinutes,
    maxOrdersPerSlot:
      settings.schedulingConfig?.maxOrdersPerSlot ?? DEFAULT_SCHEDULING_CONFIG.maxOrdersPerSlot,
    maxDaysAhead: settings.schedulingConfig?.maxDaysAhead ?? DEFAULT_SCHEDULING_CONFIG.maxDaysAhead,
  };
}

export function generateAvailableSlots(
  settings: StoreSettings,
  scheduledCountsBySlot: Record<string, number> = {},
  now = new Date()
): ScheduleSlotOption[] {
  const cfg = getEffectiveSchedulingConfig(settings);
  if (!cfg.enabled) return [];

  const interval = Math.max(15, Math.min(120, cfg.slotIntervalMinutes));
  const minLeadMs = cfg.minLeadMinutes * 60 * 1000;
  const earliestMs = now.getTime() + minLeadMs;
  const slots: ScheduleSlotOption[] = [];

  for (let dayOffset = 0; dayOffset <= cfg.maxDaysAhead; dayOffset++) {
    const dayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset, 0, 0, 0, 0);
    const dayOfWeek = dayDate.getDay();
    const schedule = settings.openingHours.find((h) => h.dayOfWeek === dayOfWeek);
    if (!schedule || schedule.closed) continue;

    const open = parseHHMM(schedule.openTime);
    const close = parseHHMM(schedule.closeTime);
    const openMins = open.h * 60 + open.m;
    let closeMins = close.h * 60 + close.m;
    if (closeMins <= openMins) {
      closeMins += 24 * 60; // overnight closing
    }

    for (let mins = openMins; mins <= closeMins - 15; mins += interval) {
      const slotDate = new Date(dayDate.getTime() + mins * 60 * 1000);
      if (slotDate.getTime() < earliestMs) continue;

      const slotKey = toSlotKey(slotDate);
      const bookedCount = scheduledCountsBySlot[slotKey] ?? 0;
      const remainingCapacity = Math.max(0, cfg.maxOrdersPerSlot - bookedCount);

      const dateLabel =
        dayOffset === 0
          ? 'Hoje'
          : dayOffset === 1
            ? 'Amanhã'
            : new Intl.DateTimeFormat('pt-BR', {
                weekday: 'short',
                day: '2-digit',
                month: '2-digit',
              }).format(slotDate);

      const timeLabel = `${String(slotDate.getHours()).padStart(2, '0')}:${String(slotDate.getMinutes()).padStart(2, '0')}`;

      slots.push({
        iso: normalizeSlotIso(slotDate),
        dateKey: slotKey,
        dateLabel,
        timeLabel,
        bookedCount,
        maxCapacity: cfg.maxOrdersPerSlot,
        remainingCapacity,
        available: remainingCapacity > 0,
      });
    }
  }

  return slots;
}

export function validateScheduledSlot(
  scheduledFor: string,
  settings: StoreSettings,
  scheduledCountsBySlot: Record<string, number> = {},
  now = new Date()
): { valid: boolean; reason?: string; normalizedIso?: string } {
  const cfg = getEffectiveSchedulingConfig(settings);
  if (!cfg.enabled) {
    return { valid: false, reason: 'O agendamento de pedidos está desativado no momento.' };
  }

  const parsed = new Date(scheduledFor);
  if (Number.isNaN(parsed.getTime())) {
    return { valid: false, reason: 'Data/horário de agendamento inválido.' };
  }

  const minLeadMs = cfg.minLeadMinutes * 60 * 1000;
  if (parsed.getTime() < now.getTime() + minLeadMs - 60000) {
    return {
      valid: false,
      reason: `Agendamentos exigem pelo menos ${cfg.minLeadMinutes} minutos de antecedência.`,
    };
  }

  const maxAheadMs = (cfg.maxDaysAhead + 1) * 24 * 60 * 60 * 1000;
  if (parsed.getTime() > now.getTime() + maxAheadMs) {
    return {
      valid: false,
      reason: `Agendamentos limitados a ${cfg.maxDaysAhead} dias de antecedência.`,
    };
  }

  // Verifica se o horário cai dentro de um dia/horário de funcionamento aberto
  const daySchedule = settings.openingHours.find((h) => h.dayOfWeek === parsed.getDay());
  const prevDay = (parsed.getDay() + 6) % 7;
  const prevSchedule = settings.openingHours.find((h) => h.dayOfWeek === prevDay);

  const mins = parsed.getHours() * 60 + parsed.getMinutes();
  let withinHours = false;

  if (daySchedule && !daySchedule.closed) {
    const open = parseHHMM(daySchedule.openTime);
    const close = parseHHMM(daySchedule.closeTime);
    const openM = open.h * 60 + open.m;
    const closeM = close.h * 60 + close.m;
    withinHours = closeM >= openM ? mins >= openM && mins <= closeM : mins >= openM;
  }

  if (!withinHours && prevSchedule && !prevSchedule.closed) {
    const open = parseHHMM(prevSchedule.openTime);
    const close = parseHHMM(prevSchedule.closeTime);
    const openM = open.h * 60 + open.m;
    const closeM = close.h * 60 + close.m;
    if (closeM < openM && mins <= closeM) {
      withinHours = true;
    }
  }

  if (!withinHours) {
    return {
      valid: false,
      reason: 'O horário escolhido está fora do expediente de funcionamento da pizzaria.',
    };
  }

  const slotKey = toSlotKey(parsed);
  const booked = scheduledCountsBySlot[slotKey] ?? 0;
  if (booked >= cfg.maxOrdersPerSlot) {
    return {
      valid: false,
      reason: 'Este horário atingiu o limite máximo de pedidos agendados. Escolha outro horário.',
    };
  }

  return { valid: true, normalizedIso: normalizeSlotIso(parsed) };
}
