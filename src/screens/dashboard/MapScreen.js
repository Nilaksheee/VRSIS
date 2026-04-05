import React, { useCallback, useEffect, useRef, useState,useMemo } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, Modal, Image, ScrollView, Alert, PermissionsAndroid, Platform, Animated, PanResponder, Vibration, Pressable } from 'react-native';
import { WebView } from 'react-native-webview';
import Icon from 'react-native-vector-icons/Ionicons';
import { useNavigation, DrawerActions } from '@react-navigation/native';
import { SafeAreaView } from "react-native-safe-area-context";
import { launchCamera } from 'react-native-image-picker';
import { useDispatch, useSelector } from 'react-redux';
import COLORS from '../../theme/colors';
import { getBlinkingCamerasApi, getCameraDataApi, getDeviceDataForTablesApi, getManualTransactionsApi, getRealtimeEventsApi, getStartEndPointsApi } from '../../api/home.api';
import { openEmergency } from '../../features/emergency/emergencySlice';
import { getGisData, setGisData } from '../../utils/storage';

const getAnyArray = (obj, keys) => {
  for (const k of keys) {
    const v = obj?.[k];
    if (Array.isArray(v)) return v;
  }
  return null;
};

const normalizeDeviceRow = (it) => {
  const code =
    it?.Code ??
    it?.code ??
    it?.VidsCameraCode ??
    it?.VidsCode ??
    it?.CameraCode ??
    it?.DeviceCode ??
    it?.deviceCode ??
    '';
  const name =
    it?.Name ??
    it?.name ??
    it?.VidsCameraName ??
    it?.VidsName ??
    it?.CameraName ??
    it?.DeviceName ??
    it?.deviceName ??
    '';
  const description =
    it?.Description ??
    it?.description ??
    it?.DeviceDescription ??
    it?.deviceDescription ??
    '';
  const chainage =
    it?.Chainage ??
    it?.chainage ??
    it?.ChainAge ??
    it?.chainAge ??
    it?.CH ??
    it?.ch ??
    it?.Chain ??
    it?.chain ??
    it?.Station ??
    it?.station ??
    description ??
    '';
  const typeIdRaw = it?.CameraType ?? it?.cameraType ?? it?.Type ?? it?.type ?? it?.DeviceTypeId ?? it?.deviceTypeId ?? null;
  const numericTypeId = Number(typeIdRaw);
  const typeCode = Number.isFinite(numericTypeId) ? numericTypeId : null;
  const ipAddress =
    it?.IpAddress ??
    it?.ipAddress ??
    it?.IPAddress ??
    it?.ip ??
    it?.CameraIpAddress ??
    it?.VidsCameraIpAddress ??
    '';
  const statusRaw = it?.Status ?? it?.status ?? it?.DeviceStatus ?? it?.deviceStatus ?? null;
  let status = '';
  if (typeof statusRaw === 'boolean') status = statusRaw ? 'Online' : 'Offline';
  else if (typeof statusRaw === 'number') status = statusRaw === 1 ? 'Online' : statusRaw === 0 ? 'Offline' : String(statusRaw);
  else status = (statusRaw ?? '').toString().trim();
  if (!status) {
    const hb = Number(it?.HeartBeatStatus ?? it?.heartBeatStatus);
    if (Number.isFinite(hb)) status = hb === 1 ? 'Online' : hb === 0 ? 'Offline' : String(hb);
  }
  if (!status) {
    const active = Number(it?.IsActive ?? it?.isActive);
    if (Number.isFinite(active)) status = active === 1 ? 'Online' : active === 0 ? 'Offline' : String(active);
  }
  if (!status) status = '-';

  return {
    code: (code ?? '').toString(),
    name: (name ?? '').toString(),
    description: (description ?? '').toString(),
    chainage: (chainage ?? '').toString(),
    typeCode,
    typeText:
      typeCode === 0 ? 'VIDS' :
      typeCode === 1 ? 'ATCC' :
      typeCode === 2 ? 'VASD' :
      typeCode === 3 ? 'PTZ' :
      ((it?.TypeName ?? it?.typeName ?? it?.DeviceTypeName ?? it?.deviceTypeName ?? typeIdRaw ?? '')?.toString() || ''),
    ipAddress: (ipAddress ?? '').toString(),
    status,
    raw: it,
  };
};

const extractTables = (res) => {
  const payload = res?.Data ?? res?.data ?? res;
  if (Array.isArray(payload)) return { cameras: payload, vms: [] };
  const camerasArr =
    getAnyArray(payload, ['Cameras', 'cameras', 'CameraTable', 'CameraData', 'CameraDevices', 'CameraList', 'CameraDeviceList']) ||
    getAnyArray(payload?.Data, ['Cameras', 'cameras', 'CameraTable', 'CameraData', 'CameraDevices', 'CameraList', 'CameraDeviceList']) ||
    [];
  const vmsArr =
    getAnyArray(payload, ['VMSDevices', 'VmsDevices', 'VMS', 'Vms', 'VmsList', 'VMSDeviceList']) ||
    getAnyArray(payload?.Data, ['VMSDevices', 'VmsDevices', 'VMS', 'Vms', 'VmsList', 'VMSDeviceList']) ||
    [];
  return { cameras: Array.isArray(camerasArr) ? camerasArr : [], vms: Array.isArray(vmsArr) ? vmsArr : [] };
};

