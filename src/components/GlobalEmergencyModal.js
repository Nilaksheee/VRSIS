import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, Image, Modal, PermissionsAndroid, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View, Vibration } from 'react-native';
import { WebView } from 'react-native-webview';
import { useDispatch, useSelector } from 'react-redux';
import { getEventTypesApi, getRealtimeEventsApi } from '../api/home.api';
import { closeEmergency, openEmergency, setEmergencyEventTypeIds } from '../features/emergency/emergencySlice';

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

const toBase64 = (u8) => {
  let out = '';
  for (let i = 0; i < u8.length; i += 3) {
    const a = u8[i];
    const b = i + 1 < u8.length ? u8[i + 1] : 0;
    const c = i + 2 < u8.length ? u8[i + 2] : 0;
    const triple = a * 65536 + b * 256 + c;
    const c1 = Math.floor(triple / 262144) % 64;
    const c2 = Math.floor(triple / 4096) % 64;
    const c3 = Math.floor(triple / 64) % 64;
    const c4 = triple % 64;
    out += BASE64_CHARS[c1];
    out += BASE64_CHARS[c2];
    out += i + 1 < u8.length ? BASE64_CHARS[c3] : '=';
    out += i + 2 < u8.length ? BASE64_CHARS[c4] : '=';
  }
  return out;
};

const writeU32LE = (bytes, offset, value) => {
  const v = Math.floor(Number(value) || 0);
  bytes[offset] = ((v % 256) + 256) % 256;
  bytes[offset + 1] = (Math.floor(v / 256) % 256 + 256) % 256;
  bytes[offset + 2] = (Math.floor(v / 65536) % 256 + 256) % 256;
  bytes[offset + 3] = (Math.floor(v / 16777216) % 256 + 256) % 256;
};


const writeU16LE = (bytes, offset, value) => {
  const v = Math.floor(Number(value) || 0);
  bytes[offset] = ((v % 256) + 256) % 256;
  bytes[offset + 1] =
    (Math.floor(v / 256) % 256 + 256) % 256;
};

const writeStr = (bytes, offset, str) => {
  for (let i = 0; i < str.length; i += 1) {
    bytes[offset + i] = str.charCodeAt(i);
  }
};

const buildHornWavDataUri = () => {
  const sampleRate = 22050;
  const durationSec = 0.18;
  const samples = Math.max(1, Math.floor(sampleRate * durationSec));
  const dataSize = samples * 2;
  const bytes = new Uint8Array(44 + dataSize);

  writeStr(bytes, 0, 'RIFF');
  writeU32LE(bytes, 4, 36 + dataSize);
  writeStr(bytes, 8, 'WAVE');
  writeStr(bytes, 12, 'fmt ');
  writeU32LE(bytes, 16, 16);
  writeU16LE(bytes, 20, 1);
  writeU16LE(bytes, 22, 1);
  writeU32LE(bytes, 24, sampleRate);
  writeU32LE(bytes, 28, sampleRate * 2);
  writeU16LE(bytes, 32, 2);
  writeU16LE(bytes, 34, 16);
  writeStr(bytes, 36, 'data');
  writeU32LE(bytes, 40, dataSize);

  const f1 = 520;
  const f2 = 620;
  const amp = 0.55;

  for (let i = 0; i < samples; i += 1) {
    const t = i / sampleRate;
    const f = t < durationSec / 2 ? f1 : f2;
    const sample = Math.sin(2 * Math.PI * f * t) * amp;
    let s16 = Math.round(Math.max(-1, Math.min(1, sample)) * 32767);
    if (s16 < 0) s16 = 65536 + s16;
    const off = 44 + i * 2;
    bytes[off] = s16 % 256;
    bytes[off + 1] = Math.floor(s16 / 256) % 256;
  }

  return `data:audio/wav;base64,${toBase64(bytes)}`;
};

