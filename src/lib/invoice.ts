import type { Order, Payment, Supplier } from '@shared/types';
import { downloadFile } from './format';

const ascii = (s: string) => s.replace(/₹/g, 'Rs. ').replace(/[–—]/g, '-').replace(/×/g, 'x').replace(/[^\x20-\x7E]/g, '').replace(/([\\()])/g, '\\$1');
const rs = (n: number) => 'Rs. ' + n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Minimal single-page PDF writer, so invoices need no extra dependency. */
export function invoicePdf(o: Order, s: Supplier | undefined, p: Payment | undefined, unit: (c: string) => string): string {
  const ops: string[] = [];
  const t = (x: number, y: number, str: string, size = 10, bold = false) => ops.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${x} ${y} Td (${ascii(str)}) Tj ET`);
  const line = (y: number) => ops.push(`0.85 G 40 ${y} m 555 ${y} l S`);
  ops.push('0.99 0.66 0 rg 40 790 24 24 re f 0.09 0.09 0.09 rg');
  t(72, 796, 'MaterialsCart', 18, true);
  t(400, 800, p?.demo ? 'DEMO INVOICE' : 'TAX INVOICE', 13, true);
  t(400, 786, `INV-${o.number}`, 10);
  if (p?.demo) t(40, 768, 'Demonstration document generated from sample data. Not a valid tax invoice.', 9);
  line(758);
  t(40, 738, 'Sold by', 9, true); t(40, 724, s?.name ?? o.supplierId, 11, true); t(40, 710, s?.address ?? ''); t(40, 697, `${s?.city ?? ''}, Tamil Nadu`); t(40, 684, `GSTIN: ${s?.gstin ?? '-'}`);
  t(320, 738, 'Billed & shipped to', 9, true); t(320, 724, o.address.name, 11, true); t(320, 710, o.address.line1.slice(0, 45)); t(320, 697, `${o.address.city}, ${o.address.state} ${o.address.pincode}`); t(320, 684, `Phone: ${o.address.phone}`);
  t(40, 656, `Order: ${o.number}`, 10, true); t(200, 656, `Date: ${o.createdAt.slice(0, 10)}`); t(320, 656, `Payment: ${p ? `${p.method.toUpperCase()} (${p.status.replace('_', ' ')})` : '-'}`);
  line(644);
  let y = 628;
  t(40, y, 'Item', 9, true); t(290, y, 'Qty', 9, true); t(360, y, 'Rate', 9, true); t(430, y, 'GST', 9, true); t(470, y, 'Amount', 9, true);
  line(y - 8); y -= 26;
  for (const it of o.items.slice(0, 22)) { t(40, y, it.name.slice(0, 46), 9); t(290, y, `${it.qty} ${unit(it.unit)}`, 9); t(360, y, it.unitPrice.toFixed(2), 9); t(430, y, `${it.gstRate}%`, 9); t(470, y, it.total.toFixed(2), 9); y -= 18; }
  line(y + 6); y -= 12;
  const row = (l: string, v: string, b = false) => { t(340, y, l, b ? 12 : 10, b); t(460, y, v, b ? 12 : 10, b); y -= 18; };
  row('Subtotal', rs(o.subtotal)); if (o.discount) row(`Discount ${o.couponCode ?? ''}`, '-' + rs(o.discount));
  row('CGST', rs(o.tax / 2)); row('SGST', rs(o.tax / 2)); row('Delivery', rs(o.deliveryCharge)); row('Total', rs(o.total), true);
  t(40, 50, 'This is a computer-generated invoice. materialscart.com', 8);
  const stream = ops.join('\n');
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>'];
  let pdf = '%PDF-1.4\n'; const off: number[] = [];
  objs.forEach((ob, i) => { off.push(pdf.length); pdf += `${i + 1} 0 obj\n${ob}\nendobj\n`; });
  const x = pdf.length;
  return pdf + `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${off.map(n => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
}
export const downloadInvoice = (o: Order, s: Supplier | undefined, p: Payment | undefined, unit: (c: string) => string) => downloadFile(`Invoice-${o.number}.pdf`, invoicePdf(o, s, p, unit), 'application/pdf');
