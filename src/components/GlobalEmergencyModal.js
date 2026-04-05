import React, { useCallback, useEffect, useMemo, useRef, useState} from 'react';
import { Animated, Easing, Image, Modal, PermissionsAndroid, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View, Vibration } from 'react-native';
import { WebView } from 'react-native-webview';
import { useDispatch, useSelector } from 'react-redux';
import { getEventTypesApi, getRealtimeEventsApi } from '../api/home.api';
import { addBlinkingCamera, closeEmergency, openEmergency, setEmergencyEventTypeIds, showLastP1Facility } from '../features/emergency/emergencySlice';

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
  // SSE stream can contain multiple "data: { ... }" lines or just "{ ... }"
  // We split by "data:" and then extract JSON from each part
  const parts = rawString.split(/data:\s*/i);
  
  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    
    // Find the first '{' and last '}' in this part
    const firstBrace = trimmed.indexOf('{');
    const lastBrace = trimmed.lastIndexOf('}');
    
    if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
      const jsonStr = trimmed.substring(firstBrace, lastBrace + 1);
      try {
        const obj = JSON.parse(jsonStr);
        if (Array.isArray(obj)) out.push(...obj);
        else out.push(obj);
      } catch (e) {
        // If nested parse fails, try a more granular approach if needed
        // but for most SSE this is enough.
      }
    } else {
      // Fallback: try to parse the whole trimmed part if it's not JSON-like
      try {
        const obj = JSON.parse(trimmed);
        if (Array.isArray(obj)) out.push(...obj);
        else out.push(obj);
      } catch (e) {}
    }
  }
  
  if (out.length > 0) {
    console.log(`[normalizeRealtimeEvents] Extracted ${out.length} objects from string length ${rawString.length}`);
  }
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
  console.log("EVENT   239:", event.Type);
  return event?.Data ?? event?.data ?? event;
};

