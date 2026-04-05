import { createSlice } from '@reduxjs/toolkit';

const getRawIdFromRaw = (raw) => {
  if (!raw) return '';
  let r = raw;
  if (typeof r === 'string' && r.trim().startsWith('{')) {
    try {
      r = JSON.parse(r);
    } catch (e) {}
  }
  const val =
    r?.TransactionId ||
    r?.transactionId ||
    r?.IncidentId ||
    r?.incidentId ||
    r?.EventId ||
    r?.eventId ||
    r?.ID ||
    r?.Id ||
    r?.id ||
    '';
  return String(val).trim();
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
  }
  return null;
};

const parsePriorityFromRaw = (raw) => {
  const p = getNumber(raw?.EventPriority, raw?.eventPriority, raw?.Priority, raw?.priority);
  if (p === 1 || p === 2 || p === 3) return p;
  const s = getString(raw?.Priority, raw?.priority, raw?.PriorityName, raw?.priorityName).toLowerCase();
  if (s.includes('high') || s.includes('critical') || s.includes('urgent')) return 1;
  if (s.includes('medium') || s.includes('normal')) return 2;
  if (s.includes('low')) return 3;
  return null;
};

const mergeSafe = (oldVal, newVal) => {
  if (!oldVal) return newVal;
  if (!newVal) return oldVal;
  
  let o = oldVal;
  let n = newVal;

  if (typeof o === 'string' && o.trim().startsWith('{')) {
    try { o = JSON.parse(o); } catch (e) {}
  }
  if (typeof n === 'string' && n.trim().startsWith('{')) {
    try { n = JSON.parse(n); } catch (e) {}
  }

  if (typeof o !== 'object' || typeof n !== 'object') return n;
  
  const merged = { ...o, ...n };
  
  // Deep merge 'Data' or 'data' property if it exists in both
  let oldData = o.Data || o.data;
  let newData = n.Data || n.data;

  if (typeof oldData === 'string' && oldData.trim().startsWith('{')) {
    try { oldData = JSON.parse(oldData); } catch (e) {}
  }
  if (typeof newData === 'string' && newData.trim().startsWith('{')) {
    try { newData = JSON.parse(newData); } catch (e) {}
  }
  
  if (oldData && newData && typeof oldData === 'object' && typeof newData === 'object') {
    merged.Data = { ...oldData, ...newData };
  }
  
  return merged;
};

const isEmergencyTypeId = (state, id) => {
  if (!id) return false;
  return (state.emergencyEventTypeIds || []).includes(Number(id));
};

const orderQueue = (queue) => {
  if (!Array.isArray(queue)) return [];
  const out = [...queue];
  out.sort((a, b) => {
    // 0. Manual facility view (from ambulance icon click) is absolute top priority
    const aFac = !!a.showAmbulanceOnly;
    const bFac = !!b.showAmbulanceOnly;
    if (aFac && !bFac) return -1;
    if (!aFac && bFac) return 1;

    // 1. Regular Incidents (EventPopupSide/Center/Corner) ALWAYS come BEFORE SpeedAlert
    const aSpd = !!a.isOverspeed;
    const bSpd = !!b.isOverspeed;
    if (!aSpd && bSpd) return -1;
    if (aSpd && !bSpd) return 1;

    // 2. Sort by Priority (P1 < P2 < P3)
    const pA = Number(a.priority) || 3;
    const pB = Number(b.priority) || 3;
    if (pA !== pB) return pA - pB;

    // 3. Newest arrived events (LIFO) for same priority - Descending arrivedAt
    const tA = Number(a.arrivedAt) || 0;
    const tB = Number(b.arrivedAt) || 0;
    if (tA !== tB) return tB - tA;

    return 0;
  });
  return out;
};

const initialState = {
  visible: false,
  incident: null,
  lastIncident: null,
  lastPriorityOneIncident: null,
  emergencyEventTypeIds: [],
  openedAt: null,
  incidentsQueue: [],
  activeKind: null,
  blinkingCameras: [], // Array of { code, color, expiresAt }
};

