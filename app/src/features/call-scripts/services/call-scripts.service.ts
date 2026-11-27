import { isAxiosError } from "axios";
import axiosInstance from "@/config/api/axios";
import { ApiRoutes } from "@/config/api/routes";
import type { CallScript, CallScriptPayload } from "../interfaces/call-script.interface";

function toError(error: unknown, fallback: string): Error {
    const message = isAxiosError(error) ? error.response?.data?.message : undefined;
    return new Error((Array.isArray(message) ? message.join(", ") : message) || fallback, { cause: error });
}

export const listCallScripts = async (): Promise<CallScript[]> => {
    try {
        return (await axiosInstance.get(ApiRoutes.call_scripts.list)).data;
    } catch (error) {
        throw toError(error, "Failed to load call scripts.");
    }
};

export const createCallScript = async (payload: CallScriptPayload): Promise<CallScript> => {
    try {
        return (await axiosInstance.post(ApiRoutes.call_scripts.list, payload)).data;
    } catch (error) {
        throw toError(error, "Failed to create call script.");
    }
};

export const updateCallScript = async (uuid: string, payload: Partial<CallScriptPayload>): Promise<CallScript> => {
    try {
        return (await axiosInstance.put(ApiRoutes.call_scripts.detail(uuid), payload)).data;
    } catch (error) {
        throw toError(error, "Failed to update call script.");
    }
};

export const setDefaultCallScript = async (uuid: string): Promise<CallScript> => {
    try {
        return (await axiosInstance.post(ApiRoutes.call_scripts.set_default(uuid))).data;
    } catch (error) {
        throw toError(error, "Failed to set the default call script.");
    }
};

export const deleteCallScript = async (uuid: string): Promise<{ uuid: string }> => {
    try {
        return (await axiosInstance.delete(ApiRoutes.call_scripts.detail(uuid))).data;
    } catch (error) {
        throw toError(error, "Failed to delete call script.");
    }
};
