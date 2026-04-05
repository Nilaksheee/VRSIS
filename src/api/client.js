import axios from 'axios';
import { API_BASE_URL } from '../utils/constants';
import { getToken } from '../utils/storage';

const client = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 30000,
});

// Add request interceptor
client.interceptors.request.use(
  async (config) => {
    // Get token from storage
    const token = await getToken();
    
    // If token exists AND Authorization header is NOT already set, add it

    if (token && !config.headers.Authorization) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    
    const fullUrl = config.url.startsWith('http') ? config.url : `${config.baseURL}${config.url}`;
    console.log(`API Request: ${config.method.toUpperCase()} ${fullUrl}`);
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Add response interceptor for error handling
client.interceptors.response.use(
  (response) => response,
  async (error) => {
    const config = error?.config || {};
    const isNetworkError = !error?.response;

    // Retry once for network errors or 5xx errors
    if ((isNetworkError || (error.response?.status >= 500)) && !config._retry) {
      config._retry = true;
      console.log(`Retrying request: ${config.url}`);
      return new Promise(resolve => setTimeout(() => resolve(client(config)), 1500));
    }

    if (isNetworkError) {
      console.warn(`[Network Error] Cannot reach server at: ${config.baseURL}${config.url}`);
      console.warn(`Please ensure your backend server is running and the IP address in src/utils/constants.js is correct.`);
    }

    console.log("API Error Details:", {
      message: error.message,
      url: error.config?.url,
      baseURL: error.config?.baseURL,
      status: error.response?.status,
      data: error.response?.data
    });
    const customError = {
      message: error.response?.data?.message || error.message || 'Something went wrong',
      status: error.response?.status,
      originalError: error,
    };
    return Promise.reject(customError);
  }
);

export default client;
