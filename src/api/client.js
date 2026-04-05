import axios from 'axios';
import { API_BASE_URL } from '../utils/constants';
import { getToken } from '../utils/storage';

const client = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 10000,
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
  (error) => {
    console.log("API Error Details:", {
      message: error.message,
      url: error.config?.url,
      baseURL: error.config?.baseURL,
      status: error.response?.status,
      data: error.response?.data
    });

    // Standardize error format
    const customError = {
      message: error.response?.data?.message || error.message || 'Something went wrong',
      status: error.response?.status,
      originalError: error,
    };
    return Promise.reject(customError);
  }
);

export default client;