const MapScreen = () => {
  const navigation = useNavigation();
  const dispatch = useDispatch();
  const lastIncident = useSelector((state) => state?.emergency?.lastIncident);
  const lastPriorityOneIncident = useSelector((state) => state?.emergency?.lastPriorityOneIncident);
  const incidentsQueue = useSelector((state) => state?.emergency?.incidentsQueue || []);
  const emergencyEventTypeIds = useSelector((state) => state?.emergency?.emergencyEventTypeIds || []);
  const currentIncident = useSelector((state) => state?.emergency?.incident);
  const blinkingCameras = useSelector((state) => state?.emergency?.blinkingCameras || []);
  const [loading, setLoading] = useState(true);
  const [points, setPoints] = useState(null);
  const [mapCameras, setMapCameras] = useState([]);
  const [liveCameras, setLiveCameras] = useState([]);
  const [liveVmsDevices, setLiveVmsDevices] = useState([]);
  const [liveLoading, setLiveLoading] = useState(false);
  const [lastLiveUpdatedAt, setLastLiveUpdatedAt] = useState(null);
  const [liveStatusFilter, setLiveStatusFilter] = useState('all');
  const [filterOptions, setFilterOptions] = useState([{ value: 'all', text: 'All Devices' }]);
  const [selectedFilter, setSelectedFilter] = useState('all');
  const [filterVisible, setFilterVisible] = useState(false);
  const [capturedUri, setCapturedUri] = useState('');
  const [photoVisible, setPhotoVisible] = useState(false);
  const [photoDevice, setPhotoDevice] = useState({ code: '', name: '' });
  const [error, setError] = useState(null);
  const liveIntervalRef = useRef(null);
  const blinkingIntervalRef = useRef(null);
  const manualTxIntervalRef = useRef(null);
  const webViewRef = useRef(null);
  const prevBlinkingCodesRef = useRef(new Set());
  const prevManualTxIdsRef = useRef(new Set());
  const firstBlinkRef = useRef(true);
  const firstManualTxRef = useRef(true);
  const [mapReady, setMapReady] = useState(false);
  const [blinkingItems, setBlinkingItems] = useState([]);
  const [manualTransactions, setManualTransactions] = useState([]);
  const [webViewKey, setWebViewKey] = useState(0);
  const lastGoodPointsRef = useRef(null);
  const lastGoodCamerasRef = useRef([]);

  const ambulancePos = useRef(new Animated.ValueXY({ x: 16, y: 84 })).current;
  const lastAmbulanceTapRef = useRef(0);
  const handleAmbulancePress = useCallback(() => {
    const isAccidentEvent = (raw, eventTypeId) => {
      const id = Number(
        eventTypeId ??
          raw?.EventTypeId ??
          raw?.eventTypeId ??
          raw?.EventId ??
          raw?.eventId ??
          null
      );
      if (Number.isFinite(id) && emergencyEventTypeIds.includes(id)) return true;
      const s = [
        raw?.AccidentType,
        raw?.accidentType,
        raw?.AccidentTypeName,
        raw?.accidentTypeName,
        raw?.EventTypeName,
        raw?.eventTypeName,
        raw?.EventLongName,
        raw?.eventLongName,
        raw?.EventShortName,
        raw?.eventShortName,
        raw?.EventName,
        raw?.eventName,
      ]
        .filter(Boolean)
        .map((v) => String(v).toLowerCase());
      if (s.some((v) => v.includes('accident'))) return true;
      return !!(raw?.AccidentType || raw?.AccidentTypeName || raw?.accidentType || raw?.accidentTypeName);
    };

    const isPriorityOne = (raw) => {
      const pick = (obj) => {
        const v =
          obj?.EventPriority ??
          obj?.eventPriority ??
          obj?.Priority ??
          obj?.priority ??
          obj?.PriorityName ??
          obj?.priorityName ??
          null;
        return v;
      };
      const pr = pick(raw);
      const num = Number(pr);
      if (Number.isFinite(num)) return num === 1;
      const s = (pr != null ? String(pr) : '').toLowerCase().trim();
      return (
        s === '1' ||
        s === 'p1' ||
        s === 'priority 1' ||
        s === 'priority-1' ||
        s === 'priority1' ||
        s.includes('priority 1') ||
        s.includes('p1')
      );
    };
    const buildWrap = (src) => {
      const raw = src?.raw || src;
      const payloadKey = (src?.key ?? '').toString().trim();
      const rawId = String(
        raw?.TransactionId ??
        raw?.transactionId ??
        raw?.IncidentId ??
        raw?.incidentId ??
        raw?.ID ??
        raw?.Id ??
        raw?.id ??
        ''
      );
      const eventTypeId = Number(
        src?.eventTypeId ??
        raw?.EventTypeId ??
        raw?.eventTypeId ??
        raw?.EventId ??
        raw?.eventId ??
        null
      );
      const key = payloadKey || (rawId ? `${rawId}_${eventTypeId || '0'}` : `p1acc_${Date.now()}`);
      return {
        key,
        eventTypeId,
        arrivedAt: src?.arrivedAt || Date.now(),
        raw,
        type: 'incident',
        isOverspeed: false,
        showAmbulanceOnly: true,
      };
    };

    if (lastPriorityOneIncident && lastPriorityOneIncident?.isOverspeed !== true) {
      const wrap = buildWrap(lastPriorityOneIncident);
      dispatch(openEmergency({ ...wrap, force: true }));
      return;
    }

    const all = []
      .concat((incidentsQueue || []))
      .concat(currentIncident ? [currentIncident] : [])
      .concat(lastIncident ? [lastIncident] : [])
      .concat(lastPriorityOneIncident ? [lastPriorityOneIncident] : []);
    const candidates = all
      .map(it => ({ it, raw: it?.raw || it }))
      .filter(x => {
        if (!x || !x.raw || x.it?.isOverspeed === true) return false;
        const eventTypeId = x.it?.eventTypeId ?? Number(x.raw?.EventTypeId ?? x.raw?.eventTypeId ?? x.raw?.EventId ?? x.raw?.eventId ?? null);
        if (!isAccidentEvent(x.raw, eventTypeId)) return false;
        const byRaw = isPriorityOne(x.raw);
        const byWrapPriority = Number(x.it?.priority) === 1;
        return byRaw || byWrapPriority;
      });
    candidates.sort((a, b) => {
      const at = Number(a.it?.arrivedAt || a.it?.openedAt || 0);
      const bt = Number(b.it?.arrivedAt || b.it?.openedAt || 0);
      return bt - at;
    });
    const pick = candidates.length > 0
      ? candidates[0].it
      : (
        lastPriorityOneIncident &&
        lastPriorityOneIncident?.isOverspeed !== true &&
        isAccidentEvent(lastPriorityOneIncident?.raw || lastPriorityOneIncident, lastPriorityOneIncident?.eventTypeId)
          ? lastPriorityOneIncident
          : null
      );
    if (pick) {
      const wrap = buildWrap(pick);
      dispatch(openEmergency({ ...wrap, force: true }));
    }
  }, [incidentsQueue, currentIncident, lastIncident, lastPriorityOneIncident, dispatch, emergencyEventTypeIds]);

  const handleAmbulancePressSafe = useCallback(() => {
    const now = Date.now();
    if (now - lastAmbulanceTapRef.current < 700) return;
    lastAmbulanceTapRef.current = now;
    handleAmbulancePress();
  }, [handleAmbulancePress]);
  const ambulancePan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onStartShouldSetPanResponderCapture: () => false,
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 8 || Math.abs(g.dy) > 8,
      onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) > 8 || Math.abs(g.dy) > 8,
      onPanResponderGrant: () => {
        ambulancePos.setOffset(ambulancePos.__getValue());
        ambulancePos.setValue({ x: 0, y: 0 });
      },
      onPanResponderMove: Animated.event([null, { dx: ambulancePos.x, dy: ambulancePos.y }], { useNativeDriver: false }),
      onPanResponderRelease: (_, g) => {
        ambulancePos.flattenOffset();
        return;
      },
      onPanResponderTerminate: () => {
        ambulancePos.flattenOffset();
      },
    })
  ).current;

  const getBundledIconCandidates = (assetModule) => {
    const resolved = Image.resolveAssetSource(assetModule);
    const uri = resolved?.uri;
    const isAndroid = Platform.OS === 'android';
    if (!isAndroid) return uri ? [uri] : [];

    const out = [];
    if (uri) out.push(uri);

    const androidPkg = 'com.atmsfe';
    const pack = resolved && resolved.__packager_asset;
    const type = (pack && pack.type) ? String(pack.type) : '';
    const ext = type ? `.${type}` : '';
    const name = (pack && pack.name) ? String(pack.name) : '';
    const loc = (pack && pack.httpServerLocation) ? String(pack.httpServerLocation) : '';
    const full = [loc, name].filter(Boolean).join('/');
    const toResName = (s) => String(s || '')
      .toLowerCase()
      .replace(/^[\\/]+/, '')
      .replace(/[^a-z0-9]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_+|_+$/g, '');

    const resFull = toResName(full);
    const resBase = toResName(name);
    if (resFull) {
      out.push(`file:///android_res/drawable/${resFull}${ext}`);
      out.push(`file:///android_res/drawable/${resFull}`);
      out.push(`file:///android_res/mipmap/${resFull}${ext}`);
      out.push(`file:///android_res/mipmap/${resFull}`);
      out.push(`android.resource://${androidPkg}/drawable/${resFull}`);
      out.push(`android.resource://${androidPkg}/mipmap/${resFull}`);
    }
    if (resBase && resBase !== resFull) {
      out.push(`file:///android_res/drawable/${resBase}${ext}`);
      out.push(`file:///android_res/drawable/${resBase}`);
      out.push(`file:///android_res/mipmap/${resBase}${ext}`);
      out.push(`file:///android_res/mipmap/${resBase}`);
      out.push(`android.resource://${androidPkg}/drawable/${resBase}`);
      out.push(`android.resource://${androidPkg}/mipmap/${resBase}`);
    }

    const uniq = [];
    const seen = new Set();
    for (const u of out) {
      const s = String(u || '').trim();
      if (!s || seen.has(s)) continue;
      seen.add(s);
      uniq.push(s);
    }
    return uniq;
  };

  const preferAndroidAssetIcons = (fileName, candidates) => {
    const list = Array.isArray(candidates) ? candidates : (candidates ? [candidates] : []);
    if (Platform.OS !== 'android') return list;
    const first = `file:///android_asset/icons/${String(fileName || '').trim()}`;
    const out = [];
    const seen = new Set();
    for (const u of [first, ...list]) {
      const s = String(u || '').trim();
      if (!s || seen.has(s)) continue;
      seen.add(s);
      out.push(s);
    }
    return out;
  };

  const startIconUrl = preferAndroidAssetIcons('start_1.png', getBundledIconCandidates(require('../../assets/icons/start_1.png')));
  const endIconUrl = preferAndroidAssetIcons('finish.png', getBundledIconCandidates(require('../../assets/icons/finish.png')));
  const cameraIconUrl = preferAndroidAssetIcons('cctv.png', getBundledIconCandidates(require('../../assets/icons/cctv.png')));
  const cctvCameraIconUrl = preferAndroidAssetIcons('cctv-camera.png', getBundledIconCandidates(require('../../assets/icons/cctv-camera.png')));
  const cameraOnlineIconUrl = preferAndroidAssetIcons('camera_connect.png', getBundledIconCandidates(require('../../assets/icons/camera_connect.png')));
  const cameraOfflineIconUrl = preferAndroidAssetIcons('camera_disconnect.png', getBundledIconCandidates(require('../../assets/icons/camera_disconnect.png')));
  const ptzOnlineIconUrl = preferAndroidAssetIcons('ptz_connect.png', getBundledIconCandidates(require('../../assets/icons/ptz_connect.png')));
  const ptzOfflineIconUrl = preferAndroidAssetIcons('ptz_disconnect.png', getBundledIconCandidates(require('../../assets/icons/ptz_disconnect.png')));
  const vmsOnlineIconUrl = preferAndroidAssetIcons('vms_connect.png', getBundledIconCandidates(require('../../assets/icons/vms_connect.png')));
  const vmsOfflineIconUrl = preferAndroidAssetIcons('vms_disconnect.png', getBundledIconCandidates(require('../../assets/icons/vms_disconnect.png')));
  const arrowIconUrl = preferAndroidAssetIcons('player.png', getBundledIconCandidates(require('../../assets/icons/player.png')));
  const playerIconUrl = preferAndroidAssetIcons('player.png', getBundledIconCandidates(require('../../assets/icons/player.png')));

  const withTimeout = useCallback((promise, ms) => {
    let timeoutId;
    const timeoutPromise = new Promise((_, reject) => {
      timeoutId = setTimeout(() => reject(new Error('Request timed out')), ms);
    });
    return Promise.race([promise, timeoutPromise]).finally(() => clearTimeout(timeoutId));
  }, []);

  const fetchMapData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      // 1. Check persistence first on refresh if it's the first time
      if (!lastGoodPointsRef.current) {
        const stored = await getGisData();
        if (stored) {
          if (stored.points) {
            setPoints(stored.points);
            lastGoodPointsRef.current = stored.points;
          }
          if (Array.isArray(stored.mapCameras)) {
            setMapCameras(stored.mapCameras);
            lastGoodCamerasRef.current = stored.mapCameras;
          } else if (Array.isArray(stored.cameras)) {
            setMapCameras(stored.cameras);
            lastGoodCamerasRef.current = stored.cameras;
          }
          if (Array.isArray(stored.liveCameras)) {
            setLiveCameras(stored.liveCameras);
          }
          if (Array.isArray(stored.liveVmsDevices)) {
            setLiveVmsDevices(stored.liveVmsDevices);
          }
          if (stored.lastLiveUpdatedAt) {
            setLastLiveUpdatedAt(new Date(stored.lastLiveUpdatedAt));
          }
          // Stop full-screen loading if we have cached data to show
          if (stored.points || (Array.isArray(stored.mapCameras) && stored.mapCameras.length > 0) || (Array.isArray(stored.liveCameras) && stored.liveCameras.length > 0)) {
            setLoading(false);
          }
        }
      }

      // 2. Fetch from API
      const [pSet, cSet] = await Promise.allSettled([
        withTimeout(getStartEndPointsApi(), 15000),
        withTimeout(getCameraDataApi(), 15000),
      ]);
      const pointsRes = pSet.status === 'fulfilled' ? pSet.value : null;
      const camerasRes = cSet.status === 'fulfilled' ? cSet.value : null;

      const extractPoints = (res) => {
        const r = res ?? {};
        const data = r?.Data ?? r?.data ?? r;
        const sp =
          data?.StartPoint ?? data?.startPoint ??
          r?.StartPoint ?? r?.startPoint ?? null;
        const ep =
          data?.EndPoint ?? data?.endPoint ??
          r?.EndPoint ?? r?.endPoint ?? null;
        if (sp && ep) return { StartPoint: String(sp), EndPoint: String(ep) };
        return null;
      };
      const pts = extractPoints(pointsRes);
      let nextPoints = pts;

      const cameraList = camerasRes?.Data || [];
      const currentGis = await getGisData() || {};
      
      if (Array.isArray(cameraList) && cameraList.length > 0) {
        setMapCameras(cameraList);
        if (!nextPoints) {
          // Derive rough start/end from camera coordinates as a fallback
          const cams = normalizeCameras(cameraList).filter(c => typeof c.lat === 'number' && typeof c.lng === 'number');
          if (cams.length > 0) {
            const lats = cams.map(c => c.lat);
            const lngs = cams.map(c => c.lng);
            const minLat = Math.min(...lats), maxLat = Math.max(...lats);
            const minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
            nextPoints = {
              StartPoint: `${minLat}, ${minLng}`,
              EndPoint: `${maxLat}, ${maxLng}`,
            };
          }
        }
      } else {
        // If API fails but we have last good, keep last good
        if (lastGoodCamerasRef.current?.length > 0) {
          setMapCameras(lastGoodCamerasRef.current);
        } else if (Array.isArray(currentGis.mapCameras)) {
          setMapCameras(currentGis.mapCameras);
        } else {
          setMapCameras([]);
        }
      }

      setPoints(nextPoints || lastGoodPointsRef.current || currentGis.points || null);
      
      // Update persistence if we got valid data
      if (nextPoints || (Array.isArray(cameraList) && cameraList.length > 0)) {
        if (nextPoints) lastGoodPointsRef.current = nextPoints;
        if (Array.isArray(cameraList) && cameraList.length > 0) lastGoodCamerasRef.current = cameraList;
        
        await setGisData({
          ...currentGis,
          points: lastGoodPointsRef.current,
          mapCameras: lastGoodCamerasRef.current,
          cameras: lastGoodCamerasRef.current // backward compatibility
        });
      }

      if (!pts && (!Array.isArray(cameraList) || cameraList.length === 0)) {
        if (lastGoodPointsRef.current || (lastGoodCamerasRef.current && lastGoodCamerasRef.current.length > 0)) {
          if (!nextPoints && lastGoodPointsRef.current) setPoints(lastGoodPointsRef.current);
        } else {
          setError(pointsRes?.Message || "Failed to fetch GIS points. Please check your internet connection.");
        }
      }

      const baseOptions = [
        { value: 'all', text: 'All Devices' },
        { value: '0', text: 'VIDS ' },
        { value: '1', text: 'ATCC ' },
        { value: '2', text: 'VASD ' },
        { value: '3', text: 'PTZ ' },
      ];
      setFilterOptions(baseOptions);
      setSelectedFilter((prev) => (baseOptions.some((o) => o.value === prev) ? prev : 'all'));
    } catch (err) {
      if (!lastGoodPointsRef.current) {
        setError(err?.message || 'Something went wrong while fetching map data');
      }
    } finally {
      setLoading(false);
    }
  }, [normalizeCameras, withTimeout]);

  useEffect(() => {
    fetchMapData();
  }, [fetchMapData]);

  const hasHydratedLiveRef = useRef(false);

  const fetchLiveTables = useCallback(async () => {
    try {
      setLiveLoading(true);

      // 1. Try to load from persistence first if not already hydrated
      if (!hasHydratedLiveRef.current) {
        const stored = await getGisData();
        if (stored) {
          if (Array.isArray(stored.liveCameras)) setLiveCameras(stored.liveCameras);
          if (Array.isArray(stored.liveVmsDevices)) setLiveVmsDevices(stored.liveVmsDevices);
          if (stored.lastLiveUpdatedAt) setLastLiveUpdatedAt(new Date(stored.lastLiveUpdatedAt));
          if (Array.isArray(stored.liveCameras) && stored.liveCameras.length > 0) setLoading(false);
        }
        hasHydratedLiveRef.current = true;
      }

      // Use a shorter timeout for live tables to prevent hanging
      const res = await withTimeout(getDeviceDataForTablesApi(), 8000); 
      
      if (res && typeof res === 'object') {
        const { cameras: camArr, vms: vmsArr } = extractTables(res);
        const camRows = (Array.isArray(camArr) ? camArr : []).map(normalizeDeviceRow);
        const vmsRows = (Array.isArray(vmsArr) ? vmsArr : []).map(normalizeDeviceRow);
        
        setLiveCameras(camRows);
        setLiveVmsDevices(vmsRows);
        
        const allForMap = [
          ...(Array.isArray(camArr) ? camArr : []),
          ...(Array.isArray(vmsArr) ? vmsArr : []),
        ];
        setMapCameras(allForMap);
        
        const now = new Date();
        setLastLiveUpdatedAt(now);

        // Save to persistence
        const currentGis = await getGisData() || {};
        await setGisData({
          ...currentGis,
          liveCameras: camRows,
          liveVmsDevices: vmsRows,
          lastLiveUpdatedAt: now.toISOString(),
          mapCameras: allForMap
        });
      }
    } catch (e) {
      console.log('Error fetching live tables (likely timeout):', e.message);
      // On error, try to restore from storage one more time to be sure
      if (liveCameras.length === 0) {
        const stored = await getGisData();
        if (stored && Array.isArray(stored.liveCameras)) {
          setLiveCameras(stored.liveCameras);
          setLiveVmsDevices(stored.liveVmsDevices || []);
          if (stored.lastLiveUpdatedAt) setLastLiveUpdatedAt(new Date(stored.lastLiveUpdatedAt));
        }
      }
    } finally {
      setLiveLoading(false);
      setLoading(false); // Always ensure main loader is gone
    }
  }, [withTimeout, liveCameras.length]);

  useEffect(() => {
    fetchLiveTables();
    if (liveIntervalRef.current) clearInterval(liveIntervalRef.current);
    liveIntervalRef.current = setInterval(() => {
      fetchLiveTables();
    }, 50000);
    return () => {
      if (liveIntervalRef.current) clearInterval(liveIntervalRef.current);
    };
  }, [fetchLiveTables]);

  const fetchBlinkingCameras = useCallback(async () => {
    try {
      const res = await getBlinkingCamerasApi();
      const payload = res?.Data ?? res?.data ?? res;
      const blinkArr = payload?.BlinkingCameras ?? payload?.blinkingCameras ?? [];
      const detailsArr = payload?.BlinkingCamerasDetails ?? payload?.blinkingCamerasDetails ?? [];

      const byCode = new Map();
      const normalizeColor = (v) => {
        const s = (v ?? '').toString().trim().toLowerCase();
        if (!s) return null;
        if (s.includes('yellow') || s.includes('amber')) return 'yellow';
        if (s.includes('red')) return 'red';
        if (s === '2') return 'yellow';
        if (s === '1') return 'red';
        return null;
      };
      const setEntry = (code, color) => {
        const c = (code ?? '').toString().trim();
        if (!c) return;
        const col = normalizeColor(color) || byCode.get(c) || 'red';
        byCode.set(c, col);
      };
      const getCode = (it) =>
        it?.Code ?? it?.code ?? it?.CameraCode ?? it?.cameraCode ?? it?.DeviceCode ?? it?.deviceCode ?? '';
      const pickColor = (it) =>
        it?.Color ??
        it?.color ??
        it?.BlinkColor ??
        it?.blinkColor ??
        it?.BackgroundColor ??
        it?.backgroundColor ??
        it?.AlertColor ??
        it?.alertColor ??
        it?.SeverityColor ??
        it?.severityColor ??
        it?.StatusColor ??
        it?.statusColor ??
        null;

      const pushCode = (v) => {
        const c = (v ?? '').toString().trim();
        if (!c) return;
        setEntry(c, null);
      };

      if (Array.isArray(blinkArr)) {
        for (const it of blinkArr) {
          if (it && typeof it === 'object') {
            setEntry(getCode(it), pickColor(it));
          } else {
            pushCode(it);
          }
        }
      }

      if (Array.isArray(detailsArr)) {
        for (const it of detailsArr) {
          if (!it || typeof it !== 'object') continue;
          setEntry(getCode(it), pickColor(it));
        }
      }

      const items = Array.from(byCode.entries()).map(([code, color]) => ({ code, color }));
      setBlinkingItems(items);

      let hasNew = false;
      for (const it of items) {
        if (!it.code || prevBlinkingCodesRef.current.has(it.code)) continue;
        hasNew = true;
        prevBlinkingCodesRef.current.add(it.code);
      }

      if (hasNew && !firstBlinkRef.current) {
        try {
          if (Platform.OS === 'android') {
            Vibration.vibrate([0, 300, 150, 300], false);
          } else {
            Vibration.vibrate();
          }
        } catch (e) {
        }
      }
      firstBlinkRef.current = false;
    } catch (e) {
    }
  }, []);

  useEffect(() => {
    fetchBlinkingCameras();
    if (blinkingIntervalRef.current) clearInterval(blinkingIntervalRef.current);
    blinkingIntervalRef.current = setInterval(() => {
      fetchBlinkingCameras();
    }, 5000);
    return () => {
      if (blinkingIntervalRef.current) clearInterval(blinkingIntervalRef.current);
    };
  }, [fetchBlinkingCameras]);

  const fetchManualTransactions = useCallback(async () => {
    try {
      const res = await getManualTransactionsApi();
      const payload = res?.Data ?? res?.data ?? res;
      const arr = Array.isArray(payload) ? payload : [];

      const formatId = (v) => {
        if (v == null) return null;
        if (typeof v === 'number' && Number.isFinite(v)) {
          try {
            return new Intl.NumberFormat('en-US', {
              useGrouping: false,
              maximumFractionDigits: 0,
            }).format(v);
          } catch (e) {
            return String(v);
          }
        }
        return String(v);
      };

      const parseLatLngFromString = (v) => {
        if (v == null) return null;
        const s = String(v).replace(/\r|\n/g, '').trim();
        if (!s) return null;
        const parts = s.split(',').map((p) => p.trim()).filter(Boolean);
        if (parts.length < 2) return null;
        const a = parseFloat(parts[0]);
        const b = parseFloat(parts[1]);
        if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
        if (Math.abs(a) > 90 || Math.abs(b) > 180) return null;
        return { lat: a, lng: b };
      };

      const mapped = arr
        .map((it) => {
          const auditedGeocode = it?.AuditedGeocode ?? it?.auditedGeocode ?? it?.GeoCode ?? it?.geoCode ?? '';
          const coords = parseLatLngFromString(auditedGeocode);
          if (!coords) return null;
          return {
            id: formatId(it?.ID ?? it?.Id ?? it?.id ?? null),
            transactionId: formatId(it?.TransactionId ?? it?.transactionId ?? it?.TransactionID ?? it?.transactionID ?? null),
            directionId: it?.DirectionId ?? it?.directionId ?? null,
            eventTypeId: it?.EventTypeId ?? it?.eventTypeId ?? null,
            captureDateTime: it?.CaptureDateTime ?? it?.captureDateTime ?? '',
            updateDateTime: it?.UpdateDateTime ?? it?.updateDateTime ?? '',
            auditBy: it?.AuditBy ?? it?.auditBy ?? '',
            lpNumber: it?.LPNumber ?? it?.lpNumber ?? '',
            vehicleType: it?.VehicleType ?? it?.vehicleType ?? '',
            vehicleSpeed: it?.VehicleSpeed ?? it?.vehicleSpeed ?? '',
            vidsId: it?.VidsId ?? it?.vidsId ?? '',
            laneId: it?.LaneId ?? it?.laneId ?? '',
            connectionStatus: it?.ConnectionStatus ?? it?.connectionStatus ?? '',
            auditedGeocode,
            isManualEdited: it?.IsManualEdited ?? it?.isManualEdited ?? '',
            lat: coords.lat,
            lng: coords.lng,
            raw: it,
          };
        })
        .filter(Boolean);

      const toMillis = (v) => {
        const t = Date.parse(String(v ?? ''));
        return Number.isFinite(t) ? t : 0;
      };

      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);
      const todayEnd = new Date(todayStart);
      todayEnd.setDate(todayEnd.getDate() + 1);
      const isToday = (it) => {
        const t = toMillis(it?.updateDateTime) || toMillis(it?.captureDateTime);
        if (!t) return false;
        return t >= todayStart.getTime() && t < todayEnd.getTime();
      };

      const sorted = mapped
        .slice()
        .filter(isToday)
        .sort((a, b) => {
          const at = toMillis(a?.updateDateTime) || toMillis(a?.captureDateTime);
          const bt = toMillis(b?.updateDateTime) || toMillis(b?.captureDateTime);
          return bt - at;
        });

      setManualTransactions(sorted);

      let hasNew = false;
      for (const it of sorted) {
        if (!it.id || prevManualTxIdsRef.current.has(it.id)) continue;
        hasNew = true;
        prevManualTxIdsRef.current.add(it.id);
      }

      if (hasNew && !firstManualTxRef.current) {
        try {
          if (Platform.OS === 'android') {
            Vibration.vibrate([0, 300, 150, 300], false);
          } else {
            Vibration.vibrate();
          }
        } catch (e) {
        }
      }
      firstManualTxRef.current = false;
    } catch (e) {
    }
  }, []);

  useEffect(() => {
    fetchManualTransactions();
    if (manualTxIntervalRef.current) clearInterval(manualTxIntervalRef.current);
    manualTxIntervalRef.current = setInterval(() => {
      fetchManualTransactions();
    }, 10000);
    return () => {
      if (manualTxIntervalRef.current) clearInterval(manualTxIntervalRef.current);
    };
  }, [fetchManualTransactions]);

  const sanitizeCameraData = useCallback((obj) => {
    if (!obj || typeof obj !== 'object') return {};
    const out = {};
    const keys = Object.keys(obj);
    for (const key of keys) {
      const v = obj[key];
      const lowerKey = key.toLowerCase();
      if (lowerKey.includes('base64') || lowerKey.includes('image') || lowerKey.includes('photo')) continue;
      if (v == null) continue;
      if (typeof v === 'string') {
        out[key] = v;
        continue;
      }
      if (typeof v === 'number' || typeof v === 'boolean') {
        out[key] = v;
        continue;
      }
      try {
        const s = JSON.stringify(v);
        out[key] = s;
      } catch (e) {
        out[key] = String(v);
      }
    }
    return out;
  }, []);

  const getTypeCodeFromFilter = (value) => {
    if (value == null) return null;
    const v = String(value).trim().toLowerCase();
    if (v === '' || v === 'all') return null;
    if (v === '0' || v === 'vids') return 0;
    if (v === '1' || v === 'atcc') return 1;
    if (v === '2' || v === 'vasd') return 2;
    if (v === '3' || v === 'ptz') return 3;
    return null;
  };

  const normalizeCameras = useCallback((items) => {
    if (!Array.isArray(items)) return [];
    return items
      .map((it) => {
        const parseLatLngFromString = (v) => {
          if (v == null) return null;
          const s = String(v).trim();
          if (!s) return null;
          const parts = s.split(',').map((p) => p.trim()).filter(Boolean);
          if (parts.length < 2) return null;
          let a = parseFloat(parts[0]);
          let b = parseFloat(parts[1]);
          if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
          if (Math.abs(a) > 90 && Math.abs(b) <= 90) {
            const tmp = a;
            a = b;
            b = tmp;
          }
          if (Math.abs(a) > 90 || Math.abs(b) > 180) return null;
          return { lat: a, lng: b };
        };

        const id = it?.Id ?? it?.id ?? null;
        const name = it?.Name ?? it?.name ?? "Camera";
        const code = it?.Code ?? it?.code ?? '';
        const description =
          it?.Description ??
          it?.description ??
          it?.DeviceDesc ??
          it?.deviceDesc ??
          it?.DeviceDescription ??
          it?.deviceDescription ??
          '';
        const ipAddress =
          it?.IPAddress ??
          it?.IpAddress ??
          it?.ipAddress ??
          it?.IP ??
          it?.ip ??
          it?.DeviceIP ??
          it?.deviceIP ??
          '';
        let lat = Number(
          it?.Latitude ??
          it?.latitude ??
          it?.Lat ??
          it?.lat ??
          it?.Lattitude ??
          it?.lattitude ??
          it?.LAT ??
          it?.GpsLat ??
          it?.gpsLat ??
          it?.GPSLat ??
          it?.location?.lat ??
          it?.Location?.lat ??
          it?.Location?.Lat ??
          it?.Location?.Latitude ??
          it?.location?.Latitude
        );
        let lng = Number(
          it?.Longitude ??
          it?.longitude ??
          it?.Lng ??
          it?.lng ??
          it?.Long ??
          it?.long ??
          it?.Longtitude ??
          it?.longtitude ??
          it?.LON ??
          it?.GpsLng ??
          it?.gpsLng ??
          it?.GPSLng ??
          it?.location?.lng ??
          it?.Location?.lng ??
          it?.Location?.Lng ??
          it?.Location?.Longitude ??
          it?.location?.Longitude
        );
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
          const tryStrings = [
            it?.GeoCode, it?.geoCode, it?.Geocode, it?.geocode,
            it?.Coordinates, it?.coordinates,
            it?.Coordinate, it?.coordinate,
            it?.LatLong, it?.latLong,
            it?.LatLng, it?.latLng,
            it?.Location, it?.location,
            it?.GpsLocation, it?.gpsLocation,
          ];
          for (const v of tryStrings) {
            const parsed = parseLatLngFromString(v);
            if (parsed) {
              lat = parsed.lat;
              lng = parsed.lng;
              break;
            }
          }
        }
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
        const typeRaw =
          it?.CameraType ??
          it?.cameraType ??
          it?.Type ??
          it?.type ??
          it?.DeviceType ??
          it?.deviceType ??
          it?.DeviceTypeName ??
          it?.deviceTypeName ??
          '';
        const typeIdRaw =
          it?.CameraType ??
          it?.cameraType ??
          it?.CameraTypeId ??
          it?.CameraTypeID ??
          it?.cameraTypeId ??
          it?.cameraTypeID ??
          it?.DeviceTypeId ??
          it?.DeviceTypeID ??
          it?.deviceTypeId ??
          it?.deviceTypeID ??
          it?.Type ??
          it?.type ??
          null;
        const numericTypeId = Number(typeIdRaw);
        let typeCode = Number.isFinite(numericTypeId) ? numericTypeId : null;
        if (typeCode == null) {
          const t = typeRaw.toString().toLowerCase();
          if (t.includes('vids')) typeCode = 0;
          else if (t.includes('atcc')) typeCode = 1;
          else if (t.includes('vasd')) typeCode = 2;
          else if (t.includes('ptz')) typeCode = 3;
        }
        const typeTextRaw =
          it?.Camerame ??
          it?.typeNaTypeName ??
          it?.cameraTypeName ??
          it?.TypeName ??
          it?.DeviceTypeName ??
          it?.deviceTypeName ??
          it?.DeviceType ??
          it?.deviceType ??
          it?.CameraType ??
          it?.cameraType ??
          it?.Type ??
          it?.type ??
          '';
        const typeText = (typeTextRaw ?? '').toString().trim() || (typeCode === 0 ? 'VIDS' : typeCode === 1 ? 'ATCC' : typeCode === 2 ? 'VASD' : typeCode === 3 ? 'PTZ' : '');
        const deviceTypeName = (it?.DeviceTypeName ?? it?.deviceTypeName ?? it?.DeviceType ?? it?.deviceType ?? '').toString().trim();
        const cameraTypeName = (it?.CameraTypeName ?? it?.cameraTypeName ?? it?.CameraType ?? it?.cameraType ?? '').toString().trim();
        const normalizeStreamUrl = (v) => {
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
        };
        const pickStreamUrl = (obj) => {
          if (!obj || typeof obj !== 'object') return '';
          const direct =
            obj?.StreamUrl ??
            obj?.streamUrl ??
            obj?.StreamURL ??
            obj?.streamURL ??
            obj?.LiveStreamUrl ??
            obj?.liveStreamUrl ??
            obj?.LiveURL ??
            obj?.liveURL ??
            obj?.RtspUrl ??
            obj?.rtspUrl ??
            obj?.RTSPUrl ??
            obj?.RTSPURL ??
            obj?.HlsUrl ??
            obj?.hlsUrl ??
            obj?.HLSUrl ??
            obj?.HLSURL ??
            obj?.M3u8Url ??
            obj?.m3u8Url ??
            obj?.Url ??
            obj?.url ??
            '';
          const directNorm = normalizeStreamUrl(direct);
          if (directNorm) return directNorm;

          const keys = Object.keys(obj);
          for (const key of keys) {
            const lk = key.toLowerCase();
            if (!(lk.includes('url') || lk.includes('stream') || lk.includes('rtsp') || lk.includes('hls') || lk.includes('m3u8'))) continue;
            const val = obj[key];
            const norm = normalizeStreamUrl(val);
            if (norm) return norm;
          }
          return '';
        };
        const streamUrl = pickStreamUrl(it);

        const statusRaw = it?.Status ?? it?.status ?? it?.DeviceStatus ?? it?.deviceStatus ?? null;
        let status = '';
        if (typeof statusRaw === 'boolean') status = statusRaw ? 'Online' : 'Offline';
        else if (typeof statusRaw === 'number') status = statusRaw === 1 ? 'Online' : statusRaw === 0 ? 'Offline' : String(statusRaw);
        else status = (statusRaw ?? '').toString().trim();
        if (!status) {
          const hb = Number(it?.HeartBeatStatus ?? it?.heartBeatStatus);
          if (Number.isFinite(hb)) status = hb === 1 ? 'Online' : hb === 0 ? 'Offline' : String(hb);
        }
        if (!status) {
          const active = Number(it?.IsActive ?? it?.isActive);
          if (Number.isFinite(active)) status = active === 1 ? 'Online' : active === 0 ? 'Offline' : String(active);
        }
        if (!status) status = '-';

        return {
          id,
          name,
          code,
          description,
          ipAddress,
          lat,
          lng,
          type: typeRaw.toString().toLowerCase(),
          typeCode,
          typeText,
          deviceTypeName,
          cameraTypeName,
          status,
          streamUrl: (streamUrl ?? '').toString(),
          raw: sanitizeCameraData(it),
        };
      })
      .filter(Boolean);
  }, [sanitizeCameraData]);

  const parseCoords = (coordStr) => {
    if (!coordStr) return null;
    const parts = String(coordStr).replace(/\s+/g, '').split(',');
    return {
      lat: parseFloat(parts[0]),
      lng: parseFloat(parts[1]),
    };
  };

  const startCoords = points ? parseCoords(points.StartPoint) : null;
  const endCoords = points ? parseCoords(points.EndPoint) : null;
  const normalizedCameras = normalizeCameras(mapCameras);
  const selectedTypeCode = getTypeCodeFromFilter(selectedFilter);
  const cameraPoints =
    selectedTypeCode == null
      ? normalizedCameras
      : normalizedCameras.filter((c) => c.typeCode === selectedTypeCode);
  const visibleLiveCameras =
    selectedTypeCode == null
      ? liveCameras
      : liveCameras.filter((c) => c.typeCode === selectedTypeCode);
  const visibleLiveVms =
    selectedTypeCode == null
      ? liveVmsDevices
      : liveVmsDevices.filter((c) => c.typeCode === selectedTypeCode);

  const updatedText = lastLiveUpdatedAt ? lastLiveUpdatedAt.toLocaleTimeString() : '—';
  const getStatusKind = (status) => {
    const s = (status ?? '').toString().toLowerCase();
    if (s === '1' || s === 'true') return 'online';
    if (s === '0' || s === 'false') return 'offline';
    if (s.includes('on')) return 'online';
    if (s.includes('off')) return 'offline';
    if (s.includes('inactive')) return 'offline';
    return 'unknown';
  };
  const applyStatusFilter = (rows) => {
    if (liveStatusFilter === 'all') return rows;
    return (rows || []).filter((r) => getStatusKind(r?.status) === liveStatusFilter);
  };
  const countStatus = (rows) => {
    const out = { total: 0, online: 0, offline: 0 };
    for (const r of rows || []) {
      out.total += 1;
      const k = getStatusKind(r?.status);
      if (k === 'online') out.online += 1;
      if (k === 'offline') out.offline += 1;
    }
    return out;
  };
  const cameraCounts = countStatus(visibleLiveCameras);
  const vmsCounts = countStatus(visibleLiveVms);
  const filteredLiveCameras = applyStatusFilter(visibleLiveCameras);
  const filteredLiveVms = applyStatusFilter(visibleLiveVms);
  const filteredCameraPoints = applyStatusFilter(cameraPoints);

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
      if (uri) {
        setCapturedUri(uri);
        setPhotoVisible(true);
      }
    } catch (e) {
      Alert.alert('Camera', 'Failed to open camera.');
    }
  }, [ensureCameraPermission]);

  const handleMapMessage = useCallback(async (event) => {
    try {
      const raw = event?.nativeEvent?.data;
      if (!raw) return;
      const msg = JSON.parse(raw);
      const type = (msg?.type ?? '').toString();
      if (!type) return;

      const openLiveView = async (url, device = {}) => {
        const u = (url ?? '').toString().trim();
        const code = (device?.code ?? '').toString().trim();
        const name = (device?.name ?? '').toString().trim();
        navigation.navigate('LiveView', { code, name, url: u });
      };

      if (type === 'open_ambulance') {
        const inc = msg?.incident || {};
        const raw = inc;
        const eventTypeId = Number(
          inc?.eventTypeId ??
          inc?.EventTypeId ??
          inc?.eventTypeID ??
          inc?.EventId ??
          inc?.eventId ??
          null
        );
        const pr = Number(
          raw?.EventPriority ??
          raw?.eventPriority ??
          raw?.Priority ??
          raw?.priority ??
          raw?.PriorityName ??
          raw?.priorityName ??
          null
        );
        const prText = (raw?.EventPriority ?? raw?.eventPriority ?? raw?.Priority ?? raw?.priority ?? raw?.PriorityName ?? raw?.priorityName ?? '')
          .toString()
          .toLowerCase()
          .trim();
        const isP1 = Number.isFinite(pr) ? pr === 1 : (prText === '1' || prText === 'p1' || prText.includes('priority 1') || prText.includes('p1'));
        const accidentText = [
          raw?.AccidentType,
          raw?.accidentType,
          raw?.AccidentTypeName,
          raw?.accidentTypeName,
          raw?.EventTypeName,
          raw?.eventTypeName,
          raw?.EventLongName,
          raw?.eventLongName,
          raw?.EventShortName,
          raw?.eventShortName,
          raw?.EventName,
          raw?.eventName,
        ]
          .filter(Boolean)
          .map((v) => String(v).toLowerCase());
        const byText = accidentText.some((v) => v.includes('accident')) || !!(raw?.AccidentType || raw?.AccidentTypeName || raw?.accidentType || raw?.accidentTypeName);
        const byId = Number.isFinite(eventTypeId) && emergencyEventTypeIds.includes(eventTypeId);
        const isAccident = byId || byText;
        if (!isP1 || !isAccident) return;

        dispatch(openEmergency({
          eventTypeId,
          raw,
          type: 'incident',
          isOverspeed: false,
          showAmbulanceOnly: true,
          force: true,
        }));
        return;
      }

      if (type === 'open_device_camera') {
        const code = (msg?.device?.code ?? '').toString().trim();
        const name = (msg?.device?.name ?? '').toString().trim();
        setPhotoDevice({ code, name });
        await openSystemCamera();
        return;
      }

      if (type === 'open_camera') {
        const code = (msg?.device?.code ?? '').toString().trim();
        const name = (msg?.device?.name ?? '').toString().trim();
        const url = (msg?.url ?? '').toString().trim();
        await openLiveView(url, { code, name });
        return;
      }

      if (type === 'play_stream') {
        await openLiveView(msg?.url, { code: '', name: 'Live Stream' });
        return;
      }
    } catch (e) {
    }
  }, [navigation, openSystemCamera, dispatch, emergencyEventTypeIds]);

  useEffect(() => {
    if (!mapReady) return;
    try {
      webViewRef.current?.postMessage(JSON.stringify({ type: 'cameras_update', cameras: filteredCameraPoints, filter: selectedFilter }));
    } catch (e) {
    }
  }, [mapReady, filteredCameraPoints, selectedFilter]);

  useEffect(() => {
    if (!mapReady) return;
    try {
      const apiItems = Array.isArray(blinkingItems) ? blinkingItems : [];
      const reduxItems = Array.isArray(blinkingCameras) ? blinkingCameras : [];
      
      const combined = [...apiItems];
      const seenCodes = new Set(apiItems.map(it => String(it.code || '').trim()));
      
      const now = Date.now();
      for (const it of reduxItems) {
        const c = String(it.code || '').trim();
        if (!c || seenCodes.has(c)) continue;
        if (it.expiresAt && it.expiresAt < now) continue;
        combined.push({ code: c, color: it.color || 'red' });
        seenCodes.add(c);
      }

      webViewRef.current?.postMessage(JSON.stringify({ type: 'blinking_update', items: combined }));
    } catch (e) {
    }
  }, [mapReady, blinkingItems, blinkingCameras]);

  useEffect(() => {
    if (!mapReady) return;
    try {
      webViewRef.current?.postMessage(JSON.stringify({ type: 'incidents_update', items: manualTransactions }));
    } catch (e) {
    }
  }, [mapReady, manualTransactions]);

  const mapHtml = useMemo(() => `
    <!DOCTYPE html>
    <html>
    <head>
      <title>Leaflet Map</title>
      <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=5.0, user-scalable=yes" />
      <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
      <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
      <style>
        body { margin: 0; padding: 0; }
        #map { height: 100vh; width: 100vw; }
        .leaflet-popup-content { margin: 0; max-width: 96vw; }
        .leaflet-popup-content-wrapper { padding: 0; border-radius: 14px; overflow: hidden; max-width: 96vw; }
        .leaflet-popup-close-button { display: none; }
        .deviceCard { width: 300px; max-height: 340px; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; background: #ffffff; display: flex; flex-direction: column; }
        .deviceHeader { background: linear-gradient(135deg, #5b21b6, ${COLORS.primary}); color: #ffffff; padding: 10px 12px; display: flex; align-items: flex-start; justify-content: space-between; }
        .deviceHeaderLeft { min-width: 0; }
        .deviceTitle { font-weight: 900; font-size: 14px; line-height: 1.2; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .deviceSub { margin-top: 2px; font-weight: 700; font-size: 12px; opacity: 0.92; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .deviceClose { border: none; background: rgba(255,255,255,0.15); color: #fff; width: 24px; height: 24px; border-radius: 12px; font-size: 16px; line-height: 24px; cursor: pointer; }
        .deviceBody { display: flex; flex-direction: column; flex: 1; min-height: 0; }
        .deviceRows { padding: 12px; overflow-y: auto; flex: 1; min-height: 0; }
        .deviceFooter { padding: 10px 12px 12px; border-top: 1px solid #eef2f7; background: #ffffff; }
        .row { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 6px 0; border-bottom: 1px solid #eef2f7; }
        .row:last-child { border-bottom: none; }
        .label { color: #6b7280; font-weight: 800; font-size: 12px; flex: 0 0 105px; }
        .value { color: #111827; font-weight: 700; font-size: 12px; text-align: right; flex: 1 1 auto; overflow-wrap: anywhere; }
        .statusWrap { display: inline-flex; align-items: center; gap: 8px; justify-content: flex-end; }
        .dot { width: 10px; height: 10px; border-radius: 5px; background: #6b7280; }
        .dot.online { background: #16a34a; }
        .dot.offline { background: #dc2626; }
        .playBtn { margin-top: 0; width: 100%; border: none; background: #16a34a; color: #ffffff; font-weight: 900; border-radius: 999px; padding: 10px 12px; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 8px; box-shadow: 0 6px 16px rgba(22, 163, 74, 0.28); }
        .playBtnText { font-size: 12px; letter-spacing: 0.2px; }
        .playBtnIcon { width: 18px; height: 18px; border-radius: 9px; background: rgba(255,255,255,0.22); display: inline-flex; align-items: center; justify-content: center; font-size: 11px; line-height: 18px; }
        .playBtn:active { opacity: 0.92; }
        .playBtn.disabled { background: #9ca3af; box-shadow: none; cursor: not-allowed; }
        .playBtn.disabled:active { opacity: 1; }
        .incidentCard { width: 360px; max-width: 96vw; max-height: 72vh; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; background: #fff7cc; display: flex; flex-direction: column; border: 1px solid rgba(17,24,39,0.18); box-shadow: 0 10px 22px rgba(0,0,0,0.18); border-radius: 12px; overflow: hidden; }
        .incidentHeader { background: #facc15; color: #111827; padding: 10px 12px; display: flex; align-items: center; justify-content: space-between; }
        .incidentTitle { font-weight: 900; font-size: 13px; letter-spacing: 0.2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .incidentClose { border: none; background: rgba(17,24,39,0.18); color: #111827; width: 22px; height: 22px; border-radius: 11px; font-size: 14px; line-height: 22px; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; }
        .incidentBody { display: flex; flex-direction: column; flex: 1; min-height: 0; }
        .incidentRows { padding: 10px 12px 12px; overflow-y: auto; flex: 1; min-height: 0; max-height: calc(72vh - 44px); }
        .incidentCard .row { border-bottom: 1px solid rgba(17,24,39,0.14); }
        .incidentCard .label { flex: 0 0 140px; font-size: 11px; font-weight: 900; color: rgba(17,24,39,0.78); }
        .incidentCard .value { font-size: 11px; font-weight: 900; color: #111827; }
        .incidentCard .value.tx { font-size: 12px; letter-spacing: 0.2px; }
        .incGrid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px 14px; }
        .incItem { min-width: 0; }
        .incItem.full { grid-column: 1 / -1; }
        .incLabel { color: rgba(17,24,39,0.8); font-weight: 900; font-size: 11px; margin-bottom: 2px; }
        .incValue { color: #111827; font-weight: 900; font-size: 11px; overflow-wrap: anywhere; }
        .incValue.tx { font-size: 12px; letter-spacing: 0.2px; }
        .incDivider { height: 1px; background: rgba(17,24,39,0.14); margin: 10px 0; }
        .leaflet-marker-icon { transition: transform 120ms ease, filter 120ms ease; }
        .markerSelected { transform: scale(1.65); filter: drop-shadow(0 10px 16px rgba(0,0,0,0.35)); }
        @keyframes blinkPulseBlue { 0%, 100% { opacity: 1; filter: drop-shadow(0 0 0 rgba(59,130,246,0)); box-shadow: 0 0 0 rgba(59,130,246,0); } 50% { opacity: 1; filter: drop-shadow(0 0 11px rgba(59,130,246,1)); box-shadow: 0 0 0 12px rgba(59,130,246,0.42); } }
        @keyframes blinkPulseRed { 0%, 100% { opacity: 1; filter: drop-shadow(0 0 0 rgba(239,68,68,0)); box-shadow: 0 0 0 rgba(239,68,68,0); } 50% { opacity: 1; filter: drop-shadow(0 0 10px rgba(239,68,68,0.95)); box-shadow: 0 0 0 10px rgba(239,68,68,0.38); } }
        @keyframes blinkPulseYellow { 0%, 100% { opacity: 1; filter: drop-shadow(0 0 0 rgba(234,179,8,0)); box-shadow: 0 0 0 rgba(234,179,8,0); } 50% { opacity: 1; filter: drop-shadow(0 0 11px rgba(234,179,8,1)); box-shadow: 0 0 0 12px rgba(234,179,8,0.42); } }
        .blinkBlue { animation: blinkPulseBlue 0.9s infinite; border-radius: 8px; background: rgba(59,130,246,0.18); }
        .blinkRed { animation: blinkPulseRed 0.9s infinite; border-radius: 8px; background: rgba(239,68,68,0.14); }
        .blinkYellow { animation: blinkPulseYellow 0.9s infinite; border-radius: 8px; background: rgba(234,179,8,0.22); }
      </style>
    </head>
    <body>
      <div id="map"></div>
      <script>
        const start = ${JSON.stringify(startCoords)};
        const end = ${JSON.stringify(endCoords)};
        
        const cameras = [];
        let startIconUrl = ${JSON.stringify(startIconUrl || [])};
        let endIconUrl = ${JSON.stringify(endIconUrl || [])};
        let cameraIconUrl = ${JSON.stringify(cameraIconUrl || [])};
        let cctvCameraIconUrl = ${JSON.stringify(cctvCameraIconUrl || [])};
        let cameraOnlineIconUrl = ${JSON.stringify(cameraOnlineIconUrl || [])};
        let cameraOfflineIconUrl = ${JSON.stringify(cameraOfflineIconUrl || [])};
        let ptzOnlineIconUrl = ${JSON.stringify(ptzOnlineIconUrl || [])};
        let ptzOfflineIconUrl = ${JSON.stringify(ptzOfflineIconUrl || [])};
        let vmsOnlineIconUrl = ${JSON.stringify(vmsOnlineIconUrl || [])};
        let vmsOfflineIconUrl = ${JSON.stringify(vmsOfflineIconUrl || [])};
        let arrowIconUrl = ${JSON.stringify(arrowIconUrl || [])};
        let playerIconUrl = ${JSON.stringify(playerIconUrl || [])};

        const isAndroid = /Android/i.test(navigator.userAgent || '');

        const centerLat = (start && typeof start.lat === 'number') ? start.lat : 16.7497;
        const centerLng = (start && typeof start.lng === 'number') ? start.lng : 78.8663;

        const map = L.map('map', {
          zoomControl: true,
          touchZoom: true,
          doubleClickZoom: true,
          scrollWheelZoom: true,
          boxZoom: true,
          keyboard: true,
        }).setView([centerLat, centerLng], 13);
        
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '&copy; OpenStreetMap contributors'
        }).addTo(map);

        const escapeHtml = (s) => String(s)
          .replaceAll('&', '&amp;')
          .replaceAll('<', '&lt;')
          .replaceAll('>', '&gt;')
          .replaceAll('"', '&quot;')
          .replaceAll("'", '&#039;');

        const escapeJs = (s) => String(s ?? '')
          .replaceAll('\\\\', '\\\\\\\\')
          .replaceAll("'", "\\\\'")
          .replaceAll('\\n', '\\\\n')
          .replaceAll('\\r', '\\\\r');

        const uniq = (arr) => {
          const out = [];
          const seen = new Set();
          for (const it of (arr || [])) {
            const v = String(it || '');
            if (!v || seen.has(v)) continue;
            seen.add(v);
            out.push(v);
          }
          return out;
        };

        const buildAssetCandidates = (u) => {
          if (Array.isArray(u)) {
            const all = [];
            for (const it of u) all.push(...buildAssetCandidates(it));
            return uniq(all);
          }

          const s = String(u || '').trim();
          if (!s) return [];
          const noQuery = s.split('?')[0];
          const list = [s];

          if (isAndroid && noQuery.startsWith('asset:/')) {
            const file = noQuery.slice('asset:/'.length).replace(/^[/]+/, '');
            if (file) {
              list.push('file:///android_asset/' + file);
              list.push('file:///android_asset/assets/' + file);

              const rawPath = file.replace(/[.][a-z0-9]+$/i, '');
              const resPathName = rawPath.toLowerCase().replace(/[^a-z0-9]/g, '_');
              if (resPathName) {
                list.push('file:///android_res/drawable/' + resPathName);
                list.push('file:///android_res/drawable/' + resPathName + '.png');
                list.push('file:///android_res/mipmap/' + resPathName);
                list.push('file:///android_res/mipmap/' + resPathName + '.png');
              }

              const base = file.split('/').pop() || file;
              const rawBase = base.replace(/[.][a-z0-9]+$/i, '');
              const resBaseName = rawBase.toLowerCase().replace(/[^a-z0-9]/g, '_');
              if (resBaseName) {
                list.push('file:///android_res/drawable/' + resBaseName);
                list.push('file:///android_res/drawable/' + resBaseName + '.png');
                list.push('file:///android_res/mipmap/' + resBaseName);
                list.push('file:///android_res/mipmap/' + resBaseName + '.png');
              }
            }
          }

          if (isAndroid && noQuery.startsWith('file:///android_res/')) {
            const noExt = noQuery.replace(/[.](png|webp|jpg|jpeg)$/i, '');
            if (noExt !== noQuery) list.push(noExt);
            list.push(noExt + '.png');
            list.push(noExt + '.webp');

            const m = new RegExp('^file:///android_res/(drawable|mipmap)/([^/]+)$', 'i').exec(noExt);
            if (m && m[1] && m[2]) {
              list.push('android.resource://com.atmsfe/' + m[1].toLowerCase() + '/' + m[2]);
            }
          }

          if (isAndroid && noQuery.startsWith('android.resource://')) {
            const m = new RegExp('^android[.]resource://([^/]+)/(drawable|mipmap)/([^/?#]+)$', 'i').exec(noQuery);
            if (m && m[1] && m[2] && m[3]) {
              const pkg = m[1];
              const dir = m[2].toLowerCase();
              const name = m[3];
              list.push('file:///android_res/' + dir + '/' + name);
              list.push('file:///android_res/' + dir + '/' + name + '.png');
              list.push('file:///android_res/' + dir + '/' + name + '.webp');
            }
          }

          return uniq(list);
        };

        const hasCandidates = (u) => buildAssetCandidates(u).length > 0;

        const buildImgHtml = (u, size) => {
          const list = buildAssetCandidates(u);
          const first = list[0] || '';
          const rest = list.slice(1);
          const fb = rest.join('|');
          const onError =
            "(function(img){try{var a=(img.getAttribute('data-fb')||'').split('|');var i=parseInt(img.getAttribute('data-fbi')||'0',10);if(i<a.length&&a[i]){img.setAttribute('data-fbi',String(i+1));img.src=a[i];return;}img.onerror=null;img.outerHTML='<div style=&quot;width:' + Number(size) + 'px;height:' + Number(size) + 'px;border-radius:' + Math.round(Number(size)/2) + 'px;background:#111827;border:2px solid #fff;box-sizing:border-box;&quot;></div>';}catch(e){img.onerror=null;}})(this)";
          return (
            '<img ' +
              'src="' + escapeHtml(first) + '" ' +
              'style="width:' + Number(size) + 'px;height:' + Number(size) + 'px;display:block;" ' +
              'data-fb="' + escapeHtml(fb) + '" ' +
              'data-fbi="0" ' +
              'onerror="' + escapeHtml(onError) + '"' +
            '/>'
          );
        };

        const makeImgDivIcon = (url, size, iconAnchor, popupAnchor) => L.divIcon({
          html: '<div style="width:' + size + 'px;height:' + size + 'px;">' + buildImgHtml(url, size) + '</div>',
          className: '',
          iconSize: [size, size],
          iconAnchor: iconAnchor,
          popupAnchor: popupAnchor,
        });

        const makeImgIcon = (url, size = 34) => makeImgDivIcon(url, size, [size / 2, size], [0, -size]);

        window.openCamera = (code, name, url) => {
          try {
            if (!window.ReactNativeWebView) return false;
            window.ReactNativeWebView.postMessage(JSON.stringify({
              type: 'open_camera',
              url: (url ?? '').toString(),
              device: {
                code: (code ?? '').toString(),
                name: (name ?? '').toString(),
              }
            }));
          } catch (e) {}
          return false;
        };

        window.openDeviceCamera = (code, name) => {
          try {
            if (!window.ReactNativeWebView) return false;
            window.ReactNativeWebView.postMessage(JSON.stringify({
              type: 'open_device_camera',
              device: {
                code: (code ?? '').toString(),
                name: (name ?? '').toString(),
              }
            }));
          } catch (e) {}
          return false;
        };

        window.openAmbulance = (incident) => {
          try {
            if (!window.ReactNativeWebView) return false;
            window.ReactNativeWebView.postMessage(JSON.stringify({
              type: 'open_ambulance',
              incident: incident || {}
            }));
          } catch (e) {}
          return false;
        };

        const renderCameraPopup = (c) => {
          const safe = (v) => (v == null ? '' : String(v));
          const has = (v) => safe(v).trim() !== '' && safe(v).trim() !== '-';
          const statusKind = getStatusKind(c && c.status);
          const title = has(c && c.code) ? safe(c.code) : has(c && c.name) ? safe(c.name) : 'Device';
          const sub = has(c && c.name) && has(c && c.code)
            ? safe(c.name)
            : has(c && c.typeText)
              ? safe(c.typeText)
              : '';

          const coords = (c && typeof c.lat === 'number' && typeof c.lng === 'number')
            ? (Number(c.lat).toFixed(6) + ', ' + Number(c.lng).toFixed(6))
            : '';

          const rows = [];
          const pushRow = (label, valueHtml) => {
            if (!valueHtml || String(valueHtml).trim() === '') return;
            rows.push(
              '<div class="row">' +
                '<div class="label">' + escapeHtml(label) + '</div>' +
                '<div class="value">' + valueHtml + '</div>' +
              '</div>'
            );
          };

          const deviceType = has(c && c.deviceTypeName) ? safe(c.deviceTypeName) : '';
          const cameraType = has(c && c.cameraTypeName) ? safe(c.cameraTypeName) : '';
          if (has(deviceType)) pushRow('Device Type:', escapeHtml(deviceType));
          else if (has(c && c.typeText)) pushRow('Device Type:', escapeHtml(safe(c.typeText)));

          pushRow(
            'Status:',
            '<span class="statusWrap"><span class="dot ' + escapeHtml(statusKind) + '"></span><span>' + escapeHtml(has(c && c.status) ? safe(c.status) : '-') + '</span></span>'
          );

          if (has(c && c.description)) pushRow('Description:', escapeHtml(safe(c.description)));
          if (has(cameraType)) pushRow('Camera Type:', escapeHtml(cameraType));
          else if (has(c && c.typeText)) pushRow('Camera Type:', escapeHtml(safe(c.typeText)));
          if (has(c && c.ipAddress)) pushRow('IP Address:', escapeHtml(safe(c.ipAddress)));
          if (has(coords)) pushRow('Coordinates:', escapeHtml(coords));

          const openCode = safe(c && c.code);
          const openName = safe(c && c.name);
          const playDisabled = !has(c && c.code) || statusKind === 'offline';
          const playBtn =
            '<button class="playBtn' + (playDisabled ? ' disabled' : '') + '" onclick="if(this.classList.contains(\\'disabled\\')){return false;} return window.openDeviceCamera(\\'' + escapeJs(openCode) + '\\',\\'' + escapeJs(openName) + '\\');">' +
              '<span class="playBtnIcon">📷</span><span class="playBtnText">Open Device Camera</span>' +
            '</button>';

          return (
            '<div class="deviceCard">' +
              '<div class="deviceHeader">' +
                '<div class="deviceHeaderLeft">' +
                  '<div class="deviceTitle">' + escapeHtml(title) + '</div>' +
                  (sub ? '<div class="deviceSub">' + escapeHtml(sub) + '</div>' : '') +
                '</div>' +
                '<button class="deviceClose" onclick="map.closePopup();return false;">×</button>' +
              '</div>' +
              '<div class="deviceBody">' +
                '<div class="deviceRows">' +
                  rows.join('') +
                '</div>' +
                '<div class="deviceFooter">' +
                  playBtn +
                '</div>' +
              '</div>' +
            '</div>'
          );
        };

        const renderIncidentPopup = (it) => {
          const safe = (v) => (v == null ? '' : String(v));
          const has = (v) => safe(v).trim() !== '' && safe(v).trim() !== '-';
          const rows = [];
          const pushRow = (label, value, valueClassName) => {
            if (!has(value)) return;
            const valueClass = valueClassName ? ('value ' + valueClassName) : 'value';
            rows.push(
              '<div class="row">' +
                '<div class="label">' + escapeHtml(label) + '</div>' +
                '<div class="' + escapeHtml(valueClass) + '">' + escapeHtml(safe(value)) + '</div>' +
              '</div>'
            );
          };
          const manualEditedYes = (() => {
            const v = it && it.isManualEdited;
            if (v == null || String(v).trim() === '') return '';
            const s = String(v).trim().toLowerCase();
            return (s === 'true' || s === '1' || s === 'yes' || s === 'y') ? 'Yes' : '';
          })();

          pushRow('ID:', it && it.id);
          pushRow('Manual Transaction ID:', it && it.transactionId, 'tx');
          pushRow('Direction ID:', it && it.directionId);
          pushRow('Event Type ID:', it && it.eventTypeId);
          pushRow('Capture Date:', it && it.captureDateTime);
          pushRow('Update Date:', it && it.updateDateTime);
          pushRow('Audit By:', it && it.auditBy);
          pushRow('LP Number:', it && it.lpNumber);
          pushRow('Vehicle Type:', it && it.vehicleType);
          pushRow('Vehicle Speed:', it && it.vehicleSpeed);
          pushRow('Vids ID:', it && it.vidsId);
          pushRow('Lane ID:', it && it.laneId);
          pushRow('Audited Geocode:', it && it.auditedGeocode);
          pushRow('Manual Edited:', manualEditedYes);

          return (
            '<div class="incidentCard">' +
              '<div class="incidentHeader">' +
                '<div class="incidentTitle">Manual VIDS Transaction</div>' +
                '<button class="incidentClose" onclick="map.closePopup();return false;">×</button>' +
              '</div>' +
              '<div class="incidentBody">' +
                '<div class="incidentRows">' +
                  rows.join('') +
                '</div>' +
              '</div>' +
            '</div>'
          );
        };

        const applyOverlapOffset = (points) => {
          if (!Array.isArray(points) || points.length === 0) return [];
          const groups = new Map();
          const cellPx = 44;

          for (const p of points) {
            const lat = Number(p?.lat);
            const lng = Number(p?.lng);
            if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
            const pt = map.latLngToLayerPoint([lat, lng]);
            const key = Math.round(pt.x / cellPx) + ',' + Math.round(pt.y / cellPx);
            const list = groups.get(key) || [];
            list.push(p);
            groups.set(key, list);
          }

          const result = [];
          for (const [, list] of groups.entries()) {
            if (list.length === 1) {
              const only = list[0];
              result.push({
                ...only,
                originalLat: (only && typeof only.originalLat === 'number') ? only.originalLat : Number(only.lat),
                originalLng: (only && typeof only.originalLng === 'number') ? only.originalLng : Number(only.lng),
              });
              continue;
            }

            let cx = 0;
            let cy = 0;
            for (const p of list) {
              const pt = map.latLngToLayerPoint([Number(p.lat), Number(p.lng)]);
              cx += pt.x;
              cy += pt.y;
            }
            cx = cx / list.length;
            cy = cy / list.length;

            const perRing = 12;
            const baseRadiusPx = 20;
            const ringStepPx = 14;
            const maxRadiusPx = 90;

            for (let i = 0; i < list.length; i++) {
              const ring = Math.floor(i / perRing);
              const ringCount = Math.min(perRing, list.length - (ring * perRing));
              const idx = i - (ring * perRing);
              const angle = (2 * Math.PI * idx) / ringCount;
              const radiusPx = Math.min(maxRadiusPx, baseRadiusPx + (ring * ringStepPx) + (ringCount * 1.2));
              const nx = cx + Math.cos(angle) * radiusPx;
              const ny = cy + Math.sin(angle) * radiusPx;
              const ll = map.layerPointToLatLng(L.point(nx, ny));
              result.push({
                ...list[i],
                originalLat: (list[i] && typeof list[i].originalLat === 'number') ? list[i].originalLat : Number(list[i].lat),
                originalLng: (list[i] && typeof list[i].originalLng === 'number') ? list[i].originalLng : Number(list[i].lng),
                lat: ll.lat,
                lng: ll.lng,
              });
            }
          }
          return result;
        };

        const startIcon = hasCandidates(startIconUrl)
          ? makeImgIcon(startIconUrl, 34)
          : L.divIcon({
              html: '<div style="width:32px;height:32px;border-radius:16px;background:#16a34a;border:2px solid #ffffff;display:flex;align-items:center;justify-content:center;color:white;font-weight:800;font-size:12px;">S</div>',
              className: '',
              iconSize: [32, 32],
              iconAnchor: [16, 16],
              popupAnchor: [0, -16],
            });

        const endIcon = hasCandidates(endIconUrl)
          ? makeImgIcon(endIconUrl, 34)
          : L.divIcon({
              html: '<div style="width:32px;height:32px;border-radius:16px;background:#dc2626;border:2px solid #ffffff;display:flex;align-items:center;justify-content:center;color:white;font-weight:800;font-size:12px;">E</div>',
              className: '',
              iconSize: [32, 32],
              iconAnchor: [16, 16],
              popupAnchor: [0, -16],
            });

        if (start) {
          L.marker([start.lat, start.lng], { icon: startIcon })
            .addTo(map)
            .bindPopup('Starting Point')
            .openPopup();
        }

        if (end) {
          L.marker([end.lat, end.lng], { icon: endIcon })
            .addTo(map)
            .bindPopup('Ending Point');
        }

        const getStatusKind = (status) => {
          const s = (status ?? '').toString().toLowerCase();
          if (s === '1' || s === 'true') return 'online';
          if (s === '0' || s === 'false') return 'offline';
          if (s.includes('on')) return 'online';
          if (s.includes('off')) return 'offline';
          if (s.includes('inactive')) return 'offline';
          return 'unknown';
        };

        const iconCache = {};

        const makeDeviceIcon = (c) => {
          const kind = getStatusKind(c && c.status);
          const hint = [
            c && c.code,
            c && c.name,
            c && c.description,
            c && c.deviceTypeName,
            c && c.cameraTypeName,
            c && c.typeText,
            c && c.type,
          ].filter(Boolean).join(' ').toString().toLowerCase();

          let rawGate = false;
          try {
            const r = c && c.raw;
            if (r && typeof r === 'object') {
              const v = r.IsGate ?? r.isGate ?? r.Gate ?? r.gate ?? null;
              if (v != null) {
                const n = Number(v);
                rawGate = (n === 1) || String(v).toLowerCase() === 'true';
              }
              if (!rawGate) {
                const keys = Object.keys(r).join(' ').toLowerCase();
                rawGate = keys.includes('gate');
              }
            }
          } catch (e) {}

          const isGate =
            rawGate ||
            hint.includes('gate') ||
            hint.includes('boom') ||
            hint.includes('barrier') ||
            hint.includes('toll');
          const isAllFilter = (currentFilter === 'all');
          const isVasdScreen = currentFilter === '2' || currentFilter === 'vasd';
          const tc = Number(c && c.typeCode);
          const isVasdDevice = tc === 2 || hint.includes('vasd');
          const isPtzDevice = tc === 3 || hint.includes('ptz');
          const isVms = hint.includes('vms');

          if (isGate) {
            const bg = kind === 'online' ? '#16a34a' : kind === 'offline' ? '#dc2626' : '#6b7280';
            return L.divIcon({
              html:
                '<div style="padding:6px 8px;border-radius:10px;background:' + bg + ';color:#fff;font-weight:900;font-size:11px;letter-spacing:0.4px;box-shadow:0 6px 14px rgba(0,0,0,0.22);">GATE</div>',
              className: '',
              iconSize: [52, 26],
              iconAnchor: [26, 13],
              popupAnchor: [0, -14],
            });
          }

          let url = '';
          if (isVms) {
            if (kind === 'online') url = vmsOnlineIconUrl || '';
            else if (kind === 'offline') url = vmsOfflineIconUrl || '';
            else url = vmsOnlineIconUrl || vmsOfflineIconUrl || cameraIconUrl || '';
          } else {
            if ((isVasdScreen || isAllFilter) && isVasdDevice) {
              if (kind === 'online') url = cctvCameraIconUrl || cameraOnlineIconUrl || cameraIconUrl || '';
              else if (kind === 'offline') url = cameraOfflineIconUrl || cameraIconUrl || '';
              else url = cameraIconUrl || '';
            } else if (isPtzDevice) {
              if (kind === 'online') url = ptzOnlineIconUrl || cameraOnlineIconUrl || cameraIconUrl || '';
              else if (kind === 'offline') url = ptzOfflineIconUrl || cameraOfflineIconUrl || cameraIconUrl || '';
              else url = ptzOnlineIconUrl || cameraIconUrl || '';
            } else {
              if (kind === 'online') url = cameraOnlineIconUrl || '';
              else if (kind === 'offline') url = cameraOfflineIconUrl || '';
              else url = cameraIconUrl || '';
            }
          }

          if (hasCandidates(url)) {
            const size = isAllFilter ? 24 : 28;
            const group = isVms ? 'vms' : 'cam';
            const key = group + '_' + kind + '_' + size + '_' + url;
            if (iconCache[key]) return iconCache[key];
            iconCache[key] = makeImgDivIcon(url, size, [size / 2, size / 2], [0, -(size / 2 + 1)]);
            return iconCache[key];
          }

          const fallbackKey = 'fallback_' + kind;
          if (iconCache[fallbackKey]) return iconCache[fallbackKey];
          iconCache[fallbackKey] = L.divIcon({
            html: '<div style="color:#111827;font-weight:900;font-size:14px;line-height:1;">D</div>',
            className: '',
            iconSize: [18, 18],
            iconAnchor: [9, 9],
            popupAnchor: [0, -10],
          });
          return iconCache[fallbackKey];
        };

        const cameraLayer = L.layerGroup().addTo(map);
        const incidentLayer = L.layerGroup().addTo(map);
        const routeLayer = L.layerGroup().addTo(map);
        let arrowMarker = null;
        let lastFitCount = null;
        let currentDevices = [];
        let currentIncidents = [];
        let currentFilter = 'all';
        const normalizeCode = (v) => String(v ?? '').trim();
        let blinkingSet = new Set();
        let blinkingColorByCode = new Map();
        const incidentBlinkTtlMs = 2 * 60 * 1000;
        let incidentLastAtByCode = new Map();
        const markersByCode = new Map();
        const incidentMarkersByKey = new Map();
        let selectedMarker = null;
        const clearSelectedMarker = () => {
          if (!selectedMarker) return;
          try {
            const el = selectedMarker._icon;
            if (el) el.classList.remove('markerSelected');
            selectedMarker.setZIndexOffset(0);
          } catch (e) {}
          selectedMarker = null;
        };
        const setSelectedMarker = (marker) => {
          if (!marker) return clearSelectedMarker();
          if (selectedMarker === marker) return;
          clearSelectedMarker();
          selectedMarker = marker;
          try {
            const el = marker._icon;
            if (el) el.classList.add('markerSelected');
            marker.setZIndexOffset(1000);
          } catch (e) {}
        };
        map.on('popupopen', (e) => setSelectedMarker(e && e.popup && e.popup._source));
        map.on('popupclose', () => clearSelectedMarker());
        const hasDeviceCode = (code) => {
          const c = normalizeCode(code);
          if (!c) return false;
          for (const d of currentDevices) {
            if (normalizeCode(d && d.code) === c) return true;
          }
          return false;
        };
        const getIncidentCameraCode = (it) => {
          if (!it) return '';
          const direct =
            normalizeCode(
              it.cameraCode ??
              it.CameraCode ??
              it.VidsCameraCode ??
              it.vidsCameraCode ??
              it.code ??
              it.Code ??
              ''
            );
          if (direct) {
            if (markersByCode.has(direct) || hasDeviceCode(direct) || currentDevices.length === 0) return direct;
          }
          const alt = normalizeCode(it.vidsId ?? it.VidsId ?? '');
          if (alt) {
            if (markersByCode.has(alt) || hasDeviceCode(alt) || currentDevices.length === 0) return alt;
          }
          return findNearestCameraCode(it.lat, it.lng);
        };
        const findNearestCameraCode = (lat, lng) => {
          const aLat = Number(lat);
          const aLng = Number(lng);
          if (!Number.isFinite(aLat) || !Number.isFinite(aLng)) return '';
          let bestCode = '';
          let bestD2 = Infinity;
          for (const d of currentDevices) {
            const dLat = Number(d && d.lat);
            const dLng = Number(d && d.lng);
            if (!Number.isFinite(dLat) || !Number.isFinite(dLng)) continue;
            const dx = dLat - aLat;
            const dy = dLng - aLng;
            const d2 = (dx * dx) + (dy * dy);
            if (d2 < bestD2) {
              bestD2 = d2;
              bestCode = normalizeCode(d && d.code);
            }
          }
          if (!bestCode) return '';
          const maxD2 = 0.01 * 0.01;
          return bestD2 <= maxD2 ? bestCode : '';
        };
        const applyBlinking = () => {
          const now = Date.now();
          for (const [code, info] of markersByCode.entries()) {
            const marker = info && info.marker;
            const el = marker && marker._icon;
            if (!el) continue;
            el.classList.remove('blinkBlue');
            el.classList.remove('blinkRed');
            el.classList.remove('blinkYellow');
            const incidentAt = incidentLastAtByCode.get(code);
            if (incidentAt != null) {
              const ageMs = now - incidentAt;
              if (ageMs >= 0 && ageMs <= incidentBlinkTtlMs) {
                el.classList.add(ageMs >= 1400 ? 'blinkYellow' : 'blinkBlue');
              }
              continue;
            }
            if (!blinkingSet.has(code)) continue;
            const col = (blinkingColorByCode.get(code) || 'red').toString().toLowerCase();
            if (col === 'yellow') el.classList.add('blinkYellow');
            else el.classList.add('blinkRed');
          }
        };

        const layoutAlongRoute = (list) => {
          if (!start || !end) return applyOverlapOffset(list);
          const sLat = Number(start.lat);
          const sLng = Number(start.lng);
          const eLat = Number(end.lat);
          const eLng = Number(end.lng);
          if (!Number.isFinite(sLat) || !Number.isFinite(sLng) || !Number.isFinite(eLat) || !Number.isFinite(eLng)) return applyOverlapOffset(list);

          const centerLat = (sLat + eLat) / 2;
          const latMeterDeg = 1 / 111320;
          const lngMeterDeg = 1 / (111320 * Math.cos(centerLat * Math.PI / 180));
          const vx = (eLng - sLng) / lngMeterDeg;
          const vy = (eLat - sLat) / latMeterDeg;
          const denom = (vx * vx) + (vy * vy);
          if (!denom) return applyOverlapOffset(list);

          const len = Math.sqrt(denom) || 1;
          const ux = vx / len;
          const uy = vy / len;
          const px = -uy;
          const py = ux;

          const sorted = (Array.isArray(list) ? list.slice() : [])
            .map((p) => {
              const lat = Number((p && typeof p.originalLat === 'number') ? p.originalLat : p?.lat);
              const lng = Number((p && typeof p.originalLng === 'number') ? p.originalLng : p?.lng);
              if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
              const dx = (lng - sLng) / lngMeterDeg;
              const dy = (lat - sLat) / latMeterDeg;
              const rawT = ((dx * vx) + (dy * vy)) / denom;
              const t = Math.max(0, Math.min(1, rawT));
              return { ...p, _t: t };
            })
            .filter(Boolean)
            .sort((a, b) => a._t - b._t);

          const n = sorted.length;
          const lanes =
            n > 120 ? 4 :
            n > 80 ? 3 :
            n > 40 ? 2 :
            1;
          const laneOffsetM = 26;

          const laneCounts = new Array(lanes).fill(0);
          for (let i = 0; i < n; i++) laneCounts[i % lanes] += 1;
          const laneSeen = new Array(lanes).fill(0);

          const out = [];
          for (let i = 0; i < n; i++) {
            const p = sorted[i];
            const laneIdx = lanes === 1 ? 0 : (i % lanes);
            laneSeen[laneIdx] += 1;
            const laneTotal = laneCounts[laneIdx] || 1;
            const tEven = laneSeen[laneIdx] / (laneTotal + 1);
            const baseLat = sLat + (eLat - sLat) * tEven;
            const baseLng = sLng + (eLng - sLng) * tEven;
            const lane = lanes === 1 ? 0 : laneIdx - (lanes - 1) / 2;
            const offM = lane * laneOffsetM;
            const offLat = baseLat + (py * offM) * latMeterDeg;
            const offLng = baseLng + (px * offM) * lngMeterDeg;
            out.push({ ...p, lat: offLat, lng: offLng });
          }
          return out;
        };

        const buildRoutePoints = (list) => {
          if (!start || !end) return [];
          const sLat = Number(start.lat);
          const sLng = Number(start.lng);
          const eLat = Number(end.lat);
          const eLng = Number(end.lng);
          if (!Number.isFinite(sLat) || !Number.isFinite(sLng) || !Number.isFinite(eLat) || !Number.isFinite(eLng)) return [];
          return [{ lat: sLat, lng: sLng }, { lat: eLat, lng: eLng }];
        };

        const buildStraightRoute = (routePoints) => {
          if (!Array.isArray(routePoints) || routePoints.length < 2) return null;
          return routePoints.map((p) => [p.lat, p.lng]);
        };

        const updateRoute = (listWithOffset) => {
          routeLayer.clearLayers();
          if (!start || !end) return;
          const routePts = buildRoutePoints(listWithOffset);
          const linePoints = buildStraightRoute(routePts);
          if (!Array.isArray(linePoints) || linePoints.length < 2) return;

          L.polyline(linePoints, { color: '${COLORS.darkred}', weight: 4 }).addTo(routeLayer);

          const midIdx = Math.floor(linePoints.length / 2);
          const midLat = linePoints[midIdx][0];
          const midLng = linePoints[midIdx][1];

          if (hasCandidates(arrowIconUrl)) {
            const lineIcon = makeImgDivIcon(arrowIconUrl, 28, [14, 14], [0, 0]);
            if (arrowMarker) {
              arrowMarker.setLatLng([midLat, midLng]);
            } else {
              arrowMarker = L.marker([midLat, midLng], { icon: lineIcon, interactive: false }).addTo(routeLayer);
            }
          }

          const bounds = L.latLngBounds(linePoints);
          if (lastFitCount == null) {
            map.fitBounds(bounds, { padding: [6, 6] });
            lastFitCount = 1;
          }
        };

        const renderCameras = (list) => {
          cameraLayer.clearLayers();
          markersByCode.clear();
          const baseList = Array.isArray(list) ? list.slice() : [];
          baseList.sort((a, b) => {
            const ak = String((a && (a.code || a.name)) || '');
            const bk = String((b && (b.code || b.name)) || '');
            return ak.localeCompare(bk);
          });
          currentDevices = baseList;
          const useRouteLayout = currentFilter === 'all' || currentFilter === '3' || currentFilter === 'ptz';
          const camerasWithOffset = useRouteLayout ? layoutAlongRoute(baseList) : applyOverlapOffset(baseList);
          if (!Array.isArray(camerasWithOffset)) return;
          camerasWithOffset.forEach((c) => {
            if (!c) return;
            const icon = makeDeviceIcon(c);
            const marker = L.marker([c.lat, c.lng], { icon })
              .addTo(cameraLayer)
              .bindPopup(renderCameraPopup(c));
            const code = normalizeCode(c && c.code);
            if (code) markersByCode.set(code, { marker });
            marker.on('click', () => {
              try { marker.openPopup(); } catch (e) {}
              setSelectedMarker(marker);
            });
          });
          applyBlinking();
          updateRoute(camerasWithOffset);
        };

        const makeIncidentIcon = () => {
          const key = 'incident_' + (hasCandidates(playerIconUrl) ? 'img' : 'fallback');
          if (iconCache[key]) return iconCache[key];
          if (hasCandidates(playerIconUrl)) {
            iconCache[key] = makeImgDivIcon(playerIconUrl, 28, [14, 28], [0, -28]);
            return iconCache[key];
          }
          iconCache[key] = L.divIcon({
            html: '<div style="width:18px;height:18px;background:#facc15;border:2px solid #111827;border-radius:4px;"></div>',
            className: '',
            iconSize: [18, 18],
            iconAnchor: [9, 18],
            popupAnchor: [0, -18],
          });
          return iconCache[key];
        };

        const renderIncidents = (list) => {
          incidentLayer.clearLayers();
          incidentMarkersByKey.clear();
          const baseList = Array.isArray(list) ? list.slice() : [];
          currentIncidents = baseList;
          const offsetDeg = 0.00005;
          for (let i = 0; i < baseList.length; i++) {
            const it = baseList[i];
            if (!it) continue;
            const lat = Number(it.lat);
            const lng = Number(it.lng);
            if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
            const icon = makeIncidentIcon();
            const sign = (i % 2 === 0) ? 1 : -1;
            const marker = L.marker([lat + (offsetDeg * sign), lng + (offsetDeg * sign)], { icon })
              .addTo(incidentLayer)
              .bindPopup(renderIncidentPopup(it), {
                maxWidth: 420,
                autoPan: true,
                keepInView: true,
                autoPanPadding: [16, 16],
              });
            const key = normalizeCode(it.id ?? it.transactionId ?? (lat + ',' + lng));
            if (key) incidentMarkersByKey.set(key, { marker });
            marker.on('mouseover', () => {
              try { marker.openPopup(); } catch (e) {}
            });
            marker.on('mouseout', () => {
              try { map.closePopup(); } catch (e) {}
            });
            marker.on('click', () => {
              try { marker.openPopup(); } catch (e) {}
              setSelectedMarker(marker);
            });
          }
        };

        renderCameras(cameras);

        const handleIncomingMessage = (raw) => {
          try {
            const msg = JSON.parse(raw);
            if (msg && msg.type === 'cameras_update') {
              if (msg.filter != null) {
                const nextFilter = String(msg.filter).trim().toLowerCase();
                if (nextFilter !== currentFilter) lastFitCount = null;
                currentFilter = nextFilter;
              }
              renderCameras(Array.isArray(msg.cameras) ? msg.cameras : []);
            }
            if (msg && msg.type === 'blinking_update') {
              const items = Array.isArray(msg.items) ? msg.items : [];
              const codes = Array.isArray(msg.codes) ? msg.codes : [];
              const nextSet = new Set();
              const nextColors = new Map();

              if (items.length > 0) {
                for (const it of items) {
                  if (!it) continue;
                  const code = normalizeCode(it.code ?? it.Code ?? it.cameraCode ?? it.CameraCode);
                  if (!code) continue;
                  nextSet.add(code);
                  const col = String(it.color ?? it.Color ?? '').trim().toLowerCase();
                  if (col) nextColors.set(code, col.includes('yellow') ? 'yellow' : 'red');
                }
              } else if (codes.length > 0) {
                for (const c of codes) {
                  const code = normalizeCode(c);
                  if (!code) continue;
                  nextSet.add(code);
                }
              }

              blinkingSet = nextSet;
              blinkingColorByCode = nextColors;
              applyBlinking();
            }
            if (msg && msg.type === 'incidents_update') {
              const items = Array.isArray(msg.items) ? msg.items : [];
              renderIncidents(items);
              const next = new Map();
              for (const it of items) {
                const resolved = getIncidentCameraCode(it);
                if (!resolved) continue;
                if (!markersByCode.has(resolved)) continue;
                const dt =
                  it.captureDateTime ??
                  it.CaptureDateTime ??
                  it.updateDateTime ??
                  it.UpdateDateTime ??
                  '';
                const t = Date.parse(String(dt || ''));
                if (!Number.isFinite(t)) continue;
                const prev = next.get(resolved);
                if (prev == null || t > prev) next.set(resolved, t);
              }
              incidentLastAtByCode = next;
              applyBlinking();
            }
          } catch (e) {}
        };

        document.addEventListener('message', (e) => handleIncomingMessage(e && e.data));
        window.addEventListener('message', (e) => handleIncomingMessage(e && e.data));

        setInterval(() => {
          applyBlinking();
        }, 1000);

        map.on('zoomend', () => {
          applyBlinking();
        });
      </script>
    </body>
    </html>
  `, [startCoords, endCoords, startIconUrl, endIconUrl, cameraIconUrl, cctvCameraIconUrl, cameraOnlineIconUrl, cameraOfflineIconUrl, ptzOnlineIconUrl, ptzOfflineIconUrl, vmsOnlineIconUrl, vmsOfflineIconUrl, arrowIconUrl, playerIconUrl]);

  return (
    <View style={styles.container}>
      
      {/* Safe Header */}
      <SafeAreaView style={styles.safeArea} edges={["top"]}>
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => navigation.dispatch(DrawerActions.openDrawer())}
            style={styles.menuButton}
          >
            <Icon name="menu" size={30} color={COLORS.textPrimary} />
          </TouchableOpacity>

          <Text style={styles.headerTitle}> GIS Map</Text>
        </View>
      </SafeAreaView>

      {/* Content */}
      <View style={styles.content}>
        {loading ? (
          <ActivityIndicator size="large" color={COLORS.primary} />
        ) : error ? (
          <View style={styles.errorContainer}>
            <Text style={styles.errorText}>{error}</Text>
            <TouchableOpacity style={styles.retryButton} onPress={fetchMapData}>
              <Text style={styles.retryText}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.body}>
            <View style={styles.mapWrap}>
              <WebView
                key={`webview_${webViewKey}`}
                ref={webViewRef}
                originWhitelist={['*']}
                source={Platform.OS === 'android' ? { html: mapHtml, baseUrl: 'file:///android_asset/' } : { html: mapHtml }}
                style={styles.map}
                javaScriptEnabled={true}
                domStorageEnabled={true}
                scrollEnabled={false}
                nestedScrollEnabled={true}
                setBuiltInZoomControls={true}
                setDisplayZoomControls={false}
                allowFileAccess={true}
                allowFileAccessFromFileURLs={true}
                allowUniversalAccessFromFileURLs={true}
                onMessage={handleMapMessage}
                onLoadStart={() => setMapReady(false)}
                onLoadEnd={() => setMapReady(true)}
                onError={(syntheticEvent) => {
                  const { nativeEvent } = syntheticEvent;
                  console.warn('WebView error: ', nativeEvent);
                  // Optional: auto-retry once
                  if (webViewKey < 3) setWebViewKey(prev => prev + 1);
                }}
                onRenderProcessGone={(syntheticEvent) => {
                  const { nativeEvent } = syntheticEvent;
                  console.warn('WebView process gone: ', nativeEvent);
                  setWebViewKey(prev => prev + 1);
                }}
                onHttpError={(syntheticEvent) => {
                  const { nativeEvent } = syntheticEvent;
                  console.warn('WebView HTTP error: ', nativeEvent);
                }}
              />

              <TouchableOpacity style={styles.filterFloating} onPress={() => setFilterVisible(true)}>
                <Icon name="filter-outline" size={20} color={COLORS.textPrimary} />
                <Text style={styles.filterFloatingText}>
                  {(filterOptions.find(o => o.value === selectedFilter)?.text) || 'Filter'}
                </Text>
              </TouchableOpacity>

              <Animated.View
                {...ambulancePan.panHandlers}
                style={[
                  styles.ambulanceFloating,
                  {
                    transform: [{ translateX: ambulancePos.x }, { translateY: ambulancePos.y }],
                  },
                ]}
              >
                <TouchableOpacity
                  onPressIn={handleAmbulancePressSafe}
                  onPress={handleAmbulancePressSafe}
                  style={StyleSheet.absoluteFillObject}
                  activeOpacity={0.8}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <Image source={require('../../assets/icons/ambulance.png')} style={styles.ambulanceFloatingIcon} />
                  {lastIncident ? <View style={styles.ambulanceFloatingDot} /> : null}
                </TouchableOpacity>
              </Animated.View>
            </View>

            <View style={styles.livePanel}>
              <View style={styles.liveHeaderRow}>
                <Text style={styles.liveHeaderTitle}>Live Data</Text>
                <View style={styles.liveHeaderRight}>
                  {liveLoading ? <ActivityIndicator size="small" color={COLORS.primary} /> : null}
                  <Text style={styles.liveHeaderMeta}>Last updated: {updatedText}</Text>
                </View>
              </View>
              <View style={styles.statusToggleRow}>
                <TouchableOpacity
                  style={[styles.statusChip, liveStatusFilter === 'all' && styles.statusChipActiveAll]}
                  onPress={() => setLiveStatusFilter('all')}
                >
                  <Text style={[styles.statusChipText, liveStatusFilter === 'all' && styles.statusChipTextActiveAll]}>
                    All
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.statusChip, liveStatusFilter === 'online' && styles.statusChipActiveOnline]}
                  onPress={() => setLiveStatusFilter('online')}
                >
                  <Text style={[styles.statusChipText, liveStatusFilter === 'online' && styles.statusChipTextActiveOnline]}>
                    Online
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.statusChip, liveStatusFilter === 'offline' && styles.statusChipActiveOffline]}
                  onPress={() => setLiveStatusFilter('offline')}
                >
                  <Text style={[styles.statusChipText, liveStatusFilter === 'offline' && styles.statusChipTextActiveOffline]}>
                    Offline
                  </Text>
                </TouchableOpacity>
                <View style={styles.statusCountsRight}>
                  <Text style={styles.statusCountsText}>
                    <Text style={styles.statusCountsLabel}>Cameras </Text>
                    <Text style={styles.statusCountOnline}>{cameraCounts.online}</Text>
                    <Text style={styles.statusCountsLabel}>/</Text>
                    <Text style={styles.statusCountOffline}>{cameraCounts.offline}</Text>
                  </Text>
                  <Text style={styles.statusCountsText}>
                    <Text style={styles.statusCountsLabel}>VMS </Text>
                    <Text style={styles.statusCountOnline}>{vmsCounts.online}</Text>
                    <Text style={styles.statusCountsLabel}>/</Text>
                    <Text style={styles.statusCountOffline}>{vmsCounts.offline}</Text>
                  </Text>
                </View>
              </View>

              <ScrollView style={styles.liveScroll} contentContainerStyle={styles.liveScrollContent} nestedScrollEnabled>
                <View style={styles.tableCard}>
                  <Text style={styles.tableTitle}>Cameras</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    <View>
                      <View style={styles.tableHeaderRow}>
                        <Text style={[styles.th, styles.colCode]}>Code</Text>
                        <Text style={[styles.th, styles.colDesc]}>Chainage</Text>
                        <Text style={[styles.th, styles.colType]}>Type</Text>
                        <Text style={[styles.th, styles.colIp]}>IP Address</Text>
                        <Text style={[styles.th, styles.colStatus]}>Status</Text>
                      </View>
                      {(filteredLiveCameras || []).map((r, idx) => {
                        const kind = getStatusKind(r.status);
                        return (
                          <View key={`${r.code || 'cam'}-${idx}`} style={styles.tableRow}>
                            <Text style={[styles.td, styles.colCode]} numberOfLines={1}>{r.code}</Text>
                            <Text style={[styles.td, styles.colDesc]} numberOfLines={1}>{r.chainage || '-'}</Text>
                            <Text style={[styles.td, styles.colType]} numberOfLines={1}>{r.typeText}</Text>
                            <Text style={[styles.td, styles.colIp]} numberOfLines={1}>{r.ipAddress}</Text>
                            <View style={[styles.statusPill, kind === 'online' ? styles.statusOnline : kind === 'offline' ? styles.statusOffline : styles.statusUnknown]}>
                              <Text style={styles.statusText} numberOfLines={1}>{r.status || '-'}</Text>
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  </ScrollView>
                </View>

                <View style={styles.tableCard}>
                  <Text style={styles.tableTitle}>VMS Devices</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    <View>
                      <View style={styles.tableHeaderRow}>
                        <Text style={[styles.th, styles.colCode]}>Code</Text>
                        <Text style={[styles.th, styles.colDesc]}>Chainage</Text>
                        <Text style={[styles.th, styles.colType]}>Type</Text>
                        <Text style={[styles.th, styles.colIp]}>IP Address</Text>
                        <Text style={[styles.th, styles.colStatus]}>Status</Text>
                      </View>
                      {(filteredLiveVms || []).map((r, idx) => {
                        const kind = getStatusKind(r.status);
                        return (
                          <View key={`${r.code || 'vms'}-${idx}`} style={styles.tableRow}>
                            <Text style={[styles.td, styles.colCode]} numberOfLines={1}>{r.code}</Text>
                            <Text style={[styles.td, styles.colDesc]} numberOfLines={1}>{r.chainage || '-'}</Text>
                            <Text style={[styles.td, styles.colType]} numberOfLines={1}>{r.typeText}</Text>
                            <Text style={[styles.td, styles.colIp]} numberOfLines={1}>{r.ipAddress}</Text>
                            <View style={[styles.statusPill, kind === 'online' ? styles.statusOnline : kind === 'offline' ? styles.statusOffline : styles.statusUnknown]}>
                              <Text style={styles.statusText} numberOfLines={1}>{r.status || '-'}</Text>
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  </ScrollView>
                </View>
              </ScrollView>
            </View>
          </View>
        )}
      </View>

      <Modal visible={filterVisible} transparent animationType="fade" onRequestClose={() => setFilterVisible(false)}>
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setFilterVisible(false)}>
          <View style={styles.modalSheet}>
            <Text style={styles.modalTitle}>Filter</Text>
            {filterOptions.map((opt) => {
              const active = opt.value === selectedFilter;
              return (
                <TouchableOpacity
                  key={opt.value}
                  style={[styles.optionRow, active && styles.optionRowActive]}
                  onPress={() => {
                    setSelectedFilter(opt.value);
                    setFilterVisible(false);
                  }}
                >
                  <Text style={[styles.optionText, active && styles.optionTextActive]}>{opt.text}</Text>
                  {active && <Icon name="checkmark" size={18} color={COLORS.primary} />}
                </TouchableOpacity>
              );
            })}
          </View>
        </TouchableOpacity>
      </Modal>

      <Modal visible={photoVisible} transparent animationType="fade" onRequestClose={() => setPhotoVisible(false)}>
        <View style={styles.photoOverlay}>
          <View style={styles.photoSheet}>
            <View style={styles.photoHeader}>
              <Text style={styles.photoTitle}>Photo</Text>
              <TouchableOpacity onPress={() => setPhotoVisible(false)} style={styles.photoClose}>
                <Icon name="close" size={20} color="#111827" />
              </TouchableOpacity>
            </View>
            <View style={styles.photoBody}>
              {capturedUri ? (
                <Image source={{ uri: capturedUri }} style={styles.photoImage} resizeMode="contain" />
              ) : null}
            </View>
            <View style={styles.photoActions}>
              <TouchableOpacity
                style={[styles.photoBtn, styles.photoBtnGreen]}
                onPress={() => {
                  setPhotoVisible(false);
                  navigation.navigate('IncidentFromScreenshot', {
                    capturedUri,
                    code: (photoDevice?.code ?? '').toString(),
                    name: (photoDevice?.name ?? '').toString(),
                  });
                }}
              >
                <Text style={[styles.photoBtnText, styles.photoBtnTextPrimary]}>Screenshot</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.photoBtn, styles.photoBtnBlue]}
                onPress={() => {
                  setPhotoVisible(false);
                  setTimeout(() => openSystemCamera(), 150);
                }}
              >
                <Text style={[styles.photoBtnText, styles.photoBtnTextPrimary]}>Reconnect</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.photoBtn, styles.photoBtnRed]}
                onPress={() => {
                  setPhotoVisible(false);
                  setCapturedUri('');
                  setPhotoDevice({ code: '', name: '' });
                }}
              >
                <Text style={[styles.photoBtnText, styles.photoBtnTextPrimary]}>Stop Stream</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },

  safeArea: {
    backgroundColor: COLORS.surface,
  },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 15,
    paddingHorizontal: 15,
    backgroundColor: COLORS.surface,
    elevation: 4,
  
  },

  menuButton: {
    marginRight: 15,
  },

  headerTitle: {
    flex: 1,
    fontSize: 20,
    fontWeight: 'bold',
    color: COLORS.textPrimary,
  },

  filterFloating: {
    position: 'absolute',
    top: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.9)',
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.08)',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 999,
  },

  filterFloatingText: {
    marginLeft: 6,
    color: '#111827',
    fontSize: 12,
    fontWeight: '800',
    maxWidth: 140,
  },

  ambulanceFloating: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 50,
    elevation: 100,
  },

  ambulanceFloatingIcon: {
    width: 54,
    height: 54,
    resizeMode: 'contain',
  },

  ambulanceFloatingDot: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#FDE047',
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.18)',
  },

  content: {
    flex: 1,
  },

  body: {
    flex: 1,
  },

  mapWrap: {
    flex: 1,
  },

  map: {
    flex: 1,
  },

  livePanel: {
    height: 330,
    backgroundColor: COLORS.background,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.08)',
  },

  liveHeaderRow: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },

  liveHeaderTitle: {
    color: COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '900',
  },

  liveHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
  },

  liveHeaderMeta: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '700',
    marginLeft: 8,
  },

  statusToggleRow: {
    paddingHorizontal: 12,
    paddingBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
  },

  statusChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    backgroundColor: 'rgba(255,255,255,0.04)',
    marginRight: 8,
  },

  statusChipActiveAll: {
    borderColor: COLORS.primary,
    backgroundColor: 'rgba(59, 130, 246, 0.16)',
  },

  statusChipActiveOnline: {
    borderColor: '#16a34a',
    backgroundColor: 'rgba(22, 163, 74, 0.16)',
  },

  statusChipActiveOffline: {
    borderColor: '#dc2626',
    backgroundColor: 'rgba(220, 38, 38, 0.16)',
  },

  statusChipText: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '900',
  },

  statusChipTextActiveAll: {
    color: COLORS.primary,
  },

  statusChipTextActiveOnline: {
    color: '#16a34a',
  },

  statusChipTextActiveOffline: {
    color: '#dc2626',
  },

  statusCountsRight: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },

  statusCountsText: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '800',
    marginLeft: 10,
  },

  statusCountsLabel: {
    color: COLORS.textSecondary,
  },

  statusCountOnline: {
    color: '#16a34a',
  },

  statusCountOffline: {
    color: '#dc2626',
  },

  liveScroll: {
    flex: 1,
  },

  liveScrollContent: {
    paddingHorizontal: 12,
    paddingBottom: 14,
  },

  tableCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    overflow: 'hidden',
    marginBottom: 12,
  },

  tableTitle: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: COLORS.primary,
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '900',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.18)',
  },

  tableHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: COLORS.primary,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.18)',
  },

  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.06)',
  },

  th: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '900',
  },

  td: {
    color: COLORS.textPrimary,
    fontSize: 12,
    fontWeight: '700',
  },

  colCode: { width: 90, paddingRight: 10 },
  colDesc: { width: 140, paddingRight: 10 },
  colType: { width: 80, paddingRight: 10 },
  colIp: { width: 150, paddingRight: 10 },
  colStatus: { width: 90 },

  statusPill: {
    width: 82,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    borderRadius: 999,
  },

  statusOnline: { backgroundColor: '#16a34a' },
  statusOffline: { backgroundColor: '#dc2626' },
  statusUnknown: { backgroundColor: '#6b7280' },

  statusText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '900',
  },

  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'flex-start',
  },

  modalSheet: {
    marginTop: 70,
    marginHorizontal: 12,
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    overflow: 'hidden',
  },

  photoOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },

  photoSheet: {
    backgroundColor: '#ffffff',
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.08)',
  },

  photoHeader: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.08)',
  },

  photoTitle: {
    color: '#111827',
    fontSize: 14,
    fontWeight: '900',
  },

  photoClose: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.06)',
  },

  photoBody: {
    height: 340,
    backgroundColor: '#0b0b0c',
  },

  photoImage: {
    width: '100%',
    height: '100%',
  },

  photoActions: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(0,0,0,0.08)',
    backgroundColor: '#ffffff',
  },

  photoBtn: {
    flex: 1,
    borderRadius: 999,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },

  photoBtnGreen: { backgroundColor: '#16a34a' },
  photoBtnBlue: { backgroundColor: '#2563eb' },
  photoBtnRed: { backgroundColor: '#dc2626' },

  photoBtnText: {
    fontSize: 13,
    fontWeight: '900',
  },

  photoBtnTextPrimary: {
    color: '#ffffff',
  },

  modalTitle: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.textPrimary,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.08)',
  },

  optionRow: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },

  optionRowActive: {
    backgroundColor: 'rgba(255,255,255,0.04)',
  },

  optionText: {
    color: COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },

  optionTextActive: {
    color: COLORS.primary,
  },

  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },

  errorText: {
    color: COLORS.danger,
    fontSize: 16,
    textAlign: 'center',
    marginBottom: 20,
  },

  retryButton: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 5,
  },

  retryText: {
    color: '#fff',
    fontWeight: 'bold',
  },
});

export default MapScreen;
