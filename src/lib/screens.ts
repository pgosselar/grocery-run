import type { NewScreen, Screen } from "../../shared/types";
import { api } from "./store";

export const getScreens = () => api<Screen[]>("GET", "/api/screens");
export const addScreen = (name: string) => api<NewScreen>("POST", "/api/screens", { name });
export const removeScreen = (id: string) => api("DELETE", `/api/screens/${id}`);
