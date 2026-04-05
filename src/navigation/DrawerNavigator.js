import React, { useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity, Image, ScrollView, Modal, TouchableWithoutFeedback } from "react-native";
import { createDrawerNavigator, DrawerContentScrollView, DrawerItem } from "@react-navigation/drawer";
import { useSelector, useDispatch } from "react-redux";
import FontAwesome from "react-native-vector-icons/FontAwesome";
import Ionicons from "react-native-vector-icons/Ionicons";

import MainNavigator from "./MainNavigator";
import COLORS from "../theme/colors";
import { logout } from "../features/auth/authSlice";
import { clearSession } from "../utils/storage";
import { logoutApi } from "../api/auth.api";

const Drawer = createDrawerNavigator();

const getIconName = (iconString) => {
  if (!iconString) return "list";
  
  return iconString.replace("fa fa-", "").replace("fa-", "");
};

// Helper to handle base64 images properly
const getUserImage = (user) => {
  if (!user) return null;
  
  // Prefer userImage from API, fallback to image property
  const img = user.userImage || user.image;
  
  if (!img) return null;
  
  // If it's already a complete data URI or an http URL, use it as is
  if (img.startsWith('data:') || img.startsWith('http')) {
    return { uri: img };
  }
  
  // If it starts with /9j/, it's a base64 JPEG
  if (img.startsWith('/9j/')) {
    return { uri: `data:image/jpeg;base64,${img}` };
  }
  
  // Default fallback for other base64 strings (likely PNG or JPEG)
  // Assuming JPEG if no other indicator, but safe to try generic base64 handling
  return { uri: `data:image/png;base64,${img}` };
};

