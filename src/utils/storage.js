import AsyncStorage from '@react-native-async-storage/async-storage';

const TOKEN_KEY = 'user_session_token';
const USER_KEY = 'user_info';
const MODULES_KEY = 'user_modules';

export const setToken = async (token) => {
  try {
    await AsyncStorage.setItem(TOKEN_KEY, token);
  } catch (error) {
    console.error('Error saving token', error);
  }
};

export const getToken = async () => {
  try {
    return await AsyncStorage.getItem(TOKEN_KEY);
  } catch (error) {
    console.error('Error getting token', error);
    return null;
  }
};

export const removeToken = async () => {
  try {
    await AsyncStorage.removeItem(TOKEN_KEY);
  } catch (error) {
    console.error('Error removing token', error);
  }
};

export const setUserInfo = async (user) => {
  try {
    await AsyncStorage.setItem(USER_KEY, JSON.stringify(user));
  } catch (error) {
    console.error('Error saving user info', error);
  }
};

export const getUserInfo = async () => {
  try {
    const jsonValue = await AsyncStorage.getItem(USER_KEY);
    return jsonValue != null ? JSON.parse(jsonValue) : null;
  } catch (error) {
    console.error('Error getting user info', error);
    return null;
  }
};

export const setModules = async (modules) => {
  try {
    await AsyncStorage.setItem(MODULES_KEY, JSON.stringify(modules));
  } catch (error) {
    console.error('Error saving modules', error);
  }
};

export const getModules = async () => {
  try {
    const jsonValue = await AsyncStorage.getItem(MODULES_KEY);
    return jsonValue != null ? JSON.parse(jsonValue) : [];
  } catch (error) {
    console.error('Error getting modules', error);
    return [];
  }
};

export const clearSession = async () => {
  try {
    await AsyncStorage.multiRemove([TOKEN_KEY, USER_KEY, MODULES_KEY]);
  } catch (error) {
    console.error('Error clearing session', error);
  }
};
