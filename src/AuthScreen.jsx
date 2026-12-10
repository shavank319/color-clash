import { useState } from "react";
import { auth } from "./firebase";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  updateProfile,
} from "firebase/auth";
import Button from "./components/Button";

export default function AuthScreen() {
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      if (isLogin) {
        // Log In
        await signInWithEmailAndPassword(auth, email, password);
      } else {
        // Sign Up
        if (!name) throw new Error("Please enter a name.");
        const userCredential = await createUserWithEmailAndPassword(
          auth,
          email,
          password,
        );
        // Save the display name to their Firebase profile
        await updateProfile(userCredential.user, { displayName: name });
        // Force a reload so the app picks up the new name immediately
        window.location.reload();
      }
    } catch (err) {
      setError(err.message.replace("Firebase: ", ""));
    }
    setLoading(false);
  }

  const inputStyle = {
    padding: "10px",
    fontSize: "16px",
    borderRadius: "8px",
    border: "none",
    width: "100%",
    boxSizing: "border-box",
  };

  return (
    <div
      style={{
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        minHeight: "100vh",
        background: "var(--table-green)",
      }}
    >
      <div
        style={{
          background: "rgba(0,0,0,0.5)",
          padding: "40px",
          borderRadius: "16px",
          display: "flex",
          flexDirection: "column",
          gap: "20px",
          width: "320px",
        }}
      >
        <h1
          style={{ margin: 0, textAlign: "center", color: "var(--uno-yellow)" }}
        >
          Color Clash
        </h1>
        <h2 style={{ margin: 0, textAlign: "center", fontSize: "20px" }}>
          {isLogin ? "Welcome Back" : "Create Account"}
        </h2>

        {error && (
          <p
            style={{
              color: "#ff8a80",
              margin: 0,
              fontSize: "14px",
              textAlign: "center",
            }}
          >
            {error}
          </p>
        )}

        <form
          onSubmit={handleSubmit}
          style={{ display: "flex", flexDirection: "column", gap: "12px" }}
        >
          {!isLogin && (
            <input
              type="text"
              placeholder="Display Name (e.g., Shivam)"
              value={name}
              onChange={(e) => setName(e.target.value)}
              style={inputStyle}
            />
          )}
          <input
            type="email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            style={inputStyle}
          />
          <input
            type="password"
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            style={inputStyle}
          />
          <Button variant="success" type="submit" disabled={loading}>
            {loading ? "Please wait..." : isLogin ? "Log In" : "Sign Up"}
          </Button>
        </form>

        <p
          style={{
            margin: 0,
            textAlign: "center",
            fontSize: "14px",
            cursor: "pointer",
            textDecoration: "underline",
          }}
          onClick={() => {
            setIsLogin(!isLogin);
            setError("");
          }}
        >
          {isLogin
            ? "Need an account? Sign up"
            : "Already have an account? Log in"}
        </p>
      </div>
    </div>
  );
}
