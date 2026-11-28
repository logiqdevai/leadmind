import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Routes } from "@/routes/routes";
import { ContactDetailView } from "./components";

export default function ContactDetailPage() {
    const { uuid = "" } = useParams<{ uuid: string }>();
    const [searchParams, setSearchParams] = useSearchParams();
    const listUuid = searchParams.get("list_uuid") ?? undefined;
    const tab = searchParams.get("tab") ?? "overview";
    const navigate = useNavigate();

    const handleTabChange = (next: string) => {
        setSearchParams(
            (prev) => {
                const params = new URLSearchParams(prev);
                params.set("tab", next);
                return params;
            },
            { replace: true },
        );
    };

    return (
        <ContactDetailView
            contactUuid={uuid}
            listUuid={listUuid}
            activeTab={tab}
            onActiveTabChange={handleTabChange}
            onBack={() => navigate(-1)}
            onDeleted={() => navigate(Routes.dashboard.contacts)}
        />
    );
}
