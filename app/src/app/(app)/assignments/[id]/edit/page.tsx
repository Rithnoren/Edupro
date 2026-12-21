import ResourceEdit from "@/shared/ResourceEdit";
import { assignments } from "../../definition";

export default function Page(props: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  return <ResourceEdit res={assignments} {...props} />;
}
