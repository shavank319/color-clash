import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App.jsx";
import OnlineLobby from "./online/OnlineLobby.jsx";
import { AuthProvider } from "./AuthContext.jsx";

// The online lobby lives at /online. Everything else shows the local game.
const showOnline = window.location.pathname === "/online";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <AuthProvider>{showOnline ? <OnlineLobby /> : <App />}</AuthProvider>
  </StrictMode>,
);
