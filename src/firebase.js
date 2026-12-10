import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";
import { getAuth } from "firebase/auth";

const firebaseConfig = {
  apiKey: "AIzaSyDy0zYSfrtVDg74rFHho0YEG0ADUMr2tzJ0",
  authDomain: "color-clash-87cac.firebaseapp.com",
  projectId: "color-clash-87cac",
  storageBucket: "color-clash-87cac.firebasestorage.app",
  messagingSenderId: "122732324198",
  appId: "1:122732324198:web:473286dd1138d8ca7054a7",
};

const app = initializeApp(firebaseConfig);

export const db = getFirestore(app);
export const auth = getAuth(app);
