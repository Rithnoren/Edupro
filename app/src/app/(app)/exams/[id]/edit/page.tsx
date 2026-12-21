import ResourceEdit from "@/shared/ResourceEdit";
import { exams } from "../../definition";

export default function Page(props: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  return <ResourceEdit res={exams} {...props} />;
}
