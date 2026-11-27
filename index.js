/**
 * @format
 */

import { AppRegistry } from 'react-native';
import App from './App';
import { name as appName } from './app.json';
import "react-native-gesture-handler";
import { installMockLocationGuard } from './src/utils/Location/mockLocationGuard';

// Must run before any screen or service reads the location.
installMockLocationGuard();

AppRegistry.registerComponent(appName, () => App);
