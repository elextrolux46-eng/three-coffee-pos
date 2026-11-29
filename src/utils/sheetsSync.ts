/**
 * sheetsSync.ts
 * Kirim data rekap transaksi ke Google Sheets via Apps Script Web App.
 *
 * SETUP (sekali oleh owner):
 * 1. Buka https://sheets.new → buat spreadsheet "Three Coffee POS"
 * 2. Extensions > Apps Script → paste kode di bawah → Deploy as Web App (Anyone)
 * 3. Copy URL deploy → paste ke SHEETS_WEBHOOK_URL di bawah
 *
 * Apps Script code:
 * ---
 * function doPost(e) {
 *   const data = JSON.parse(e.postData.contents);
 *   const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Rekap') ||
 *                 SpreadsheetApp.getActiveSpreadsheet().insertSheet('Rekap');
 *   if (sheet.getLastRow() === 0) {
 *     sheet.appendRow(['Waktu','No Transaksi','Kasir','Meja','Jenis','Total','Metode Bayar','Items']);
 *   }
 *   data.rows.forEach(r => sheet.appendRow(r));
 *   return ContentService.createTextOutput(JSON.stringify({ok:true})).setMimeType(ContentService.MimeType.JSON);
 * }
 * ---
 */

import { Alert, Linking } from 'react-native';
import { Order, ShiftData } from '../types';

// Ganti dengan URL deploy Apps Script milik owner
// Contoh: 'https://script.google.com/macros/s/AKfyc.../exec'
export const SHEETS_WEBHOOK_URL = 'https://script.google.com/macros/s/YOUR_SCRIPT_ID/exec';

export interface SheetsRow {
  waktu: string;
  noTrx: string;
  kasir: string;
  meja: string;
  jenis: string;
  total: number;
  metodeBayar: string;
  items: string;
}

/** Konversi satu Order ke row spreadsheet */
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

/** Konversi shift summary ke row */
export function shiftToSummaryRow(shift: ShiftData): (string | number)[] {
  const totalOmset = shift.cashSales + shift.qrisSales + shift.bankTransferSales;
  return [
    `SHIFT ${shift.shiftId}`,
    '--- RINGKASAN SHIFT ---',
    shift.cashierName,
    '-',
    '-',
    totalOmset,
    `Tunai:${shift.cashSales} | QRIS:${shift.qrisSales} | Transfer:${shift.bankTransferSales}`,
    `Total Trx: ${shift.totalTransactions} | Items Terjual: ${shift.totalItemsSold}`,
  ];
}

/** Kirim baris rekap ke Google Sheets via webhook */
export async function syncToSheets(
  orders: Order[],
  shift?: ShiftData
): Promise<{ success: boolean; message: string }> {
  if (!SHEETS_WEBHOOK_URL.includes('script.google.com')) {
    return {
      success: false,
      message: 'URL Google Sheets belum dikonfigurasi. Hubungi owner untuk setup.',
    };
  }

  try {
    const rows: (string | number)[][] = orders.map(orderToRow);
    if (shift) rows.push(shiftToSummaryRow(shift));

    const res = await fetch(SHEETS_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rows }),
    });

    if (!res.ok) {
      const txt = await res.text();
      return { success: false, message: `HTTP ${res.status}: ${txt.slice(0, 80)}` };
    }

    const json = await res.json();
    if (json.ok) {
      return { success: true, message: `${rows.length} baris berhasil dikirim ke Sheets.` };
    }
    return { success: false, message: 'Respons tidak valid dari server.' };
  } catch (err: any) {
    return { success: false, message: err?.message || 'Gagal terhubung ke internet.' };
  }
}

/** Helper: tampilkan konfirmasi + kirim */
export async function promptAndSync(orders: Order[], shift?: ShiftData) {
  if (orders.length === 0) {
    Alert.alert('Tidak Ada Data', 'Belum ada transaksi untuk dikirim.');
    return;
  }

  if (!SHEETS_WEBHOOK_URL.includes('script.google.com')) {
    Alert.alert(
      'Belum Dikonfigurasi',
      'URL Google Sheets Apps Script belum diisi.\n\nSetup:\n1. Buka sheets.new\n2. Extensions > Apps Script\n3. Paste script doPost\n4. Deploy sebagai Web App\n5. Isi SHEETS_WEBHOOK_URL di src/utils/sheetsSync.ts',
      [
        { text: 'Buka Google Sheets', onPress: () => Linking.openURL('https://sheets.new') },
        { text: 'OK' },
      ]
    );
    return;
  }

  const result = await syncToSheets(orders, shift);
  Alert.alert(
    result.success ? 'Berhasil Tersinkron' : 'Gagal Sinkronisasi',
    result.message
  );
}
