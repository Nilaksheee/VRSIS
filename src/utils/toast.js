import Toast from "react-native-toast-message";

export const showSuccess = (title, msg) => {
  Toast.show({
    type: "success",
    text1: title,
    text2: msg
  });
};

export const showError = (title, msg) => {
  Toast.show({
    type: "error",
    text1: title,
    text2: msg
  });
};
