import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import CloudWorkspace from "./CloudWorkspace";
import "./cloud.css";
import "./styles.css";
import "./workspace-layout.css";
import "./visual-polish.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <CloudWorkspace><App /></CloudWorkspace>
  </React.StrictMode>
);