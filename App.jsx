import { enableScreens } from "react-native-screens";
enableScreens();

import React from "react";
import { NavigationContainer } from "@react-navigation/native";
import { Provider } from "react-redux";
import { store } from "./src/redux/store";
import AppNavigator from "./src/navigation/AppNavigator";
import GlobalLicenseWrapper from "./src/components/GlobalLicenseWrapper";
import GlobalEmergencyModal from "./src/components/GlobalEmergencyModal";

const App = () => {
  return (
    <Provider store={store}>
      <>
        <NavigationContainer>
          <GlobalLicenseWrapper>
            <AppNavigator />
          </GlobalLicenseWrapper>
        </NavigationContainer>
        <GlobalEmergencyModal />
      </>
    </Provider>
  );
};

export default App;
