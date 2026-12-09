import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import CandidatePortal from "./CandidatePortal.jsx";
import PrivacyPolicy from "./PrivacyPolicy.jsx";
import "./index.css";

const candidateMatch = window.location.pathname.match(/^\/candidate\/([^/]+)\/?$/);
const isPrivacy = /^\/privacidad\/?$/.test(window.location.pathname);

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    {isPrivacy ? <PrivacyPolicy /> : candidateMatch ? <CandidatePortal token={decodeURIComponent(candidateMatch[1])} /> : <App />}
  </React.StrictMode>,
);
