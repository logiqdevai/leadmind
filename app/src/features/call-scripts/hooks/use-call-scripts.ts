import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/hooks/use-toast";
import {
    createCallScript,
    deleteCallScript,
    listCallScripts,
    setDefaultCallScript,
    updateCallScript,
} from "../services/call-scripts.service";
import type { CallScriptPayload } from "../interfaces/call-script.interface";

export const callScriptsQueryKeys = {
    all: ["call-scripts"] as const,
};

export function useCallScripts() {
    return useQuery({ queryKey: callScriptsQueryKeys.all, queryFn: listCallScripts });
}

function useCallScriptMutation<TVars>(
    mutationFn: (vars: TVars) => Promise<unknown>,
    successTitle: string,
    errorTitle: string,
) {
    const qc = useQueryClient();
    return useMutation({
        mutationFn,
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: callScriptsQueryKeys.all });
            toast({ title: successTitle, duration: 1500 });
        },
        onError: (error: Error) => {
            toast({ title: errorTitle, description: error.message, duration: 3000, variant: "error" });
        },
    });
}

export const useCreateCallScript = () =>
    useCallScriptMutation((payload: CallScriptPayload) => createCallScript(payload), "Script created", "Could not create script");

export const useUpdateCallScript = () =>
    useCallScriptMutation(
        (vars: { uuid: string; payload: Partial<CallScriptPayload> }) => updateCallScript(vars.uuid, vars.payload),
        "Script saved",
        "Could not save script",
    );

export const useSetDefaultCallScript = () =>
    useCallScriptMutation((uuid: string) => setDefaultCallScript(uuid), "Default script updated", "Could not set default");

export const useDeleteCallScript = () =>
    useCallScriptMutation((uuid: string) => deleteCallScript(uuid), "Script deleted", "Could not delete script");
