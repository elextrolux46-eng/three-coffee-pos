/**
 * sheetsSync.ts
 * Export rekapitulasi transaksi ke file CSV/Excel (.csv) lalu share via WA/Download.
 * File disimpan di folder Documents aplikasi agar bisa diakses Google Sheets offline.
 *
 * CARA PAKAI:
 * 1. Tap "Export Rekap" di Shift Report → pilih format
 * 2. File CSV terbuat di storage → share via WA, Gmail, Drive, dll
 * 3. Buka di Google Sheets: Sheets > Impor > Upload CSV
 *
 * Untuk integrasi live Google Sheets, pemilik cukup:
 * - Import CSV sekali pakai (tidak perlu coding)
 * - Atau gunakan Google Drive app di HP: upload file CSV → Sheets otomatis bisa buka
 */

import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { Alert } from 'react-native';
import { Order, ShiftData } from '../types';

// ─── CSV Builder ───────────────────────────────────────────────────────────────

function escapeCsv(val: string | number): string {
  const str = String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function buildCsvRow(cols: (string | number)[]): string {
  return cols.map(escapeCsv).join(',');
}

// ─── Data Builders ─────────────────────────────────────────────────────────────

export function orderToRow(order: Order): (string | number)[] {
  const items = order.items
    .map((i) => `${i.quantity}x ${i.product.name}`)
    .join('; ');
  return [
    order.timestamp,
    order.orderNumber,
    order.cashierName,
    order.tableNumber,
    order.orderType,
    order.total,
    order.payment.method,
    items,
  ];
}

export function buildTransactionsCsv(orders: Order[]): string {
  const header = buildCsvRow([
    'Waktu', 'No Transaksi', 'Kasir', 'Meja', 'Jenis', 'Total (Rp)', 'Metode Bayar', 'Items',
  ]);
  const rows = orders.map((o) => buildCsvRow(orderToRow(o)));
  return [header, ...rows].join('\r\n');
}

export function buildShiftSummaryCsv(shift: ShiftData, orders: Order[]): string {
  const now = new Date().toLocaleString('id-ID');
  const totalOmset = shift.cashSales + shift.qrisSales + shift.bankTransferSales;
  const totalCashOut = shift.cashMovements
    .filter((m) => m.type === 'CASH_OUT')
    .reduce((s, m) => s + m.amount, 0);
  const totalCashInExtra = shift.cashMovements
    .filter((m) => m.type === 'CASH_IN')
    .reduce((s, m) => s + m.amount, 0);

  const lines: string[] = [
    '=== REKAPITULASI SHIFT - THREE COFFEE ===',
    '',
    buildCsvRow(['Shift ID', shift.shiftId]),
    buildCsvRow(['Kasir', shift.cashierName]),
    buildCsvRow(['Dibuka', shift.openedAt]),
    buildCsvRow(['Dicetak', now]),
    '',
    '--- RINGKASAN PENJUALAN ---',
    buildCsvRow(['Total Omset (Rp)', totalOmset]),
    buildCsvRow(['Penjualan Cash (Rp)', shift.cashSales]),
    buildCsvRow(['Penjualan QRIS (Rp)', shift.qrisSales]),
    buildCsvRow(['Penjualan Transfer (Rp)', shift.bankTransferSales]),
    buildCsvRow(['Total Transaksi', shift.totalTransactions]),
    buildCsvRow(['Total Item Terjual', shift.totalItemsSold]),
    '',
    '--- KAS ---',
    buildCsvRow(['Modal Awal (Rp)', shift.openingCashFloat]),
    buildCsvRow(['Pemasukan Tambahan (Rp)', totalCashInExtra]),
    buildCsvRow(['Pengeluaran (Rp)', totalCashOut]),
    buildCsvRow(['Estimasi Kas (Rp)', shift.openingCashFloat + shift.cashSales + totalCashInExtra - totalCashOut]),
    '',
    '--- MUTASI KAS ---',
    buildCsvRow(['Waktu', 'Jenis', 'Kategori', 'Nominal (Rp)', 'Keterangan']),
    ...shift.cashMovements.map((m) =>
      buildCsvRow([m.timestamp, m.type, m.category, m.amount, m.note])
    ),
    '',
    '--- DETAIL TRANSAKSI ---',
    buildCsvRow(['Waktu', 'No Transaksi', 'Kasir', 'Meja', 'Jenis', 'Total (Rp)', 'Metode', 'Items']),
    ...orders.map((o) => buildCsvRow(orderToRow(o))),
  ];

  return lines.join('\r\n');
}

// ─── Export & Share ─────────────────────────────────────────────────────────────

export async function exportAndShareCsv(
  shift: ShiftData,
  orders: Order[],
  mode: 'full' | 'transactions' = 'full'
): Promise<void> {
  try {
    const csv =
      mode === 'full'
        ? buildShiftSummaryCsv(shift, orders)
        : buildTransactionsCsv(orders);

    const dateStr = new Date()
      .toLocaleDateString('id-ID', { year: 'numeric', month: '2-digit', day: '2-digit' })
      .replace(/\//g, '-');
    const fileName = `rekap_${shift.shiftId}_${dateStr}.csv`;

    // Simpan ke cache dir (bisa di-share)
    const fileUri = FileSystem.cacheDirectory + fileName;
    await FileSystem.writeAsStringAsync(fileUri, csv, {
      encoding: FileSystem.EncodingType.UTF8,
    });

    // Cek apakah sharing tersedia
    const canShare = await Sharing.isAvailableAsync();
    if (!canShare) {
      Alert.alert(
        'Tidak Dapat Share',
        `File disimpan di:\n${fileUri}\n\nBuka file manager untuk mengaksesnya.`
      );
      return;
    }

    // Buka sheet share (WA, Gmail, Drive, Download, dsb)
    await Sharing.shareAsync(fileUri, {
      mimeType: 'text/csv',
      dialogTitle: 'Bagikan Rekap Transaksi',
      UTI: 'public.comma-separated-values-text',
    });
  } catch (err: any) {
    Alert.alert('Gagal Export', err?.message || 'Terjadi kesalahan saat membuat file rekap.');
  }
}

/** Shortcut untuk ShiftReportScreen */
export async function promptAndSync(shift: ShiftData, orders: Order[]): Promise<void> {
  return new Promise((resolve) => {
    Alert.alert(
      '📊 Export Rekapitulasi',
      'Pilih format laporan yang ingin dibagikan (WA, Email, Google Drive, dll):',
      [
        {
          text: 'Rekap Lengkap (CSV)',
          onPress: () => exportAndShareCsv(shift, orders, 'full').then(resolve),
        },
        {
          text: 'Transaksi Saja (CSV)',
          onPress: () => exportAndShareCsv(shift, orders, 'transactions').then(resolve),
        },
        { text: 'Batal', style: 'cancel', onPress: () => resolve() },
      ]
    );
  });
}
