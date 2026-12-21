import ResourceList from "@/shared/ResourceList";
import { subjects } from "./definition";

export default function Page(props: { searchParams: Promise<Record<string, string | undefined>> }) {
  return <ResourceList res={subjects} {...props} />;
}
