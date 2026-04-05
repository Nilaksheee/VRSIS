import client from './client';

export const loginApi = async (email, password) => {
  try {
    const response = await client.post('/UserLogin/SimpleLogin', {
      EmailID: email,
      Password: password,
    });
    return response.data;
  } catch (error) {

    if (error.status || error.message) {
      throw error;
    }
    throw new Error(error.response?.data?.message || 'Login failed');
  }
};

export const validateOtpApi = async (otp, token = null, userId = null) => {
  try {
    const config = {};
    if (token) {
      config.headers = { Authorization: `Bearer ${token}` };
    }

    const payload = { UserOtp: otp };
    if (userId) {
      payload.UserId = userId;
    }

    const response = await client.post('/UserLogin/ValidateOtp', payload, config);
    return response.data;
  } catch (error) {
    console.error("Validate OTP Error:", error);
    throw new Error(error.response?.data?.message || 'OTP Validation failed');
  }
};

export const resendOtpApi = async (token = null, userId = null) => {
  try {
    const config = {};
    if (token) {
      config.headers = { Authorization: `Bearer ${token}` };
    }

    const payload = {};
    if (userId) {
      payload.UserId = userId;
    }

    const response = await client.post('/UserLogin/ResendOtp', payload, config);
    return response.data;
  } catch (error) {
    console.error("Resend OTP Error:", error);
    throw new Error(error.response?.data?.message || 'Resend OTP failed');
  }
};

export const logoutApi = async () => {
  try {
    const response = await client.post('/UserLogin/Logout');
    return response.data;
  } catch (error) {
    console.error("Logout API Error:", error);
    return { success: false, message: error.message };
  }
};

export const getLicenseStatusApi = async () => {
  try {
    const response = await client.get('/UserLogin/GetLicenseStatus');
    return response.data;
  } catch (error) {
    console.warn("GetLicenseStatus API Warning:", error.message);
    // Return null to avoid crashing the app on startup
    return null;
  }
};

export const checkAccountStatusApi = async (email) => {
  try {
    const response = await client.post('/UserLogin/CheckAccountStatus', {
      Email: email
    });
    return response.data;
  } catch (error) {
    console.error("CheckAccountStatus API Error:", error.message, error.response?.status, error.response?.data);
    // Propagate error but ensure it has a message
    throw new Error(error.response?.data?.message || 'Failed to check account status');
  }
};
