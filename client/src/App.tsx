import { Route, Routes } from "react-router-dom";
import { ClosedScreen } from "./components/ClosedScreen";
import { HomePage } from "./pages/HomePage";
import { RoomPage } from "./pages/RoomPage";

export const App = () => (
  <Routes>
    <Route path="/" element={<HomePage />} />
    <Route path="/r/:roomId" element={<RoomPage />} />
    <Route path="*" element={<ClosedScreen title="Page not found" text="That page doesn't exist." />} />
  </Routes>
);
