import ResourceEdit from "@/shared/ResourceEdit";
import { parents } from "../../definition";

export default function Page(props: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  return <ResourceEdit res={parents} {...props} />;
}
