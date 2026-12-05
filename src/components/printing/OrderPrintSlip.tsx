import { createPortal } from 'react-dom';
import type { FormattedPrintSlip } from '../../services/printing/printService';

interface OrderPrintSlipProps {
  slip: FormattedPrintSlip | null;
  paperWidth: '58mm' | '80mm';
}

export function triggerBrowserSlipPrint(): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  document.body.classList.add('printing-slip');
  const cleanup = () => {
    document.body.classList.remove('printing-slip');
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  window.setTimeout(() => {
    window.print();
    // Fallback cleanup caso afterprint não dispare em alguns browsers
    window.setTimeout(cleanup, 1500);
  }, 60);
}

export function OrderPrintSlip({ slip, paperWidth }: OrderPrintSlipProps) {
  if (!slip || typeof document === 'undefined') return null;

  const widthClass = paperWidth === '58mm' ? 'print-slip-58mm' : 'print-slip-80mm';

  return createPortal(
    <div className={`print-only-slip ${widthClass}`}>
      <div style={{ textAlign: 'center', borderBottom: '1px dashed #000', paddingBottom: '6px', marginBottom: '6px' }}>
        <div style={{ fontWeight: 700, fontSize: '14px' }}>{slip.storeName}</div>
        <div style={{ fontWeight: 700, marginTop: '2px' }}>{slip.templateTitle}</div>
        <div style={{ fontSize: '11px', marginTop: '2px' }}>{slip.createdAtLabel}</div>
      </div>

      <div style={{ marginBottom: '6px' }}>
        <div style={{ fontWeight: 700, fontSize: '15px' }}>PEDIDO: {slip.trackingCode}</div>
        <div style={{ fontWeight: 700 }}>{slip.modalityLabel}</div>
        {slip.scheduledLabel && (
          <div style={{ fontWeight: 700, marginTop: '2px' }}>{slip.scheduledLabel}</div>
        )}
        <div>Cliente: {slip.customerName}</div>
        {slip.customerPhone && <div>Tel: {slip.customerPhone}</div>}
        {slip.addressText && <div style={{ marginTop: '2px' }}>End: {slip.addressText}</div>}
      </div>

      <div style={{ borderTop: '1px dashed #000', borderBottom: '1px dashed #000', padding: '6px 0', marginBottom: '6px' }}>
        {slip.items.map((item, idx) => (
          <div key={idx} style={{ marginBottom: '6px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
              <span>
                {item.qty}x {item.flavors.length > 1 ? item.flavors.join(' + ') : item.name} ({item.sizeLabel})
              </span>
              {item.lineTotalFormatted && <span>{item.lineTotalFormatted}</span>}
            </div>
            {item.addons.length > 0 && (
              <div style={{ paddingLeft: '8px', fontSize: '11px' }}>+ Adic: {item.addons.join(', ')}</div>
            )}
            {item.removed.length > 0 && (
              <div style={{ paddingLeft: '8px', fontSize: '11px' }}>- Sem: {item.removed.join(', ')}</div>
            )}
            {item.notes && (
              <div style={{ paddingLeft: '8px', fontWeight: 700 }}>OBS: {item.notes}</div>
            )}
          </div>
        ))}
      </div>

      {slip.notes && (
        <div style={{ marginBottom: '6px', fontWeight: 700 }}>
          OBS GERAL: {slip.notes}
        </div>
      )}

      {slip.financialLines && slip.financialLines.length > 0 && (
        <div style={{ borderBottom: '1px dashed #000', paddingBottom: '6px', marginBottom: '6px' }}>
          {slip.financialLines.map((line, idx) => (
            <div key={idx} style={{ fontWeight: line.startsWith('TOTAL') ? 700 : 400 }}>
              {line}
            </div>
          ))}
        </div>
      )}

      <div style={{ textAlign: 'center', fontSize: '10px', marginTop: '6px' }}>
        {slip.footerText}
      </div>
    </div>,
    document.body
  );
}