const CustomDrawerContent = (props) => {
  const dispatch = useDispatch();
  const { user, modules } = useSelector(state => state.auth);

  const [expandedModule, setExpandedModule] = useState(null);
  const [isImageModalVisible, setIsImageModalVisible] = useState(false);

  const handleLogout = async () => {
    // Call backend logout
    try {
      await logoutApi();
    } catch (err) {
      console.log("Logout API failed", err);
    }

    // Clear storage
    await clearSession();
    
    // Clear Redux state
    dispatch(logout());
  };

  const toggleModule = (moduleId) => {
    setExpandedModule(expandedModule === moduleId ? null : moduleId);
  };

  return (
    <View style={{ flex: 1, backgroundColor: COLORS.surface }}>
      <DrawerContentScrollView 
        {...props} 
        contentContainerStyle={{ 
          backgroundColor: COLORS.surface, 
          paddingTop: 0,
          flexGrow: 1 // Ensures content fills height
        }}
      >
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity 
            style={[styles.avatar, { justifyContent: 'center', alignItems: 'center', backgroundColor: 'transparent', overflow: 'hidden' }]}
            onPress={() => {
              if (getUserImage(user)) setIsImageModalVisible(true);
            }}
          >
             {getUserImage(user) ? (
               <Image 
                 source={getUserImage(user)} 
                 style={{ width: 70, height: 70, borderRadius: 35 }} 
               />
             ) : (
               <FontAwesome name="user-circle" size={70} color={COLORS.textPrimary} />
             )}
          </TouchableOpacity>
          <Text style={styles.username}>{user?.username || "User"}</Text>
          <Text style={styles.email}>{user?.email || ""}</Text>
        </View>

        {/* Full Screen Image Modal */}
        <Modal
          visible={isImageModalVisible}
          transparent={true}
          animationType="fade"
          onRequestClose={() => setIsImageModalVisible(false)}
        >
          <View style={styles.modalOverlay}>
            <TouchableOpacity 
              style={styles.closeButton} 
              onPress={() => setIsImageModalVisible(false)}
            >
              <Ionicons name="close-circle" size={40} color="#fff" />
            </TouchableOpacity>

            <TouchableWithoutFeedback>
              <Image 
                source={getUserImage(user)} 
                style={styles.fullImage} 
                resizeMode="contain"
              />
            </TouchableWithoutFeedback>

            <Text style={styles.modalUsername}>{user?.username}</Text>
          </View>
        </Modal>

        {/* Modules List */}
        <View style={styles.drawerSection}>
          <DrawerItem 
            label="GIS Map"
            labelStyle={{ color: '#fff' }}
            icon={({color, size}) => <Ionicons name="map-outline" color={"#fff"} size={size} />}
            onPress={() => props.navigation.navigate('MainNavigator')}
          />

          {modules && modules.map((module, index) => {
           
            if (index === 0) console.log("First Module Data:", JSON.stringify(module));

            const moduleId = module.moduleId || module.Modules?.ModuleID || module.ModuleID || index;
            const iconRaw = module.icon || module.Modules?.LogoIcon || module.LogoIcon;
            const nameRaw = module.moduleName || module.Modules?.ModuleShortName || module.ModuleShortName || "Module";
            
            return (
            <View key={moduleId} style={styles.moduleContainer}>
              <TouchableOpacity
                style={styles.moduleHeader}
                onPress={() => toggleModule(moduleId)}
              >
                <View style={{ flexDirection: "row", alignItems: "center" }}>
                  {/* Dynamic Icon */}
                  <FontAwesome 
                    name={getIconName(iconRaw)} 
                    size={22} 
                    color={COLORS.textPrimary} 
                    style={{ marginRight: 10 }} 
                  />
                  
                  <Text style={styles.moduleTitle}>
                    {nameRaw}
                  </Text>
                </View>
                <Ionicons
                  name={expandedModule === moduleId ? "chevron-up" : "chevron-down"}
                  size={20}
                  color={COLORS.textSecondary}
                />
              </TouchableOpacity>
              
              {expandedModule === moduleId && (
                <View style={styles.subModuleList}>
                  {/* Handle both normalized subModules array and potential raw fallback */}
                  {(module.subModules || module.SubModules || []).map((sub, subIndex) => (
                    <TouchableOpacity
                      key={sub.subModuleId || sub.SubModuleID || subIndex}
                      style={styles.subModuleItem}
                      onPress={() => props.navigation.navigate("MainNavigator", { screen: sub.controller || sub.ControllerName || "Map" })}
                    >
                      <View style={{ flexDirection: "row", alignItems: "center" }}>
                         <Ionicons name="ellipse-outline" size={10} color="#666" style={{ marginRight: 10 }} />
                         <Text style={styles.subModuleText}>{sub.subModuleName || sub.SubModuleShortName || "SubModule"}</Text>
                      </View>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </View>
          )})}
        </View>
      </DrawerContentScrollView>

      {/* Footer */}
      <View style={styles.footer}>
        <TouchableOpacity onPress={handleLogout} style={styles.logoutButton}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Ionicons name="exit-outline" size={22} color={COLORS.danger} />
            <Text style={[styles.logoutText, { color: COLORS.danger, marginLeft: 10, fontSize: 16 }]}>Sign Out</Text>
          </View>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const DrawerNavigator = () => {
  return (
    <Drawer.Navigator 
      drawerContent={(props) => <CustomDrawerContent {...props} />}
      screenOptions={{
        headerShown: false,
        drawerActiveBackgroundColor: COLORS.primary,
        drawerActiveTintColor: '#fff',
        drawerInactiveTintColor: COLORS.textPrimary,
        drawerLabelStyle: { marginLeft: -25, fontSize: 15 },
      }}
    >
      <Drawer.Screen name="MainNavigator" component={MainNavigator} />
    </Drawer.Navigator>
  );
};

export default DrawerNavigator;

const styles = StyleSheet.create({
  header: {
    padding: 20,
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#f4f4f4',
    marginBottom: 10,
  },
  avatar: {
    height: 80,
    width: 80,
    borderRadius: 40,
    marginBottom: 10,
    backgroundColor: '#ccc'
  },
  username: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#fff',
  },
  email: {
    fontSize: 14,
    color: '#eee',
  },
  drawerSection: {
    marginTop: 15,
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingTop: 10,
    flex: 1, // Fill remaining space
    minHeight: '100%' // Ensure it covers down
  },
  moduleHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 15,
    paddingHorizontal: 20,
  },
  moduleTitle: {
    fontSize: 16,
    color: COLORS.textPrimary,
    fontWeight: '500'
  },
  subModuleItem: {
    paddingVertical: 12,
    paddingHorizontal: 50, // Indent
    backgroundColor: COLORS.background
  },
  subModuleText: {
    fontSize: 14,
    color: COLORS.textSecondary,
  },
  footer: {
    padding: 20,
    borderTopWidth: 1,
    borderTopColor: '#f4f4f4',
    backgroundColor: '#121A2F'
  },
  logoutButton: {
    paddingVertical: 10,
  },
  logoutText: {
    fontSize: 16,
    fontWeight: 'bold',
    marginLeft: 10,
    color: "#333"
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.9)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  fullImage: {
    width: '90%',
    height: '60%',
  },
  closeButton: {
    position: 'absolute',
    top: 50,
    right: 30,
    zIndex: 1
  },
  modalUsername: {
    color: '#fff',
    fontSize: 22,
    marginTop: 20,
    fontWeight: 'bold',
    letterSpacing: 1
  }
});
