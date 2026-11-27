import { isAxiosError } from "axios";
import axiosInstance from "@/config/api/axios";
import { ApiRoutes } from "@/config/api/routes";
import type { CallStats, CallsListResponse, ListCallsQuery } from "../interfaces/call.interface";

export const listCalls = async (query: ListCallsQuery): Promise<CallsListResponse> => {
    try {
        const response = await axiosInstance.get(ApiRoutes.calls.list, { params: query });
        return response.data;
    } catch (error) {
        const message = isAxiosError(error) ? error.response?.data?.message : undefined;
        throw new Error(message || "Failed to load calls.", { cause: error });
    }
};

export const getCallStats = async (query: ListCallsQuery): Promise<CallStats> => {
    try {
        const response = await axiosInstance.get(ApiRoutes.calls.stats, { params: query });
        return response.data;
    } catch (error) {
        const message = isAxiosError(error) ? error.response?.data?.message : undefined;
        throw new Error(message || "Failed to load call statistics.", { cause: error });
    }
};
