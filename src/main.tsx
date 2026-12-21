import "@fontsource/vazirmatn/400.css";
import "@fontsource/vazirmatn/500.css";
import "@fontsource/vazirmatn/600.css";
import "@fontsource/vazirmatn/700.css";
import "./styles.css";
import { createRoot } from "react-dom/client";
import { KimiaApp } from "@/components/kimia-app";
import { UpdateNotifier } from "@/web/update-notifier";

createRoot(document.getElementById("root")!).render(
  <>
    <KimiaApp />
    <UpdateNotifier />
  </>,
);