const emergencySlice = createSlice({
  name: 'emergency',
  initialState,
  reducers: {
    addBlinkingCamera: (state, action) => {
      const { code, color, durationMs } = action.payload || {};
      if (!code) return;

      const expiresAt = Date.now() + (durationMs || 60000);
      const existingIdx = state.blinkingCameras.findIndex(it => it.code === code);

      if (existingIdx > -1) {
        state.blinkingCameras[existingIdx] = { code, color, expiresAt };
      } else {
        state.blinkingCameras.push({ code, color, expiresAt });
      }

      // Cleanup expired ones while we are at it
      const now = Date.now();
      state.blinkingCameras = state.blinkingCameras.filter(it => it.expiresAt > now);
    },
    openEmergency: (state, action) => {
      const payload = action.payload;
      const { key, rawId, isOverspeed, priority } = payload;
      
      console.log(`--- [DEBUG] Slice: openEmergency called for: ${payload.type}, Key: ${key}, P: ${priority}`);

      // 1. DATA MERGING (LIFO/Merge)
      const existingIdx = state.incidentsQueue.findIndex(it => it.key === key);
      let targetItem = payload;

      if (existingIdx !== -1) {
        console.log(`--- [DEBUG] Slice: Found existing alert. Merging data.`);
        const existingItem = state.incidentsQueue[existingIdx];
        targetItem = {
          ...existingItem,
          ...payload,
          raw: {
            ...(existingItem.raw || {}),
            ...(payload.raw || {}),
          }
        };
        state.incidentsQueue[existingIdx] = targetItem;
      } else {
        console.log(`--- [DEBUG] Slice: New alert. Adding to queue.`);
        state.incidentsQueue.push(payload);
      }

      // CRITICAL: Update last P1 tracking if this event is P1 (either new or merged)
      const p = Number(targetItem.priority);
      if (!targetItem.isOverspeed && (p === 1 || String(targetItem.priority).includes('1'))) {
        console.log(`--- [DEBUG] Slice: Updating lastPriorityOneIncident with key: ${targetItem.key}`);
        state.lastPriorityOneIncident = targetItem;
      }

      // CRITICAL: If this incident is the one currently visible, we MUST update state.incident
      // so that the UI reflects the merged data (e.g., driver info) immediately.
      if (state.visible && state.incident && state.incident.key === targetItem.key) {
        state.incident = targetItem;
      }

      // 2. SORT AND UPDATE
      state.incidentsQueue = orderQueue(state.incidentsQueue);
      console.log(`--- [DEBUG] Slice: Queue sorted. Current size: ${state.incidentsQueue.length}`);
      if (state.incidentsQueue.length > 20) {
        state.incidentsQueue = state.incidentsQueue.slice(0, 20);
      }

      // 3. UPDATE ACTIVE INCIDENT
      const isManualFac = !!payload.showAmbulanceOnly;
      const topIncident = state.incidentsQueue[0];

      // Switch active modal if:
      // 1. Nothing is visible
      // 2. It's a manual facility view
      // 3. The new top of queue is an Incident (NOT overspeed), but the current shown one IS an overspeed
      // 4. The new top of queue has a STRICTLY higher priority (lower number) than the current one
      const currentIsOverspeed = !!state.incident?.isOverspeed;
      const topIsOverspeed = !!topIncident?.isOverspeed;
      
      const shouldSwitch = 
        !state.visible || 
        isManualFac || 
        (!topIsOverspeed && currentIsOverspeed) ||
        (topIncident && state.incident && topIncident.key !== state.incident.key && (Number(topIncident.priority) < Number(state.incident.priority)));

      if (shouldSwitch) {
        console.log(`--- [DEBUG] Slice: Switching active modal to: ${topIncident?.type}`);
        state.incident = topIncident;
        state.visible = true;
        state.activeKind = state.incident?.isOverspeed ? 'overspeed' : 'incident';
        state.openedAt = Date.now();
      } else if (state.incident) {
        console.log(`--- [DEBUG] Slice: Queued for later. Current active is: ${state.incident.type}`);
      }
    },
    closeEmergency: (state) => {
      const closingKey = state.incident?.key;
      console.log(`[Queue] Closing current alert. Queue size before: ${state.incidentsQueue.length}`);
      
      // 1. SIMPLE REMOVAL: Just remove the active item from the queue
      if (closingKey) {
        state.incidentsQueue = state.incidentsQueue.filter(it => it.key !== closingKey);
      } else if (state.incidentsQueue.length > 0) {
        state.incidentsQueue.shift();
      }

      // 2. SHOW NEXT: The new item at the top of the sorted queue becomes active
      if (state.incidentsQueue.length > 0) {
        // Queue is already sorted by openEmergency, but we re-sort just in case
        state.incidentsQueue = orderQueue(state.incidentsQueue);
        const next = state.incidentsQueue[0];
        state.incident = next;
        state.visible = true;
        state.activeKind = next.isOverspeed ? 'overspeed' : 'incident';
        state.openedAt = Date.now();
        console.log(`[Queue] Showing NEXT: ${state.incident.type}`);
      } else {
        console.log(`[Queue] Queue empty. Closing.`);
        state.incident = null;
        state.visible = false;
        state.activeKind = null;
      }
    },
    setEmergencyEventTypeIds: (state, action) => {
      state.emergencyEventTypeIds = action.payload || [];
    },
    showTopEmergency: (state) => {
      if (state.incidentsQueue.length > 0) {
        state.incidentsQueue = orderQueue(state.incidentsQueue);
        state.incident = state.incidentsQueue[0];
        state.visible = true;
        state.activeKind = state.incident?.isOverspeed ? 'overspeed' : 'incident';
        state.openedAt = Date.now();
      }
    },
    bringEmergencyToFront: (state) => {
      state.visible = true;
      state.openedAt = Date.now();
    },
    showLastP1Facility: (state) => {
      console.log('--- showLastP1Facility: Finding Last P1 Incident ---');
      const fallback = state.lastPriorityOneIncident;

      if (!fallback) {
        console.log('No fallback P1 incident available to show facility.');
        return;
      }

      const raw = fallback.raw;
      const rawId = getRawIdFromRaw(raw);
      if (!rawId) {
        console.log('Fallback incident has no rawId.');
        return;
      }

      // Create a unique key for this facility view
      const key = `${rawId}_fac_fallback`;
      const facilityPayload = {
        ...fallback,
        key,
        arrivedAt: Date.now(), // Force it to the top of LIFO
        priority: 1,
        isOverspeed: false,
        showAmbulanceOnly: true,
        showAmbulanceData: true,
      };

      console.log(`[showLastP1Facility] Forcing modal for rawId: ${rawId}, key: ${key}`);

      // Add to queue if not present, or update if it is
      const existingIdx = state.incidentsQueue.findIndex(it => it.key === key);
      if (existingIdx === -1) {
        state.incidentsQueue.unshift(facilityPayload);
      } else {
        state.incidentsQueue[existingIdx] = facilityPayload;
      }
      
      // Ensure it's sorted and visible
      state.incidentsQueue = orderQueue(state.incidentsQueue);
      state.incident = state.incidentsQueue[0];
      state.visible = true;
      state.openedAt = Date.now();
      state.activeKind = 'incident';
      console.log(`[showLastP1Facility] Final visible incident: ${state.incident?.type}, key: ${state.incident?.key}`);
    },
  },
});

export const {
  addBlinkingCamera,
  openEmergency,
  closeEmergency,
  setEmergencyEventTypeIds,
  showTopEmergency,
  bringEmergencyToFront,
  showLastP1Facility,
} = emergencySlice.actions;

export default emergencySlice.reducer;

