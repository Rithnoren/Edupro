import ResourceList from "@/shared/ResourceList";
import { assignments } from "./definition";

export default function Page(props: { searchParams: Promise<Record<string, string | undefined>> }) {
  return <ResourceList res={assignments} {...props} />;
}
