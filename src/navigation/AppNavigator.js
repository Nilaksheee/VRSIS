import React, { useEffect, useState } from "react";
import { useSelector, useDispatch } from "react-redux";
import { createNativeStackNavigator } from "@react-navigation/native-stack";

import SplashScreen from "../screens/auth/spalshScreen";
import AuthNavigator from "./AuthNavigator";
import DrawerNavigator from "./DrawerNavigator";

import { getToken, getUserInfo, getModules } from "../utils/storage";
import { setCredentials } from "../features/auth/authSlice";
import { normalizeModules } from "../utils/normalizeModules";

const Stack = createNativeStackNavigator();

const AppNavigator = () => {
  const dispatch = useDispatch();
  const { isLoggedIn } = useSelector(state => state.auth);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const checkSession = async () => {
      try {
    
        await new Promise(resolve => setTimeout(resolve, 2000));

        const token = await getToken();
        const user = await getUserInfo();
        let modules = await getModules();

        if (token && user) {
      
           if (Array.isArray(modules) && modules.length > 0 && (modules[0].Modules || modules[0].modules)) {
             console.log("Normalizing stored modules in AppNavigator");
             modules = normalizeModules(modules);
           }
           
          dispatch(setCredentials({ user, token, modules }));
        }
      } catch (error) {
        console.error("Session check failed", error);
      } finally {
        setIsLoading(false);
      }
    };

    checkSession();
  }, [dispatch]);

  if (isLoading) {
    return <SplashScreen />;
  }

  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      {!isLoggedIn ? (
        <Stack.Screen name="Auth" component={AuthNavigator} />
      ) : (
        <Stack.Screen name="Drawer" component={DrawerNavigator} />
      )}
    </Stack.Navigator>
  );
};

export default AppNavigator;
