const rnPreset = require('react-native/jest-preset');

module.exports = {
  ...rnPreset,
  transform: {
    ...rnPreset.transform,
    '^.+\\.(js|jsx|ts|tsx)$': 'babel-jest',
  },
  setupFiles: [...(rnPreset.setupFiles || []), '<rootDir>/jest.setup.js'],
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|@react-navigation|react-native-view-shot|react-native-screens|react-native-reanimated|react-native-gesture-handler|react-native-safe-area-context|react-native-vector-icons|react-native-toast-message|react-native-webview|react-redux|@reduxjs/toolkit|immer|react-native-drawer-layout|react-native-worklets)/)',
  ],
};