const getBackendIncidentKey = (event) => {
  const data = event?.Data ?? event?.data ?? event;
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
  
  const et = getString(
    data?.EventTypeId,
    data?.eventTypeId,
    data?.EventTypeID,
    data?.eventTypeID
  );

  // Use a stable key: TransactionId + EventTypeId
  // Removed timestamp to prevent duplicates if the same event comes with a new time
  if (!rawId) return `temp_${Date.now()}`;
  return `${rawId}_${et || '0'}`;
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

  let accidentType = getString(
    raw?.AccidentType,
    raw?.accidentType,
    raw?.AccidentTypeName,
    raw?.accidentTypeName,
    raw?.EventTypeName,
    raw?.eventTypeName,
    raw?.EventShortName,
    raw?.eventShortName,
    type // Fallback to the 'type' string if all else is empty
  );

  // DEDUP: Remove repeated words like "ACCIDENT ACCIDENT"
  if (accidentType) {
    const words = accidentType.split(/\s+/);
    const uniqueWords = [];
    const seen = new Set();
    for (const w of words) {
      const lw = w.toLowerCase();
      if (lw && !seen.has(lw)) {
        uniqueWords.push(w);
        seen.add(lw);
      }
    }
    accidentType = uniqueWords.join(' ');
  }

  const isFog = 
    accidentType.toLowerCase().includes('fog') || 
    type.toLowerCase().includes('fog') ||
    eventTypeId === 5;

  const lpNumber = getString(
    raw?.LpNumber,
    raw?.lpNumber,
    raw?.VehicleNumber,
    raw?.vehicleNumber,
    raw?.LicensePlate,
    raw?.licensePlate
  );

  const speed = getString(
    raw?.VehicleSpeed,
    raw?.vehicleSpeed,
    raw?.Speed,
    raw?.speed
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

  const vehicleType = getString(
    raw?.VehicleType,
    raw?.vehicleType,
    raw?.VehicleTypeName,
    raw?.vehicleTypeName,
    raw?.Class,
    raw?.class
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
    lpNumber,
    speed,
    isFog,
    vehicleType,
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

const cleanTitle = (str) => {
  if (!str) return '';
  const parts = str.split(/\s+/).filter(Boolean);
  if (parts.length === 2 && parts[0].toLowerCase() === parts[1].toLowerCase()) {
    return parts[0].toUpperCase();
  }
  return str.toUpperCase();
};

const isEmergencyEvent = (event) => {
  if (!event || typeof event !== 'object') return false;
  const data = event?.Data ?? event?.data ?? event;
  const type = (event?.Type ?? event?.type ?? '').toString().trim().toLowerCase();
  
  // Explicitly remove "Emergency Alert" generic type
  if (type === 'emergency alert' || type === 'emergencyalert') return false;

  // If it has ANY data that looks like a transaction or incident, show it!
  if (data && typeof data === 'object') {
    const rawId = getString(
      data?.TransactionId, data?.transactionId,
      data?.IncidentId, data?.incidentId,
      data?.EventId, data?.eventId,
      data?.ID, data?.Id, data?.id
    );
    if (rawId) return true;
    
    // Check if it has enough fields to be an event
    const keys = Object.keys(data);
    if (keys.length > 3) return true;
  }

  const keywords = ['popup', 'emergency', 'alert', 'accident', 'incident', 'event', 'message', 'wrong', 'direction', 'stopped', 'vehicle', 'overspeed'];
  if (keywords.some(kw => type.includes(kw))) {
    // Re-check generic again to be sure
    if (type.includes('emergency alert')) return false;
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
  
  if (isTruthy(flag)) return true;
  return false;
};

const parsePriorityFromRaw = (raw) => {
  if (!raw || typeof raw !== 'object') return null;
  const p = getNumber(
    raw?.EventPriority, 
    raw?.eventPriority, 
    raw?.Priority, 
    raw?.priority,
    raw?.Data?.Priority,
    raw?.Data?.EventPriority
  );
  if (p === 1 || p === 2 || p === 3) return p;
  const s = getString(raw?.Priority, raw?.priority, raw?.PriorityName, raw?.priorityName).toLowerCase();
  if (s.includes('high') || s.includes('critical') || s.includes('urgent')) return 1;
  if (s.includes('medium') || s.includes('normal')) return 2;
  if (s.includes('low')) return 3;
  return null;
};

const GlobalEmergencyModal = () => {
  const dispatch = useDispatch();
  const { visible, incident } = useSelector((state) => state.emergency);
  const seenIdsRef = useRef(new Map());
  const DEDUP_WINDOW_MS = 10000;
  const autoCloseRef = useRef(null);
  const pollingRef = useRef(null);
  const shake = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;
  const [eventTypesMap, setEventTypesMap] = useState({});

  const hornHtml = useMemo(() => {
    let srcUri = '';
    try {
      const asset = Image.resolveAssetSource(require('../assets/sounds/siren.mp3'));
      srcUri = asset?.uri || '';
    } catch (e) {}
    const uri = srcUri || 'https://www.soundjay.com/mechanical/sounds/siren-1.mp3';
    const mime = 'audio/mpeg';
    return `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1" /></head><body><audio id="horn" loop preload="auto" playsinline><source src="${uri}" type="${mime}" /></audio><script>var a=document.getElementById('horn');try{a.volume=1.0;a.pause();a.currentTime=0;}catch(e){}</script></body></html>`;
  }, []);

  const hornWebRef = useRef(null);
  const hornStopTimerRef = useRef(null);
  const shouldHornRef = useRef(false);

  const playHorn = useCallback(() => {
    try {
      if (hornWebRef.current) {
        hornWebRef.current.injectJavaScript(`(function(){var a=document.getElementById('horn'); if(a){ a.loop=true; a.volume=1.0; try{a.play().catch(function(){});}catch(e){} }})();`);
      }
    } catch {}
  }, []);

  const stopHorn = useCallback(() => {
    try {
      if (hornWebRef.current) {
        hornWebRef.current.injectJavaScript(`(function(){var a=document.getElementById('horn'); if(a){ try{a.pause(); a.currentTime=0;}catch(e){} }})();`);
      }
    } catch {}
  }, []);

  const processIncomingPayload = useCallback((payload) => {
    if (!payload) return;
    const events = normalizeRealtimeEvents(payload);
    if (!events.length) return;

    console.log(`--- [DEBUG] Processing batch of ${events.length} events`);

    // 1. DEDUPLICATION & FILTERING
    // We filter out NewTransactions and already processed events in this batch
    const now = Date.now();
    const validEvents = events.filter(event => {
      if (!event) return false;
      const type = getString(event?.Type, event?.type, '').trim().toLowerCase();
      if (type.includes('newtransaction')) return false;

      const data = getBackendIncidentPayload(event);
      if (!data) return false;

      const baseKey = getBackendIncidentKey(event);
      const eventTypeId = getEventTypeIdFromEvent(event);
      // For deduplication, we use baseKey + type to distinguish Overspeed vs Incident for same TransactionId
      const dedupKey = `${baseKey}_${type}`;

      if (seenIdsRef.current.has(dedupKey)) {
        const lastSeen = seenIdsRef.current.get(dedupKey);
        if (now - lastSeen < DEDUP_WINDOW_MS) {
          return false; // Skip if seen recently
        }
      }
      seenIdsRef.current.set(dedupKey, now);
      return true;
    });

    if (!validEvents.length) return;

    // 2. PRE-SORTING
    // We MUST process Incidents BEFORE Overspeed so the queue sets the correct active incident first.
    // This prevents the 1-second flash of Overspeed.
    const sortedEvents = [...validEvents].sort((a, b) => {
      const typeA = getString(a?.Type, a?.type, '').toLowerCase();
      const typeB = getString(b?.Type, b?.type, '').toLowerCase();
      
      const isA_Overspeed = typeA.includes('speed') || typeA.includes('overspeed');
      const isB_Overspeed = typeB.includes('speed') || typeB.includes('overspeed');

      if (!isA_Overspeed && isB_Overspeed) return -1; // Incident (a) first
      if (isA_Overspeed && !isB_Overspeed) return 1;  // Incident (b) first
      return 0;
    });

    // 3. DISPATCHING
    for (const event of sortedEvents) {
      const type = getString(event?.Type, event?.type, '').trim();
      const data = getBackendIncidentPayload(event);
      const eventTypeId = getEventTypeIdFromEvent(event);
      
      const vehicleSpeed = Number(data?.VehicleSpeed || data?.vehicleSpeed || data?.Speed || data?.speed || 0);
      const isSpeedAlert = type.toLowerCase().includes('speedalert');
      
      const isOverspeed =
        isSpeedAlert ||
        type.toLowerCase().includes('overspeed') ||
        type.toLowerCase().includes('over speed') ||
        data?.IsOverspeed === true ||
        data?.isOverspeed === true ||
        vehicleSpeed >= 100;

      const isPopupEvent = 
        type.toLowerCase().includes('popup') || 
        isEmergencyEvent(event);

      if (!isOverspeed && !isPopupEvent) continue;

      const baseKey = getBackendIncidentKey(event);
      const rawId = getString(data?.TransactionId, data?.transactionId, data?.IncidentId, data?.incidentId, data?.EventId, data?.eventId);
      
      const etShort = getString(eventTypesMap?.[eventTypeId]?.short);
      const etLong = getString(eventTypesMap?.[eventTypeId]?.long);
      
      let eventName = etShort || etLong || type || 'INCIDENT';
      if (etLong && etShort && etLong !== etShort && !etLong.includes(etShort)) {
        eventName = `${etShort} ${etLong}`;
      }

      let priority = parsePriorityFromRaw(data);
      // For popups, if priority is not specified, default to 1 for side/center
      if (!priority && (type.toLowerCase().includes('side') || type.toLowerCase().includes('center'))) {
        priority = 1;
      }

      // PRIORITY 1 LOGIC: 
      // If priority is 1, we show the facility/ambulance data automatically.
      // We only want ONE modal for P1 events.
      if (priority === 1) {
        // If it's P1, we only process ONE of the possible types to avoid double modals
        // Usually, EventPopupSide is the one with Facility data.
        if (type.toLowerCase().includes('popupcenter') || type.toLowerCase().includes('speedalert')) {
          console.log(`[P1 Logic] Skipping redundant P1 modal for type: ${type}`);
          continue; 
        }
      }

      // Dispatch Incident
      if (isPopupEvent) {
        dispatch(openEmergency({ 
          eventTypeId, 
          raw: data, 
          type: eventName, 
          isOverspeed: false, 
          priority: priority,
          showAmbulanceData: priority === 1 || String(priority).includes('1'),
          key: baseKey,
          rawId: rawId
        }));
      }

      // Dispatch Overspeed (Only if not already handled by a P1 modal)
      if (isOverspeed && priority !== 1) {
        const osKey = `${baseKey}_OVERSPEED`;
        dispatch(openEmergency({ 
          eventTypeId, 
          raw: data, 
          type: 'OVERSPEED', 
          isOverspeed: true, 
          priority: priority, 
          showAmbulanceData: false,
          key: osKey,
          rawId: rawId
        }));
      }

      // Camera blinking
      const cameraCode = getString(data?.VidsCameraCode, data?.VidsCode, data?.Code, data?.CameraCode, data?.DeviceCode, data?.Lane);
      if (cameraCode) {
        dispatch(addBlinkingCamera({ 
          code: cameraCode, 
          color: (priority === 1 || isOverspeed) ? 'red' : 'yellow', 
          durationMs: 60000 
        }));
      }
    }
  }, [dispatch, eventTypesMap]);

  useEffect(() => {
    let isCancelled = false;
    const connect = async () => {
      if (isCancelled) return;
      try {
        await getRealtimeEventsApi((chunk) => {
          if (!isCancelled) processIncomingPayload(chunk);
        });
      } catch (e) {
      } finally {
        if (!isCancelled) pollingRef.current = setTimeout(connect, 5000);
      }
    };
    connect();
    return () => {
      isCancelled = true;
      if (pollingRef.current) clearTimeout(pollingRef.current);
    };
  }, [processIncomingPayload]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await getEventTypesApi();
        const list = normalizeEventTypesList(res);
        const map = {};
        for (const it of list) {
          const id = getNumber(it?.EventId, it?.ID, it?.Id, it?.id, it?.EventTypeId, it?.eventTypeId);
          if (!id) continue;
          map[id] = {
            short: getString(it?.EventShortName, it?.eventShortName),
            long: getString(it?.EventLongName, it?.eventLongName, it?.EventName, it?.eventName),
          };
        }
        if (active) setEventTypesMap(map);
        const emerIds = extractEmergencyEventTypeIds(res, list);
        if (emerIds.length) dispatch(setEmergencyEventTypeIds(emerIds));
      } catch (e) {}
    })();
    return () => { active = false; };
  }, [dispatch]);

  useEffect(() => {
    if (!visible || !incident) return;
    
    if (autoCloseRef.current) clearTimeout(autoCloseRef.current);
    autoCloseRef.current = setTimeout(() => {
      stopHorn();
      dispatch(closeEmergency());
    }, 60000);

    // Siren logic - ONLY for Priority 1
    const p = Number(incident.priority) || Number(fields?.priority) || 0;
    const isP1 = p === 1;
    // ALWAYS play for P1 unless it's a plain overspeed alert (unless specifically requested)
    const shouldHorn = isP1 && !incident.isOverspeed; 
    
    console.log(`[Siren] Priority: ${p}, Is P1: ${isP1}, Is Overspeed: ${incident.isOverspeed}, Should Horn: ${shouldHorn}`);

    if (shouldHorn) {
      playHorn();
      if (hornStopTimerRef.current) clearTimeout(hornStopTimerRef.current);
      hornStopTimerRef.current = setTimeout(() => { 
        stopHorn(); 
      }, 60000);
    } else {
      stopHorn();
    }

    const shakeAnim = Animated.loop(
      Animated.sequence([
        Animated.timing(shake, { toValue: 1, duration: 90, useNativeDriver: true }),
        Animated.timing(shake, { toValue: -1, duration: 90, useNativeDriver: true }),
        Animated.timing(shake, { toValue: 0, duration: 90, useNativeDriver: true }),
      ])
    );
    const pulseAnim = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 260, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 260, useNativeDriver: true }),
      ])
    );
    shakeAnim.start();
    pulseAnim.start();
    return () => {
      shakeAnim.stop();
      pulseAnim.stop();
      stopHorn();
      // Ensure horn timer is cleared on cleanup
      if (hornStopTimerRef.current) clearTimeout(hornStopTimerRef.current);
    };
  }, [dispatch, playHorn, pulse, shake, stopHorn, visible, incident]);

  const handleClose = () => {
    stopHorn();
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

  const rawIncident = incident?.raw ?? incident;
  // console.log('--- Raw Incident Data Source ---', rawIncident);

  const incidentType = (incident?.type ?? '').toString().trim();
  const fields = rawIncident ? getDisplayFieldsFromBackend(rawIncident, incidentType) : null;
  const isBlueModal = incident?.showAmbulanceOnly || incidentType.toLowerCase().includes('side') || incidentType.toLowerCase().includes('facility');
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
      'Priority', 'priority', 'PriorityName', 'priorityName', 'EventPriority', 'eventPriority',
      'EventMasterID', 'eventMasterID',
      'FacilityID', 'facilityID', 'PersonalID', 'personalID', 'ProfessionalID', 'professionalID', 'VehicleID', 'vehicleID',
      'EmployeeName', 'employeeName', 'EmployeeDepartment', 'employeeDepartment', 'AmbulanceType', 'ambulanceType',
      'DriverName', 'driverName', 'DriverLicenseNumber', 'driverLicenseNumber', 'DutyDate', 'dutyDate', 'ShiftType', 'shiftType',
      'Facility', 'facility'
    );
    return keys;
  }, []);
  const extraEntries = useMemo(() => buildKeyValueEntries(rawIncident, skipKeys), [rawIncident, skipKeys]);

  const ambulanceData = useMemo(() => {
    if (!rawIncident) return null;

    let r = rawIncident;
    if (typeof r === 'string' && r.trim().startsWith('{')) {
      try {
        r = JSON.parse(r);
        console.log('--- Parsed Stringified Raw Incident ---', r);
      } catch (e) {
        console.error('Failed to parse stringified Raw Incident:', e);
      }
    }

    let d = r?.Data ?? r?.data ?? {};
    if (typeof d === 'string' && d.trim().startsWith('{')) {
      try {
        d = JSON.parse(d);
        console.log('--- Parsed Stringified Data Field ---', d);
      } catch (e) {
        console.error('Failed to parse stringified Data field:', e);
      }
    }

    // CRITICAL: Search for Facility object in multiple locations, including nested inside the parsed 'd'
    let f = d?.Facility ?? d?.facility ?? r?.Facility ?? r?.facility ?? (typeof d === 'object' ? d : {}); 
    if (typeof f === 'string' && f.trim().startsWith('{')) {
      try {
        f = JSON.parse(f);
        console.log('--- Parsed Stringified Facility Field ---', f);
      } catch (e) {
        console.error('Failed to parse stringified Facility field:', e);
      }
    }

    console.log('--- Final Facility Source (f) ---', f);
    console.log('--- Checking keys in f ---', Object.keys(f || {}));
    
    // Mapping keys EXACTLY as they appear in the user's labels
    // We try multiple sources: f (facility object), d (Data field), r (Root raw payload)
    const data = {
      'Facility ID': getString(f?.FacilityID, f?.facilityID, f?.FacilityId, f?.facilityId, f?.id, f?.ID, d?.FacilityID, d?.facilityID, r?.FacilityID, r?.facilityID, r?.FacilityId, r?.facilityId),
      'Personal ID': getString(f?.PersonalID, f?.personalID, f?.PersonalId, f?.personalId, d?.PersonalID, d?.personalID, r?.PersonalID, r?.personalID, r?.PersonalId, r?.personalId),
      'Professional ID': getString(f?.ProfessionalID, f?.professionalID, f?.ProfessionalId, f?.professionalId, d?.ProfessionalID, d?.professionalID, r?.ProfessionalID, r?.professionalID, r?.ProfessionalId, r?.professionalId),
      'Vehicle ID': getString(f?.VehicleID, f?.vehicleID, f?.VehicleId, f?.vehicleId, d?.VehicleID, d?.vehicleID, r?.VehicleID, r?.vehicleID, r?.VehicleId, r?.vehicleId),
      'Employee Name': getString(f?.EmployeeName, f?.employeeName, d?.EmployeeName, d?.employeeName, r?.EmployeeName, r?.employeeName, f?.DriverName, f?.driverName, d?.DriverName, d?.driverName, r?.DriverName, r?.driverName, f?.Employee, f?.employee, d?.Employee, d?.employee),
      'Employee Department': getString(f?.EmployeeDepartment, f?.employeeDepartment, d?.EmployeeDepartment, d?.employeeDepartment, r?.EmployeeDepartment, r?.employeeDepartment, d?.Department, d?.department, r?.Department, r?.department),
      'Ambulance Number': getString(f?.AmbulanceNumber, f?.ambulanceNumber, f?.AmbulanceNo, f?.ambulanceNo, d?.AmbulanceNumber, d?.ambulanceNumber, r?.AmbulanceNumber, r?.ambulanceNumber, r?.AmbulanceNo, r?.ambulanceNo, fields?.assignedAmbulance),
      'Ambulance Type': getString(f?.AmbulanceType, f?.ambulanceType, d?.AmbulanceType, d?.ambulanceType, r?.AmbulanceType, r?.ambulanceType),
      'Driver Name': getString(f?.DriverName, f?.driverName, d?.DriverName, d?.driverName, r?.DriverName, r?.driverName, f?.EmployeeName, f?.employeeName, d?.EmployeeName, d?.employeeName, r?.EmployeeName, r?.employeeName, f?.Driver, f?.driver, d?.Driver, d?.driver),
      'Driver License Number': getString(f?.DriverLicenseNumber, f?.driverLicenseNumber, d?.DriverLicenseNumber, d?.driverLicenseNumber, r?.DriverLicenseNumber, r?.driverLicenseNumber, f?.LicenseNumber, f?.licenseNumber, d?.LicenseNumber, d?.licenseNumber, r?.LicenseNumber, r?.licenseNumber, f?.License, f?.license, d?.License, d?.license),
      'Duty Date': getString(f?.DutyDate, f?.dutyDate, d?.DutyDate, d?.dutyDate, r?.DutyDate, r?.dutyDate),
      'Shift Type': getString(f?.ShiftType, f?.shiftType, d?.ShiftType, d?.shiftType, r?.ShiftType, r?.shiftType),
    };

    console.log('--- Mapped Ambulance Data (Final) ---', data);
    return data;
  }, [rawIncident, fields?.assignedAmbulance]);

  const hasAmbulanceData = useMemo(() => {
    if (!ambulanceData) return false;
    // If any field has a real value (not '-' and not empty), we have data
    return Object.values(ambulanceData).some(v => v && v !== '-' && v !== '');
  }, [ambulanceData]);

  const getIconForType = (type, isOverspeed) => {
    const t = (type || '').toLowerCase();
    if (isOverspeed || t.includes('speed')) return require('../assets/icons/VidsEventsIcons/over speed.png');
    if (t.includes('wrong') || t.includes('direction')) return require('../assets/icons/VidsEventsIcons/Wrong Direction.png');
    if (t.includes('accident') || t.includes('crash')) return require('../assets/icons/VidsEventsIcons/Accidents.png');
    if (t.includes('fog')) return require('../assets/icons/VidsEventsIcons/fog.png');
    if (t.includes('fire')) return require('../assets/icons/VidsEventsIcons/fire.png');
    if (t.includes('animal')) return require('../assets/icons/VidsEventsIcons/Animal Crossing.png');
    if (t.includes('debris')) return require('../assets/icons/VidsEventsIcons/Debris.png');
    return require('../assets/icons/ambulance.png');
  };

  if (!visible || !incident) return null;

  const headerIcon = getIconForType(fields?.accidentType || incidentType, incident.isOverspeed);
  const showAmbulanceBelow = !incident.isOverspeed && incident.showAmbulanceData;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={handleClose} statusBarTranslucent={false}>
      <View style={styles.overlay}>
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          <View style={styles.stackContainer}>
            <View style={{ width: '100%', alignItems: 'center' }}>
              {!incident.showAmbulanceOnly && (
                <View style={[styles.card, { marginBottom: showAmbulanceBelow ? 10 : 0 }]}>
                  <View style={[styles.topRow, { backgroundColor: '#B91C1C' }]}>
                    <TouchableOpacity style={styles.closeButton} onPress={handleClose} activeOpacity={0.7}>
                      <Text style={styles.closeText}>CLOSE</Text>
                    </TouchableOpacity>
                    <TouchableOpacity 
                      onPress={() => {
                        console.log('--- Ambulance Icon Tapped ---');
                        dispatch(showLastP1Facility());
                      }} 
                      activeOpacity={0.7}
                      hitSlop={{ top: 40, bottom: 40, left: 40, right: 40 }}
                      style={{ padding: 15, zIndex: 9999, elevation: 10 }}
                    >
                      <Animated.View style={ambulanceStyle}>
                        <Image source={require('../assets/icons/ambulance.png')} style={[styles.ambulance, { tintColor: '#fff' }]} />
                      </Animated.View>
                    </TouchableOpacity>
                    <View style={styles.titleCol}>
                      <Text style={styles.title}>
                        {cleanTitle(
                          incident.isOverspeed ? 'OVERSPEED' : (fields?.accidentType || incident.type || 'ALERT')
                        )}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.section}>
                    {incident.isOverspeed ? (
                      <>
                        <View style={styles.row}>
                          <Text style={styles.label}>Transaction ID:</Text>
                          <Text style={styles.value}>{getString(rawIncident?.TransactionId, rawIncident?.transactionId, rawIncident?.IncidentId, rawIncident?.incidentId, '-')}</Text>
                        </View>
                        <View style={styles.row}>
                          <Text style={styles.label}>License Plate:</Text>
                          <Text style={styles.value}>{fields?.lpNumber || '-'}</Text>
                        </View>
                        <View style={styles.row}>
                          <Text style={styles.label}>Vehicle Type:</Text>
                          <Text style={styles.value}>{fields?.vehicleType || '-'}</Text>
                        </View>
                        <View style={styles.row}>
                          <Text style={styles.label}>Speed:</Text>
                          <Text style={styles.value}>{(fields?.speed !== null && fields?.speed !== undefined && fields?.speed !== '') ? `${fields.speed} km/h` : '-'}</Text>
                        </View>
                        <View style={styles.row}>
                          <Text style={styles.label}>Time Detected:</Text>
                          <Text style={styles.value}>{fields?.time || '-'}</Text>
                        </View>
                        {extraEntries.length > 0 && (
                          <>
                            <View style={styles.divider} />
                            {extraEntries.map(([k, v], i) => (
                              <View key={`extra_os_${i}`} style={styles.row}>
                                <Text style={styles.label}>{k}:</Text>
                                <Text style={styles.value}>{v}</Text>
                              </View>
                            ))}
                          </>
                        )}
                      </>
                    ) : (
                      <>
                        <View style={styles.row}>
                          <Text style={styles.label}>Transaction ID:</Text>
                          <Text style={styles.value}>{getString(rawIncident?.TransactionId, rawIncident?.transactionId, rawIncident?.IncidentId, rawIncident?.incidentId, '-')}</Text>
                        </View>
                        <View style={styles.row}>
                          <Text style={styles.label}>Capture Date:</Text>
                          <Text style={styles.value}>{fields?.time || '-'}</Text>
                        </View>
                        <View style={styles.row}>
                          <Text style={styles.label}>License Plate:</Text>
                          <Text style={styles.value}>{fields?.lpNumber || '-'}</Text>
                        </View>
                        <View style={styles.row}>
                          <Text style={styles.label}>Event Type:</Text>
                          <Text style={styles.value}>{fields?.accidentType || '-'}</Text>
                        </View>
                        <View style={styles.row}>
                          <Text style={styles.label}>Lane:</Text>
                          <Text style={styles.value}>{fields?.location || '-'}</Text>
                        </View>
                        <View style={styles.row}>
                          <Text style={styles.label}>Vehicle Speed:</Text>
                          <Text style={styles.value}>{(fields?.speed !== null && fields?.speed !== undefined && fields?.speed !== '') ? `${fields.speed} km/h` : '-'}</Text>
                        </View>
                        <View style={styles.row}>
                          <Text style={styles.label}>Vehicle Type:</Text>
                          <Text style={styles.value}>{fields?.vehicleType || '-'}</Text>
                        </View>
                        {extraEntries.length > 0 && (
                          <>
                            <View style={styles.divider} />
                            {extraEntries.map(([k, v], i) => (
                              <View key={`extra_${i}`} style={styles.row}>
                                <Text style={styles.label}>{k}:</Text>
                                <Text style={styles.value}>{v}</Text>
                              </View>
                            ))}
                          </>
                        )}
                      </>
                    )}
                  </View>
                </View>
              )}
              {(incident.showAmbulanceOnly || showAmbulanceBelow) && (
                <View style={[styles.card, styles.ambulanceCard]}>
                  <View style={[styles.topRow, { backgroundColor: '#1E40AF' }]}>
                    {incident.showAmbulanceOnly && (
                      <TouchableOpacity style={styles.closeButton} onPress={handleClose} activeOpacity={0.7}>
                        <Text style={styles.closeText}>CLOSE</Text>
                      </TouchableOpacity>
                    )}
                    <Image source={require('../assets/icons/ambulance.png')} style={[styles.ambulance, { tintColor: '#fff' }]} />
                    <View style={styles.titleCol}>
                      <Text style={styles.title}>
                        {cleanTitle(
                          incident.isOverspeed ? 'OVERSPEED' : (fields?.accidentType || incident.type || 'INCIDENT')
                        )}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.section}>
                    {hasAmbulanceData ? Object.entries(ambulanceData).map(([k, v], i) => (
                      <View key={`amb_${i}`} style={styles.row}>
                        <Text style={styles.label}>{k}:</Text>
                        <Text style={styles.value}>{v || '-'}</Text>
                      </View>
                    )) : (
                      <View style={styles.row}>
                        <Text style={[styles.label, { textAlign: 'center' }]}>No detailed facility data available</Text>
                      </View>
                    )}
                  </View>
                </View>
              )}
            </View>
          </View>
        </ScrollView>

        <View style={styles.footer}>
          <Text style={styles.footerText}>Auto closes in 60s</Text>
        </View>

        <View pointerEvents="none" style={styles.soundContainer}>
          <WebView
            ref={hornWebRef}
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
    padding: 10,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingVertical: 40,
  },
  stackContainer: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
    minHeight: 600,
  },
  card: {
    width: '94%',
    maxWidth: 380,
    borderRadius: 12,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#ddd',
    padding: 0, // Header will have its own padding
    elevation: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
    overflow: 'hidden',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
  },
  ambulance: {
    width: 32,
    height: 32,
    resizeMode: 'contain',
  },
  titleCol: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 40, // Reduced since we don't have subtitle
  },
  title: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
    textTransform: 'uppercase',
    textAlign: 'center',
  },
  subtitle: {
    color: 'rgba(255,255,255,0.8)',
    fontSize: 10,
    fontWeight: '600',
  },
  section: {
    backgroundColor: '#f8f9fa',
    padding: 12,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
    borderBottomWidth: 0.5,
    borderBottomColor: '#eee',
  },
  label: {
    color: '#444',
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
  },
  value: {
    color: '#000',
    fontSize: 12,
    fontWeight: 'bold',
    textAlign: 'right',
    flex: 1,
  },
  closeButton: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    justifyContent: 'center',
    paddingHorizontal: 15,
    zIndex: 100,
  },
  closeText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: 'bold',
    textTransform: 'uppercase',
  },
  ambulanceCard: {
    marginTop: 10,
  },
  divider: {
    height: 1,
    backgroundColor: '#eee',
    marginVertical: 8,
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
