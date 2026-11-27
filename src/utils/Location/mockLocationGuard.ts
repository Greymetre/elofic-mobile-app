import Geolocation from '@react-native-community/geolocation';
import { PermissionsAndroid, Platform } from 'react-native';

/**
 * Blocks the app when a mock / fake GPS location is detected.
 *
 * The native geolocation module reports `mocked` on every position
 * (Android: Location.isFromMockProvider, iOS 15+: isSimulatedBySoftware).
 * We wrap Geolocation.getCurrentPosition / watchPosition once at startup so
 * every screen and the background tracker are covered: a mocked position is
 * never passed to the caller, the error callback gets MOCK_LOCATION_ERROR_CODE
 * instead, and Routes switches to the blocking screen.
 */

export const MOCK_LOCATION_ERROR_CODE = 99;
export const MOCK_LOCATION_MESSAGE =
  'Fake / mock location detected. Please uninstall or turn off the fake GPS app and disable "Select mock location app" in Developer Options to continue using FieldKonnect.';

type Listener = (blocked: boolean) => void;

let blocked = false;
let installed = false;
const listeners = new Set<Listener>();

const setBlocked = (value: boolean) => {
  if (blocked === value) return;
  blocked = value;
  listeners.forEach(listener => listener(value));
};

export const isMockLocationBlocked = () => blocked;

export const subscribeMockLocation = (listener: Listener) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const isMockedPosition = (position: any) =>
  position?.mocked === true || position?.coords?.mocked === true;

const mockError = () => ({
  code: MOCK_LOCATION_ERROR_CODE,
  message: MOCK_LOCATION_MESSAGE,
  PERMISSION_DENIED: 1,
  POSITION_UNAVAILABLE: 2,
  TIMEOUT: 3,
});

const wrapSuccess = (
  success: (position: any) => void,
  error?: (err: any) => void,
) => (position: any) => {
  if (isMockedPosition(position)) {
    setBlocked(true);
    error?.(mockError());
    return;
  }
  setBlocked(false);
  success(position);
};

export const installMockLocationGuard = () => {
  if (installed) return;
  installed = true;

  const geo = Geolocation as any;
  const originalGetCurrentPosition = geo.getCurrentPosition;
  const originalWatchPosition = geo.watchPosition;

  geo.getCurrentPosition = (success: any, error?: any, options?: any) =>
    originalGetCurrentPosition.call(geo, wrapSuccess(success, error), error, options);

  geo.watchPosition = (success: any, error?: any, options?: any) =>
    originalWatchPosition.call(geo, wrapSuccess(success, error), error, options);
};

const hasLocationPermission = async () => {
  if (Platform.OS !== 'android') return true;
  return (
    (await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION)) ||
    (await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION))
  );
};

/**
 * Takes a fresh location reading to (re)check for mock location. Does not
 * prompt for permission; if permission isn't granted yet the screens that
 * need location will ask and be checked through the wrapped calls.
 * Resolves to true when mock location is detected.
 */
export const checkMockLocation = async (): Promise<boolean> => {
  installMockLocationGuard();
  if (!(await hasLocationPermission())) return blocked;

  return new Promise(resolve => {
    Geolocation.getCurrentPosition(
      () => resolve(false),
      (err: any) => resolve(err?.code === MOCK_LOCATION_ERROR_CODE),
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 0 },
    );
  });
};
