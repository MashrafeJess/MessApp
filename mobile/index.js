/**
 * Entry point for the bare React Native app. The component name registered
 * here must match MainActivity.getMainComponentName() on Android.
 * @format
 */
import { AppRegistry } from 'react-native';
import App from './App';
import { name as appName } from './app.json';

AppRegistry.registerComponent(appName, () => App);
