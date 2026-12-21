import ResourceEdit from "@/shared/ResourceEdit";
import { teachers } from "../../definition";

export default function Page(props: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  return <ResourceEdit res={teachers} {...props} />;
}
