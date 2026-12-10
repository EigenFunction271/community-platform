import { Navigate } from "react-router";
import { SetupOverview, useCommunity } from "../App.tsx";

export default function Setup() {
  return useCommunity().owner ? <SetupOverview /> : <Navigate to="/" replace />;
}
