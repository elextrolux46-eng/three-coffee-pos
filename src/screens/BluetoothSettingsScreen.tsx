import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
  ActivityIndicator,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { COLORS } from '../constants/theme';
import { usePosStore } from '../store/usePosStore';
import { printThermalViaRawBt, openThermalPrinterApp } from '../utils/deviceIntegration';

// Dynamic import — library hanya tersedia di native build (bukan Expo Go)
let RNBluetoothClassic: any = null;
try {
  RNBluetoothClassic = require('react-native-bluetooth-classic').default;
} catch {
  RNBluetoothClassic = null;
}

interface BTDevice {
  address: string;
  name: string;
  bonded?: boolean;
  id?: string;
}

export const BluetoothSettingsScreen: React.FC = () => {
  const setScreen = usePosStore((s) => s.setScreen);
  const printerConnected = usePosStore((s) => s.printerConnected);
  const togglePrinterConnection = usePosStore((s) => s.togglePrinterConnection);

  const [btEnabled, setBtEnabled] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [devices, setDevices] = useState<BTDevice[]>([]);
  const [selectedAddress, setSelectedAddress] = useState<string | null>(null);
  const [connecting, setConnecting] = useState<string | null>(null);
  const stateSubRef = useRef<any>(null);

  const isNativeAvailable = Platform.OS === 'android' && RNBluetoothClassic !== null;

  // ── Init: cek status BT saat mount ───────────────────────────────
  useEffect(() => {
    initBluetooth();
    return () => {
      // Cleanup state listener
      stateSubRef.current?.remove?.();
    };
  }, []);

  const initBluetooth = async () => {
    setIsLoading(true);
    if (!isNativeAvailable) {
      setIsLoading(false);
      setBtEnabled(false);
      return;
    }
    try {
      const enabled = await RNBluetoothClassic.isBluetoothEnabled();
      setBtEnabled(enabled);
      if (enabled) {
        await loadBondedDevices();
      }
      // Listen for BT state changes
      stateSubRef.current = RNBluetoothClassic.onStateChanged((event: any) => {
        const isOn = event?.enabled ?? false;
        setBtEnabled(isOn);
        if (!isOn) {
          setDevices([]);
          setSelectedAddress(null);
        } else {
          loadBondedDevices();
        }
      });
    } catch (err: any) {
      console.warn('BT init error:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const loadBondedDevices = async () => {
    if (!isNativeAvailable) return;
    try {
      const bonded: BTDevice[] = await RNBluetoothClassic.getBondedDevices();
      setDevices(bonded || []);
    } catch (err: any) {
      console.warn('getBondedDevices error:', err);
      setDevices([]);
    }
  };

  // ── Toggle BT ON/OFF ─────────────────────────────────────────────
  const handleToggleBT = async (val: boolean) => {
    if (!isNativeAvailable) {
      Alert.alert('Tidak Tersedia', 'Bluetooth hanya tersedia di perangkat Android native.\nGunakan APK release, bukan Expo Go.');
      return;
    }
    if (val) {
      try {
        const granted = await RNBluetoothClassic.requestBluetoothEnabled();
        if (granted) {
          setBtEnabled(true);
          await loadBondedDevices();
        }
      } catch (err: any) {
        Alert.alert('Gagal', 'Tidak dapat mengaktifkan Bluetooth: ' + err?.message);
      }
    } else {
      // Android tidak izinkan disable BT via API — buka settings
      RNBluetoothClassic.openBluetoothSettings?.();
    }
  };

  // ── Scan / Refresh bonded devices ────────────────────────────────
  const handleScan = async () => {
    if (!isNativeAvailable || !btEnabled) return;
    setIsScanning(true);
    try {
      // Reload bonded (paired) device list
      await loadBondedDevices();
      // Also try discovery for a few seconds
      const discovered: BTDevice[] = await RNBluetoothClassic.startDiscovery();
      if (discovered?.length > 0) {
        setDevices((prev) => {
          const addrs = new Set(prev.map((d) => d.address));
          const newOnes = discovered.filter((d) => !addrs.has(d.address));
          return [...prev, ...newOnes];
        });
      }
    } catch (err: any) {
      // Discovery may fail — bonded list is still loaded
      console.warn('discovery:', err?.message);
    } finally {
      try { await RNBluetoothClassic.cancelDiscovery(); } catch {}
      setIsScanning(false);
    }
  };

  // ── Connect to device ────────────────────────────────────────────
  const handleConnect = async (device: BTDevice) => {
    if (!isNativeAvailable) return;
    setConnecting(device.address);
    try {
      await RNBluetoothClassic.connectToDevice(device.address);
      setSelectedAddress(device.address);
      if (!printerConnected) togglePrinterConnection();
      Alert.alert('Terhubung', `Printer "${device.name}" siap digunakan.`);
    } catch (err: any) {
      Alert.alert('Gagal Terhubung', err?.message || 'Perangkat tidak merespons.');
    } finally {
      setConnecting(null);
    }
  };

  // ── Test print via RawBT ──────────────────────────────────────────
  const handleTestPrint = async () => {
    const device = devices.find((d) => d.address === selectedAddress);
    const testSlip =
      `================================\n` +
      `          THREE COFFEE          \n` +
      `     TEST PRINT THERMAL 58MM    \n` +
      `================================\n` +
      `Printer : ${device?.name || 'Unknown'}\n` +
      `Alamat  : ${device?.address || '-'}\n` +
      `Waktu   : ${new Date().toLocaleString('id-ID')}\n` +
      `Status  : BLUETOOTH TERHUBUNG OK\n` +
      `================================\n` +
      `  Powered by Three Coffee POS   \n` +
      `================================\n\n\n`;
    await printThermalViaRawBt(testSlip, openThermalPrinterApp);
  };

  // ── Render ────────────────────────────────────────────────────────
  const isPrinterDevice = (name: string) =>
    /print|pos|thermal|rpp|panda|xp-|epson|star|zebra|btp|zj/i.test(name || '');

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => setScreen('PROFILE')}>
          <MaterialCommunityIcons name="arrow-left" size={22} color={COLORS.darkRoast} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>BLUETOOTH PRINTER</Text>
          <Text style={styles.headerSub}>
            {isNativeAvailable ? 'Perangkat nyata dari HP' : 'Memerlukan APK native (bukan Expo Go)'}
          </Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>

        {/* BT ON/OFF Card */}
        <View style={styles.card}>
          <View style={styles.btToggleRow}>
            <View style={[styles.btIconWrap, { backgroundColor: btEnabled ? '#EFF6FF' : '#F3F4F6' }]}>
              {isLoading
                ? <ActivityIndicator color={COLORS.muted} />
                : <MaterialCommunityIcons
                    name={btEnabled ? 'bluetooth' : 'bluetooth-off'}
                    size={32}
                    color={btEnabled ? '#0284C7' : COLORS.muted}
                  />
              }
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.btToggleTitle}>Bluetooth</Text>
              <Text style={styles.btToggleSub}>
                {isLoading
                  ? 'Memeriksa status...'
                  : btEnabled
                    ? `Aktif — ${devices.length} perangkat terpasang`
                    : 'Nonaktif — perangkat tidak terlihat'}
              </Text>
            </View>
            <Switch
              value={btEnabled}
              onValueChange={handleToggleBT}
              trackColor={{ false: '#E5E7EB', true: '#BAE6FD' }}
              thumbColor={btEnabled ? '#0284C7' : '#9CA3AF'}
              disabled={isLoading}
            />
          </View>

          {!isNativeAvailable && (
            <View style={styles.warnBanner}>
              <MaterialCommunityIcons name="information-outline" size={16} color="#92400E" />
              <Text style={styles.warnText}>
                Library Bluetooth hanya aktif di APK release. Install ThreeCoffeePOS.apk di HP Android.
              </Text>
            </View>
          )}
        </View>

        {/* Device List — only when BT ON */}
        <View style={styles.card}>
          <View style={styles.deviceListHeader}>
            <Text style={styles.cardTitle}>
              {btEnabled ? `PERANGKAT (${devices.length})` : 'BLUETOOTH NONAKTIF'}
            </Text>
            {btEnabled && (
              <TouchableOpacity
                style={[styles.scanBtn, isScanning && styles.scanBtnDisabled]}
                onPress={handleScan}
                disabled={isScanning}
              >
                {isScanning
                  ? <ActivityIndicator size="small" color="#FFFFFF" />
                  : <MaterialCommunityIcons name="refresh" size={16} color="#FFFFFF" />
                }
                <Text style={styles.scanBtnText}>{isScanning ? 'Mencari...' : 'Refresh'}</Text>
              </TouchableOpacity>
            )}
          </View>

          {!btEnabled ? (
            <View style={styles.btOffPlaceholder}>
              <MaterialCommunityIcons name="bluetooth-off" size={40} color={COLORS.muted} />
              <Text style={styles.btOffText}>
                Aktifkan Bluetooth untuk melihat{'\n'}daftar perangkat yang tersedia
              </Text>
            </View>
          ) : devices.length === 0 ? (
            <View style={styles.btOffPlaceholder}>
              <MaterialCommunityIcons name="bluetooth-settings" size={36} color={COLORS.muted} />
              <Text style={styles.btOffText}>
                Belum ada perangkat terpasang.{'\n'}Tap Refresh atau pasangkan printer di Pengaturan HP.
              </Text>
              <TouchableOpacity
                style={styles.pairNewBtn}
                onPress={() => RNBluetoothClassic?.openBluetoothSettings?.()}
              >
                <MaterialCommunityIcons name="plus-circle-outline" size={18} color="#0284C7" />
                <Text style={styles.pairNewText}>Buka Pengaturan Bluetooth HP</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <>
              <Text style={styles.deviceListNote}>Perangkat terpasang di HP ini:</Text>
              {devices.map((device) => {
                const isSelected = selectedAddress === device.address;
                const isPrinter = isPrinterDevice(device.name);
                const isConnecting = connecting === device.address;
                return (
                  <TouchableOpacity
                    key={device.address}
                    style={[styles.deviceRow, isSelected && styles.deviceRowSelected]}
                    onPress={() => isPrinter && handleConnect(device)}
                    activeOpacity={isPrinter ? 0.7 : 1}
                    disabled={isConnecting}
                  >
                    <View style={[styles.deviceIcon, isSelected && { backgroundColor: '#DBEAFE' }]}>
                      {isConnecting
                        ? <ActivityIndicator size="small" color="#0284C7" />
                        : <MaterialCommunityIcons
                            name={isPrinter ? 'printer-pos' : 'bluetooth'}
                            size={22}
                            color={isSelected ? '#0284C7' : COLORS.muted}
                          />
                      }
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.deviceName, isSelected && styles.deviceNameSelected]}>
                        {device.name || 'Unknown Device'}
                      </Text>
                      <Text style={styles.deviceMeta}>
                        {isPrinter ? 'Thermal Printer' : 'Perangkat BT'} • {device.address}
                      </Text>
                    </View>
                    {isSelected ? (
                      <MaterialCommunityIcons name="check-circle" size={22} color="#0284C7" />
                    ) : isPrinter ? (
                      <MaterialCommunityIcons name="chevron-right" size={18} color={COLORS.muted} />
                    ) : (
                      <Text style={styles.deviceUnavail}>Bukan printer</Text>
                    )}
                  </TouchableOpacity>
                );
              })}

              <TouchableOpacity
                style={styles.pairNewBtn}
                onPress={() => RNBluetoothClassic?.openBluetoothSettings?.()}
              >
                <MaterialCommunityIcons name="plus-circle-outline" size={18} color="#0284C7" />
                <Text style={styles.pairNewText}>Tambah / Pasangkan Perangkat Baru</Text>
              </TouchableOpacity>
            </>
          )}
        </View>

        {/* Printer Actions */}
        {btEnabled && selectedAddress && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>AKSI PRINTER</Text>
            <View style={styles.actionRow}>
              <TouchableOpacity style={styles.actionBtn} onPress={handleTestPrint}>
                <MaterialCommunityIcons name="printer-pos" size={20} color="#FFFFFF" />
                <Text style={styles.actionBtnText}>Test Cetak 58mm</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.actionBtnSecondary} onPress={openThermalPrinterApp}>
                <MaterialCommunityIcons name="open-in-app" size={20} color="#0284C7" />
                <Text style={styles.actionBtnSecText}>Buka Driver App</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.canvasBg },
  header: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: '#FFFFFF', paddingHorizontal: 16,
    paddingVertical: 12, paddingTop: 48,
    borderBottomWidth: 1, borderBottomColor: COLORS.border,
  },
  backBtn: { padding: 6, backgroundColor: COLORS.canvasBg, borderRadius: 10 },
  headerTitle: { fontSize: 14, fontWeight: '800', color: COLORS.darkRoast, letterSpacing: 0.5 },
  headerSub: { fontSize: 11, color: COLORS.muted, marginTop: 1 },
  scroll: { padding: 14, gap: 12, paddingBottom: 40 },
  card: {
    backgroundColor: '#FFFFFF', borderRadius: 14,
    padding: 16, borderWidth: 1, borderColor: COLORS.border,
  },
  cardTitle: { fontSize: 11, fontWeight: '800', color: COLORS.muted, letterSpacing: 0.5, marginBottom: 12 },

  btToggleRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  btIconWrap: { width: 56, height: 56, borderRadius: 28, justifyContent: 'center', alignItems: 'center' },
  btToggleTitle: { fontSize: 15, fontWeight: '700', color: COLORS.darkRoast },
  btToggleSub: { fontSize: 11, color: COLORS.muted, marginTop: 2 },

  warnBanner: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 8,
    marginTop: 12, backgroundColor: '#FEF3C7',
    padding: 10, borderRadius: 8,
  },
  warnText: { flex: 1, fontSize: 11, color: '#92400E', lineHeight: 16 },

  deviceListHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  deviceListNote: { fontSize: 11, color: COLORS.muted, marginBottom: 10 },
  btOffPlaceholder: { alignItems: 'center', paddingVertical: 24, gap: 10 },
  btOffText: { fontSize: 13, color: COLORS.muted, textAlign: 'center', lineHeight: 20 },

  scanBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: '#0284C7', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8,
  },
  scanBtnDisabled: { backgroundColor: COLORS.muted },
  scanBtnText: { fontSize: 11, fontWeight: '700', color: '#FFFFFF' },

  deviceRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingVertical: 10, paddingHorizontal: 10,
    borderRadius: 10, borderWidth: 1, borderColor: '#F3F4F6',
    marginBottom: 6, backgroundColor: '#FAFAFA',
  },
  deviceRowSelected: { backgroundColor: '#EFF6FF', borderColor: '#BAE6FD' },
  deviceIcon: { width: 38, height: 38, borderRadius: 10, backgroundColor: '#F3F4F6', justifyContent: 'center', alignItems: 'center' },
  deviceName: { fontSize: 13, fontWeight: '600', color: COLORS.darkRoast },
  deviceNameSelected: { color: '#0284C7', fontWeight: '700' },
  deviceMeta: { fontSize: 10, color: COLORS.muted, marginTop: 2 },
  deviceUnavail: { fontSize: 10, color: COLORS.muted, fontStyle: 'italic' },

  pairNewBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, paddingHorizontal: 4, marginTop: 4 },
  pairNewText: { fontSize: 12, fontWeight: '600', color: '#0284C7' },

  actionRow: { flexDirection: 'row', gap: 10 },
  actionBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 6, backgroundColor: COLORS.caramel, paddingVertical: 12, borderRadius: 10,
  },
  actionBtnText: { fontSize: 12, fontWeight: '700', color: '#FFFFFF' },
  actionBtnSecondary: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 6, backgroundColor: '#EFF6FF', borderWidth: 1, borderColor: '#BAE6FD',
    paddingVertical: 12, borderRadius: 10,
  },
  actionBtnSecText: { fontSize: 12, fontWeight: '700', color: '#0284C7' },
});
