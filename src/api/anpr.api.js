import client from './client';

export const getAnprDashboardOverview = async () => {
  try {
    const response = await client.get('/ANPRDashboard/GetDashboardOverview');
    return response.data;
  } catch (error) {
    console.error("GetAnprDashboardOverview Error:", error.message);
    throw error;
  }
};

export const getAnprTransactions = async () => {
  try {
    const response = await client.get('/ANPRDashboard/GetANPRTransactions');
    return response.data;
  } catch (error) {
    console.error("GetAnprTransactions Error:", error.message);
    throw error;
  }
};

export const getAnprHourlyTraffic = async () => {
  try {
    const response = await client.get('/ANPRDashboard/GetHourlyTrafficData');
    return response.data;
  } catch (error) {
    console.error("GetAnprHourlyTraffic Error:", error.message);
    throw error;
  }
};

export const getAnprDailyTraffic = async () => {
  try {
    const response = await client.get('/ANPRDashboard/GetDailyTrafficData');
    return response.data;
  } catch (error) {
    console.error("GetAnprDailyTraffic Error:", error.message);
    throw error;
  }
};

export const getAnprMonthlyTraffic = async () => {
  try {
    const response = await client.get('/ANPRDashboard/GetMonthlyTrafficData');
    return response.data;
  } catch (error) {
    console.error("GetAnprMonthlyTraffic Error:", error.message);
    throw error;
  }
};

export const getAnprCameras = async () => {
  try {
    const response = await client.get('/ANPRDashboard/GetANPRCameras');
    return response.data;
  } catch (error) {
    console.error("GetAnprCameras Error:", error.message);
    throw error;
  }
};

export const getAnprMapMarkers = async () => {
  try {
    const response = await client.get('/ANPRDashboard/getmapMarker');
    return response.data;
  } catch (error) {
    console.error("GetAnprMapMarkers Error:", error.message);
    throw error;
  }
};

export const getAnprTransactionDetails = async (id) => {
  try {
    const response = await client.get(`/ANPRDashboard/getTransactionDetailsById/${id}`);
    return response.data;
  } catch (error) {
    console.error("GetAnprTransactionDetails Error:", error.message);
    throw error;
  }
};
