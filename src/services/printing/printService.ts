import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../firebase/client';
import { OperationType, handleFirestoreError } from '../../core/errors/firestoreError';
import type { Order, PrintJob, PrintTemplate, StoreSettings } from '../../types/domain';
import { createId, formatCurrency, formatDateTime, paymentMethodLabel } from '../../utils/formatters';

function normalizeTimestamp(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') return val;
  if (typeof (val as Timestamp).toDate === 'function') {
    return (val as Timestamp).toDate().toISOString();
  }
  return new Date().toISOString();
}

function mapPrintJobDoc(id: string, data: Record<string, unknown>): PrintJob {
  return {
    id,
    orderId: String(data.orderId ?? ''),
    trackingCode: String(data.trackingCode ?? ''),
    template: (data.template as PrintTemplate) ?? 'kitchen',
    kind: data.kind === 'auto' ? 'auto' : 'manual',
    copies: Number(data.copies ?? 1),
    paperWidth: data.paperWidth === '58mm' ? '58mm' : '80mm',
    status: (data.status as PrintJob['status']) ?? 'printed',
    actorUid: String(data.actorUid ?? ''),
    errorMessage: typeof data.errorMessage === 'string' ? data.errorMessage : undefined,
    createdAt: normalizeTimestamp(data.createdAt),
  };
}

export interface SlipSection {
  title?: string;
  lines: string[];
}

export interface FormattedPrintSlip {
  template: PrintTemplate;
  templateTitle: string;
  storeName: string;
  trackingCode: string;
  createdAtLabel: string;
  modalityLabel: string;
  scheduledLabel?: string;
  customerName: string;
  customerPhone?: string;
  addressText?: string;
  items: Array<{
    qty: number;
    name: string;
    sizeLabel: string;
    flavors: string[];
    addons: string[];
    removed: string[];
    notes?: string;
    lineTotalFormatted?: string;
  }>;
  financialLines?: string[];
  notes?: string;
  footerText: string;
}

