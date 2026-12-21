import ResourceEdit from "@/shared/ResourceEdit";
import { announcements } from "../../definition";

export default function Page(props: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  return <ResourceEdit res={announcements} {...props} />;
}
