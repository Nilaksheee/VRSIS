const mockAsyncStorage = require('@react-native-async-storage/async-storage/jest/async-storage-mock');

jest.mock('@react-native-async-storage/async-storage', () => mockAsyncStorage);

jest.mock('react-native-worklets', () => require('react-native-worklets/lib/module/mock'));

jest.mock('react-native-reanimated', () => require('react-native-reanimated/mock'));

jest.mock('react-native-gesture-handler', () => require('react-native-gesture-handler/jestSetup'));

jest.mock('react-native-screens', () => {
  const actual = jest.requireActual('react-native-screens');
  return { ...actual, enableScreens: jest.fn() };
});

jest.mock('react-native-webview', () => {
  const React = require('react');
  const { View } = require('react-native');
  const WebView = React.forwardRef((props, ref) => React.createElement(View, { ...props, ref }));
  return { WebView };
});

jest.mock('react-native-view-shot', () => {
  const React = require('react');
  const { View } = require('react-native');
  const ViewShot = React.forwardRef((props, ref) => {
    React.useImperativeHandle(ref, () => ({ capture: async () => 'mock://viewshot.jpg' }));
    return React.createElement(View, props);
  });
  return ViewShot;
});

jest.mock('react-native-image-picker', () => ({
  launchCamera: jest.fn(async () => ({ assets: [{ uri: 'mock://camera.jpg' }] })),
}));

jest.mock('./src/components/GlobalLicenseWrapper', () => {
  const React = require('react');
  const Passthrough = ({ children }) => React.createElement(React.Fragment, null, children);
  return { __esModule: true, default: Passthrough };
});

jest.mock('./src/api/client', () => {
  const stub = {
    get: jest.fn(async () => ({ data: { Data: [] } })),
    post: jest.fn(async () => ({ data: {} })),
    put: jest.fn(async () => ({ data: {} })),
    delete: jest.fn(async () => ({ data: {} })),
    interceptors: {
      request: { use: jest.fn() },
      response: { use: jest.fn() },
    },
  };
  return { __esModule: true, default: stub };
});
