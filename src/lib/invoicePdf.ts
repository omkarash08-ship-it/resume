import { jsPDF } from 'jspdf';
import type { Invoice, InvoiceItem, InvoicePaymentStatus } from '@/db/schemas';
import { formatMilliQuantity } from './quantity';

function formatPdfRupees(paise: number): string {
  const absRupees = Math.abs(paise) / 100;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(absRupees);
  return `${paise < 0 ? '-' : ''}Rs. ${formatted}`;
}

export function formatPaymentStatusLabel(status: InvoicePaymentStatus): string {
  switch (status) {
    case 'paid_upi':
      return 'Paid (UPI)';
    case 'paid_cash':
      return 'Paid (Cash)';
    case 'paid_bank':
      return 'Paid (Bank Transfer)';
    case 'credit_ledger':
      return 'Credit Ledger';
    default:
      return 'Pending Confirmation';
  }
}

export function buildInvoicePdf(invoice: Invoice, items: readonly InvoiceItem[]): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  let y = 16;

  // Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(invoice.shop_name || 'KhataStock Merchant', 14, y);
  y += 6;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  if (invoice.shop_address) {
    const addrLines = doc.splitTextToSize(invoice.shop_address, 110) as string[];
    doc.text(addrLines, 14, y);
    y += addrLines.length * 4.5;
  }
  if (invoice.upi_id) {
    doc.text(`UPI ID: ${invoice.upi_id}`, 14, y);
    y += 4.5;
  }

  // Right-aligned Invoice Meta
  const rightX = pageWidth - 14;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('TAX INVOICE', rightX, 16, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(`Invoice #: ${invoice.invoice_number}`, rightX, 22, { align: 'right' });
  doc.text(`Date: ${new Date(invoice.created_at).toLocaleString()}`, rightX, 27, {
    align: 'right',
  });
  doc.text(`Ref: ${invoice.txn_ref}`, rightX, 32, { align: 'right' });
  doc.text(`Status: ${formatPaymentStatusLabel(invoice.payment_status)}`, rightX, 37, {
    align: 'right',
  });

  y = Math.max(y + 4, 44);
  doc.setDrawColor(189, 201, 198);
  doc.line(14, y, pageWidth - 14, y);
  y += 6;

  // Customer Info
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(`Bill To: ${invoice.customer_name || 'Walk-in Customer'}`, 14, y);
  y += 7;

  // Table Header
  doc.setFillColor(241, 244, 243);
  doc.rect(14, y - 4, pageWidth - 28, 7, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('Item / Barcode', 16, y);
  doc.text('Qty', 82, y, { align: 'right' });
  doc.text('MRP', 102, y, { align: 'right' });
  doc.text('Taxable', 124, y, { align: 'right' });
  doc.text('GST%', 139, y, { align: 'right' });
  doc.text('CGST', 157, y, { align: 'right' });
  doc.text('SGST', 175, y, { align: 'right' });
  doc.text('Total', rightX - 2, y, { align: 'right' });
  y += 6;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);

  for (const item of items) {
    if (y > 255) {
      doc.addPage();
      y = 18;
    }

    const nameLines = doc.splitTextToSize(item.product_name, 56) as string[];
    doc.text(nameLines, 16, y);
    doc.text(`${formatMilliQuantity(item.quantity_milli)} ${item.unit}`, 82, y, {
      align: 'right',
    });
    doc.text(formatPdfRupees(item.mrp_paise), 102, y, { align: 'right' });
    doc.text(formatPdfRupees(item.taxable_paise), 124, y, { align: 'right' });
    doc.text(`${item.gst_rate}%`, 139, y, { align: 'right' });
    doc.text(formatPdfRupees(item.cgst_paise), 157, y, { align: 'right' });
    doc.text(formatPdfRupees(item.sgst_paise), 175, y, { align: 'right' });
    doc.text(formatPdfRupees(item.line_total_paise), rightX - 2, y, { align: 'right' });

    y += Math.max(5, nameLines.length * 4.2);
    if (item.barcode) {
      doc.setFontSize(7.5);
      doc.setTextColor(90, 100, 98);
      doc.text(`Barcode: ${item.barcode}`, 16, y);
      doc.setTextColor(24, 28, 28);
      doc.setFontSize(8.5);
      y += 4;
    }
    doc.setDrawColor(230, 234, 232);
    doc.line(14, y - 1, pageWidth - 14, y - 1);
    y += 3;
  }

  y += 3;
  if (y > 235) {
    doc.addPage();
    y = 20;
  }

  // Totals Summary Box
  const summaryX = pageWidth - 88;
  doc.setDrawColor(189, 201, 198);
  doc.line(summaryX, y, rightX, y);
  y += 5;

  const summaryRows: Array<[string, string, boolean?]> = [
    ['Total MRP:', formatPdfRupees(invoice.total_mrp_paise)],
    ['Taxable Amount:', formatPdfRupees(invoice.taxable_amount_paise)],
    ['CGST:', formatPdfRupees(invoice.cgst_paise)],
    ['SGST:', formatPdfRupees(invoice.sgst_paise)],
    ['Total GST:', formatPdfRupees(invoice.total_gst_paise)],
    ['Final Payable Amount:', formatPdfRupees(invoice.final_amount_paise), true],
  ];

  for (const [label, value, bold] of summaryRows) {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(bold ? 10.5 : 9);
    doc.text(label, summaryX, y);
    doc.text(value, rightX, y, { align: 'right' });
    y += bold ? 6.5 : 5;
  }

  y += 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(90, 100, 98);
  doc.text('Generated offline by KhataStock Merchant Ledger.', 14, y);

  return doc;
}

export function buildInvoicePdfBlob(invoice: Invoice, items: readonly InvoiceItem[]): Blob {
  const doc = buildInvoicePdf(invoice, items);
  return doc.output('blob');
}

export function downloadInvoicePdf(invoice: Invoice, items: readonly InvoiceItem[]): void {
  const doc = buildInvoicePdf(invoice, items);
  doc.save(`${invoice.invoice_number}.pdf`);
}