export function buildAutoPrintJobId(orderId: string, template: PrintTemplate): string {
  return `auto_${orderId}_${template}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
}

export function buildOrderSlipData(
  order: Order,
  settings: Pick<StoreSettings, 'storeName' | 'phone' | 'address'>,
  template: PrintTemplate
): FormattedPrintSlip {
  const titleMap: Record<PrintTemplate, string> = {
    kitchen: 'COMANDA DE COZINHA',
    customer: 'COMPROVANTE DO CLIENTE',
    cashier: 'VIA DO CAIXA / ENTREGADOR',
  };

  const showPrices = template !== 'kitchen';
  const showFullAddress = template !== 'kitchen';

  const items = order.items.map((item) => ({
    qty: item.quantity,
    name: item.productName,
    sizeLabel: item.sizeLabel,
    flavors: item.flavors ?? [],
    addons: (item.addons ?? []).map((a) => `${a.quantity}x ${a.name}`),
    removed: item.removedIngredients ?? [],
    notes: item.notes?.trim() || undefined,
    ...(showPrices ? { lineTotalFormatted: formatCurrency(item.lineTotal) } : {}),
  }));

  const addressText =
    showFullAddress && order.deliveryMode === 'delivery' && order.address
      ? `${order.address.street}, ${order.address.number}${order.address.complement ? ` - ${order.address.complement}` : ''} • ${order.address.neighborhood} (${order.address.city})`
      : undefined;

  const financialLines = showPrices
    ? [
        `Subtotal: ${formatCurrency(order.subtotal)}`,
        ...(order.discount > 0 ? [`Descontos: -${formatCurrency(order.discount)}`] : []),
        ...(order.deliveryFee > 0 ? [`Entrega: ${formatCurrency(order.deliveryFee)}`] : []),
        `TOTAL: ${formatCurrency(order.total)}`,
        `Pagamento: ${paymentMethodLabel(order.paymentMethod)} (${order.paymentStatus === 'paid' ? 'PAGO' : 'A RECEBER'})`,
        ...(order.paymentMethod === 'cash' && order.changeFor
          ? [`Troco para: ${formatCurrency(order.changeFor)} (Levar ${formatCurrency(Math.max(0, order.changeFor - order.total))})`]
          : []),
      ]
    : undefined;

  return {
    template,
    templateTitle: titleMap[template],
    storeName: settings.storeName,
    trackingCode: order.trackingCode,
    createdAtLabel: formatDateTime(order.createdAt),
    modalityLabel: order.deliveryMode === 'delivery' ? 'ENTREGA' : 'RETIRADA NO BALCÃO',
    scheduledLabel: order.scheduledFor
      ? `AGENDADO PARA ${formatDateTime(order.scheduledFor)}`
      : undefined,
    customerName: order.customerName,
    customerPhone: template !== 'kitchen' ? order.customerPhone : undefined,
    addressText,
    items,
    financialLines,
    notes: order.notes?.trim() || undefined,
    footerText:
      template === 'kitchen'
        ? 'CONFERIR SABORES E OBSERVAÇÕES ANTES DE EMBALAR'
        : `${settings.storeName} • ${settings.phone}`,
  };
}

export async function dispatchToLocalBridge(
  webhookUrl: string,
  slip: FormattedPrintSlip,
  paperWidth: '58mm' | '80mm',
  copies: number
): Promise<{ ok: boolean; error?: string }> {
  if (!webhookUrl.trim()) {
    return { ok: false, error: 'Bridge local não configurada.' };
  }
  try {
    const res = await fetch(webhookUrl.trim(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slip, paperWidth, copies }),
    });
    if (!res.ok) {
      return { ok: false, error: `Impressora local respondeu HTTP ${res.status}.` };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Falha ao conectar com a bridge local.',
    };
  }
}

export const printService = {
  subscribePrintJobs(onData: (jobs: PrintJob[]) => void, maxRows = 120): Unsubscribe {
    const q = query(collection(db, 'printJobs'), orderBy('createdAt', 'desc'), limit(maxRows));
    return onSnapshot(
      q,
      (snap) => onData(snap.docs.map((d) => mapPrintJobDoc(d.id, d.data()))),
      (error) => handleFirestoreError(error, OperationType.LIST, 'printJobs')
    );
  },

  async registerPrintJob(params: {
    order: Order;
    template: PrintTemplate;
    kind: 'auto' | 'manual';
    copies: number;
    paperWidth: '58mm' | '80mm';
    actorUid: string;
    status?: 'printed' | 'failed';
    errorMessage?: string;
  }): Promise<{ created: boolean; jobId: string }> {
    const jobId =
      params.kind === 'auto'
        ? buildAutoPrintJobId(params.order.id, params.template)
        : createId('prt');
    const jobRef = doc(db, 'printJobs', jobId);
    let created = false;

    try {
      await runTransaction(db, async (tx) => {
        if (params.kind === 'auto') {
          const existingSnap = await tx.get(jobRef);
          if (existingSnap.exists()) {
            return; // Idempotente: nunca re-imprime automaticamente em refresh/reabertura
          }
        }

        tx.set(jobRef, {
          orderId: params.order.id,
          trackingCode: params.order.trackingCode,
          template: params.template,
          kind: params.kind,
          copies: Math.max(1, Math.min(5, Math.round(params.copies || 1))),
          paperWidth: params.paperWidth === '58mm' ? '58mm' : '80mm',
          status: params.status === 'failed' ? 'failed' : 'printed',
          actorUid: params.actorUid,
          ...(params.errorMessage ? { errorMessage: params.errorMessage.slice(0, 240) } : {}),
          createdAt: serverTimestamp(),
        });
        created = true;
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `printJobs/${jobId}`);
    }

    return { created, jobId };
  },
};
