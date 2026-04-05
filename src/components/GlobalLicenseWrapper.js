import React, { useCallback, useEffect, useState } from 'react';
import { View, Modal, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { getLicenseStatusApi } from '../api/auth.api';
import { setLicenseStatus } from '../features/auth/authSlice';
import COLORS from '../theme/colors';

const GlobalLicenseWrapper = ({ children }) => {
  const [licenseData, setLicenseData] = useState(null);
  const [modalVisible, setModalVisible] = useState(false);
  const dispatch = useDispatch();
  const { token } = useSelector(state => state.auth);

  const checkLicense = useCallback(async () => {
    try {
      const data = await getLicenseStatusApi();
      
      if (data) {
        dispatch(setLicenseStatus(data));
        
        if (data.IsAboutToExpire || data.IsExpired) {
          setLicenseData(data);
          setModalVisible(true);
        }
      }
    } catch (error) {
    }
  }, [dispatch]);

  useEffect(() => {
    checkLicense();
  }, [checkLicense, token]);

  const handleClose = () => {
    setModalVisible(false);
  };

  return (
    <View style={{ flex: 1 }}>
      {children}
      
      <Modal
        visible={modalVisible}
        transparent={true}
        animationType="fade"
        onRequestClose={handleClose}
      >
        <View style={styles.overlay}>
          <View style={styles.modalContainer}>
            <View style={[styles.header, { backgroundColor: licenseData?.IsExpired ? COLORS.danger : "#F59E0B" }]}>
              <Text style={styles.headerTitle}>
                {licenseData?.IsExpired ? "License Expired" : "License Warning"}
              </Text>
            </View>
            
            <View style={styles.content}>
              <Text style={styles.message}>{licenseData?.Message}</Text>
              
              <View style={styles.row}>
                <Text style={styles.label}>Expiration Date:</Text>
                <Text style={styles.value}>{licenseData?.ExpirationDate}</Text>
              </View>
              
              <View style={styles.row}>
                <Text style={styles.label}>Days Remaining:</Text>
                <Text style={styles.value}>{licenseData?.DaysRemaining}</Text>
              </View>

              <TouchableOpacity 
                style={[styles.button, { backgroundColor: licenseData?.IsExpired ? COLORS.danger : COLORS.midnightblue }]}
                onPress={handleClose}
              >
                <Text style={styles.buttonText}>
                  {licenseData?.IsExpired ? "Close" : "OK, I Understand"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20
  },
  modalContainer: {
    width: '90%',
    backgroundColor: COLORS.surface,
    borderRadius: 15,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#333'
  },
  header: {
    padding: 15,
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#fff'
  },
  content: {
    padding: 20,
    alignItems: 'center'
  },
  message: {
    fontSize: 16,
    color: COLORS.textPrimary,
    textAlign: 'center',
    marginBottom: 20,
    lineHeight: 22
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
    marginBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#333',
    paddingBottom: 5
  },
  label: {
    color: COLORS.textSecondary,
    fontSize: 14
  },
  value: {
    color: COLORS.textPrimary,
    fontWeight: 'bold',
    fontSize: 14
  },
  button: {
    marginTop: 20,
    paddingVertical: 12,
    paddingHorizontal: 30,
    borderRadius: 8,
    width: '100%',
    alignItems: 'center'
  },
  buttonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold'
  }
});

export default GlobalLicenseWrapper;