const normalizeRealtimeEvents = (payload) => {
  if (!payload) return [];
  if (Array.isArray(payload)) return payload;
  
  if (typeof payload === 'object') {
    const d = payload.Data ?? payload.data;
    if (Array.isArray(d)) return d;
    if (d && typeof d === 'object') return [d];
    return [payload];
  }

  const rawString = String(payload).trim();
  if (!rawString) return [];
  
  const out = [];
  // Try to find anything that looks like a JSON object {...}
  // This is the most robust way if the stream contains concatenated objects or SSE data
  const matches = rawString.match(/\{[\s\S]*?\}(?=\s*\{|$)/g);
  
  if (matches) {
    for (const m of matches) {
      try {
        const obj = JSON.parse(m);
        if (Array.isArray(obj)) out.push(...obj);
        else out.push(obj);
      } catch (e) {
        // If nested parse fails, try to see if it's just a partial or invalid string
      }
    }
  } else {
    // Fallback: maybe it's a simple JSON string without clear boundaries
    try {
      const obj = JSON.parse(rawString);
      if (Array.isArray(obj)) out.push(...obj);
      else out.push(obj);
    } catch (e) {}
  }
  
  console.log(`[normalizeRealtimeEvents] Extracted ${out.length} objects from string length ${rawString.length}`);
  return out;
};

const getString = (...values) => {
  for (const v of values) {
    if (typeof v === 'string' && v.trim()) return v.trim();
    if (typeof v === 'number') return String(v);
  }
  return '';
};

const getNumber = (...values) => {
  for (const v of values) {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
    if (typeof v === 'string') {
      const p = parseInt(v, 10);
      if (Number.isFinite(p)) return p;
      const m = v.match(/-?\d+/);
      if (m) {
        const x = parseInt(m[0], 10);
        if (Number.isFinite(x)) return x;
      }
    }
  }
  return null;
};

const normalizeEventTypesList = (payload) => {
  let p = payload;
  if (typeof p === 'string') {
    try {
      p = JSON.parse(p);
    } catch {
      p = null;
    }
  }
  const data = p?.Data ?? p?.data ?? p;
  const arr = Array.isArray(data) ? data : [];
  return arr.filter((it) => it && typeof it === 'object');
};

const extractEmergencyEventTypeIds = (payload, list) => {
  const p = payload?.Data ?? payload?.data ?? payload;
  const candidates =
    p?.EmergencyEventTypeIds ??
    p?.emergencyEventTypeIds ??
    p?.EmergencyEventTypes ??
    p?.emergencyEventTypes ??
    payload?.EmergencyEventTypeIds ??
    payload?.emergencyEventTypeIds;

  if (Array.isArray(candidates)) {
    return candidates.map((x) => Number(x)).filter((n) => Number.isFinite(n) && n > 0);
  }

  const isTruthy = (v) => {
    if (v === true) return true;
    if (v === false) return false;
    const s = String(v ?? '').trim().toLowerCase();
    return s === '1' || s === 'true' || s === 'yes' || s === 'y';
  };

  const out = [];
  for (const it of list || []) {
    const raw = it;
    const id = getNumber(raw?.EventId, raw?.ID, raw?.Id, raw?.id, raw?.EventTypeId, raw?.eventTypeId);
    if (!id) continue;
    const flag =
      raw?.IsEmergency ??
      raw?.isEmergency ??
      raw?.IsEmergencyAlert ??
      raw?.isEmergencyAlert ??
      raw?.IsEmergencyEvent ??
      raw?.isEmergencyEvent ??
      raw?.IsEmergencyIncident ??
      raw?.isEmergencyIncident ??
      raw?.IsEmergencyType ??
      raw?.isEmergencyType;
    if (isTruthy(flag)) out.push(id);
  }
  return out;
};

const getEventTypeIdFromEvent = (event) => {
  const data = event?.Data ?? event?.data ?? event;
  return getNumber(
    data?.EventTypeId,
    data?.eventTypeId,
    data?.EventTypeID,
    data?.eventTypeID,
    data?.EventType,
    data?.eventType,
    data?.EventId,
    data?.eventId
  );
};

const getBackendIncidentPayload = (event) => {
  return event?.Data ?? event?.data ?? event;
};

const getBackendIncidentKey = (event) => {
  const data = event?.Data ?? event?.data ?? event;
  const type = (event?.Type ?? event?.type ?? '').toString().trim();
  const rawId = getString(
    data?.TransactionId,
    data?.transactionId,
    data?.IncidentId,
    data?.incidentId,
    data?.EventId,
    data?.eventId,
    data?.ID,
    data?.Id,
    data?.id
  );
  if (!rawId) return '';
  const dt = getString(
    data?.UpdateDateTime,
    data?.updateDateTime,
    data?.CaptureDateTime,
    data?.captureDateTime
  );
  const et = getString(
    data?.EventTypeId,
    data?.eventTypeId,
    data?.EventTypeID,
    data?.eventTypeID
  );
  // Use Date.now() if no update datetime is provided to ensure it triggers
  const fallbackDt = dt || Date.now().toString();
  const finalKey = type ? `${type}_${rawId}_${et}_${fallbackDt}` : `${rawId}_${et}_${fallbackDt}`;
  console.log(`Generated Key: ${finalKey} (rawId: ${rawId}, et: ${et}, dt: ${dt})`);
  return finalKey;
};

const getDisplayFieldsFromBackend = (raw, type) => {
  const eventTypeId = getNumber(
    raw?.EventTypeId,
    raw?.eventTypeId,
    raw?.EventTypeID,
    raw?.eventTypeID,
    raw?.EventId,
    raw?.eventId
  );

  const accidentType = getString(
    raw?.AccidentType,
    raw?.accidentType,
    raw?.AccidentTypeName,
    raw?.accidentTypeName,
    raw?.EventTypeName,
    raw?.eventTypeName,
    raw?.EventShortName,
    raw?.eventShortName
  );

  const location = getString(
    raw?.Location,
    raw?.location,
    raw?.AuditedGeocode,
    raw?.auditedGeocode,
    raw?.GeoCode,
    raw?.geoCode,
    raw?.Chainage,
    raw?.chainage,
    raw?.LpNumber,
    raw?.lpNumber,
    raw?.Lane,
    raw?.lane
  );

  const time = getString(
    raw?.CaptureDateTime,
    raw?.captureDateTime,
    raw?.UpdateDateTime,
    raw?.updateDateTime,
    raw?.Time,
    raw?.time,
    raw?.EventTime,
    raw?.eventTime
  );

  const severity = getString(
    raw?.Severity,
    raw?.severity,
    raw?.SeverityName,
    raw?.severityName
  );

  const assignedAmbulance = getString(
    raw?.AssignedAmbulanceDetails,
    raw?.assignedAmbulanceDetails,
    raw?.AssignedAmbulanceInfo,
    raw?.assignedAmbulanceInfo,
    raw?.AssignedAmbulance,
    raw?.assignedAmbulance,
    raw?.AmbulanceName,
    raw?.ambulanceName,
    raw?.AmbulanceNumber,
    raw?.ambulanceNumber,
    raw?.AmbulanceNo,
    raw?.ambulanceNo
  );

  const priority = getString(
    raw?.Priority,
    raw?.priority,
    raw?.PriorityName,
    raw?.priorityName,
    raw?.EventPriority,
    raw?.eventPriority
  );

  return {
    type,
    eventTypeId,
    accidentType,
    location,
    time,
    severity,
    assignedAmbulance,
    priority,
  };
};

const valueToText = (v) => {
  if (v == null) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
};

const buildKeyValueEntries = (raw, skipKeys) => {
  if (!raw || typeof raw !== 'object') return [];
  const skip = skipKeys instanceof Set ? skipKeys : new Set();
  const out = [];

  const process = (obj) => {
    for (const k of Object.keys(obj)) {
      if (skip.has(k)) continue;
      const val = obj[k];
      const lower = String(k).toLowerCase();
      if (lower.includes('base64') || lower.includes('image') || lower.includes('photo')) continue;

      if (val && typeof val === 'object' && !Array.isArray(val)) {
        process(val);
        continue;
      }

      const t = valueToText(val).trim();
      if (!t) continue;
      out.push([k, t]);
    }
  };

  process(raw);
  return out;
};

const isTruthy = (v) => {
  if (v === true) return true;
  if (v === false) return false;
  const s = String(v ?? '').trim().toLowerCase();
  return s === '1' || s === 'true' || s === 'yes' || s === 'y';
};

const isEmergencyEvent = (event) => {
  if (!event || typeof event !== 'object') return false;
  const data = event?.Data ?? event?.data ?? event;
  const type = (event?.Type ?? event?.type ?? '').toString().trim().toLowerCase();
  
  console.log(`[isEmergencyEvent] Checking: type="${type}"`);

  // VERY AGGRESSIVE: If it has ANY data and comes from /realtime-events, show it!
  if (data && typeof data === 'object' && Object.keys(data).length > 0) {
    console.log('[isEmergencyEvent] Matched: Object contains data');
    return true;
  }

  const keywords = ['popup', 'emergency', 'alert', 'accident', 'incident', 'newtransaction', 'event', 'message', 'wrong', 'direction', 'stopped', 'vehicle'];
  if (keywords.some(kw => type.includes(kw))) {
    console.log(`[isEmergencyEvent] Matched keyword in type: "${type}"`);
    return true;
  }

  const flag =
    data?.IsEmergency ??
    data?.isEmergency ??
    data?.IsEmergencyAlert ??
    data?.isEmergencyAlert ??
    data?.IsEmergencyEvent ??
    data?.isEmergencyEvent ??
    data?.IsEmergencyIncident ??
    data?.isEmergencyIncident ??
    data?.Emergency ??
    data?.emergency ??
    data?.IsEmergencyType ??
    data?.isEmergencyType;
  
  if (isTruthy(flag)) {
    console.log('[isEmergencyEvent] Matched truthy flag in data');
    return true;
  }
  
  console.log('[isEmergencyEvent] Event did not match any criteria.');
  return false;
};

const GlobalEmergencyModal = () => {
  const dispatch = useDispatch();
  const { visible, incident } = useSelector((state) => state.emergency);
  const { token } = useSelector((state) => state.auth);
  const seenIdsRef = useRef(new Set());
  const autoCloseRef = useRef(null);
  const pollingRef = useRef(null);
  const shake = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;

  // Add render logging
  console.log(`[GlobalEmergencyModal] Render: visible=${visible}, incident=${incident ? 'YES' : 'NO'}`);

  const hornHtml = useMemo(() => {
    const uri = buildHornWavDataUri();
    return `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1" /></head><body><audio id="horn" autoplay loop playsinline><source src="${uri}" type="audio/wav" /></audio><script>var a=document.getElementById('horn');a.volume=1.0;try{a.play().catch(function(){});}catch(e){}</script></body></html>`;
  }, []);

  const processIncomingPayload = useCallback((payload) => {
    if (payload === null || payload === undefined) return;
    
    console.log('--- processIncomingPayload START ---');
    console.log(`[processIncomingPayload] Type: ${typeof payload}, Length: ${payload?.length || 0}`);
    
    const events = normalizeRealtimeEvents(payload);
    console.log(`Processing ${events.length} normalized events.`);

    for (let i = 0; i < events.length; i += 1) {
      const event = events[i];
      if (!event) continue;

      const data = getBackendIncidentPayload(event);
      const eventTypeId = getEventTypeIdFromEvent(event);
      const type = (event?.Type ?? event?.type ?? '').toString().trim();
      
      console.log(`Event ${i}: type="${type}", eventTypeId=${eventTypeId}`);

      // If it's an emergency event by type or flag, or just ANY event from realtime-events
      // since user said "realtimeevent api ही only use karna hai" and wants modal to open.
      if (!isEmergencyEvent(event)) {
        console.log(`Event ${i} skipped: not recognized as emergency.`);
        continue;
      }

      const key = getBackendIncidentKey(event);
      if (key && seenIdsRef.current.has(key)) {
        console.log(`Event ${i} skipped: key "${key}" already seen.`);
        continue;
      }
      if (key) seenIdsRef.current.add(key);

      console.log(`>>> DISPATCHING openEmergency! EventTypeId: ${eventTypeId}, Key: ${key}`);
      dispatch(openEmergency({ eventTypeId, raw: data, type }));
    }
    console.log('--- processIncomingPayload END ---');
  }, [dispatch]);

  const lastVisibleRef = useRef(visible);
  useEffect(() => {
    if (visible !== lastVisibleRef.current) {
      console.log(`[GlobalEmergencyModal] VISIBILITY CHANGED: ${lastVisibleRef.current} -> ${visible}`);
      lastVisibleRef.current = visible;
    }
  }, [visible]);

  useEffect(() => {
    if (process.env.NODE_ENV === 'test') return;

    let isCancelled = false;
    const connect = async () => {
      if (isCancelled) return;
      try {
        // We use a stream-based listener instead of interval polling
        // because the server keeps the connection open (SSE).
        await getRealtimeEventsApi((chunk) => {
          if (!isCancelled) processIncomingPayload(chunk);
        });
      } catch (e) {
        console.warn('[GlobalEmergencyModal] Stream error:', e);
      } finally {
        // If stream closes, wait 5 seconds and reconnect
        if (!isCancelled) {
          console.log('[GlobalEmergencyModal] Reconnecting stream in 5s...');
          pollingRef.current = setTimeout(connect, 5000);
        }
      }
    };

    connect();
    return () => {
      isCancelled = true;
      if (pollingRef.current) clearTimeout(pollingRef.current);
      pollingRef.current = null;
    };
  }, [processIncomingPayload]);

  useEffect(() => {
    if (!visible) return;

    try {
      if (Platform.OS === 'android') {
        Vibration.vibrate([0, 500, 250, 500], false);
      } else {
        Vibration.vibrate();
      }
    } catch (e) {
    }

    const shakeAnim = Animated.loop(
      Animated.sequence([
        Animated.timing(shake, { toValue: 1, duration: 90, easing: Easing.linear, useNativeDriver: true }),
        Animated.timing(shake, { toValue: -1, duration: 90, easing: Easing.linear, useNativeDriver: true }),
        Animated.timing(shake, { toValue: 1, duration: 90, easing: Easing.linear, useNativeDriver: true }),
        Animated.timing(shake, { toValue: 0, duration: 90, easing: Easing.linear, useNativeDriver: true }),
      ])
    );

    const pulseAnim = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 260, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 260, easing: Easing.in(Easing.quad), useNativeDriver: true }),
      ])
    );

    shakeAnim.start();
    pulseAnim.start();

    autoCloseRef.current = setTimeout(() => {
      dispatch(closeEmergency());
    }, 30000);

    return () => {
      shakeAnim.stop();
      pulseAnim.stop();
      if (autoCloseRef.current) clearTimeout(autoCloseRef.current);
      autoCloseRef.current = null;
      shake.stopAnimation();
      pulse.stopAnimation();
      shake.setValue(0);
      pulse.setValue(0);
    };
  }, [dispatch, pulse, shake, visible, incident]);

  const handleClose = () => {
    dispatch(closeEmergency());
  };

  const ambulanceStyle = {
    transform: [
      {
        translateX: shake.interpolate({
          inputRange: [-1, 0, 1],
          outputRange: [-6, 0, 6],
        }),
      },
      {
        scale: pulse.interpolate({
          inputRange: [0, 1],
          outputRange: [1, 1.08],
        }),
      },
    ],
  };

  const rawIncident = incident && typeof incident === 'object'
    ? (incident?.raw && typeof incident.raw === 'object' ? incident.raw : incident)
    : null;
  const incidentType = (incident?.type ?? '').toString().trim();
  const fields = rawIncident ? getDisplayFieldsFromBackend(rawIncident, incidentType) : null;
  const isBlueModal = incidentType.toLowerCase().includes('side') || incidentType.toLowerCase().includes('facility');
  const cardColor = isBlueModal ? '#1D4ED8' : '#B91C1C';
  const subtitleParts = [];
  if (fields?.type) subtitleParts.push(fields.type);
  if (fields?.accidentType) subtitleParts.push(fields.accidentType);
  if (fields?.priority) subtitleParts.push(`Priority ${fields.priority}`);
  const subtitle = subtitleParts.join(' • ');
  const skipKeys = useMemo(() => {
    const keys = new Set();
    const add = (...names) => {
      for (const n of names) keys.add(n);
    };
    add(
      'Type', 'type',
      'EventTypeId', 'eventTypeId', 'EventTypeID', 'eventTypeID', 'EventId', 'eventId',
      'AccidentType', 'accidentType', 'AccidentTypeName', 'accidentTypeName', 'EventTypeName', 'eventTypeName', 'EventShortName', 'eventShortName',
      'Location', 'location', 'AuditedGeocode', 'auditedGeocode', 'GeoCode', 'geoCode', 'Chainage', 'chainage', 'LpNumber', 'lpNumber',
      'CaptureDateTime', 'captureDateTime', 'UpdateDateTime', 'updateDateTime', 'Time', 'time', 'EventTime', 'eventTime',
      'Severity', 'severity', 'SeverityName', 'severityName',
      'AssignedAmbulanceDetails', 'assignedAmbulanceDetails', 'AssignedAmbulanceInfo', 'assignedAmbulanceInfo',
      'AssignedAmbulance', 'assignedAmbulance', 'AmbulanceName', 'ambulanceName', 'AmbulanceNumber', 'ambulanceNumber', 'AmbulanceNo', 'ambulanceNo',
      'Priority', 'priority', 'PriorityName', 'priorityName', 'EventPriority', 'eventPriority',
      'EventId', 'eventId', 'EventMasterID', 'eventMasterID',
      'FacilityID', 'facilityID', 'PersonalID', 'personalID', 'ProfessionalID', 'professionalID', 'VehicleID', 'vehicleID',
      'EmployeeName', 'employeeName', 'EmployeeDepartment', 'employeeDepartment', 'AmbulanceType', 'ambulanceType',
      'DriverName', 'driverName', 'DriverLicenseNumber', 'driverLicenseNumber', 'DutyDate', 'dutyDate', 'ShiftType', 'shiftType'
    );
    return keys;
  }, []);
  const extraEntries = useMemo(() => buildKeyValueEntries(rawIncident, skipKeys), [rawIncident, skipKeys]);

  const ambulanceData = useMemo(() => {
    if (!rawIncident) return null;
    const f = rawIncident?.Facility ?? rawIncident?.facility ?? {};
    return {
      facilityID: getString(f?.FacilityID, f?.facilityID),
      personalID: getString(f?.PersonalID, f?.personalID),
      professionalID: getString(f?.ProfessionalID, f?.professionalID),
      vehicleID: getString(f?.VehicleID, f?.vehicleID),
      employeeName: getString(f?.EmployeeName, f?.employeeName),
      employeeDepartment: getString(f?.EmployeeDepartment, f?.employeeDepartment),
      ambulanceNumber: getString(f?.AmbulanceNumber, f?.ambulanceNumber, fields?.assignedAmbulance),
      ambulanceType: getString(f?.AmbulanceType, f?.ambulanceType),
      driverName: getString(f?.DriverName, f?.driverName),
      driverLicenseNumber: getString(f?.DriverLicenseNumber, f?.driverLicenseNumber),
      dutyDate: getString(f?.DutyDate, f?.dutyDate),
      shiftType: getString(f?.ShiftType, f?.shiftType),
    };
  }, [rawIncident, fields?.assignedAmbulance]);

  const hasAmbulanceData = ambulanceData && Object.values(ambulanceData).some(v => v);
  const showAmbulanceSection = hasAmbulanceData && fields?.eventTypeId === 1;

  if (!visible) return null;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={handleClose} statusBarTranslucent={false}>
      <View style={styles.overlay}>
        {/* Accident Card */}
        <View style={[styles.card, { backgroundColor: cardColor, marginBottom: fields?.eventTypeId === 1 ? 10 : 0 }]}>
          <TouchableOpacity style={styles.closeButton} onPress={handleClose} activeOpacity={0.8}>
            <Text style={styles.closeText}>✕</Text>
          </TouchableOpacity>

          <View style={styles.topRow}>
            <Animated.View style={ambulanceStyle}>
              <Image source={require('../assets/icons/ambulance.png')} style={styles.ambulance} />
            </Animated.View>
            <View style={styles.titleCol}>
              <Text style={styles.title}>ACCIDENT ALERT</Text>
              {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
            </View>
          </View>

          <View style={styles.section}>
            <View style={styles.compactRow}>
              <Text style={styles.label}>ID:</Text>
              <Text style={styles.value}>{String(fields?.eventTypeId || '-')}</Text>
            </View>
            <View style={styles.compactRow}>
              <Text style={styles.label}>Type:</Text>
              <Text style={styles.value}>{fields?.accidentType || '-'}</Text>
            </View>
            <View style={styles.compactRow}>
              <Text style={styles.label}>Loc:</Text>
              <Text style={styles.value} numberOfLines={1}>{fields?.location || '-'}</Text>
            </View>
          </View>
        </View>

        {/* Ambulance Card (Only for EventTypeId 1) */}
        {showAmbulanceSection ? (
          <View style={[styles.card, styles.ambulanceCard]}>
            <View style={styles.topRow}>
              <Image source={require('../assets/icons/ambulance.png')} style={[styles.ambulance, { tintColor: '#fff' }]} />
              <View style={styles.titleCol}>
                <Text style={styles.title}>AMBULANCE INFO</Text>
              </View>
            </View>
            <View style={styles.section}>
              <View style={styles.compactRow}>
                <Text style={styles.label}>Unit:</Text>
                <Text style={styles.value}>{ambulanceData.ambulanceNumber || '-'}</Text>
              </View>
              <View style={styles.row}>
                <Text style={styles.label}>Driver:</Text>
                <Text style={styles.value}>{ambulanceData.driverName || '-'}</Text>
              </View>
            </View>
          </View>
        ) : null}

        <View style={styles.footer}>
          <Text style={styles.footerText}>Auto closes in 30s</Text>
        </View>

        <View pointerEvents="none" style={styles.soundContainer}>
          <WebView
            source={{ html: hornHtml }}
            style={styles.soundWebView}
            javaScriptEnabled
            domStorageEnabled
            originWhitelist={['*']}
            mediaPlaybackRequiresUserAction={false}
            allowsInlineMediaPlayback
          />
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.88)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 10,
  },
  card: {
    width: '94%',
    maxWidth: 340,
    borderRadius: 12,
    backgroundColor: '#B91C1C',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.3)',
    padding: 10,
    elevation: 25,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.4,
    shadowRadius: 5,
  },
  ambulanceCard: {
    backgroundColor: '#1D4ED8',
    borderColor: 'rgba(255,255,255,0.4)',
  },
  closeButton: {
    position: 'absolute',
    right: 6,
    top: 6,
    zIndex: 10,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(0,0,0,0.4)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '900',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
    paddingRight: 24,
  },
  ambulance: {
    width: 38,
    height: 38,
    resizeMode: 'contain',
  },
  titleCol: {
    flex: 1,
    marginLeft: 8,
  },
  title: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '900',
    letterSpacing: 0.3,
  },
  subtitle: {
    color: 'rgba(255,255,255,0.95)',
    fontSize: 10,
    fontWeight: '700',
  },
  section: {
    backgroundColor: 'rgba(0,0,0,0.18)',
    borderRadius: 8,
    padding: 8,
  },
  compactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 2,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 3,
  },
  label: {
    width: 50,
    color: 'rgba(255,255,255,0.85)',
    fontSize: 10,
    fontWeight: '800',
  },
  value: {
    flex: 1,
    color: '#fff',
    fontSize: 11,
    fontWeight: '900',
    textAlign: 'left',
  },
  footer: {
    marginTop: 8,
  },
  footerText: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 9,
    fontWeight: '800',
  },
  soundContainer: {
    position: 'absolute',
    width: 1,
    height: 1,
    opacity: 0,
  },
  soundWebView: {
    width: 1,
    height: 1,
  },
});

export default GlobalEmergencyModal;