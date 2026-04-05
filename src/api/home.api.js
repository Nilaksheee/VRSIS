import axios from 'axios';
import client from './client';
import { API_BASE_URL } from '../utils/constants';
import { getToken } from '../utils/storage';

let blinkingErrorLogged = false;
let manualTxErrorLogged = false;
let realtimeEventsErrorLogged = false;

export const getStartEndPointsApi = async () => {
  try {
    const response = await client.get('/Home/GetStartEndPoints');
    return response.data;
  } catch (error) {
    console.error("GetStartEndPoints API Error:", error.message);
    throw new Error(error.response?.data?.message || 'Failed to fetch GIS points');
  }
};

export const getCameraDataApi = async () => {
  try {
    const response = await client.get('/Home/GetCameraData');
    return response.data;
  } catch (error) {
    console.error("GetCameraData API Error:", error.message);
    throw new Error(error.response?.data?.message || 'Failed to fetch camera data');
  }
};

export const getViewDataApi = async () => {
  try {
    const response = await client.get('/Home/GetViewData');
    return response.data;
  } catch (error) {
    console.error("GetViewData API Error:", error.message);
    throw new Error(error.response?.data?.message || 'Failed to fetch filter options');
  }
};

export const getDeviceDataForTablesApi = async () => {
  try {
    const response = await client.get("/Home/GetDeviceDataForTables");
    return response.data;
  } catch (error) {
    console.error(
      "GetDeviceDataForTables API Error:",
      error.response?.data || error.message
    );

    throw new Error(
      error.response?.data?.message || "Failed to fetch device table data"
    );
  }
};

export const getBlinkingCamerasApi = async () => {
  try {
    const response = await client.get('/Home/GetBlinkingCameras');
    blinkingErrorLogged = false;
    return response.data;
  } catch (error) {
    if (!blinkingErrorLogged) {
      const status = error?.response?.status;
      const payload = error?.response?.data;
      const msg = (payload && (payload.message || payload.Message)) || error?.message || 'Unknown error';
      console.error('GetBlinkingCameras API Error:', status ? `[${status}] ${msg}` : msg);
      blinkingErrorLogged = true;
    }
    return { Data: { BlinkingCameras: [], BlinkingCamerasDetails: [] } };
  }
};



export const getCameraInfoForIncidentApi = async (cameraId) => {
  try {
    const response = await client.get(`/Home/GetCameraInfoForIncident/${cameraId}`);
    return response.data;
  } catch (error) {
    console.error("GetCameraInfoForIncident API Error:", error.message);
    throw new Error(error.response?.data?.message || 'Failed to fetch camera info for incident');
  }
};




export const saveIncidentApi = async ({ cameraId, eventTypeId }) => {
  try {
    const response = await client.post('/Home/SaveIncident', { cameraId, eventTypeId });
    return response.data;
  } catch (error) {
    console.error("SaveIncident API Error:", error.message);
    throw new Error(error.response?.data?.message || 'Failed to save incident');
  }
};



export const getManualTransactionsApi = async () => {
  try {
    const response = await client.get('/Home/GetManualTransactions');
    manualTxErrorLogged = false;
    return response.data;
  } catch (error) {
    if (!manualTxErrorLogged) {
      const originalError = error?.originalError || error;
      const status = error?.status ?? originalError?.response?.status ?? error?.response?.status;
      const payload = originalError?.response?.data ?? error?.response?.data;
      const msg = (payload && (payload.message || payload.Message)) || error?.message || originalError?.message || 'Unknown error';
      console.warn('GetManualTransactions API Warning:', status ? `[${status}] ${msg}` : msg);
      manualTxErrorLogged = true;
    }
    return { Data: [] };
  }
};



export const getRealtimeEventsApi = async (onChunkReceived) => {
  const base = String(API_BASE_URL || '').trim();
  const root = base.replace(/\/api\/?$/i, '');
  const url = root ? `${root}/realtime-events` : '/realtime-events';

  console.log(`[getRealtimeEventsApi] Connecting to stream: ${url}`);

  return new Promise(async (resolve) => {
    try {
      const token = await getToken();
      const xhr = new XMLHttpRequest();
      xhr.open('GET', url, true);
      
      xhr.setRequestHeader('Accept', 'text/event-stream, text/plain, */*');
      xhr.setRequestHeader('Cache-Control', 'no-cache');
      if (token) {
        xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      }

      let lastProcessedIndex = 0;

      xhr.onprogress = () => {
        const newData = xhr.responseText.substring(lastProcessedIndex);
        lastProcessedIndex = xhr.responseText.length;
        
        if (newData.trim()) {
          console.log(`[getRealtimeEventsApi] Stream Chunk Received (${newData.length} chars)`);
          if (onChunkReceived) onChunkReceived(newData);
        }
      };

      xhr.onreadystatechange = () => {
        if (xhr.readyState === 4) {
          console.log(`[getRealtimeEventsApi] Stream Closed. Status: ${xhr.status}`);
          resolve(xhr.responseText);
        }
      };

      xhr.onerror = (e) => {
        console.warn(`[getRealtimeEventsApi] Network Error while connecting to: ${url}`);
        // Log minimal info to avoid cluttering console with generic XHR error objects
        resolve('');
      };

      // SSE streams should not have a finite timeout; keep connection open
      xhr.timeout = 0;
      xhr.onabort = () => {
        console.warn('[getRealtimeEventsApi] XHR Aborted by client');
      };
      xhr.onloadstart = () => {
        console.log('[getRealtimeEventsApi] Stream started');
      };

      xhr.send();
    } catch (error) {
      console.error('[getRealtimeEventsApi] Setup Error:', error);
      resolve('');
    }
  });
};

export const getEventTypesApi = async () => {
  try {
    const response = await client.get('/Home/GetEventTypes');
    return response.data;
  } catch (error) {
    console.warn('GetEventTypes API Error:', error.message);
    return { Data: [] };
  }
};
   