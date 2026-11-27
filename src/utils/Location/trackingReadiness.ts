import { Alert, AppState, NativeModules, Platform } from 'react-native';
import { createMMKV } from 'react-native-mmkv';
import Toast from 'react-native-toast-message';
import { requestLocationPermission } from './permissions';

/**
 * Checks everything Android needs for location tracking to keep running after
 * punch-in (background, app killed, phone restarted):
 *  1. Location permission "Allow all the time"
 *  2. Battery optimization turned off for the app (lets the tracking service
 *     restart itself if the system kills it)
 *  3. One-time hint to enable Autostart on Xiaomi / Oppo / Vivo / Realme etc.
 * Returns false when punch-in should not proceed.
 */

type TrackerModule = {
  manufacturer?: string;
  isIgnoringBatteryOptimizations: () => Promise<boolean>;
  requestIgnoreBatteryOptimizations: () => Promise<boolean>;
  openAutoStartSettings: () => Promise<boolean>;
};

const Tracker: TrackerModule | undefined =
  Platform.OS === 'android' ? NativeModules.LocationTracker : undefined;

const storage = createMMKV({ id: 'elofic-tracking-readiness' });
const AUTOSTART_HINT_KEY = 'autostart_hint_shown_v1';
const AUTOSTART_BRANDS = ['xiaomi', 'redmi', 'poco', 'oppo', 'realme', 'vivo', 'iqoo', 'oneplus', 'huawei', 'honor', 'asus'];

const ask = (title: string, message: string, buttons: { text: string; value: boolean; cancel?: boolean }[]) =>
  new Promise<boolean>(resolve => {
    Alert.alert(
      title,
      message,
      buttons.map(b => ({ text: b.text, style: b.cancel ? 'cancel' as const : 'default' as const, onPress: () => resolve(b.value) })),
      { cancelable: false },
    );
  });

/** Resolves once the app is back in the foreground after a settings screen / dialog (max 60s). */
const waitForReturn = () =>
  new Promise<void>(resolve => {
    let left = false;
    const timer = setTimeout(done, 60000);
    const sub = AppState.addEventListener('change', state => {
      if (state !== 'active') left = true;
      else if (left) done();
    });
    function done() {
      clearTimeout(timer);
      sub.remove();
      // Give the system a moment to apply the change.
      setTimeout(resolve, 500);
    }
  });

const ensureBatteryUnrestricted = async (): Promise<boolean> => {
  if (!Tracker) return true;
  if (await Tracker.isIgnoringBatteryOptimizations()) return true;

  const proceed = await ask(
    'Allow Background Activity',
    'To keep your location tracking on after punch-in (even if the app is closed), FieldKonnect must be allowed to run without battery restrictions.\n\nOn the next screen tap "Allow".',
    [
      { text: 'Cancel', value: false, cancel: true },
      { text: 'Continue', value: true },
    ],
  );
  if (!proceed) return false;

  await Tracker.requestIgnoreBatteryOptimizations();
  await waitForReturn();

  if (await Tracker.isIgnoringBatteryOptimizations()) return true;

  Alert.alert(
    'Battery Restriction Still On',
    'Punch in is allowed only after FieldKonnect is set to "Unrestricted" / "Don\'t optimize" in battery settings. Please try again.',
  );
  return false;
};

const showAutostartHintOnce = async () => {
  if (!Tracker) return;
  const brand = String(Tracker.manufacturer || '').toLowerCase();
  if (!AUTOSTART_BRANDS.some(b => brand.includes(b))) return;

  try {
    if (storage.getBoolean(AUTOSTART_HINT_KEY)) return;
  } catch {}

  const open = await ask(
    'Enable Autostart',
    'Your phone may stop FieldKonnect in the background. Please turn ON "Autostart" (or "Allow background activity") for FieldKonnect on the next screen.',
    [
      { text: 'Later', value: false, cancel: true },
      { text: 'Open Settings', value: true },
    ],
  );
  try {
    storage.set(AUTOSTART_HINT_KEY, true);
  } catch {}
  if (open) {
    await Tracker.openAutoStartSettings();
    await waitForReturn();
  }
};

export const ensureTrackingReady = async (): Promise<boolean> => {
  const hasPermission = await requestLocationPermission();
  if (!hasPermission) {
    Toast.show({
      type: 'error',
      text1: 'Location permission required',
      text2: 'Set location to "Allow all the time" to punch in.',
      visibilityTime: 5000,
    });
    return false;
  }

  if (Platform.OS !== 'android') return true;

  try {
    if (!(await ensureBatteryUnrestricted())) return false;
    await showAutostartHintOnce();
  } catch (error) {
    // Never block punch-in because of an unexpected native error.
    console.log('[LiveLocation] Readiness check failed:', error);
  }
  return true;
};
