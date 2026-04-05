import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { View, Text, StyleSheet, TouchableOpacity, Alert, PermissionsAndroid, Platform } from 'react-native';
import { WebView } from 'react-native-webview';
import Icon from 'react-native-vector-icons/Ionicons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { launchCamera } from 'react-native-image-picker';
import ViewShot from 'react-native-view-shot';
import COLORS from '../../theme/colors';

const LiveViewScreen = () => {
  const navigation = useNavigation();
  const route = useRoute();
  const params = route?.params || {};
  const code = (params?.code ?? '').toString();
  const name = (params?.name ?? '').toString();
  const url = (params?.url ?? '').toString();
  const mode = (params?.mode ?? '').toString();

  const title = useMemo(() => {
    const t = code || name || 'Camera';
    return `Live View - ${t}`;
  }, [code, name]);

  const [reloadKey, setReloadKey] = useState(0);
  const [streamUrl, setStreamUrl] = useState(url);
  const [autoOpened, setAutoOpened] = useState(false);
  const webViewRef = useRef(null);
  const viewShotRef = useRef(null);
  const screenshotReqRef = useRef({ pending: false, fallbackTried: false });
  const autoResolveRef = useRef({ tried: false, lastFrom: '' });

  const normalizeStreamUrl = useCallback((v) => {
    const raw = (v ?? '').toString().trim();
    if (!raw || raw === '-') return '';
    const lower = raw.toLowerCase();
    if (lower.startsWith('http://')) return raw;
    if (lower.startsWith('https://')) return raw;
    if (lower.startsWith('rtsp://')) return raw;
    if (lower.startsWith('rtsps://')) return raw;
    if (raw.startsWith('//')) return `http:${raw}`;
    const hostLike = /^[a-z0-9.-]+(?::\d+)?(?:\/.*)?$/i.test(raw) && raw.includes('.');
    if (hostLike) return `http://${raw}`;
    return '';
  }, []);

  const ensureCameraPermission = useCallback(async () => {
    if (Platform.OS !== 'android') return true;
    const granted = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.CAMERA);
    return granted === PermissionsAndroid.RESULTS.GRANTED;
  }, []);

  const openSystemCamera = useCallback(async () => {
    const ok = await ensureCameraPermission();
    if (!ok) {
      Alert.alert('Camera', 'Camera permission denied.');
      return;
    }

    try {
      const res = await launchCamera({
        mediaType: 'photo',
        saveToPhotos: false,
        cameraType: 'back',
        includeExtra: false,
      });

      if (res?.didCancel) return;
      if (res?.errorCode) {
        Alert.alert('Camera', res?.errorMessage || 'Failed to open camera.');
        return;
      }

      const uri = res?.assets?.[0]?.uri;
      if (!uri) return;
      navigation.navigate('IncidentFromScreenshot', {
        capturedUri: uri,
        code,
        name,
        cameraId: params?.cameraId ?? params?.cameraID ?? params?.id ?? params?.camera_id,
      });
    } catch (e) {
      Alert.alert('Camera', 'Failed to open camera.');
    }
  }, [code, ensureCameraPermission, name, navigation, params?.cameraID, params?.cameraId, params?.camera_id, params?.id]);

  useEffect(() => {
    setStreamUrl(normalizeStreamUrl(url));
  }, [normalizeStreamUrl, url]);

  useEffect(() => {
    if (mode !== 'device') return;
    if (autoOpened) return;
    const hasStream = (streamUrl ?? '').toString().trim() !== '';
    if (hasStream) return;
    setAutoOpened(true);
    openSystemCamera();
  }, [autoOpened, mode, openSystemCamera, streamUrl]);

  useEffect(() => {
    if (mode === 'device') return;
    const u = (streamUrl ?? '').toString().trim();
    if (u) return;
    Alert.alert('Live View', 'Stream URL not available for this device.', [
      { text: 'OK', onPress: () => navigation.goBack() },
    ]);
  }, [mode, navigation, streamUrl]);

  const cameraLabel = useMemo(() => {
    const t = code || name || '-';
    return `Camera: ${t}`;
  }, [code, name]);

  const openIncidentFromCaptured = useCallback((capturedUri) => {
    if (!capturedUri) return;
    navigation.navigate('IncidentFromScreenshot', {
      capturedUri,
      code,
      name,
      cameraId: params?.cameraId ?? params?.cameraID ?? params?.id ?? params?.camera_id,
    });
  }, [code, name, navigation, params?.cameraID, params?.cameraId, params?.camera_id, params?.id]);

  const captureWebViewView = useCallback(async () => {
    try {
      const ref = viewShotRef.current;
      const uri = await ref?.capture?.();
      if (!uri) {
        Alert.alert('Screenshot', 'Failed to capture screenshot.');
        return;
      }
      openIncidentFromCaptured(String(uri));
    } catch {
      Alert.alert('Screenshot', 'Failed to capture screenshot.');
    }
  }, [openIncidentFromCaptured]);

  const handleWebViewMessage = useCallback((event) => {
    try {
      const raw = event?.nativeEvent?.data;
      if (!raw) return;
      const msg = JSON.parse(raw);
      const type = (msg?.type ?? '').toString();
      if (type === 'stream_candidates') {
        const fromUrl = (msg?.fromUrl ?? '').toString();
        const list = Array.isArray(msg?.candidates) ? msg.candidates : [];
        const current = (streamUrl ?? '').toString();
        if (!current || autoResolveRef.current.tried) return;
        if (fromUrl && current && fromUrl !== current) return;
        const candidates = list.map((x) => (x ?? '').toString().trim()).filter(Boolean);
        const picked =
          candidates.find((u) => /(\.m3u8\b|\.mpd\b|mjpeg|mjpg|cgi\b|stream|live|video)/i.test(u)) ||
          candidates[0] ||
          '';
        if (picked && picked !== current) {
          autoResolveRef.current = { tried: true, lastFrom: current };
          setStreamUrl(picked);
          setReloadKey((k) => k + 1);
        }
        return;
      }
      if (type !== 'screenshot_result') return;
      if (msg?.ok && msg?.dataUrl) {
        screenshotReqRef.current = { pending: false, fallbackTried: false };
        openIncidentFromCaptured(String(msg.dataUrl));
        return;
      }
      const pending = !!screenshotReqRef.current?.pending;
      const fallbackTried = !!screenshotReqRef.current?.fallbackTried;
      if (pending && !fallbackTried) {
        screenshotReqRef.current = { pending: true, fallbackTried: true };
        captureWebViewView();
        return;
      }
      screenshotReqRef.current = { pending: false, fallbackTried: false };
      Alert.alert('Screenshot', (msg?.message ?? 'Failed to capture screenshot.').toString());
    } catch {
      Alert.alert('Screenshot', 'Failed to capture screenshot.');
    }
  }, [captureWebViewView, openIncidentFromCaptured, streamUrl]);

  const captureStreamScreenshot = useCallback(() => {
    try {
      const ref = webViewRef.current;
      if (!ref?.injectJavaScript) {
        captureWebViewView();
        return;
      }
      screenshotReqRef.current = { pending: true, fallbackTried: false };
      const js = `
        (function () {
          try {
            var findMedia = function (doc) {
              if (!doc) return null;
              var el =
                doc.querySelector('video') ||
                doc.querySelector('img') ||
                doc.querySelector('canvas');
              if (el) return el;
              var frame = doc.querySelector('iframe');
              if (!frame) return null;
              try {
                return findMedia(frame.contentDocument || (frame.contentWindow && frame.contentWindow.document));
              } catch (e) {
                return null;
              }
            };

            var el = findMedia(document);
            if (!el) {
              window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'screenshot_result', ok: false, message: 'No video/image found.' }));
              return;
            }
            var w = el.videoWidth || el.naturalWidth || el.width || el.clientWidth || 0;
            var h = el.videoHeight || el.naturalHeight || el.height || el.clientHeight || 0;
            if (!w || !h) {
              window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'screenshot_result', ok: false, message: 'Stream not ready.' }));
              return;
            }
            var canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            var ctx = canvas.getContext('2d');
            ctx.drawImage(el, 0, 0, w, h);
            var dataUrl = canvas.toDataURL('image/jpeg', 0.92);
            window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'screenshot_result', ok: true, dataUrl: dataUrl }));
          } catch (e) {
            window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'screenshot_result', ok: false, message: String(e && (e.message || e)) }));
          }
        })();
        true;
      `;
      ref.injectJavaScript(js);
    } catch {
      captureWebViewView();
    }
  }, [captureWebViewView]);

  const injectFindStreamCandidates = useCallback(() => {
    try {
      const ref = webViewRef.current;
      if (!ref?.injectJavaScript) return;
      const js = `
        (function () {
          try {
            var base = (window && window.location && window.location.href) ? window.location.href : '';
            var uniq = {};
            var add = function (u) {
              if (!u) return;
              try {
                var abs = new URL(u, base).href;
                uniq[abs] = true;
              } catch (e) {}
            };
            var pickAttrs = function (sel, attr) {
              var nodes = document.querySelectorAll(sel);
              for (var i = 0; i < nodes.length; i++) {
                var v = nodes[i] && nodes[i].getAttribute && nodes[i].getAttribute(attr);
                if (v) add(v);
              }
            };
            pickAttrs('video', 'src');
            pickAttrs('video source', 'src');
            pickAttrs('img', 'src');
            pickAttrs('iframe', 'src');
            pickAttrs('object', 'data');
            pickAttrs('embed', 'src');
            pickAttrs('a', 'href');
            var out = Object.keys(uniq);
            if (window.ReactNativeWebView) {
              window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'stream_candidates', fromUrl: base, candidates: out }));
            }
          } catch (e) {}
        })();
        true;
      `;
      ref.injectJavaScript(js);
    } catch (e) {}
  }, []);

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.headerTitle} numberOfLines={1}>{title}</Text>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerClose}>
            <Icon name="close" size={18} color="#ffffff" />
          </TouchableOpacity>
        </View>

        <View style={styles.playerWrap}>
          <View style={styles.streamingPill}>
            <Text style={styles.streamingText}>Streaming...</Text>
          </View>
          {streamUrl ? (
            <ViewShot ref={viewShotRef} options={{ format: 'jpg', quality: 0.9, result: 'tmpfile' }} style={styles.player}>
              <WebView
                key={`liveview-${reloadKey}`}
                ref={webViewRef}
                originWhitelist={['*']}
                source={{ uri: streamUrl }}
                javaScriptEnabled
                domStorageEnabled
                allowsFullscreenVideo
                allowsInlineMediaPlayback
                mediaPlaybackRequiresUserAction={false}
                mixedContentMode="always"
                onMessage={handleWebViewMessage}
                onLoadEnd={injectFindStreamCandidates}
                onError={() => {
                  Alert.alert('Live View', 'Communication with the device failed! Please refresh after ensuring the device is fully up!');
                }}
                onHttpError={() => {
                  Alert.alert('Live View', 'Communication with the device failed! Please refresh after ensuring the device is fully up!');
                }}
                style={styles.player}
              />
            </ViewShot>
          ) : null}
        </View>

        <View style={styles.footer}>
          <Text style={styles.footerLeft} numberOfLines={1}>{cameraLabel}</Text>
          <View style={styles.footerRight}>
            <TouchableOpacity
              style={[styles.btn, styles.btnGreen]}
              onPress={async () => {
                const hasStream = (streamUrl ?? '').toString().trim() !== '';
                if (hasStream) {
                  captureStreamScreenshot();
                  return;
                }
                await openSystemCamera();
              }}
            >
              <Text style={styles.btnText}>Screenshot</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.btn, styles.btnBlue]} onPress={() => setReloadKey((k) => k + 1)}>
              <Text style={styles.btnText}>Reconnect</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.btn, styles.btnRed]} onPress={() => navigation.goBack()}>
              <Text style={styles.btnText}>Stop Stream</Text>
            </TouchableOpacity>
          </View>
        </View>

      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#000000' },
  container: { flex: 1, backgroundColor: '#000000' },
  header: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerTitle: {
    flex: 1,
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '900',
  },
  headerClose: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 10,
  },
  playerWrap: { flex: 1, backgroundColor: '#000000' },
  player: { flex: 1, backgroundColor: '#000000' },
  streamingPill: {
    position: 'absolute',
    top: 14,
    left: 14,
    zIndex: 10,
    backgroundColor: 'rgba(0,0,0,0.75)',
    borderWidth: 1,
    borderColor: 'rgba(34,197,94,0.7)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  streamingText: {
    color: 'rgba(34,197,94,0.95)',
    fontSize: 11,
    fontWeight: '900',
  },
  footer: {
    backgroundColor: '#ffffff',
    paddingHorizontal: 12,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
  },
  footerLeft: { flex: 1, color: '#111827', fontSize: 12, fontWeight: '800' },
  footerRight: { flexDirection: 'row', alignItems: 'center' },
  btn: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 999, marginLeft: 10 },
  btnGreen: { backgroundColor: '#16a34a' },
  btnBlue: { backgroundColor: '#2563eb' },
  btnRed: { backgroundColor: '#dc2626' },
  btnText: { color: '#ffffff', fontSize: 12, fontWeight: '900' },
});

export default LiveViewScreen;
